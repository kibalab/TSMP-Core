using System;
using System.Linq;
using System.Reflection;
using K13A.TSMP;
using K13A.TSMP.Editor;
using K13A.TSMP.Experimental;
using K13A.TSMP.Udon;
using UdonSharp;
using UdonSharp.Compiler;
using UdonSharpEditor;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using VRC.SDK3.Components;
using VRC.Udon;
using VRC.Udon.Common.Interfaces;
using VRC.Udon.Editor;

public static class MotionLabValidation
{
    public static void Run()
    {
        var anchor = EnsureProgram(nameof(TSMPLocalBoneAnchor));
        var cue = EnsureProgram(nameof(TSMPNetworkLightCue));
        bool failed = false;
        Application.LogCallback listener = (s, stack, type) => failed |= type == LogType.Error || type == LogType.Exception || type == LogType.Assert;
        Application.logMessageReceived += listener;
        try { UdonSharpCompilerV1.CompileSync(new UdonSharpCompileOptions { IsEditorBuild = false }); }
        finally { Application.logMessageReceived -= listener; }
        Check(!failed, "UdonSharp client compilation");
        var syncProgram = AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(
            "Packages/com.kibalab.tsmp.core/Runtime/Network/TSMPNetworkTransformSync.asset");
        CheckExterns(syncProgram, "GetLinearVelocity", "GetAngularVelocity");
        CheckExterns(anchor, "AttachTransformToBone", "DetachTransform");
        CheckExterns(cue, "TweenIntensity", "__Kill__");

        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var go = new GameObject("Animated prop");
        var sync = go.AddUdonSharpComponent<TSMPNetworkTransformSync>();
        sync.target = go.transform;
        sync.TSMPBeforeEncode();
        byte[] baseline = (byte[])sync.packedBytes.Clone();
        Check((baseline[1] & 0xc0) == 0, "default sender has no velocity");
        var tracker = go.AddComponent<VRCVelocityTracker>();
        sync.velocityTracker = tracker;
        sync.TSMPBeforeEncode();
        var tracked = (byte[])sync.packedBytes.Clone();
        Check(tracked.Length == baseline.Length + 24 && (tracked[1] & 0xc0) == 0xc0 &&
              tracked[0] == baseline[0] && tracked.Skip(2).Take(baseline.Length - 2).SequenceEqual(baseline.Skip(2)),
              "tracker uses existing v2 velocity fields; pose bytes unchanged");
        tracker.enabled = false;
        sync.TSMPBeforeEncode();
        Check(baseline.SequenceEqual(sync.packedBytes), "disabled tracker restores original packet");
        tracker.enabled = true;
        sync.syncRigidbody = false;
        sync.TSMPBeforeEncode();
        Check(baseline.SequenceEqual(sync.packedBytes), "syncRigidbody off takes precedence");
        var receiver = new GameObject("Receiver").AddUdonSharpComponent<TSMPNetworkTransformSync>();
        receiver.target = receiver.transform;
        receiver.targetRigidbody = receiver.gameObject.AddComponent<Rigidbody>();
        receiver.packedBytes = tracked;
        Vector3 v = new Vector3(2, 1, -3), w = new Vector3(0.25f, -1, 2);
        Binary.WriteVector3Float32LE(tracked, tracked.Length - 24, v);
        Binary.WriteVector3Float32LE(tracked, tracked.Length - 12, w);
        receiver.OnTSMPVariableReceived();
        Check(receiver.targetRigidbody.linearVelocity == v && receiver.targetRigidbody.angularVelocity == w, "existing rigidbody receiver consumes both vectors");
        var lightCue = go.AddUdonSharpComponent<TSMPNetworkLightCue>();
        lightCue.targetLight = go.AddComponent<Light>();
        lightCue.intensity = 3f;
        lightCue.receiveInterpolation = ReceiveInterpolationMode.Continuous;
        lightCue.OnTSMPVariableReceived();
        Check(lightCue.targetLight.intensity == 3f, "first light cue snaps");
        lightCue.continuousInterpolationRate = 1f;
        lightCue.intensity = 5f;
        lightCue.OnTSMPVariableReceived();
        var handleField = typeof(TSMPNetworkLightCue).GetField("_fade", BindingFlags.NonPublic | BindingFlags.Instance);
        var first = (VRCTweenHandle)handleField.GetValue(lightCue);
        Check(first.IsActive, "native light fade scheduled");
        first.Goto(0.5f, false);
        Check(Mathf.Abs(lightCue.targetLight.intensity - 4f) < 0.01f, "halfway through one-second native fade");
        lightCue.OnTSMPVariableReceived();
        Check(first.IsActive, "unchanged refresh does not restart the fade");
        lightCue.intensity = 7f;
        lightCue.OnTSMPVariableReceived();
        Check(!first.IsActive, "superseded native fade cancelled");
        var second = (VRCTweenHandle)handleField.GetValue(lightCue);
        lightCue.ResetReceiveState();
        Check(!second.IsActive, "stream reset cancels the replacement fade");
        lightCue.intensity = 3f;
        lightCue.OnTSMPVariableReceived();
        lightCue.intensity = float.NaN;
        lightCue.OnTSMPVariableReceived();
        Check(lightCue.targetLight.intensity == 3f, "invalid cue ignored");
        lightCue.receiveInterpolation = ReceiveInterpolationMode.None;
        lightCue.intensity = 2f;
        lightCue.OnTSMPVariableReceived();
        Check(lightCue.targetLight.intensity == 3f, "muted cue ignored");
        CreateCueScene();
        Debug.Log("[MotionLab] PASS " + Application.unityVersion);
    }

