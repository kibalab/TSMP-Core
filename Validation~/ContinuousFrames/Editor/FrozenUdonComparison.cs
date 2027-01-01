#if UNITY_EDITOR && UDONSHARP && !COMPILER_UDONSHARP
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using K13A.TSMP;
using UdonSharp;
using UdonSharp.Compiler;
using UnityEditor;
using UnityEditor.PackageManager;
using UnityEngine;
using VRC.Udon.Common.Interfaces;
using VRC.Udon.ProgramSources;

public static class FrozenUdonComparison
{
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern uint GetCurrentThreadId();
    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern IntPtr GetCurrentThread();
    [System.Runtime.InteropServices.DllImport("kernel32.dll",SetLastError=true)]
    static extern UIntPtr SetThreadAffinityMask(IntPtr thread,UIntPtr mask);
    const string Session = "TSMP.FrozenComparison";
    static readonly string[] Programs = {
        "Packages/com.kibalab.tsmp.core/Runtime/Encoder/TSMPEncoder.asset",
        "Packages/com.kibalab.tsmp.core/Runtime/Decoder/TSMPDecoder.asset",
        "Packages/com.kibalab.tsmp.core/Runtime/Network/TSMPNetworkHumanoidPoseSync.asset",
        "Packages/com.kibalab.tsmp.codec.luma4/Runtime/Scripts/TSMPCodecLuma4.asset",
        "Packages/com.kibalab.tsmp.codec.rgb16/Runtime/Scripts/TSMPCodecRGB16.asset",
        "Assets/ContinuousFrames/ContinuousFrameProbe.asset" };

    public static void Export()
    {
        try
        {
            const string probePath="Assets/ContinuousFrames/ContinuousFrameProbe.asset";
            if(AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(probePath)==null)
            {
                var probe=ScriptableObject.CreateInstance<UdonSharpProgramAsset>();
                probe.sourceCsScript=AssetDatabase.LoadAssetAtPath<MonoScript>("Assets/ContinuousFrames/ContinuousFrameProbe.cs");
                AssetDatabase.CreateAsset(probe,probePath);
            }
            bool failed = false;
            Application.LogCallback listener = (s, stack, type) => { if (type == LogType.Error || type == LogType.Exception) failed = true; };
            Application.logMessageReceived += listener;
            try { UdonSharpCompilerV1.CompileSync(new UdonSharpCompileOptions { IsEditorBuild = false }); }
            finally { Application.logMessageReceived -= listener; }
            if (failed) throw new InvalidOperationException("Frozen export compilation failed.");
            AssetDatabase.SaveAssets();
            string root = Environment.GetEnvironmentVariable("TSMP_FROZEN_EXPORT");
            Directory.CreateDirectory(root);
            var rows = new List<string> { "program,bytecodeBytes,bytecodeSha256,initialHeapSha256" };
            foreach (string path in Programs)
            {
                var asset = AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(path);
                var serialized = asset.SerializedProgramAsset;
                var program = serialized.RetrieveProgram();
                string name = Path.GetFileNameWithoutExtension(path);
                File.Copy(Physical(AssetDatabase.GetAssetPath(serialized)), Path.Combine(root, name + ".asset"), true);
                string heap = Heap(program);
                File.WriteAllText(Path.Combine(root, name + "-heap.csv"), heap);
                rows.Add(name + "," + program.ByteCode.Length + "," + Hash(program.ByteCode) + "," + Hash(System.Text.Encoding.UTF8.GetBytes(heap)));
            }
            File.WriteAllLines(Path.Combine(root, "manifest.csv"), rows);
            EditorApplication.Exit(0);
        }
        catch (Exception error) { Debug.LogException(error); EditorApplication.Exit(1); }
    }

