#if !COMPILER_UDONSHARP
using System;

namespace K13A.TSMP
{
    public abstract class TSMPArrayCompression : TSMPCompressionProfile
    {
        public abstract bool TryCreateContext(string key, Array[] columns,
            out ArrayCompressionContext context, out string error);
    }

    public abstract class ArrayCompressionContext : IDisposable
    {
        public abstract int MaxPacketSize { get; }
        public abstract bool TryCompress(int count, byte[] destination, int offset, int capacity, out int written);
        public abstract bool TryDecompress(byte[] source, int offset, int length, out int count);
        public virtual void Dispose() { }
    }

    public sealed class ArrayStream : IDisposable
    {
        private readonly TSMPArrayCompression _profile;
        private readonly int _revision;
        private readonly ArrayCompressionContext _context;
        private readonly int _capacity;
        private readonly string _configurationError;
        private byte[] _buffer;
        public string Error { get; private set; }

        public ArrayStream(TSMPArrayCompression profile, string key, params Array[] columns)
        {
            if (!profile || profile.FormatId == 0 || string.IsNullOrEmpty(key))
                throw new ArgumentException("Select a valid profile and field key.");
            if (columns == null || columns.Length == 0 || columns[0] == null || columns[0].Length == 0)
                throw new ArgumentException("At least one non-empty column is required.", nameof(columns));
            _capacity = columns[0].Length;
            foreach (var column in columns)
                if (column == null || column.Rank != 1 || column.Length != _capacity)
                    throw new ArgumentException("Columns must have equal capacity and one dimension.", nameof(columns));
            _profile = profile;
            _revision = profile.Revision;
            if (!profile.TryCreateContext(key, columns, out _context, out string error) || _context == null ||
                _context.MaxPacketSize <= 0 || _context.MaxPacketSize > ushort.MaxValue - CompressionPacket.HeaderBytes)
                _configurationError = error ?? "Invalid compression context or maximum packet size.";
        }

        public bool Matches(TSMPArrayCompression profile, int capacity) =>
            profile && profile == _profile && profile.Revision == _revision && capacity == _capacity;

        public int Encode(int count, int limit, out byte[] packet)
        {
            packet = Array.Empty<byte>();
            Error = _configurationError;
            if (Error != null) return -1;
            _buffer ??= new byte[CompressionPacket.HeaderBytes + _context.MaxPacketSize];
            int budget = (limit <= 0 ? _buffer.Length : Math.Min(limit, _buffer.Length)) - CompressionPacket.HeaderBytes;
            if (count < 0 || count > _capacity || budget <= 0 ||
                !_context.TryCompress(count, _buffer, CompressionPacket.HeaderBytes, budget, out int written) ||
                written <= 0 || written > budget || !CompressionPacket.TryWriteHeader(_buffer, _profile.FormatId))
            {
                Error = "Array data could not be compressed within the byte limit.";
                return -1;
            }
            packet = _buffer;
            return CompressionPacket.HeaderBytes + written;
        }

        public int Decode(byte[] packet, int length)
        {
            Error = _configurationError;
            if (Error != null) return -1;
            if (CompressionPacket.Matches(packet, length, _profile.FormatId) &&
                _context.TryDecompress(packet, CompressionPacket.HeaderBytes, length - CompressionPacket.HeaderBytes,
                    out int count) && count >= 0 && count <= _capacity)
                return count;
            Error = "Unknown format, mismatched profile or damaged array.";
            return -1;
        }

        public void Dispose() => _context?.Dispose();
    }
}
#endif
