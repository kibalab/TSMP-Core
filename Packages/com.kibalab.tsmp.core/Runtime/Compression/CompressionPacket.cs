namespace K13A.TSMP
{
    public static class CompressionPacket
    {
        public const byte Marker = 0x80;
        public const byte Version = 1;
        public const int HeaderBytes = 6;
        public const int FieldHeaderBytes = HeaderBytes + 1;

        public static bool TryWriteFieldHeader(byte[] buffer, int offset, int type, uint formatId)
        {
            if (buffer == null || offset < 0 || offset >= buffer.Length - FieldHeaderBytes ||
                formatId == 0 || !NetworkValueCodec.IsSupportedValueType(type)) return false;
            buffer[offset] = (byte)type;
            buffer[offset + 1] = Marker;
            buffer[offset + 2] = Version;
            Binary.WriteUInt32LE(buffer, offset + 3, formatId);
            return true;
        }

        public static bool TryReadFieldHeader(byte[] buffer, int offset, int length, out int type, out uint formatId)
        {
            type = 0;
            formatId = 0u;
            if (buffer == null || offset < 0 || length <= FieldHeaderBytes || length > ushort.MaxValue ||
                offset > buffer.Length - length || buffer[offset + 1] != Marker || buffer[offset + 2] != Version)
                return false;
            type = buffer[offset];
            formatId = Binary.ReadUInt32LE(buffer, offset + 3);
            return formatId != 0u && NetworkValueCodec.IsSupportedValueType(type);
        }

        public static bool TryWriteHeader(byte[] packet, uint formatId)
        {
            if (packet == null || packet.Length <= HeaderBytes || formatId == 0)
                return false;
            packet[0] = Marker;
            packet[1] = Version;
            Binary.WriteUInt32LE(packet, 2, formatId);
            return true;
        }

        public static bool Matches(byte[] packet, int length, uint formatId)
        {
            return packet != null && length > HeaderBytes && length <= packet.Length &&
                packet[0] == Marker && packet[1] == Version && formatId != 0 &&
                Binary.ReadUInt32LE(packet, 2) == formatId;
        }
    }
}