    public static void Run()
    {
        int core;
        if(int.TryParse(Environment.GetEnvironmentVariable("TSMP_PIN_LOGICAL_CORE"),out core))
        {
            if(core<0||core>=63)throw new ArgumentOutOfRangeException("TSMP_PIN_LOGICAL_CORE");
            int id=(int)GetCurrentThreadId();
            if(SetThreadAffinityMask(GetCurrentThread(),new UIntPtr(1UL<<core)).ToUInt64()==0)
                throw new System.ComponentModel.Win32Exception(System.Runtime.InteropServices.Marshal.GetLastWin32Error());
            File.WriteAllText(Path.Combine(Environment.GetEnvironmentVariable("TSMP_CONTINUOUS_RESULTS"),"cpu-affinity.txt"),"Diagnostic fixed main thread; logical processor="+core+"; OS thread="+id+"; workers unchanged. Compare only with the same placement.\n");
        }
        ContinuousFrameValidation.CreateScene();
        SessionState.SetBool(Session, true);
        Attach();
        EditorApplication.EnterPlaymode();
    }
    public static void AuditSnapshots()
    {
        try
        {
            string root=Environment.GetEnvironmentVariable("TSMP_FROZEN_EXPORT");Directory.CreateDirectory(root);
            var rows=new List<string>{"variant,program,bytecodeSha256,canonicalInitialHeapSha256"};
            foreach(string variant in new[]{"A","B"})
            foreach(string source in Programs)
            {
                string name=Path.GetFileNameWithoutExtension(source);
                var asset=AssetDatabase.LoadAssetAtPath<SerializedUdonProgramAsset>("Assets/TSMPFrozen/"+variant+"/"+name+".asset");
                var program=asset.RetrieveProgram();string heap=Heap(program);
                File.WriteAllText(Path.Combine(root,variant+"-"+name+"-heap.csv"),heap);
                rows.Add(variant+","+name+","+Hash(program.ByteCode)+","+Hash(System.Text.Encoding.UTF8.GetBytes(heap)));
            }
            File.WriteAllLines(Path.Combine(root,"canonical-manifest.csv"),rows);EditorApplication.Exit(0);
        }
        catch(Exception error){Debug.LogException(error);EditorApplication.Exit(1);}
    }

    [InitializeOnLoadMethod]
    static void Attach()
    {
        if (!SessionState.GetBool(Session, false)) return;
        ContinuousFrameValidation.CaseFactory = Cases;
        if(Environment.GetEnvironmentVariable("TSMP_FROZEN_LIFECYCLE")=="1")ContinuousFrameValidation.CaseDisposed=RecordLifecycle;
        ContinuousFrameUdonValidation.FrozenProgramProvider = Load;
        var loopback = typeof(ContinuousFrameUdonValidation).GetNestedType("Loopback", System.Reflection.BindingFlags.NonPublic);
        ContinuousFrameValidation.UdonFactory = (runner, test) =>
            (ContinuousFrameValidation.ILoopback)Activator.CreateInstance(loopback, runner, test);
        EditorApplication.playModeStateChanged -= Entered;
        EditorApplication.playModeStateChanged += Entered;
    }
    static void Entered(PlayModeStateChange state)
    {
        if (state != PlayModeStateChange.EnteredPlayMode) return;
        Attach(); SessionState.SetBool(Session, false);
    }

    static IEnumerable<ContinuousFrameValidation.Case> Cases()
    {
        int blocks, seconds, warmup;
        if (!int.TryParse(Environment.GetEnvironmentVariable("TSMP_FROZEN_BLOCKS"), out blocks)) blocks = 12;
        if (!int.TryParse(Environment.GetEnvironmentVariable("TSMP_FROZEN_SECONDS"), out seconds)) seconds = 60;
        if (!int.TryParse(Environment.GetEnvironmentVariable("TSMP_FROZEN_WARMUP"), out warmup)) warmup = 10;
        int codec; if (!int.TryParse(Environment.GetEnvironmentVariable("TSMP_FROZEN_CODEC"), out codec)) codec = 0;
        int bits; if (!int.TryParse(Environment.GetEnvironmentVariable("TSMP_FROZEN_BITS"), out bits)) bits = 4;
        string forced=Environment.GetEnvironmentVariable("TSMP_FROZEN_FORCE");
        string workload=Environment.GetEnvironmentVariable("TSMP_FROZEN_WORKLOAD")??"cues";
        for (int i = 0; i < blocks; i++)
        {
            bool a = i % 4 == 0 || i % 4 == 3;
            string label = (a ? "A" : "B") + (i + 1);
            if(forced=="A"||forced=="B")label=forced+"soak"+(i+1);
            var test=new ContinuousFrameValidation.Case { Name = "show-"+workload+"-frozen-" + label, ProgramVariant = forced=="A"||forced=="B"?forced:(a ? "A" : "B"),
                Codec = codec, SendHz = 30, Width = 1280, Height = 720, Bytes = 8, ShowScalars = 32,
                ShowRpcRepeatFrames = 2, Seconds = seconds, WarmupSeconds = warmup, EncoderRBits = bits, EncoderGBits = bits };
            if (workload == "cues-repeat3")
                test.ShowRpcRepeatFrames = 3;
            if(workload=="duet"){test.ShowPerformers=2;test.ShowScalars=1;test.ShowCueInterval=15;test.ShowRpcRepeatFrames=4;}
            if(workload=="large"){test.Bytes=4096;test.ShowScalars=0;test.ShowCueInterval=0;}
            yield return test;
        }
    }

