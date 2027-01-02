#if !UDONSHARP && !COMPILER_UDONSHARP
using System;
using UnityEngine;

namespace K13A.TSMP.Udon
{
    public sealed class TSMPNetworkTransformArraySync : TSMPNetworkBehaviour
    {
        private const string Key = "transforms.local";
        private const int Header = 3;
        private const int Stride = 40;
        private const int MaxCount = (ushort.MaxValue - Header) / Stride;

        public Transform[] targets;
        public TSMPArrayCompression compression;
        [Min(0)] public int packetByteLimit;
        public bool fallbackToStandard = true;
        [HideInInspector] public int encodedBytes;
        [HideInInspector, TransSync(Key, LengthBy = nameof(encodedBytes))] public byte[] transformBytes;
        [NonSerialized] public string lastCompressionError;
        protected internal override int? PackedCompressionLimit(string fieldName) =>
            compression && fieldName == nameof(transformBytes) ? packetByteLimit : null;

        private Vector3[] _positions, _scales;
        private Quaternion[] _rotations;
        private ArrayStream _stream;
        private byte[] _standard;
        private Transform[] _receivedTargets;
        private Vector3[] _receivedPositions, _receivedScales;
        private Quaternion[] _receivedRotations;
        private bool _interpolating;

        private bool Prepare()
        {
            if (!IsTSMPActive() || targets == null || targets.Length == 0 || targets.Length > MaxCount) return false;
            foreach (var target in targets)
                if (!target) return false;
            int n = targets.Length;
            if (_positions == null || _positions.Length != n)
            {
                _positions = new Vector3[n];
                _rotations = new Quaternion[n];
                _scales = new Vector3[n];
                _interpolating = false;
            }
            if (_stream != null && !_stream.Matches(compression, n))
            {
                _stream.Dispose();
                _stream = null;
            }
            if (compression && _stream == null)
                _stream = new ArrayStream(compression, Key, _positions, _rotations, _scales);
            return true;
        }

        public override void TSMPBeforeEncode()
        {
            encodedBytes = -1;
            transformBytes = Array.Empty<byte>();
            if (!Prepare()) return;
            lastCompressionError = null;
            int count = targets.Length;
            int size = Header + count * Stride;
            for (int i = 0; i < count; i++)
            {
                _positions[i] = targets[i].localPosition;
                _rotations[i] = targets[i].localRotation;
                _scales[i] = targets[i].localScale;
            }
            if (_stream != null)
            {
                int compressed = _stream.Encode(count, packetByteLimit, out var packet);
                lastCompressionError = _stream.Error;
                if (compressed > 0 && (!fallbackToStandard || compressed < size))
                {
                    transformBytes = packet;
                    encodedBytes = compressed;
                    return;
                }
                if (!fallbackToStandard || (packetByteLimit > 0 && size > packetByteLimit)) return;
            }
            if (_standard == null || _standard.Length != size) _standard = new byte[size];
            _standard[0] = 1;
            Binary.WriteUInt16LE(_standard, 1, (ushort)count);
            int cursor = Header;
            for (int i = 0; i < count; i++)
            {
                cursor = Binary.WriteVector3Float32LE(_standard, cursor, _positions[i]);
                cursor = Binary.WriteQuaternionFloat32LE(_standard, cursor, _rotations[i]);
                cursor = Binary.WriteVector3Float32LE(_standard, cursor, _scales[i]);
            }
            transformBytes = _standard;
            encodedBytes = size;
        }

        public override void OnTSMPVariableReceived()
        {
            if (receiveInterpolation == ReceiveInterpolationMode.None || !Prepare() ||
                transformBytes == null || transformBytes.Length < Header) return;
            int count = targets.Length;
            if (transformBytes[0] == CompressionPacket.Marker)
            {
                if (_stream == null) return;
                int rows = _stream.Decode(transformBytes, transformBytes.Length);
                lastCompressionError = _stream.Error;
                if (rows != count) return;
            }
            else
            {
                if (transformBytes[0] != 1 || transformBytes.Length != Header + count * Stride ||
                    Binary.ReadUInt16LE(transformBytes, 1) != count) return;
                lastCompressionError = null;
                for (int i = 0; i < count; i++)
                {
                    int cursor = Header + i * Stride;
                    _positions[i] = Binary.ReadVector3Float32LE(transformBytes, cursor);
                    _rotations[i] = Binary.ReadQuaternionFloat32LE(transformBytes, cursor + 12);
                    _scales[i] = Binary.ReadVector3Float32LE(transformBytes, cursor + 28);
                }
            }
            for (int i = 0; i < count; i++)
                if (!float.IsFinite(_positions[i].sqrMagnitude) || !float.IsFinite(_scales[i].sqrMagnitude) ||
                    !(Mathf.Abs(Quaternion.Dot(_rotations[i], _rotations[i]) - 1f) < 0.001f)) return;
            _interpolating = receiveInterpolation == ReceiveInterpolationMode.Continuous;
            if (_interpolating)
            {
                if (_receivedTargets == null || _receivedTargets.Length != count)
                {
                    _receivedTargets = new Transform[count];
                    _receivedPositions = new Vector3[count];
                    _receivedRotations = new Quaternion[count];
                    _receivedScales = new Vector3[count];
                }
                targets.CopyTo(_receivedTargets, 0);
                _positions.CopyTo(_receivedPositions, 0);
                _rotations.CopyTo(_receivedRotations, 0);
                _scales.CopyTo(_receivedScales, 0);
            }
            else
            {
                for (int i = 0; i < count; i++)
                {
                    targets[i].SetLocalPositionAndRotation(_positions[i], _rotations[i]);
                    targets[i].localScale = _scales[i];
                }
            }
            OnTSMPVariableChanged(lastVariableHash);
        }

        private void LateUpdate()
        {
            if (!_interpolating) return;
            if (receiveInterpolation != ReceiveInterpolationMode.Continuous || targets == null ||
                targets.Length != _receivedTargets.Length)
            {
                ResetReceiveState();
                return;
            }
            for (int i = 0; i < targets.Length; i++)
                if (!targets[i] || targets[i] != _receivedTargets[i])
                {
                    ResetReceiveState();
                    return;
                }
            float t = GetReceiveInterpolationStep();
            for (int i = 0; i < targets.Length; i++)
            {
                var target = targets[i];
                target.SetLocalPositionAndRotation(Vector3.Lerp(target.localPosition, _receivedPositions[i], t),
                    Quaternion.Slerp(target.localRotation, _receivedRotations[i], t));
                target.localScale = Vector3.Lerp(target.localScale, _receivedScales[i], t);
            }
        }

        public override void ResetReceiveState() => _interpolating = false;

        private void OnDisable()
        {
            ResetReceiveState();
            _stream?.Dispose();
            _stream = null;
        }
    }
}
#endif