    private static void CreateCueScene()
    {
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var controller = AssetDatabase.LoadAssetAtPath<GameObject>("Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab");
        var instance = (GameObject)PrefabUtility.InstantiatePrefab(controller);
        var setup = instance.GetComponentInChildren<TSMPSetup>(true);
        var spot = new GameObject("Stage light");
        var light = spot.AddComponent<Light>();
        light.type = LightType.Point;
        light.transform.position = Vector3.up * 2;
        light.color = new Color(0.35f, 0.65f, 1f);
        var cue = spot.AddUdonSharpComponent<TSMPNetworkLightCue>();
        cue.networkId = 101;
        cue.targetLight = light;
        cue.intensity = 1f;
        cue.receiveInterpolation = ReceiveInterpolationMode.Continuous;
        cue.continuousInterpolationRate = 1f;
        UdonSharpEditorUtility.CopyProxyToUdon(cue);
        GameObject.CreatePrimitive(PrimitiveType.Plane).name = "Stage floor";
        setup.preferEncoderOutputAsDecoderSource = true;
        setup.driveEncoderInEditor = false;
        setup.ApplyNow();
        TransSyncBindingBuilder.RebuildSceneBindings();
        var encoder = (TSMPEncoder)setup.encoder;
        var decoder = (TSMPDecoder)setup.decoder;
        Check(encoder.bindingFieldNames.Contains(nameof(cue.intensity)) &&
              decoder.bindingFieldNames.Contains(nameof(cue.intensity)) &&
              decoder.sourceTexture == encoder.output && encoder.output != null, "light cue bound to loopback Controller");
        encoder.transSyncRefreshInterval = 30f;
        encoder.clearAfterEncode = false;
        encoder.ResetFrameIndex();
        encoder.EncodeNow();
        Check(encoder.variableMessageCount == 1 && encoder.payloadBytes > 0,
            $"initial brightness encoded (messages={encoder.variableMessageCount}, bytes={encoder.payloadBytes}, error={encoder.lastError})");
        int bytes = encoder.payloadBytes;
        encoder.ClearFrame();
        encoder.EncodeNow();
        Check(encoder.payloadBytes == 0 && encoder.frameIndex == 1 && string.IsNullOrEmpty(encoder.lastError),
            "unchanged brightness omitted");
        cue.intensity = 5f;
        UdonSharpEditorUtility.CopyProxyToUdon(cue);
        encoder.EncodeNow();
        Check(encoder.variableMessageCount == 1 && encoder.payloadBytes == bytes && encoder.frameIndex == 2, "new brightness encoded");
        Debug.Log("[MotionLab] Light cue payload bytes: " + bytes + ", 0, " + encoder.payloadBytes);
    }

    private static UdonSharpProgramAsset EnsureProgram(string name)
    {
        string path = "Assets/MotionLab/Runtime/" + name;
        var asset = AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(path + ".asset");
        if (asset != null) return asset;
        asset = ScriptableObject.CreateInstance<UdonSharpProgramAsset>();
        asset.sourceCsScript = AssetDatabase.LoadAssetAtPath<MonoScript>(path + ".cs");
        asset.ScriptVersion = UdonSharpProgramVersion.CurrentVersion;
        AssetDatabase.CreateAsset(asset, path + ".asset");
        return asset;
    }

