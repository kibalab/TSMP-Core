#if !UDONSHARP && !COMPILER_UDONSHARP
using K13A.TSMP;
using UnityEngine.Scripting;

[Preserve, TSMPCompressionProvider("test.repeated-byte", "Repeated byte")]
public sealed class RepeatByteCompression : TSMPFieldCompression
{
    public override uint FormatId => 0x31504252;
    public override bool Supports(NetworkValueType type) => type == NetworkValueType.RawBytes;

    public override bool TryCreateContext(CompressionFieldDescriptor field,
        out FieldCompressionContext context, out string error)
    {
        error = null;
        context = new RepeatContext();
        return true;
    }

    private sealed class RepeatContext : FieldCompressionContext
    {
        private byte[] _bytes;
        public override int MaxPacketSize => 3;
        public override bool IsLossless => true;

        public override bool TryCompress(object value, int count, byte[] destination, int offset,
            int capacity, out int written)
        {
            written = 0;
            if (!(value is byte[] bytes) || count < 1 || count > byte.MaxValue || capacity < 2) return false;
            for (int i = 1; i < count; i++)
                if (bytes[i] != bytes[0]) return false;
            destination[offset] = (byte)count;
            destination[offset + 1] = bytes[0];
            written = count == 50 && capacity >= 3 ? 3 : 2;
            if (written == 3) destination[offset + 2] = bytes[0];
            return true;
        }

        public override bool TryDecompress(byte[] source, int offset, int length, out object value)
        {
            value = null;
            if (length != 2 && (length != 3 || source[offset + 2] != source[offset + 1])) return false;
            if (source[offset] == 0) return false;
            int count = source[offset];
            if (_bytes == null || _bytes.Length != count) _bytes = new byte[count];
            for (int i = 0; i < count; i++) _bytes[i] = source[offset + 1];
            value = _bytes;
            return true;
        }
    }
}
#endif
