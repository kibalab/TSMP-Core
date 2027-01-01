#if !UDONSHARP && !COMPILER_UDONSHARP
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Diagnostics;
using K13A.TSMP;
using Unity.Profiling;
using UnityEngine;
using UnityEngine.Profiling;
using Object = UnityEngine.Object;

public sealed class NativeRasterWorkload : MonoBehaviour
{
    public TSMPCodec[] codecPrefabs;
    const int CpuFrames = 120, Warmup = 16, UploadFrames = 32, GcFrames = 32;
    readonly List<string> cpu = new List<string> { "codec,width,height,valueBytes,scope,n,p50ms,p95ms,maxms,rgbaSha256" };
    readonly List<string> trace = new List<string> { "codec,width,height,valueBytes,scope,unityFrame,elapsedMs" };
    readonly List<string> allocations = new List<string> { "capture,marker,expectedCalls,codec,width,height,valueBytes,scope" };
    string root;
    bool failed;

    IEnumerator Start()
    {
        root = Path.GetDirectoryName(Environment.GetEnvironmentVariable("TSMP_GPU_RESULTS"));
        Directory.CreateDirectory(root);
        Application.runInBackground = true; Application.targetFrameRate = 60; QualitySettings.vSyncCount = 0;
        SetProfiler(false);
        Application.logMessageReceived += OnLog;
        File.WriteAllText(Path.Combine(root, "native-environment.txt"),
            "Unity=" + Application.unityVersion + "\nEditor=" + Application.isEditor +
            "\nCPU=" + SystemInfo.processorType + "\nGPU=" + SystemInfo.graphicsDeviceName +
            "\nGraphics=" + SystemInfo.graphicsDeviceType + "\nBackend=Mono\nTargetHz=60\n" +
            "CPU=Stopwatch elapsed inside EncodeNow; one call per Unity frame; profiler disabled\n" +
            "GC=binary Unity Profiler; scoped main-thread GC.Alloc; separate pass\n" +
            "UploadControl=SetPixels32 + Apply(false,false), precomputed full RGBA; excludes GPU fence\n");
        var work = Run();
        while (true)
        {
            bool next;
            try { if (failed) throw new InvalidOperationException("Runtime error; inspect log."); next = work.MoveNext(); }
            catch (Exception e) { UnityEngine.Debug.LogException(e); Finish(1); yield break; }
            if (!next) break;
            yield return work.Current;
        }
        File.WriteAllLines(Path.Combine(root, "native-cpu.csv"), cpu);
        File.WriteAllLines(Path.Combine(root, "native-cpu-trace.csv"), trace);
        File.WriteAllLines(Path.Combine(root, "native-gc-scopes.csv"), allocations);
        File.WriteAllText(Environment.GetEnvironmentVariable("TSMP_GPU_RESULTS"), "PASS CPU and GC captures; analyze captures before accepting allocation values.\n");
        Finish(0);
    }

    IEnumerator Run()
    {
        // Keep profiler overhead out of the reported p95; do not trust a zero
        // returned by a GC API without a positive allocation control.
        for (int phase = 0; phase < 2; phase++)
        {
            if (phase == 1)
            {
                // One continuous stream: reopening a binary log while thread data
                // is still draining can corrupt per-thread block ordering.
                Profiler.logFile = Path.Combine(root, "native-gc.raw");
                Profiler.enableBinaryLog = true; SetProfiler(true);
                yield return null;
            }
            foreach (var prefab in codecPrefabs)
            foreach (var size in new[] { new Vector2Int(640, 360), new Vector2Int(1280, 720), new Vector2Int(1920, 1080) })
            foreach (int bytes in new[] { 1, 1027 })
            {
                string filter = Environment.GetEnvironmentVariable("TSMP_NATIVE_FILTER");
                if (!string.IsNullOrEmpty(filter) && filter != prefab.displayName + ":" + size.x + ":" + bytes) continue;
                var fixture = new Fixture(prefab, size.x, size.y, bytes);
                try
                {
                    if (phase == 0)
                    {
                        for (int i = 0; i < Warmup; i++) { fixture.Encode(); yield return null; }
                        int samples;
                        if (!int.TryParse(Environment.GetEnvironmentVariable("TSMP_NATIVE_CPU_FRAMES"), out samples) || samples < CpuFrames) samples = CpuFrames;
                        var ticks = new long[samples];
                        for (int i = 0; i < ticks.Length; i++)
                        {
                            long start = Stopwatch.GetTimestamp(); fixture.Encode(); ticks[i] = Stopwatch.GetTimestamp() - start;
                            AddTrace(fixture, "Encoder", ticks[i]); yield return null;
                        }
                        AddCpu(fixture, "Encoder", ticks);
                        for (int i = 0; i < 8; i++) { fixture.Upload(); yield return null; }
                        ticks = new long[UploadFrames];
                        for (int i = 0; i < ticks.Length; i++)
                        {
                            long start = Stopwatch.GetTimestamp(); fixture.Upload(); ticks[i] = Stopwatch.GetTimestamp() - start;
                            AddTrace(fixture, "UploadControl", ticks[i]); yield return null;
                        }
                        AddCpu(fixture, "UploadControl", ticks);
                    }
                    else
                    {
                        string capture = "native-gc.raw";
                        using (new ProfilerMarker("TSMP.NativeRaster.AllocationControl").Auto()) GC.KeepAlive(new byte[8192]);
                        // Allocation sampling is a separate batched pass, outside
                        // all CPU percentiles. Keep the binary capture short.
                        for (int i = 0; i < 8; i++) { fixture.Encode(); fixture.Direct(); fixture.Upload(); }
                        string prefix = "TSMP.NativeRaster." + fixture.Name + "." + size.x + "." + bytes + ".";
                        foreach (string scope in new[] { "Encoder", "Direct", "UploadControl" })
                            allocations.Add(capture + "," + prefix + scope + "," + GcFrames + "," + fixture.Key + "," + scope);
                        var encoderMarker = new ProfilerMarker(prefix + "Encoder"); var directMarker = new ProfilerMarker(prefix + "Direct");
                        var uploadMarker = new ProfilerMarker(prefix + "UploadControl");
                        for (int i = 0; i < GcFrames; i++)
                        {
                            using (encoderMarker.Auto()) fixture.Encode();
                            using (directMarker.Auto()) fixture.Direct();
                            using (uploadMarker.Auto()) fixture.Upload();
                        }
                        yield return null;
                    }
                }
                finally { fixture.Dispose(); }
                yield return null;
            }
            if (phase == 1)
            {
                yield return null; SetProfiler(false);
                for (int i = 0; i < 10; i++) yield return null;
                Profiler.enableBinaryLog = false;
            }
        }
    }

