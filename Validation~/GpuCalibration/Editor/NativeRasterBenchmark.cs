#if UNITY_EDITOR && !UDONSHARP
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using K13A.TSMP;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.Profiling;
using UnityEditor.SceneManagement;
using UnityEditorInternal;
using UnityEngine;

public static class NativeRasterBenchmark
{
    static void Scene()
    {
        UnityEditorInternal.ProfilerDriver.profileEditor = false;
        UnityEditorInternal.ProfilerDriver.enabled = false;
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var runner = new GameObject("Native raster benchmark").AddComponent<NativeRasterWorkload>();
        runner.codecPrefabs = new[] { "RGB16", "RGB20", "Color256" }.Select(name =>
            AssetDatabase.LoadAssetAtPath<GameObject>("Packages/com.kibalab.tsmp.codec." + name.ToLowerInvariant() +
                "/Runtime/Codec_" + name + ".prefab").GetComponent<TSMPCodec>()).ToArray();
        new GameObject("Camera").AddComponent<Camera>().cullingMask = 0;
        PlayerSettings.colorSpace = ColorSpace.Gamma;
        EditorSceneManager.SaveScene(EditorSceneManager.GetActiveScene(), "Assets/GpuCalibration/NativeRaster.unity");
    }
    public static void Run() { Scene(); EditorApplication.EnterPlaymode(); }
    public static void Build()
    {
        Scene(); PlayerSettings.SetScriptingBackend(BuildTargetGroup.Standalone, ScriptingImplementation.Mono2x);
        PlayerSettings.SetManagedStrippingLevel(BuildTargetGroup.Standalone, ManagedStrippingLevel.Disabled);
        string path = Environment.GetEnvironmentVariable("TSMP_NATIVE_BUILD");
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { "Assets/GpuCalibration/NativeRaster.unity" },
            locationPathName = path, target = BuildTarget.StandaloneWindows64, options = BuildOptions.Development });
        File.WriteAllText(Path.ChangeExtension(path, ".build-report.txt"), "Result=" + report.summary.result +
            "\nErrors=" + report.summary.totalErrors + "\nBackend=Mono\nStripping=Disabled\nDevelopment=true\n");
        EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
    }
    public static void Analyze()
    {
        try
        {
            string root = Path.GetDirectoryName(Environment.GetEnvironmentVariable("TSMP_GPU_RESULTS"));
            ProfilerDriver.enabled = false;
            UnityEngine.Profiling.Profiler.enabled = false;
            // Loading an offline capture otherwise retains only the user's
            // profiler-history tail (500 frames on the validation machine).
            var history = typeof(ProfilerDriver).GetMethod("SetMaxFrameHistoryLength", System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.NonPublic);
            if (history == null) throw new NotSupportedException("This analyzer requires Unity 2022.3 profiler history API.");
            history.Invoke(null, new object[] { 20000 });
            var scopes = File.ReadAllLines(Path.Combine(root, "native-gc-scopes.csv")).Skip(1).Select(s => s.Split(',')).ToArray();
            var bytes = new Dictionary<string, long>(); var calls = new Dictionary<string, int>();
            foreach (var scope in scopes) { bytes[scope[1]] = 0; calls[scope[1]] = 0; }
            var controls = new List<string>();
            foreach (var capture in scopes.GroupBy(s => s[0]))
            {
            long control = 0; int controlCalls = 0; ProfilerDriver.ClearAllFrames();
            if (!ProfilerDriver.LoadProfile(Path.Combine(root, capture.Key), false)) throw new InvalidOperationException("Could not load binary profiler capture.");
            Debug.Log("Native capture frames " + ProfilerDriver.firstFrameIndex + ".." + ProfilerDriver.lastFrameIndex);
            for (int frame = ProfilerDriver.firstFrameIndex; frame <= ProfilerDriver.lastFrameIndex; frame++)
            using (var data = ProfilerDriver.GetRawFrameDataView(frame, 0))
            {
                if (!data.valid) break;
                int allocation = data.GetMarkerId("GC.Alloc"); if (allocation == FrameDataView.invalidMarkerId) continue;
                var ids = new Dictionary<int, string>();
                foreach (var scope in capture) { int id = data.GetMarkerId(scope[1]); if (id != FrameDataView.invalidMarkerId) ids[id] = scope[1]; }
                int controlId = data.GetMarkerId("TSMP.NativeRaster.AllocationControl");
                for (int i = 0; i < data.sampleCount; i++)
                {
                    int marker = data.GetSampleMarkerId(i); string name;
                    bool isControl = marker == controlId && controlId != FrameDataView.invalidMarkerId;
                    if (!isControl && !ids.TryGetValue(marker, out name)) continue;
                    name = isControl ? null : ids[marker];
                    long allocated = 0; int end = i + data.GetSampleChildrenCountRecursive(i);
                    for (int child = i + 1; child <= end; child++)
                        if (data.GetSampleMarkerId(child) == allocation) allocated += data.GetSampleMetadataAsLong(child, 0);
                    if (isControl)
                    {
                        if (allocated < 8192) throw new InvalidOperationException("Missing positive control allocation metadata.");
                        control += allocated; controlCalls++;
                    }
                    else { bytes[name] += allocated; calls[name]++; }
                }
            }
            if (controlCalls != capture.Count() / 3) throw new InvalidOperationException("Profiler lost positive GC allocation controls: " + controlCalls);
            controls.Add(capture.Key + ",known byte[8192] controls=" + controlCalls + ",captured bytes=" + control);
            }
            var rows = new List<string> { "codec,width,height,valueBytes,scope,n,mainThreadGcBytesPerCall" };
            foreach (var scope in scopes)
            {
                int expected = int.Parse(scope[2]); string marker = scope[1];
                if (calls[marker] != expected) throw new InvalidOperationException("Incomplete profiler samples: " + marker + " " + calls[marker] + "/" + expected);
                rows.Add(string.Join(",", scope.Skip(3)) + "," + expected + "," + ((double)bytes[marker] / expected).ToString("F2", System.Globalization.CultureInfo.InvariantCulture));
            }
            File.WriteAllLines(Path.Combine(root, "native-gc.csv"), rows);
            File.WriteAllLines(Path.Combine(root, "native-gc-control.txt"), controls);
            File.WriteAllText(Path.Combine(root, "native-analysis.txt"), "PASS exact scoped call counts and positive GC control\n");
            EditorApplication.Exit(0);
        }
        catch (Exception error) { Debug.LogException(error); EditorApplication.Exit(1); }
    }
}
#endif
