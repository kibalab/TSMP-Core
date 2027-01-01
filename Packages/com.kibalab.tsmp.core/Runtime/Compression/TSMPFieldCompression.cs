#if !COMPILER_UDONSHARP
using System;

namespace K13A.TSMP
{
    public readonly struct CompressionFieldDescriptor
    {
        public string Key { get; }
        public NetworkValueType Type { get; }
        public int Capacity { get; }
        public bool Lossless { get; }
        public float MaxError { get; }
        public int MaxBytes { get; }

        public CompressionFieldDescriptor(string key, NetworkValueType type, CompressableAttribute policy,
            int inferredCapacity = 0)
        {
            if (string.IsNullOrEmpty(key)) throw new ArgumentException("Missing field key.", nameof(key));
            if (policy == null) throw new ArgumentNullException(nameof(policy));
            if (policy.Capacity < 0 || policy.Capacity > ushort.MaxValue ||
                policy.MaxBytes < 0 || policy.MaxBytes > ushort.MaxValue ||
                !float.IsFinite(policy.MaxError) || (policy.MaxError < 0 && policy.MaxError != -1f))
                throw new ArgumentException("Invalid capacity, byte limit or maximum error.", nameof(policy));
            Key = key;
            Type = type;
            Capacity = policy.Capacity > 0 ? policy.Capacity : inferredCapacity;
            if (Capacity < 0 || Capacity > ushort.MaxValue)
                throw new ArgumentOutOfRangeException(nameof(inferredCapacity));
            Lossless = policy.Lossless || policy.MaxError == 0;
            MaxError = policy.MaxError;
            MaxBytes = policy.MaxBytes;
        }

        public bool Accepts(FieldCompressionContext context)
        {
            if (context == null || context.MaxPacketSize <= 0) return false;
            return context.IsLossless || (!Lossless && float.IsFinite(context.MaxError) && context.MaxError >= 0 &&
                (MaxError < 0 || context.MaxError <= MaxError));
        }
    }

    public abstract class TSMPFieldCompression : TSMPCompressionProfile
    {
        public abstract bool Supports(NetworkValueType type);
        public abstract bool TryCreateContext(CompressionFieldDescriptor field,
            out FieldCompressionContext context, out string error);
    }

    public abstract class FieldCompressionContext : IDisposable
    {
        public abstract int MaxPacketSize { get; }
        public abstract bool IsLossless { get; }
        public virtual float MaxError => float.PositiveInfinity;
        public abstract bool TryCompress(object value, int count, byte[] destination, int offset,
            int capacity, out int written);
        public abstract bool TryDecompress(byte[] source, int offset, int length, out object value);
        public virtual void Dispose() { }
    }
}
#endif
