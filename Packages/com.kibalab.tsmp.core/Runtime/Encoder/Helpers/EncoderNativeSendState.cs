#if !COMPILER_UDONSHARP
using System.Collections.Generic;
using K13A.TSMP.Udon;

namespace K13A.TSMP
{
    public sealed class EncoderNativeSendState
    {
        private sealed class Entry
        {
            public TSMPNetworkBehaviour Target;
            public TransSyncMetadata.Field Field;
            public ushort NetworkId;
            public byte[] Previous;
            public bool Sent;
            public double LastSent;
            public int PendingOffset;
            public int PendingLength;
#if !UDONSHARP
            public FieldCompressionBinding Compression;
            public FieldSendStatistics Statistics;
            public bool Requested;
            public bool Compressed;

            public int Fit(byte[] buffer, int available)
            {
                int capacity = available - NetworkFrameProtocol.VariableValueHeaderBytes;
                if (Compression != null) return Compression.Write(buffer, capacity);
                int bytes = Target.FitPackedField(Field.FieldInfo.Name, buffer, capacity);
                if (bytes <= 0 || bytes > capacity) return 0;
                int header = NetworkFrameProtocol.VariableValueHeaderBytes;
                System.Array.Copy(buffer, 0, buffer, header, bytes);
                NetworkFrameWriter.BeginVariableValue(buffer, 0, Field.VariableHash, NetworkFrameProtocol.ValueTypeRawBytes);
                return NetworkFrameWriter.EndVariableValue(buffer, 0, header + bytes) ? header + bytes : 0;
            }

            public int Write(byte[] buffer)
            {
                if (Compression != null)
                {
                    int length = Compression.Write(buffer);
                    Statistics.ByteLimit = Compression.ByteLimit;
                    Requested = Compression.Requested;
                    Compressed = length > 0 && buffer[NetworkFrameProtocol.VariableValueTypeOffset] ==
                        NetworkFrameProtocol.ValueTypeCompressed;
                    return length;
                }
                int size = NetworkValueEntryWriter.WriteField(buffer, 0, Target, Field);
                int? limit = Field.LengthField == null ? null : Target.PackedCompressionLimit(Field.FieldInfo.Name);
                Statistics.ByteLimit = limit.GetValueOrDefault();
                Requested = limit.HasValue;
                Compressed = Requested && size > NetworkFrameProtocol.VariableValueHeaderBytes + CompressionPacket.HeaderBytes &&
                    buffer[NetworkFrameProtocol.VariableValueHeaderBytes] == CompressionPacket.Marker;
                return size;
            }
#endif
        }

        private readonly List<Entry> _entries = new List<Entry>();
        private int[] _order;
        private int[] _priorities;
        private byte[] _scratch = new byte[TransSyncSendScheduler.ScratchBytes];
        private int _rotation;
        public int WrittenCount { get; private set; }
        public int DeferredCount { get; private set; }
#if !UDONSHARP
        private byte[] _retry;
        private Entry _fitted;
        private int _originalLength;
        public bool FitRemainingPayload { get; set; }
        public int FieldCount => _entries.Count;
        public FieldSendStatistics GetFieldStatistics(int index) => _entries[index].Statistics;
#endif

        public void Reset()
        {
#if !UDONSHARP
            _fitted = null;
#endif
            Trim(0);
            _order = null;
            _rotation = 0;
        }

        private void Trim(int index)
        {
#if !UDONSHARP
            for (int i = index; i < _entries.Count; i++) _entries[i].Compression?.Dispose();
#endif
            _entries.RemoveRange(index, _entries.Count - index);
        }

