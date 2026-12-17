using System;
using K13A.TSMP.Udon;
using UnityEngine;

public static class TransformBaseline
{
    public static void Run()
    {
        Verify(new GameObject("Transform sender").AddComponent<TSMPNetworkTransformSync>());
    }

    public static void Verify(TSMPNetworkTransformSync sync)
    {
        if (typeof(TSMPNetworkTransformSync).GetField("velocityTracker") != null)
            throw new InvalidOperationException("Beta SDK field leaked into the legacy assembly");
        var source = sync.gameObject;
        sync.target = source.transform;
        sync.TSMPBeforeEncode();
        var baseline = (byte[])sync.packedBytes.Clone();
        if (baseline[0] != 2 || (baseline[1] & 0xc0) != 0)
            throw new InvalidOperationException("Unexpected default velocity flags");
        sync.targetRigidbody = source.AddComponent<Rigidbody>();
        sync.TSMPBeforeEncode();
        if (sync.packedBytes.Length != baseline.Length + 24 || (sync.packedBytes[1] & 0xc0) != 0xc0)
            throw new InvalidOperationException("Legacy Rigidbody payload changed");
        Debug.Log("[MotionLab] PASS legacy Transform sender " + Application.unityVersion);
    }
}
