#if !UDONSHARP && !COMPILER_UDONSHARP
using System;
using K13A.TSMP.Udon;
using UnityEngine;

namespace K13A.TSMP
{
    internal sealed class PoseStream : IDisposable
    {
        private readonly TSMPPoseCompression _profile;
        private readonly int _revision;
        private readonly HumanoidRootSyncSpace _space;
        private readonly PoseCompressionContext _context;
        private readonly Transform[] _joints;
        private readonly string _configurationError;
        public readonly PoseLayout Layout;
        public readonly PoseData Data;
        public readonly byte[] Packet;
        public string Error { get; private set; }

        public PoseStream(TSMPPoseCompression profile, HumanoidRootSyncSpace space,
            int[] ids, Transform[] targets, int count, bool receiving)
        {
            _profile = profile;
            _revision = profile.Revision;
            _space = space;
            if (receiving) Layout = profile.GetReceiveLayout(space);
            if (Layout == null)
            {
                int n = 0;
                for (int i = 0; i < count; i++)
                    if (ids[i] != (int)HumanBodyBones.Hips) n++;
                if (n == 0)
                {
                    _configurationError = "Select at least one joint besides Hips.";
                    return;
                }
                var bones = new HumanBodyBones[n];
                _joints = new Transform[n];
                int index = 0;
                for (int i = 0; i < count; i++)
                {
                    if (ids[i] == (int)HumanBodyBones.Hips) continue;
                    bones[index] = (HumanBodyBones)ids[i];
                    _joints[index++] = targets[i];
                }
                Layout = new PoseLayout(bones, space);
            }
            if (!profile.TryCreateContext(Layout, out _context, out _configurationError)) return;
            if (_context == null || profile.FormatId == 0 || _context.MaxPacketSize <= 0 ||
                _context.MaxPacketSize > ushort.MaxValue - CompressionPacket.HeaderBytes)
            {
                _configurationError = "Invalid compression context or maximum packet size.";
                return;
            }
            Data = new PoseData(Layout);
            if (!receiving) Packet = new byte[CompressionPacket.HeaderBytes + _context.MaxPacketSize];
        }

        public bool Matches(TSMPPoseCompression profile, HumanoidRootSyncSpace space) =>
            profile && profile == _profile && profile.Revision == _revision && space == _space;

        public int Capture(Transform hips, Transform reference, int limit)
        {
            Error = _configurationError;
            if (Data == null) return -1;
            if (!hips || !reference)
            {
                Error = "Compression requires a humanoid Animator and Hips.";
                return -1;
            }
            bool local = _space == HumanoidRootSyncSpace.Local;
            var inverse = local ? Quaternion.Inverse(reference.rotation) : Quaternion.identity;
            Data.RootPosition = local ? inverse * (hips.position - reference.position) : hips.position;
            Data.RootRotation = inverse * hips.rotation;
            for (int i = 0; i < _joints.Length; i++)
            {
                if (!_joints[i])
                {
                    Error = "A selected joint is missing.";
                    return -1;
                }
                Data.LocalRotations[i] = _joints[i].localRotation;
            }
            int length = Encode(Packet, limit <= 0 ? Packet.Length : limit);
            if (length > 0) return length;
            Error = "Pose could not be compressed within the byte limit.";
            return -1;
        }

        internal int Encode(byte[] buffer, int limit)
        {
            int capacity = Math.Min(limit, Packet.Length) - CompressionPacket.HeaderBytes;
            if (capacity > 0 && _context.TryCompress(Data, buffer, CompressionPacket.HeaderBytes, capacity,
                out int written) && written > 0 && written <= capacity && CompressionPacket.TryWriteHeader(buffer, _profile.FormatId))
                return CompressionPacket.HeaderBytes + written;
            return 0;
        }

        public bool Decode(byte[] packet)
        {
            Error = _configurationError;
            if (Data == null) return false;
            if (CompressionPacket.Matches(packet, packet.Length, _profile.FormatId) &&
                _context.TryDecompress(packet, CompressionPacket.HeaderBytes, packet.Length - CompressionPacket.HeaderBytes, Data))
                return true;
            Error = "Unknown format, mismatched profile or damaged pose.";
            return false;
        }

        public void Dispose() => _context?.Dispose();
    }
}
#endif
