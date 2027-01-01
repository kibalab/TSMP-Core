namespace K13A.TSMP
{
    public static class CompressionPacket
    {
        public const byte Marker = 0x80;
        public const byte Version = 1;
        public const int HeaderBytes = 6;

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