        private void Prepare(List<TSMPNetworkBehaviour> behaviours, Dictionary<System.Type, TransSyncMetadata.Cache> cache, bool capture)
        {
            int index = 0;
            bool changed = false;
            if (behaviours != null)
            {
                foreach (TSMPNetworkBehaviour target in behaviours)
                {
                    if (target == null)
                        continue;
                    TransSyncMetadata.Cache metadata = TransSyncMetadata.GetOrCreate(cache, target.GetType());
                    if (capture && metadata.BeforeEncodeMethod != null)
                        metadata.BeforeEncodeMethod.Invoke(target, null);
                    ushort networkId = BindingTable.ResolveNetworkId(target);
                    foreach (TransSyncMetadata.Field field in metadata.Fields)
                    {
                        if (!TransSyncMetadata.CanSend(field))
                            continue;
                        Entry entry = index < _entries.Count ? _entries[index] : null;
                        if (entry == null || entry.Target != target || entry.Field != field || entry.NetworkId != networkId)
                        {
                            var next = new Entry { Target = target, Field = field, NetworkId = networkId };
#if !UDONSHARP
                            entry?.Compression?.Dispose();
                            next.Statistics = new FieldSendStatistics(networkId, field);
                            if (field.Compression != null)
                                next.Compression = new FieldCompressionBinding(target, field, metadata.PreferredCompression);
#endif
                            entry = next;
                            if (index < _entries.Count)
                                _entries[index] = entry;
                            else
                                _entries.Add(entry);
                            changed = true;
                        }
                        entry.PendingLength = 0;
                        index++;
                    }
                }
            }
            if (index < _entries.Count)
            {
                Trim(index);
                changed = true;
            }
            if (_order == null || changed)
            {
                _priorities = new int[_entries.Count];
                for (int i = 0; i < _entries.Count; i++)
                    _priorities[i] = _entries[i].Field.Sync.Priority;
                _order = TransSyncSendScheduler.BuildOrder(_entries.Count, _priorities);
            }
        }

