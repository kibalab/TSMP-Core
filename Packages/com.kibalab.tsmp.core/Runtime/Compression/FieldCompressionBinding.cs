#if !UDONSHARP && !COMPILER_UDONSHARP
using System;
using K13A.TSMP.Udon;
using UnityEngine;

namespace K13A.TSMP
{
    internal sealed class FieldCompressionBinding : IDisposable
    {
        private const int EntryBytes = NetworkFrameProtocol.VariableValueHeaderBytes;
        private const int HeaderBytes = CompressionPacket.FieldHeaderBytes;
        private readonly TSMPNetworkBehaviour _target;
        private readonly TransSyncMetadata.Field _field;
        private readonly string _preference;
        private TSMPFieldCompression _profile;
        private int _revision;
        private FieldCompressionContext _context;
        private Array _received;
        private bool _warned;
        public bool Requested { get; private set; }
        public int ByteLimit { get; private set; }

        public FieldCompressionBinding(TSMPNetworkBehaviour target, TransSyncMetadata.Field field, string preference)
        {
            _target = target;
            _field = field;
            _preference = preference;
        }

        public bool Matches(TSMPNetworkBehaviour target, string name, uint hash) =>
            _target == target && _field.VariableHash == hash && _field.FieldInfo.Name == name;

        public void Dispose()
        {
            _context?.Dispose();
            _context = null;
            _profile = null;
            _received = null;
        }

        private int Limit(FieldCompressionOverride options)
        {
            int limit = _field.Compression.MaxBytes;
            if (options == null || options.maxBytes <= 0) return limit;
            return limit > 0 ? Math.Min(limit, options.maxBytes) : options.maxBytes;
        }

        private bool Prepare(TSMPFieldCompression profile)
        {
            if (!profile)
            {
                if (_context != null) Dispose();
                return false;
            }
            if (_profile == profile && _revision == profile.Revision)
                return _context != null;

            Dispose();
            _profile = profile;
            _revision = profile.Revision;
            _warned = false;
            if (profile.FormatId == 0 || !profile.Supports(_field.ValueType)) return false;
            var descriptor = new CompressionFieldDescriptor(_field.Key, _field.ValueType, _field.Compression);
            if (!profile.TryCreateContext(descriptor, out var context, out string error) || !descriptor.Accepts(context))
            {
                context?.Dispose();
                Warn(error ?? "The compressor cannot satisfy the field policy.");
                return false;
            }
            _context = context;
            return true;
        }

        private void Warn(string message)
        {
            if (_warned) return;
            _warned = true;
            Debug.LogWarning("[TSMP] Compression for " + _field.Key + ": " + message, _target);
        }

        public int Write(byte[] buffer, int availableBytes = ushort.MaxValue)
        {
            var settings = _target.fieldCompression;
            Requested = false;
            ByteLimit = 0;
            if (settings == null) return NetworkValueEntryWriter.WriteField(buffer, 0, _target, _field);
            var profile = settings.Resolve(_field.Key, _preference, out var options);
            Requested = profile;
            ByteLimit = Limit(options);
            int limit = Math.Min(ByteLimit > 0 ? ByteLimit : ushort.MaxValue, Math.Min(availableBytes, buffer.Length - EntryBytes));
            object value = _field.FieldInfo.GetValue(_target);
            int count = value is Array array ? array.Length : 1;
            if (_field.LengthField != null)
            {
                count = (int)_field.LengthField.GetValue(_target);
                if (!(value is byte[] bytes) || count < 0 || count > bytes.Length || count > ushort.MaxValue) return 0;
            }

            bool fallback = !profile || options == null || options.fallbackToStandard;
            try
            {
                if (Prepare(profile) && value != null && count <= ushort.MaxValue &&
                    (_field.Compression.Capacity == 0 || count <= _field.Compression.Capacity))
                {
                    int budget = limit;
                    if (fallback) budget = Math.Min(budget, StandardLength(value, count) - 1);
                    int capacity = Math.Min(_context.MaxPacketSize, budget - HeaderBytes);
                    if (capacity > 0 && _context.TryCompress(value, count, buffer, EntryBytes + HeaderBytes,
                            capacity, out int written) && written > 0 && written <= capacity)
                    {
                        int end = EntryBytes + HeaderBytes + written;
                        NetworkFrameWriter.BeginVariableValue(buffer, 0, _field.VariableHash, NetworkFrameProtocol.ValueTypeCompressed);
                        if (CompressionPacket.TryWriteFieldHeader(buffer, EntryBytes, (int)_field.ValueType, profile.FormatId) &&
                            NetworkFrameWriter.EndVariableValue(buffer, 0, end)) return end;
                    }
                }
            }
            catch (Exception error) { Warn(error.Message); }
            if (!fallback) return 0;
            int length = _field.LengthField == null
                ? NetworkValueEntryWriter.WriteVariableValue(buffer, 0, _field.VariableHash, (int)_field.ValueType, value)
                : NetworkValueEntryWriter.WriteVariableBytes(buffer, 0, _field.VariableHash, value, count);
            return length >= EntryBytes && length <= limit + EntryBytes ? length : 0;
        }

        private int StandardLength(object value, int count)
        {
            switch (_field.ValueType)
            {
                case NetworkValueType.Int32:
                case NetworkValueType.Int32Array:
                case NetworkValueType.Float32:
                case NetworkValueType.Float32Array: return 4 * count;
                case NetworkValueType.Vector2:
                case NetworkValueType.Vector2Array: return 8 * count;
                case NetworkValueType.Vector3:
                case NetworkValueType.Vector3Array: return 12 * count;
                case NetworkValueType.Quaternion:
                case NetworkValueType.QuaternionArray: return 16 * count;
                case NetworkValueType.UTF8String: return Utf8.GetByteCount((string)value, ushort.MaxValue);
                case NetworkValueType.UTF8StringArray:
                    int size = 2;
                    foreach (string item in (string[])value)
                    {
                        size += 2 + Utf8.GetByteCount(item ?? string.Empty, ushort.MaxValue);
                        if (size >= ushort.MaxValue) break;
                    }
                    return size;
                default: return count;
            }
        }

        public bool TryRead(byte[] bytes, int offset, int length, out object value)
        {
            value = null;
            if (!CompressionPacket.TryReadFieldHeader(bytes, offset, length, out int type, out uint format) ||
                type != (int)_field.ValueType || _target.fieldCompression == null) return false;
            var profile = _target.fieldCompression.Resolve(_field.Key, _preference, out var options);
            if (!profile)
            {
                Dispose();
                return false;
            }
            int limit = Limit(options);
            if (profile.FormatId != format || (limit > 0 && length > limit)) return false;

            try
            {
                if (!Prepare(profile) || length - HeaderBytes > _context.MaxPacketSize ||
                    !_context.TryDecompress(bytes, offset + HeaderBytes, length - HeaderBytes, out object result) ||
                    result == null || result.GetType() != _field.FieldInfo.FieldType) return false;
                if (result is Array array)
                {
                    if (_field.Compression.Capacity > 0 && array.Length > _field.Compression.Capacity) return false;
                    if (_received == null || _received.Length != array.Length) _received = (Array)array.Clone();
                    else Array.Copy(array, _received, array.Length);
                    value = _received;
                }
                else value = result;
                return true;
            }
            catch (Exception error) { Warn(error.Message); return false; }
        }
    }
}
#endif
