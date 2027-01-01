#if !COMPILER_UDONSHARP
using System;
using UnityEngine;

namespace K13A.TSMP
{
    public abstract class TSMPPoseCompression : TSMPCompressionProfile
    {
        public virtual PoseLayout GetReceiveLayout(Udon.HumanoidRootSyncSpace space) => null;
#if UNITY_EDITOR
        public virtual void ConfigurePalette(CustomRenderTexture palette, Udon.HumanoidRootSyncSpace space,
            System.Collections.Generic.List<UnityEngine.Object> assets) =>
            throw new NotSupportedException("This compression profile has no GPU decoder.");
#endif
        public abstract bool TryCreateContext(PoseLayout layout, out PoseCompressionContext context, out string error);
    }

    public sealed class PoseLayout
    {
        private readonly HumanBodyBones[] _bones;
        public int Count => _bones.Length;
        public HumanBodyBones this[int index] => _bones[index];
        public Udon.HumanoidRootSyncSpace RootSpace { get; }

        public PoseLayout(HumanBodyBones[] bones, Udon.HumanoidRootSyncSpace rootSpace)
        {
            if (bones == null || bones.Length == 0)
                throw new ArgumentException("A pose needs at least one non-Hips bone.", nameof(bones));
            ulong used = 0;
            foreach (var bone in bones)
            {
                int id = (int)bone;
                if (id <= (int)HumanBodyBones.Hips || id >= (int)HumanBodyBones.LastBone || (used & (1UL << id)) != 0)
                    throw new ArgumentException($"Invalid or duplicate pose bone: {bone}", nameof(bones));
                used |= 1UL << id;
            }
            _bones = (HumanBodyBones[])bones.Clone();
            RootSpace = rootSpace;
        }
    }

    public sealed class PoseData
    {
        public Vector3 RootPosition;
        public Quaternion RootRotation;
        public readonly Quaternion[] LocalRotations;

        public PoseData(PoseLayout layout)
        {
            LocalRotations = new Quaternion[layout.Count];
        }
    }

    public abstract class PoseCompressionContext : IDisposable
    {
        public abstract int MaxPacketSize { get; }
        public abstract bool TryCompress(PoseData source, byte[] destination, int offset, int capacity, out int written);
        public abstract bool TryDecompress(byte[] source, int offset, int length, PoseData destination);
        public virtual void Dispose() { }
    }
}
#endif