        public bool Write(List<TSMPNetworkBehaviour> behaviours, Dictionary<System.Type, TransSyncMetadata.Cache> cache,
            byte[] payload, int limit, ushort sequence, double now, float refreshInterval,
            ref int offset, out int messageCount, out string error, bool capture = true)
        {
            WrittenCount = 0;
            DeferredCount = 0;
            messageCount = 0;
            error = string.Empty;
            Prepare(behaviours, cache, capture);
#if !UDONSHARP
            _fitted = null;
            bool canFit = FitRemainingPayload;
#endif
            int messageStart = -1;
            int openNetworkId = -1;
            int variableCount = 0;
            for (int groupStart = 0; groupStart < _order.Length;)
            {
                int groupEnd = groupStart + 1;
                int priority = _priorities[_order[groupStart]];
                while (groupEnd < _order.Length && _priorities[_order[groupEnd]] == priority)
                    groupEnd++;
                int groupCount = groupEnd - groupStart;
                for (int step = 0; step < groupCount; step++)
                {
                    Entry entry = _entries[_order[groupStart + (step + _rotation % groupCount) % groupCount]];
                    if (!entry.Target.IsTSMPActive() || !TransSyncMetadata.IsFieldEnabled(entry.Target, entry.Field))
                    {
#if !UDONSHARP
                        entry.Statistics.Cancel(true);
#endif
                        entry.Sent = false;
                        continue;
                    }
                    if (!TransSyncSendScheduler.IsDue(entry.Sent, entry.LastSent, now, entry.Field.Sync.MinSendInterval))
                        continue;
#if !UDONSHARP
                    int length = entry.Write(_scratch);
#else
                    int length = NetworkValueEntryWriter.WriteField(_scratch, 0, entry.Target, entry.Field);
#endif
                    if (length == 0)
                    {
#if !UDONSHARP
                        entry.Statistics.Request(now);
                        entry.Statistics.Rejected++;
                        if (entry.Statistics.ByteLimit > 0) entry.Statistics.RejectedWithLimit++;
#endif
                        entry.Sent = false;
                        DeferredCount++;
                        continue;
                    }
                    if (length < 0)
                    {
                        error = "Failed to serialize TransSync field '" + entry.Field.FieldInfo.Name + "'.";
                        return false;
                    }
                    bool sendOnChange = TransSyncSendScheduler.ResolveSendOnChange((int)entry.Target.sendMode, entry.Field.Sync.SendOnChange);
                    if (!TransSyncSendScheduler.ShouldSend(entry.Sent, entry.LastSent, now, sendOnChange, refreshInterval, entry.Previous, _scratch, length))
                    {
#if !UDONSHARP
                        entry.Statistics.Cancel();
#endif
                        continue;
                    }
                    bool newMessage = messageStart < 0 || openNetworkId != entry.NetworkId;
                    int overhead = newMessage ? NetworkFrameProtocol.MessageHeaderBytes + NetworkFrameProtocol.VariableStateBodyHeaderBytes : 0;
                    int available = limit - offset - overhead;
#if !UDONSHARP
                    entry.Statistics.Request(now);
                    if (canFit && length > available && entry.Requested &&
                        available > NetworkFrameProtocol.VariableValueHeaderBytes + CompressionPacket.HeaderBytes)
                    {
                        canFit = false;
                        _retry ??= new byte[_scratch.Length];
                        int fitted = entry.Fit(_retry, available);
                        if (fitted > 0 && fitted <= available)
                        {
                            _fitted = entry;
                            _originalLength = length;
                            entry.Compressed = true;
                            (_scratch, _retry) = (_retry, _scratch);
                            length = fitted;
                        }
                    }
#endif
                    if (length > available)
                    {
#if !UDONSHARP
                        entry.Statistics.FrameDeferrals++;
#endif
                        DeferredCount++;
                        continue;
                    }
                    if (newMessage)
                    {
                        if (messageStart >= 0)
                            NetworkFrameWriter.EndVariableState(payload, messageStart, offset, variableCount);
                        messageStart = offset;
                        offset = NetworkFrameWriter.BeginVariableState(payload, offset, entry.NetworkId, sequence);
                        openNetworkId = entry.NetworkId;
                        variableCount = 0;
                        messageCount++;
                    }
                    entry.PendingOffset = offset;
                    entry.PendingLength = length;
                    if (_scratch[NetworkFrameProtocol.VariableValueTypeOffset] == NetworkFrameProtocol.ValueTypeCompressed)
                        payload[NetworkFrameProtocol.NetworkVersionMinorOffset] = NetworkFrameProtocol.CompressedFieldsMinor;
                    System.Array.Copy(_scratch, 0, payload, offset, length);
                    offset += length;
                    variableCount++;
                    WrittenCount++;
                }
                groupStart = groupEnd;
            }
            if (messageStart >= 0)
                NetworkFrameWriter.EndVariableState(payload, messageStart, offset, variableCount);
            return true;
        }

        public void Commit(byte[] payload, double now)
        {
            foreach (Entry entry in _entries)
            {
                if (entry.PendingLength <= 0)
                    continue;
#if !UDONSHARP
                if (entry == _fitted)
                {
                    entry.Previous = TransSyncSendScheduler.Snapshot(_retry, 0, _originalLength, entry.Previous);
                    entry.Statistics.Fitted++;
                }
                else
#endif
                    entry.Previous = TransSyncSendScheduler.Snapshot(payload, entry.PendingOffset, entry.PendingLength, entry.Previous);
                entry.LastSent = now;
                entry.Sent = true;
#if !UDONSHARP
                entry.Statistics.Commit(entry.PendingLength - NetworkFrameProtocol.VariableValueHeaderBytes,
                    entry.Compressed, entry.Requested, now);
#endif
                entry.PendingLength = 0;
                if (!string.IsNullOrEmpty(entry.Field.Sync.SentEvent))
                {
                    try { ComponentReflection.InvokeMethod(entry.Target, entry.Field.Sync.SentEvent); }
                    catch (System.Exception exception) { UnityEngine.Debug.LogException(exception, entry.Target); }
                }
            }
            _rotation = _rotation >= int.MaxValue - 1 ? 0 : _rotation + 1;
        }
    }
}
#endif
