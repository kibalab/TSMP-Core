#if UNITY_EDITOR && UDONSHARP && !COMPILER_UDONSHARP
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using K13A.TSMP;
using UnityEditor;
using UnityEngine;
using VRC.Udon;
using VRC.Udon.Common.Interfaces;
using VRC.Udon.Editor;
using VRC.Udon.ProgramSources;
using Object = UnityEngine.Object;

// Load frozen serialized program assets directly: never compile or call UpdateProgram here.
public static class PackagedRgb16Validation
{
    const BindingFlags Private = BindingFlags.Instance | BindingFlags.NonPublic;
    public static void TimeSenderEvents()
    {
        try
        {
            string root=Environment.GetEnvironmentVariable("TSMP_CONTINUOUS_RESULTS");Directory.CreateDirectory(root);
            var rows=new List<string>{"bits,phase,block,artifact,sample,elapsedMs"};
            using(var before=new Program("Assets/Rgb16Before.asset"))
            using(var after=new Program("Assets/Rgb16After.asset"))
            foreach(int bits in new[]{4,7})
            {
                var pixelsA=Pixels(160*90);var pixelsB=Pixels(pixelsA.Length);
                var payload=new byte[743];new System.Random(17).NextBytes(payload);
                foreach(var program in new[]{before,after})
                {
                    program.Set("rBits",bits);program.Set("gBits",bits);program.Set("bBits",4);
                    program.Set("encoderRequestWidth",1280);program.Set("encoderRequestHeight",720);
                    program.Query();program.Write(program==before?pixelsA:pixelsB,true,payload);
                }
                for(int block=0;block<12;block++)
                {
                    bool a=block%4==0||block%4==3;var program=a?before:after;
                    foreach(string phase in new[]{"OnTSMPEncoderQuery","OnTSMPEncoderWritePayload"})
                    {
                        for(int i=0;i<16;i++)program.Measure(phase);
                        for(int i=0;i<128;i++)
                            rows.Add(bits+","+phase+","+block+","+(a?"baseline":"candidate")+","+i+","+program.Measure(phase).ToString("R",System.Globalization.CultureInfo.InvariantCulture));
                    }
                    Check(program.Get<bool>("encoderWriteResult"),"Timed write failed");
                }
                Check(Same(pixelsA,pixelsB),"Timed VM full RGBA mismatch");
            }
            File.WriteAllLines(Path.Combine(root,"sender-event-trace.csv"),rows);
            File.WriteAllText(Path.Combine(root,"status.txt"),"PASS same-process frozen SDK VM Interpret only; heap assignment and entry lookup excluded; 12 ABBA blocks, 16 warmup +128 samples; actual client not measured\n");
            EditorApplication.Exit(0);
        }
        catch(Exception error){Debug.LogException(error);EditorApplication.Exit(1);}
    }
    public static void Run()
    {
        try
        {
            string root = Environment.GetEnvironmentVariable("TSMP_CONTINUOUS_RESULTS");
            Directory.CreateDirectory(root);
            using (var before = new Program("Assets/Rgb16Before.asset"))
            using (var after = new Program("Assets/Rgb16After.asset"))
            {
                var rows = new List<string> { "artifact,rBits,gBits,capacity,writeResult,unchanged" };
                foreach (var bits in new[] { new Vector2Int(8, 4), new Vector2Int(4, 8), new Vector2Int(8, 8) })
                foreach (var program in new[] { before, after })
                {
                    program.Set("rBits", bits.x); program.Set("gBits", bits.y); program.Set("bBits", 4);
                    program.Query();
                    var pixels = Pixels(80 * 45);
                    program.Write(pixels, true, new byte[] { 1, 2, 3 });
                    bool unchanged = Same(pixels, Pixels(pixels.Length));
                    bool result = program.Get<bool>("encoderWriteResult");
                    int capacity = program.Get<int[]>("encoderQueryValues")[EncoderCodecRuntime.QueryPayloadCapacityBytes];
                    bool candidate = program == after;
                    Check(candidate ? capacity == 0 && !result && unchanged : capacity > 0 && result && !unchanged, "Packaged sender guard mismatch");
                    rows.Add((candidate ? "candidate" : "baseline") + "," + bits.x + "," + bits.y + "," + capacity + "," + result + "," + unchanged);
                }
                int pairs = 0;
                foreach (var bits in new[] { new[] { 1, 1, 1 }, new[] { 4, 4, 4 }, new[] { 5, 6, 4 }, new[] { 7, 7, 4 } })
                foreach (bool blocks in new[] { true, false })
                {
                    foreach (var program in new[] { before, after })
                    {
                        program.Set("rBits", bits[0]); program.Set("gBits", bits[1]); program.Set("bBits", bits[2]); program.Query();
                    }
                    int cap = before.Get<int[]>("encoderQueryValues")[EncoderCodecRuntime.QueryPayloadCapacityBytes];
                    Check(cap == after.Get<int[]>("encoderQueryValues")[EncoderCodecRuntime.QueryPayloadCapacityBytes], "Normal capacity changed");
                    var a = Pixels(blocks ? 80 * 45 : 640 * 360); var b = Pixels(a.Length);
                    foreach (int length in new[] { cap, 251, 1, 0, cap, 3 })
                    {
                        var payload = new byte[length]; new System.Random(length + 17).NextBytes(payload);
                        before.Write(a, blocks, payload); after.Write(b, blocks, payload);
                        Check(before.Get<bool>("encoderWriteResult") && after.Get<bool>("encoderWriteResult") && Same(a, b), "Normal VM full RGBA changed"); pairs++;
                    }
                }
                File.WriteAllLines(Path.Combine(root, "packaged-guard.csv"), rows);
                File.WriteAllText(Path.Combine(root, "packaged-programs.txt"), "Baseline bytecode SHA256=" + before.Hash + "\nCandidate bytecode SHA256=" + after.Hash +
                    "\nPASS 3 unsupported profiles rejected before mutation; " + pairs + " normal actual-VM full RGBA pairs, compact and full pixel arrays, long-short-empty-retry sequence\nNo compiler or source program asset update invoked.\n");
            }
            EditorApplication.Exit(0);
        }
        catch (Exception error) { Debug.LogException(error); EditorApplication.Exit(1); }
    }
    static void Check(bool ok, string message) { if (!ok) throw new InvalidOperationException(message); }
    static Color32[] Pixels(int length) { var pixels = new Color32[length]; for (int i = 0; i < length; i++) pixels[i] = new Color32(11, 12, 13, 255); return pixels; }
    static bool Same(Color32[] a, Color32[] b)
    {
        for (int i = 0; i < a.Length; i++) if (a[i].r != b[i].r || a[i].g != b[i].g || a[i].b != b[i].b || a[i].a != b[i].a) return false;
        return true;
    }
    sealed class Program : IDisposable
    {
        readonly IUdonProgram code;
        readonly IUdonVM vm;
        readonly UdonBehaviour backing;
        public readonly string Hash;
        public Program(string path)
        {
            code = AssetDatabase.LoadAssetAtPath<SerializedUdonProgramAsset>(path).RetrieveProgram();
            using (var sha = SHA256.Create()) Hash = BitConverter.ToString(sha.ComputeHash(code.ByteCode)).Replace("-", "");
            vm = UdonEditorManager.Instance.ConstructUdonVM(); vm.LoadProgram(code);
            backing = new GameObject("Frozen program VM").AddComponent<UdonBehaviour>();
            Check((bool)typeof(UdonBehaviour).GetMethod("ResolveUdonHeapReferences", Private).Invoke(backing, new object[] { code.SymbolTable, code.Heap }), "Cannot resolve program heap");
            typeof(UdonBehaviour).GetField("_program", Private).SetValue(backing, code);
            typeof(UdonBehaviour).GetField("_udonVM", Private).SetValue(backing, vm);
            Set("encoderRequestWidth", 640); Set("encoderRequestHeight", 360); Set("encoderRequestBlockSize", 8);
        }
        public void Set<T>(string name, T value) => code.Heap.SetHeapVariable(code.SymbolTable.GetAddressFromSymbol(name), value, typeof(T));
        public T Get<T>(string name) => (T)code.Heap.GetHeapVariable(code.SymbolTable.GetAddressFromSymbol(name));
        void Call(string name) { vm.SetProgramCounter(code.EntryPoints.GetAddressFromSymbol(name)); Check(vm.Interpret() == 0, "VM event failed: " + name); }
        public void Query() => Call("OnTSMPEncoderQuery");
        public double Measure(string name)
        {
            vm.SetProgramCounter(code.EntryPoints.GetAddressFromSymbol(name));
            long start=System.Diagnostics.Stopwatch.GetTimestamp();
            uint result=vm.Interpret();
            long ticks=System.Diagnostics.Stopwatch.GetTimestamp()-start;
            Check(result==0,"Timed VM failed");
            return ticks*1000.0/System.Diagnostics.Stopwatch.Frequency;
        }
        public void Write(Color32[] pixels, bool blocks, byte[] payload)
        {
            Set("encoderPixels", pixels); Set("encoderPixelsAreBlocks", blocks); Set("encoderPayloadBytes", payload); Set("encoderPayloadByteCount", payload.Length);
            Call("OnTSMPEncoderWritePayload");
        }
        public void Dispose() => Object.DestroyImmediate(backing.gameObject);
    }
}
#endif