    static IUdonProgram Load(string path, string variant)
    {
        if (Environment.GetEnvironmentVariable("TSMP_FROZEN_AA") == "1") variant = "A";
        string name = Path.GetFileNameWithoutExtension(path);
        var asset = AssetDatabase.LoadAssetAtPath<SerializedUdonProgramAsset>("Assets/TSMPFrozen/" + variant + "/" + name + ".asset");
        if (asset == null) throw new FileNotFoundException("Frozen Udon program missing", name);
        return asset.RetrieveProgram();
    }

    static string Physical(string asset)
    {
            var package = UnityEditor.PackageManager.PackageInfo.FindForAssetPath(asset);
        return package == null ? Path.GetFullPath(asset) : Path.Combine(package.resolvedPath, asset.Substring(package.assetPath.Length).TrimStart('/'));
    }
    static void RecordLifecycle(string name)
    {
        var textures=Resources.FindObjectsOfTypeAll<Texture>();
        var render=textures.OfType<RenderTexture>().ToArray();
        string root=Environment.GetEnvironmentVariable("TSMP_CONTINUOUS_RESULTS");string path=Path.Combine(root,"lifecycle.csv");
        if(!File.Exists(path))File.WriteAllText(path,"case,textures,renderTextures,createdRenderTextures,textureBytes,materials\n");
        File.AppendAllText(path,string.Join(",",name,textures.Length,render.Length,render.Count(t=>t.IsCreated()),
            textures.Sum(t=>UnityEngine.Profiling.Profiler.GetRuntimeMemorySizeLong(t)),Resources.FindObjectsOfTypeAll<Material>().Length)+"\n");
        File.WriteAllLines(Path.Combine(root,name+"-texture-inventory.csv"),new[]{"type,name,width,height,bytes"}.Concat(textures.Select(t=>t.GetType().Name+",\""+t.name.Replace("\"","\"\"")+"\","+t.width+","+t.height+","+UnityEngine.Profiling.Profiler.GetRuntimeMemorySizeLong(t))));
    }
    static string Hash(byte[] bytes) { using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", ""); }
    static string Csv(string value) => "\"" + value.Replace("\"", "\"\"") + "\"";
    static string Heap(IUdonProgram code)
    {
        var rows = new List<string> { "symbol,type,value" };
        foreach (string name in code.SymbolTable.GetSymbols().OrderBy(s => s))
        {
            uint address = code.SymbolTable.GetAddressFromSymbol(name);
            object value = code.Heap.GetHeapVariable(address);
            rows.Add(Csv(name) + "," + Csv(code.Heap.GetHeapVariableType(address)?.FullName ?? "null") + "," + Csv(Value(value)));
        }
        return string.Join("\n", rows);
    }
    public static string Value(object value)
    {
        if (value == null) return "null";
        if (value is float) return ((float)value).ToString("R", CultureInfo.InvariantCulture)+":"+BitConverter.ToString(BitConverter.GetBytes((float)value));
        if (value is double) return ((double)value).ToString("R", CultureInfo.InvariantCulture)+":"+BitConverter.ToString(BitConverter.GetBytes((double)value));
        if (value is Vector2) { var v=(Vector2)value;return "Vector2("+Value(v.x)+","+Value(v.y)+")"; }
        if (value is Vector3) { var v=(Vector3)value;return "Vector3("+Value(v.x)+","+Value(v.y)+","+Value(v.z)+")"; }
        if (value is Vector4) { var v=(Vector4)value;return "Vector4("+Value(v.x)+","+Value(v.y)+","+Value(v.z)+","+Value(v.w)+")"; }
        if (value is Quaternion) { var v=(Quaternion)value;return "Quaternion("+Value(v.x)+","+Value(v.y)+","+Value(v.z)+","+Value(v.w)+")"; }
        if (value is Color) { var v=(Color)value;return "Color("+Value(v.r)+","+Value(v.g)+","+Value(v.b)+","+Value(v.a)+")"; }
        if (value is UnityEngine.Object)
        {
            var obj = (UnityEngine.Object)value;
            if (obj == null) return "null";
            string path = AssetDatabase.GetAssetPath(obj);
            return obj.GetType().FullName + ":" + (string.IsNullOrEmpty(path) ? obj.name : AssetDatabase.AssetPathToGUID(path));
        }
        if (value is Array)
        {
            var array = (Array)value; var parts = new string[array.Length];
            for (int i = 0; i < parts.Length; i++) parts[i] = Value(array.GetValue(i));
            return array.GetType().FullName + "[" + string.Join(";", parts) + "]";
        }
        if (value is Type) return ((Type)value).FullName;
        return Convert.ToString(value, CultureInfo.InvariantCulture);
    }
}
#endif
