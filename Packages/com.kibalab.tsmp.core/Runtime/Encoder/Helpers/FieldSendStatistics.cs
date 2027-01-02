#if !UDONSHARP && !COMPILER_UDONSHARP
using System;

namespace K13A.TSMP
{
    public sealed class FieldTiming
    {
        public const int Window = 128;
        private readonly float[] _samples = new float[Window];
        private float[] _sorted;
        private int _next;
        private bool _dirty;

        public int Count { get; private set; }
        public float MaxMs { get; private set; }
        public float P95Ms => Percentile(95);
        public float P99Ms => Percentile(99);

        internal void Record(double seconds)
        {
            float ms = (float)(seconds * 1000);
            _samples[_next] = ms;
            _next = (_next + 1) % Window;
            if (Count < Window) Count++;
            if (ms > MaxMs) MaxMs = ms;
            _dirty = true;
        }

        private float Percentile(int percent)
        {
            if (Count == 0) return 0;
            if (_dirty)
            {
                _sorted ??= new float[Window];
                Array.Copy(_samples, _sorted, Count);
                Array.Sort(_sorted, 0, Count);
                _dirty = false;
            }
            return _sorted[(Count * percent - 1) / 100];
        }
    }

    public sealed class FieldSendStatistics
    {
        private double _readyAt;
        private double? _previousCommit;
        public FieldTiming SendDelay { get; } = new FieldTiming();
        public FieldTiming UpdateInterval { get; } = new FieldTiming();
        public bool Pending { get; private set; }
        public double PendingMs { get; private set; }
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

        internal void Cancel(bool disabled = false)
        {
            Pending = false;
            PendingMs = 0;
            if (disabled) _previousCommit = null;
        }

        internal void Request(double now)
        {
            if (!Pending || now < _readyAt) _readyAt = now;
            Pending = true;
            PendingMs = (now - _readyAt) * 1000;
        }

        internal void Commit(int bytes, bool compressed, bool requested, double now)
        {
            if (Pending && now >= _readyAt) SendDelay.Record(now - _readyAt);
            if (_previousCommit.HasValue && now >= _previousCommit.Value)
                UpdateInterval.Record(now - _previousCommit.Value);
            _previousCommit = now;
            Cancel();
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
