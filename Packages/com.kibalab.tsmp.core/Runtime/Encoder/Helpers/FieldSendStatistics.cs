#if !UDONSHARP && !COMPILER_UDONSHARP
namespace K13A.TSMP
{
    public sealed class FieldSendStatistics
    {
        public ushort NetworkId { get; }
        public string Key { get; }
        public uint VariableHash { get; }
        public int ByteLimit { get; internal set; }
        public long Sent { get; private set; }
        public long Compressed { get; private set; }
        public long StandardFallbacks { get; private set; }
        public long Rejected { get; internal set; }
        public long RejectedWithLimit { get; internal set; }
        public long FrameDeferrals { get; internal set; }
        public long Fitted { get; internal set; }
        public long TotalBytes { get; private set; }
        public int PeakBytes { get; private set; }
        public int LastBytes { get; private set; }
        public double MeanBytes => Sent == 0 ? 0 : (double)TotalBytes / Sent;

        internal FieldSendStatistics(ushort networkId, TransSyncMetadata.Field field)
        {
            NetworkId = networkId;
            Key = field.Key;
            VariableHash = field.VariableHash;
        }

        internal void Commit(int bytes, bool compressed, bool requested)
        {
            Sent++;
            if (compressed) Compressed++;
            else if (requested) StandardFallbacks++;
            TotalBytes += bytes;
            LastBytes = bytes;
            if (bytes > PeakBytes) PeakBytes = bytes;
        }
    }
}
#endif
