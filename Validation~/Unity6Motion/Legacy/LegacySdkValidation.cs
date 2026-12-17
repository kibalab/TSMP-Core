using System;
using K13A.TSMP.Udon;
using UdonSharp.Compiler;
using UdonSharpEditor;
using UnityEngine;

public static class LegacySdkValidation
{
    public static void Run()
    {
        bool failed = false;
        Application.LogCallback listener = (s, stack, type) => failed |= type == LogType.Error || type == LogType.Exception || type == LogType.Assert;
        Application.logMessageReceived += listener;
        try { UdonSharpCompilerV1.CompileSync(new UdonSharpCompileOptions { IsEditorBuild = false }); }
        finally { Application.logMessageReceived -= listener; }
        if (failed) throw new InvalidOperationException("Legacy SDK client compilation failed");
        Debug.Log("[MotionLab] OK legacy SDK client compilation");
        TransformBaseline.Verify(new GameObject("Transform sender").AddUdonSharpComponent<TSMPNetworkTransformSync>());
    }
}