    void AddTrace(Fixture fixture, string scope, long ticks) => trace.Add(fixture.Key + "," + scope + "," + Time.frameCount + "," + Ms(ticks));
    void AddCpu(Fixture fixture, string scope, long[] ticks)
    {
        Array.Sort(ticks);
        cpu.Add(fixture.Key + "," + scope + "," + ticks.Length + "," + Ms(ticks[ticks.Length / 2]) + "," +
            Ms(ticks[(int)Math.Ceiling(ticks.Length * .95) - 1]) + "," + Ms(ticks[ticks.Length - 1]) + "," + fixture.Hash);
    }
    static string Ms(long ticks) => (ticks * 1000.0 / Stopwatch.Frequency).ToString("F6", CultureInfo.InvariantCulture);
    void OnLog(string message, string stack, LogType type) { if (type == LogType.Error || type == LogType.Exception) failed = true; }
    void Finish(int exit)
    {
        SetProfiler(false); Application.logMessageReceived -= OnLog;
#if UNITY_EDITOR
        UnityEditor.EditorApplication.Exit(exit);
#else
        Application.Quit(exit);
#endif
    }
    static void SetProfiler(bool enabled)
    {
#if UNITY_EDITOR
        UnityEditorInternal.ProfilerDriver.enabled = enabled;
#endif
        Profiler.enabled = enabled;
    }

    sealed class Fixture : IDisposable
    {
        readonly GameObject codecObject, sourceObject, encoderObject;
        readonly TSMPCodec codec;
        readonly TSMPEncoder encoder;
        readonly Texture2D direct, upload;
        readonly RenderTexture output;
        readonly byte[] header, payload;
        readonly Color32[] uploadPixels;
        Color32[] pixels;
        public readonly string Name, Key, Hash;
        public Fixture(TSMPCodec prefab, int width, int height, int bytes)
        {
            codecObject = Object.Instantiate(prefab.gameObject); codec = codecObject.GetComponent<TSMPCodec>();
            Name = codec.displayName; Key = Name + "," + width + "," + height + "," + bytes;
            header = new byte[FrameHeader.Size]; payload = new byte[bytes];
            var random = new System.Random(574 + bytes); random.NextBytes(header); random.NextBytes(payload);
            direct = new Texture2D(width, height, TextureFormat.RGBA32, false, true);
            upload = new Texture2D(width, height, TextureFormat.RGBA32, false, true);
            Direct(); uploadPixels = direct.GetPixels32();
            using (var sha = SHA256.Create()) Hash = BitConverter.ToString(sha.ComputeHash(direct.GetRawTextureData<byte>().ToArray())).Replace("-", "");
            sourceObject = new GameObject("Native benchmark source");
            var source = sourceObject.AddComponent<NativeRasterSource>(); source.networkId = 7; source.packet = payload;
            encoderObject = new GameObject("Native benchmark encoder"); encoderObject.SetActive(false);
            encoder = encoderObject.AddComponent<TSMPEncoder>(); encoder.autoEncode = false; encoder.debugLog = false;
            encoder.maxPayloadBytes = 16384; encoder.selectedCodec = codec; encoder.networkBehaviours = new[] { source };
            output = new RenderTexture(width, height, 0, RenderTextureFormat.ARGB32); output.Create(); encoder.output = output;
            encoderObject.SetActive(true);
        }
        public void Encode()
        {
            uint before = encoder.frameIndex; encoder.EncodeNow();
            if (encoder.frameIndex != before + 1) throw new InvalidOperationException("Encoder failed: " + encoder.lastError);
        }
        public void Direct()
        {
            if (!codec.TryWriteFrameBuffered(direct, 8, header, payload, ref pixels, out string error)) throw new InvalidOperationException(error);
        }
        public void Upload() { upload.SetPixels32(uploadPixels); upload.Apply(false, false); }
        public void Dispose()
        {
            Object.Destroy(encoderObject); Object.Destroy(sourceObject); Object.Destroy(codecObject);
            Object.Destroy(direct); Object.Destroy(upload);
            if (RenderTexture.active == output) RenderTexture.active = null;
            output.Release(); Object.Destroy(output);
        }
    }
}
#endif