    private static void CheckExterns(UdonSharpProgramAsset asset, params string[] names)
    {
        var program = asset.GetRealProgram();
        Check(program != null && program.ByteCode.Length > 0, asset.name + " emitted bytecode");
        var instructions = UdonEditorManager.Instance.DisassembleProgram(program);
        foreach (string name in names)
            Check(instructions.Any(s => s.Contains(name)), asset.name + " emitted " + name);
    }

    private static IUdonVM LoadClient(IUdonProgram code, GameObject target)
    {
        var backing = target.AddComponent<UdonBehaviour>();
        var resolve = typeof(UdonBehaviour).GetMethod("ResolveUdonHeapReferences", BindingFlags.Instance | BindingFlags.NonPublic);
        Check((bool)resolve.Invoke(backing, new object[] { code.SymbolTable, code.Heap }), "VM resolved actual scene references");
        var vm = UdonEditorManager.Instance.ConstructUdonVM();
        vm.LoadProgram(code);
        return vm;
    }

    public static void StartFadeVm(IUdonProgram code, Light light)
    {
        var vm = LoadClient(code, light.gameObject);
        code.Heap.SetHeapVariable(code.SymbolTable.GetAddressFromSymbol("targetLight"), light, typeof(Light));
        code.Heap.SetHeapVariable(code.SymbolTable.GetAddressFromSymbol("receiveInterpolation"), (int)ReceiveInterpolationMode.Continuous, typeof(int));
        code.Heap.SetHeapVariable(code.SymbolTable.GetAddressFromSymbol("continuousInterpolationRate"), 2f, typeof(float));
        uint goal = code.SymbolTable.GetAddressFromSymbol("intensity");
        uint entry = code.EntryPoints.GetAddressFromSymbol("OnTSMPVariableReceived");
        code.Heap.SetHeapVariable(goal, 3f, typeof(float));
        vm.SetProgramCounter(entry);
        Check(vm.Interpret() == 0 && light.intensity == 3f, "client VM initial light state");
        code.Heap.SetHeapVariable(goal, 5f, typeof(float));
        vm.SetProgramCounter(entry);
        Check(vm.Interpret() == 0 && light.intensity == 3f, "client VM schedules a native fade instead of snapping");
    }

    public static void CheckSenderVm(IUdonProgram code, VRCVelocityTracker tracker)
    {
        var vm = LoadClient(code, tracker.gameObject);
        code.Heap.SetHeapVariable(code.SymbolTable.GetAddressFromSymbol("target"), tracker.transform, typeof(Transform));
        code.Heap.SetHeapVariable(code.SymbolTable.GetAddressFromSymbol("velocityTracker"), tracker, typeof(VRCVelocityTracker));
        uint entry = code.EntryPoints.GetAddressFromSymbol("TSMPBeforeEncode");
        uint payload = code.SymbolTable.GetAddressFromSymbol("packedBytes");
        vm.SetProgramCounter(entry);
        Check(vm.Interpret() == 0, "client VM sampled moving tracker");
        var data = (byte[])code.Heap.GetHeapVariable(payload);
        var linear = Binary.ReadVector3Float32LE(data, data.Length - 24);
        var angular = Binary.ReadVector3Float32LE(data, data.Length - 12);
        Check((data[1] & 0xc0) == 0xc0 && linear.sqrMagnitude > 0.001f && angular.sqrMagnitude > 0.001f &&
              linear == tracker.GetLinearVelocity() && angular == tracker.GetAngularVelocity(),
              "nonzero SDK linear and angular samples round-trip in VM packet");
        tracker.enabled = false;
        vm.SetProgramCounter(entry);
        Check(vm.Interpret() == 0, "client VM fallback");
        var without = (byte[])code.Heap.GetHeapVariable(payload);
        Check(without.Length + 24 == data.Length && (without[1] & 0xc0) == 0 &&
              without.Skip(2).SequenceEqual(data.Skip(2).Take(without.Length - 2)), "fallback preserves all pose bytes");
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
        Debug.Log("[MotionLab] OK " + message);
    }
}
