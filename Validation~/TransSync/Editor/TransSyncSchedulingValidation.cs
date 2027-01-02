using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
#if UDONSHARP
using UdonSharp;
using UdonSharp.Compiler;
using UdonSharpEditor;
using VRC.Udon;
using VRC.Udon.Common.Interfaces;
using VRC.Udon.Editor;
#endif
using Object = UnityEngine.Object;

public static class TransSyncSchedulingValidation
{
    private const BindingFlags Private = BindingFlags.Instance | BindingFlags.NonPublic;
    private static readonly List<string> Results = new List<string>();
    private static bool failed;

    public static void Run()
    {
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        Test("First send, unchanged suppression, scalar and in-place array changes", Changes);
        Test("Byte prefixes determine capacity, snapshots and failed-field recovery", Prefix);
        Test("Extension envelope validates marker, version, provider, length and pose layout", Compression);
        Test("Compression metadata, absent package and precision constraints", CompressionContracts);
        Test("Compressed field framing, type isolation and damaged packet boundaries", CompressedWire);
        Test("Minimum interval coalesces latest value and SendOnChange=false polls", Intervals);
        Test("Refresh obeys minimum interval, zero disables refresh", Refresh);
        Test("Component send modes override only change filtering and switch live", ComponentModes);
        Test("Component send modes remain independent for shared field metadata", IndependentModes);
        Test("Send Mode supports serialized multi-edit, undo and SDK editor proxies", ModeInspector);
        Test("Priority crosses object boundaries, capacity defers lower priorities", Priority);
        Test("Equal priorities rotate after successful output", Fairness);
        Test("Output failure retains snapshots, times and pending state", FailedOutput);
        Test("Disabled fields and Network ID changes start fresh", Reconfigure);
        Test("Large fields do not prevent smaller fields or queued RPC", Capacity);
        Test("NaN, infinity and negative intervals normalize to zero", InvalidIntervals);
        Test("Snapshot and editor binding generation preserve all scheduling options", Metadata);
#if !UDONSHARP
        Test("Compression overrides survive multi-edit, Undo and prefab serialization", CompressionInspector);
        Test("Independent compressor, retry, prefix, bounds, settings and invalid packets", CompressedFields);
        Test("Shared budget retry, commit, canonical change detection and explicit limits", FitRemainingPayload);
        Test("Field send delay, publication interval and rolling percentiles", FieldDelays);
        Test("Native BeforeEncode manual writes remain independent of automatic scheduling", ManualWrites);
#endif
        Finish();
    }

    private static TransSyncSchedulingProbe Create(string name)
    {
        var owner = new GameObject(name);
#if UDONSHARP
        return owner.AddUdonSharpComponent<TransSyncSchedulingProbe>();
#else
        return owner.AddComponent<TransSyncSchedulingProbe>();
#endif
    }

    private sealed class Sender : IDisposable
    {
        public readonly TransSyncSchedulingProbe Probe = Create("Scheduling source");
        public readonly List<TSMPNetworkBehaviour> Sources;
        public readonly EncoderNativeSendState State = new EncoderNativeSendState();
        public readonly List<EncoderNativeFrameBuilder.QueuedRpc> Rpcs = new List<EncoderNativeFrameBuilder.QueuedRpc>();
        private readonly Dictionary<Type, TransSyncMetadata.Cache> cache = new Dictionary<Type, TransSyncMetadata.Cache>();
        private byte[] payload;
        private byte[] encoded;
        private int offset;
        private int start = -1;
        private int count;
        public int RpcCount;
        public Sender()
        {
            Probe.networkId = 1;
            Sources = new List<TSMPNetworkBehaviour> { Probe };
        }
        public Dictionary<uint, byte[]> Send(double now, bool commit = true, int capacity = 2048, float refresh = 0)
        {
            Check(EncoderNativeFrameBuilder.BuildNetworkPayload(Sources, Rpcs, cache, ref payload, ref encoded,
                ref offset, ref start, ref count, 1, capacity, out int messages, out int variables, out RpcCount,
                out int bytes, out string error, State, now, refresh), error);
            Check(bytes <= capacity, "Payload exceeds codec capacity");
            var values = ReadValues(encoded, bytes);
            Check(values.Count == State.WrittenCount, "Auto variable count differs from payload");
            if (commit && messages > 0) State.Commit(payload, now);
            return values;
        }
        public void Dispose()
        {
            State.Reset();
            foreach (var source in Sources) if (source != null) Object.DestroyImmediate(source.gameObject);
        }
    }

    private static uint Hash(string key) => StableHash.VariableHash(typeof(TransSyncSchedulingProbe), key, key);
#if !UDONSHARP
    private static void FieldDelays()
    {
        using var sender = new Sender();
        sender.Probe.changedEnabled = true;
        sender.Send(0, false);
        sender.Send(.25, false);
        var stats = Enumerable.Range(0, sender.State.FieldCount).Select(sender.State.GetFieldStatistics)
            .Single(s => s.VariableHash == Hash("changed"));
        Check(stats.Pending && stats.PendingMs == 250 && stats.SendDelay.Count == 0, "failed output");
        sender.Send(.5);
        Check(!stats.Pending && stats.SendDelay.MaxMs == 500 && stats.UpdateInterval.Count == 0, "first send");
        sender.Probe.changed++;
        sender.Send(1, capacity: 26);
        sender.Probe.changed--;
        sender.Send(2);
        Check(!stats.Pending && stats.Sent == 1 && stats.FrameDeferrals == 1, "withdrawn change");
        sender.Probe.changed++;
        sender.Send(3, capacity: 26);
        sender.Probe.changedEnabled = false;
        sender.Send(4);
        Check(!stats.Pending, "disabled");
        sender.Probe.changedEnabled = true;
        sender.Send(5);
        Check(stats.UpdateInterval.Count == 0, "disabled gap");
        for (int i = 1; i <= 128; i++)
        {
            sender.Probe.changed++;
            sender.Send(5 + i - i * .001, capacity: 26);
            sender.Send(5 + i);
        }
        Check(stats.SendDelay.Count == 128 && stats.SendDelay.P95Ms == 122 &&
            stats.SendDelay.P99Ms == 127 && stats.SendDelay.MaxMs == 500, "delay window");
        Check(stats.UpdateInterval.Count == 128 && stats.UpdateInterval.P99Ms == 1000, "send cadence");
    }

    private static void FitRemainingPayload()
    {
        using var sender = new Sender();
        var probe = sender.Probe;
        probe.bytesEnabled = true;
        probe.bytes = new byte[50];
        probe.fieldCompression.mode = FieldCompressionMode.Profile;
        probe.fieldCompression.profile = CompressionProviders.FindDefault<TSMPFieldCompression>("test.repeated-byte");
        var option = new FieldCompressionOverride { key = "bytes" };
        probe.fieldCompression.fields = new[] { option };
        uint id = Hash("bytes");
        const int cap = 8 + 10 + 7 + 9;
        Check(sender.Send(0, capacity: cap).Count == 0, "unexpected default retry");
        sender.State.FitRemainingPayload = true;
        Check(sender.Send(.1, false, cap)[id].Length == 9, "fit");
        var stats = Enumerable.Range(0, sender.State.FieldCount).Select(sender.State.GetFieldStatistics)
            .Single(s => s.VariableHash == id);
        Check(stats.Fitted == 0 && sender.Send(.2, capacity: cap)[id].Length == 9, "commit");
        Check(stats.Fitted == 1 && stats.LastBytes == 9 && sender.Send(.3).Count == 0, "unchanged");
        probe.bytes = Enumerable.Repeat((byte)2, 50).ToArray();
        Check(sender.Send(.4, capacity: cap - 1).Count == 0 && sender.Send(.5)[id].Length == 10, "defer");
        option.maxBytes = 8;
        Check(sender.Send(.6).Count == 0 && stats.RejectedWithLimit == 1, "explicit limit");
        Check(stats.FrameDeferrals == 2 && stats.Fitted == 1 && probe.captures == 7, "counts");
        Check(stats.SendDelay.MaxMs == 200 && stats.Pending, "fit, reject and failed output delays");
    }

    private static void CompressedFields()
    {
        using var sender = new Sender();
        using var receiver = new DecoderFieldCompression();
        var probe = sender.Probe;
        var profile = CompressionProviders.FindDefault<TSMPFieldCompression>("test.repeated-byte");
        Check(profile != null, "discovery");
        probe.bytesEnabled = probe.prefixEnabled = probe.highEnabled = true;
        probe.used = 20;
        probe.prefix[20] = 1;
        probe.bytes = Enumerable.Repeat((byte)37, 55).ToArray();
        var option = new FieldCompressionOverride { key = "bytes" };
        var settings = probe.fieldCompression;
        settings.mode = FieldCompressionMode.Profile;
        settings.profile = profile;
        settings.fields = new[] { option };
        uint id = Hash("bytes");
        var first = sender.Send(0, false);
        var stats = Enumerable.Range(0, sender.State.FieldCount).Select(sender.State.GetFieldStatistics)
            .Single(s => s.VariableHash == id && s.NetworkId == 1);
        Check(stats.Sent == 0 && stats.Rejected == 0, "uncommitted packet counted");
        Check(first[Hash("prefix")].Length == 9 && first[Hash("prefix")][7] == 20, "prefix length");
        var packet = sender.Send(.1)[id];
        Check(packet.SequenceEqual(first[id]) && packet.Length == 9 && sender.Send(.2).Count == 1, "retry and changed");
        Check(stats.Sent == 1 && stats.Compressed == 1 && stats.LastBytes == 9, "duplicate or skipped send counted");
        bool Read(out object value) => receiver.TryRead(probe, 0, "bytes", id, packet, 0, packet.Length, out value);
        Check(Read(out object restored) && ((byte[])restored).SequenceEqual(probe.bytes), "roundtrip");
        packet[7] = 0;
        Check(!Read(out _) && ((byte[])restored)[0] == 37, "broken body");
        packet[7] = 55;
        packet[3] ^= 1;
        Check(!Read(out _), "format");
        packet[3] ^= 1;
        option.mode = FieldCompressionMode.None;
        Check(!Read(out _) && sender.Send(.3)[id].Length == 55, "none");
        option.mode = FieldCompressionMode.Default;
        option.maxBytes = 8;
        Check(!Read(out _) && sender.Send(.4).Count == 1 && sender.State.DeferredCount == 1, "field limit");
        Check(stats.Rejected == 1 && stats.RejectedWithLimit == 1 && stats.ByteLimit == 8, "limit counters");
        option.maxBytes = 0;
        probe.bytes[0]++;
        option.fallbackToStandard = false;
        Check(sender.Send(.5).Count == 1, "strict");
        option.fallbackToStandard = true;
        Check(sender.Send(.6)[id].SequenceEqual(probe.bytes), "fallback");
        probe.bytes = new byte[4];
        Check(sender.Send(.7)[id].Length == 4, "expansion");
        profile.Invalidate();
        probe.bytes = new byte[35];
        Check(sender.Send(.8)[id].Length == 9 && Read(out _), "revision");
        Check(stats.Sent == 5 && stats.Compressed == 2 && stats.StandardFallbacks == 2 &&
            stats.Rejected == 2 && stats.RejectedWithLimit == 1 && stats.FrameDeferrals == 0, "field counters");
        Check(stats.TotalBytes == 132 && stats.PeakBytes == 55 && stats.LastBytes == 9, "wrapper accounting");
        sender.State.Reset();
        Check(sender.State.FieldCount == 0, "stale statistics after reset");
    }

    private static void CompressionInspector()
    {
        var a = Create("First");
        var b = Create("Second");
        var assign = Type.GetType("K13A.TSMP.Editor.FieldCompressionInspector, K13A.TSMP.Core.Editor", true)
            .GetMethod("Assign", BindingFlags.NonPublic | BindingFlags.Static);
        string path = AssetDatabase.GenerateUniqueAssetPath("Assets/CompressionSelection.prefab");
        try
        {
            b.fieldCompression.fields = new[] { new FieldCompressionOverride { key = "other", maxBytes = 20 } };
            void Select(string key) => assign.Invoke(null, new object[] { new Object[] { a, b }, key, FieldCompressionMode.None, null });
            Undo.IncrementCurrentGroup();
            Select(null);
            Select("bytes");
            Undo.FlushUndoRecordObjects();
            Check(a.fieldCompression.mode == FieldCompressionMode.None && b.fieldCompression.mode == FieldCompressionMode.None &&
                b.fieldCompression.Find("bytes").mode == FieldCompressionMode.None &&
                b.fieldCompression.Find("bytes").maxBytes == 0 && b.fieldCompression.Find("other").maxBytes == 20, "multi-edit");
            Undo.PerformUndo();
            Check(a.fieldCompression.mode == FieldCompressionMode.Default && b.fieldCompression.Find("bytes") == null, "undo");
            Select("bytes");
            var prefab = PrefabUtility.SaveAsPrefabAsset(a.gameObject, path);
            var instance = (GameObject)PrefabUtility.InstantiatePrefab(prefab);
            var settings = instance.GetComponent<TransSyncSchedulingProbe>().fieldCompression;
            Check(settings.Find("bytes").mode == FieldCompressionMode.None && settings.Find("bytes").fallbackToStandard, "prefab");
            Object.DestroyImmediate(instance);
        }
        finally
        {
            AssetDatabase.DeleteAsset(path);
            Object.DestroyImmediate(a.gameObject);
            Object.DestroyImmediate(b.gameObject);
        }
    }
#endif

    private static void Changes()
    {
        using (var s = new Sender())
        {
            s.Probe.changedEnabled = s.Probe.bytesEnabled = s.Probe.textEnabled = true;
            Check(s.Send(0).Count == 3, "First sample missing");
            Check(s.Send(.01).Count == 0, "Unchanged fields resent");
            s.Probe.bytes[1] = 9;
            s.Probe.text = "\U0001F441\uFE0F\U0001F441\uFE0F";
            var values = s.Send(.02);
            Check(values.Count == 2 && values[Hash("bytes")][1] == 9, "Array mutation not captured");
            Check(System.Text.Encoding.UTF8.GetString(values[Hash("text")]) == s.Probe.text, "Unicode changed");
            s.Probe.bytes = new byte[] { 1, 9, 3 };
            Check(s.Send(.03).Count == 0, "Equal array instance triggered send");
            s.Probe.bytes = new byte[0];
            Check(s.Send(.04)[Hash("bytes")].Length == 0, "Empty array lost");
            s.Probe.bytes = null;
            Check(s.Send(.05).Count == 0, "Wire-equivalent null differs from empty");
            s.Probe.changed++;
            Check(s.Send(.06).Count == 1, "Scalar change lost");
            Check(s.Probe.captures == 7, "BeforeEncode did not run exactly once per attempt");
        }
    }
    private sealed class TestContext : FieldCompressionContext
    {
        public override int MaxPacketSize => 8;
        public override bool IsLossless => false;
        public override float MaxError => .1f;
        public override bool TryCompress(object value, int count, byte[] destination, int offset, int capacity, out int written)
            => throw new NotSupportedException();
        public override bool TryDecompress(byte[] source, int offset, int length, out object value)
            => throw new NotSupportedException();
    }

    private static void CompressedWire()
    {
        const uint hash = 0x12345678u;
        var bytes = new byte[32];
        int at = NetworkFrameWriter.BeginVariableValue(bytes, 2, hash, (int)NetworkValueType.Compressed);
        Check(CompressionPacket.TryWriteFieldHeader(bytes, at, 13, 0x43444E41u), "write");
        bytes[at + 7] = 99;
        int end = at + 8;
        Check(NetworkFrameWriter.EndVariableValue(bytes, 2, end), "length");
        Check(bytes.Skip(2).Take(15).SequenceEqual(new byte[] {
            120, 86, 52, 18, 16, 8, 0, 13, 128, 1, 65, 78, 68, 67, 99
        }), "unexpected datagram");
        Check(NetworkFrameReader.TryReadVariableEntry(bytes, 2, end, out var id, out int type,
            out int offset, out int length, out int next) && id == hash && next == end &&
            type == 16 && offset == at && length == 8, "frame reader");
        Check(CompressionPacket.TryReadFieldHeader(bytes, at, length, out int source, out uint format) &&
            source == 13 && format == 0x43444E41u, "read");
        Check(!NetworkValueCodec.IsValueLengthValid(type, length) &&
            !NetworkFrameReader.TryReadRpcArgument(bytes, 6, end, out _, out _, out _, out _), "legacy / RPC isolation");
        Check(!NetworkFrameReader.TryReadVariableEntry(bytes, 2, end - 1, out _, out _, out _, out _, out _), "truncated");
        foreach (int bad in new[] { -1, 0, 7, 24, int.MaxValue })
            Check(!CompressionPacket.TryReadFieldHeader(bytes, at, bad, out _, out _), "bounds");
        foreach (int index in new[] { 0, 1, 2 })
        {
            byte valid = bytes[at + index];
            bytes[at + index] = 16;
            Check(!CompressionPacket.TryReadFieldHeader(bytes, at, length, out _, out _), "invalid field header");
            bytes[at + index] = valid;
        }
        Array.Clear(bytes, at + 3, 4);
        Check(!CompressionPacket.TryReadFieldHeader(bytes, at, length, out _, out _), "zero format");
    }

    private static void CompressionContracts()
    {
        var meta = TransSyncMetadata.GetOrCreate(null, typeof(TransSyncSchedulingProbe));
        Check(meta.PreferredCompression == "test.absent" &&
            CompressionProviders.FindDefault<TSMPFieldCompression>(meta.PreferredCompression) == null, "missing provider");
        var bytes = meta.Fields.Single(x => x.Sync.Key == "bytes");
        var test = new TestContext();
        var descriptor = new CompressionFieldDescriptor("bytes", bytes.ValueType, bytes.Compression);
        Check(descriptor.Capacity == 1000 && !descriptor.Accepts(test), "lossless");
        Check(meta.Fields.Single(x => x.Sync.Key == "text").Compression == null, "unmarked");
        foreach (float error in new[] { 0f, .01f, .1f, 1f })
        {
            var policy = new CompressableAttribute { MaxError = error };
            Check(new CompressionFieldDescriptor("float", NetworkValueType.Float32, policy).Accepts(test)
                == (error >= .1f), "error bound");
        }
    }

    private static void Compression()
    {
        const uint format = 0x90807060u;
        byte[] packet = new byte[7];
        Check(!CompressionPacket.TryWriteHeader(new byte[6], format), "Missing body");
        Check(!CompressionPacket.TryWriteHeader(packet, 0), "Reserved format");
        Check(CompressionPacket.TryWriteHeader(packet, format), "Write failed");
        Check(packet.SequenceEqual(new byte[] { 128, 1, 96, 112, 128, 144, 0 }), "Wire order");
        Check(CompressionPacket.Matches(packet, 7, format), "Wrong marker");
        Check(!CompressionPacket.Matches(packet, 6, format) && !CompressionPacket.Matches(packet, 8, format), "Length check");
        Check(!CompressionPacket.Matches(packet, 7, format + 1), "Wrong provider accepted");
        packet[1]++;
        Check(!CompressionPacket.Matches(packet, 7, format), "Wrong version accepted");
        var ids = new[] { HumanBodyBones.Head, HumanBodyBones.Neck };
        var layout = new PoseLayout(ids, HumanoidRootSyncSpace.Local);
        ids[1] = HumanBodyBones.Head;
        Check(layout[1] == HumanBodyBones.Neck, "Mutable layout");
        try { new PoseLayout(ids, HumanoidRootSyncSpace.Local); }
        catch (ArgumentException) { return; }
        throw new InvalidOperationException("Duplicate bones accepted");
    }

    private static void Prefix()
    {
        using (var s = new Sender())
        {
            var probe = s.Probe;
            probe.prefixEnabled = true;
            probe.used = 4;
            probe.prefix[3] = 9;
            uint key = Hash("prefix");
            Check(s.Send(0, capacity: 29)[key].SequenceEqual(new byte[] { 0, 0, 0, 9 }), "Prefix did not fit exactly");
            probe.prefix[4] = 7;
            Check(s.Send(.01).Count == 0, "Trailing bytes triggered a send");
            probe.used = 5;
            Check(s.Send(.02, capacity: 29).Count == 0, "Length change exceeded capacity");
            Check(s.Send(.03)[key].Length == 5, "Deferred prefix missing");
            probe.used = -1;
            probe.highEnabled = true;
            Check(s.Send(.04).Keys.Single() == Hash("high"), "Failed prefix blocked a good field");
            probe.used = probe.prefix.Length + 1;
            Check(!s.Send(.05).ContainsKey(key), "Invalid prefix was sent");
            probe.used = 5;
            Check(s.Send(.06)[key][4] == 7, "Recovery did not retry a previously sent value");
            probe.used = 0;
            Check(s.Send(.07)[key].Length == 0, "Empty prefix missing");
        }
    }

    private static void Intervals()
    {
        using (var s = new Sender())
        {
            s.Probe.pacedEnabled = s.Probe.pollEnabled = true;
            Check(s.Send(0).Count == 2, "Initial interval delayed first sample");
            s.Probe.paced = 71;
            Check(s.Send(.1).Count == 0, "Minimum interval ignored");
            s.Probe.paced = 72;
            var values = s.Send(.25);
            Check(values.Count == 2 && Binary.ReadInt32LE(values[Hash("paced")], 0) == 72, "Intermediate instead of latest value sent");
            values = s.Send(.5);
            Check(values.Count == 1 && values.ContainsKey(Hash("poll")), "Poll/change modes are indistinguishable");
        }
    }
    private static void Refresh()
    {
        using (var s = new Sender())
        {
            s.Probe.pacedEnabled = true;
            s.Send(0);
            Check(s.Send(.15, refresh: .1f).Count == 0, "Refresh violated interval");
            Check(s.Send(.25, refresh: .1f).Count == 1, "Refresh did not resend unchanged value");
            Check(s.Send(100, refresh: 0).Count == 0, "Zero refresh was not disabled");
            Check(s.Send(-1).Count == 1, "Clock restart did not invalidate timestamps");
        }
    }
    private static void Priority()
    {
        using (var s = new Sender())
        {
            s.Probe.lowEnabled = true;
            var other = Create("High priority second object");
            other.networkId = 2;
            other.highEnabled = true;
            s.Sources.Add(other);
            var values = s.Send(0, capacity: 29);
            Check(values.Count == 1 && values.ContainsKey(Hash("high")), "Priority applied only within a behaviour");
            Check(s.State.DeferredCount == 1, "Deferred field was not reported");
#if !UDONSHARP
            var stats = Enumerable.Range(0, s.State.FieldCount).Select(s.State.GetFieldStatistics)
                .Single(entry => entry.NetworkId == 1 && entry.Key == "low");
            Check(stats.FrameDeferrals == 1 && stats.Rejected == 0 && stats.Sent == 0, "frame deferral counters");
#endif
            other.highEnabled = false;
            Check(s.Send(.01, capacity: 29).ContainsKey(Hash("low")), "Deferred field was marked sent");
        }
    }

    private static void ComponentModes()
    {
        using (var s = new Sender())
        {
            Check(s.Probe.sendMode == SendMode.Default, "New components changed the default policy");
            s.Probe.changedEnabled = s.Probe.pollEnabled = true;
            Check(s.Send(0).Count == 2, "Default first send missing");
            Check(s.Send(.25).Keys.Single() == Hash("poll"), "Default ignored field attributes");
            s.Probe.sendMode = SendMode.OnChange;
            Check(s.Send(.5).Count == 0, "On Change did not override SendOnChange=false");
            Check(s.Send(.75, refresh: .5f).Count == 2, "On Change lost unchanged-value refresh");
            s.Probe.sendMode = SendMode.Always;
            Check(s.Send(.8).Keys.Single() == Hash("changed"), "Always bypassed the minimum interval");
            Check(s.Send(1).Count == 2, "Always did not resend unchanged values");
            s.Probe.sendMode = SendMode.Default;
            Check(s.Send(1.25).Keys.Single() == Hash("poll"), "Default did not restore field attributes");
            s.Probe.sendMode = (SendMode)99;
            Check(s.Send(1.5).Keys.Single() == Hash("poll"), "Unknown policy did not fall back to Default");
            s.Probe.sendMode = SendMode.Always;
            s.Probe.changedEnabled = false;
            Check(s.Send(1.75).Keys.Single() == Hash("poll"), "Always sent a disabled field");
            s.Probe.enabled = false;
            Check(s.Send(2).Count == 0, "Always sent a disabled component");
        }
        using (var s = new Sender())
        {
            s.Probe.sendMode = SendMode.Always;
            s.Probe.pacedEnabled = true;
            Check(s.Send(0, false).Count == 1 && s.Send(.01, false).Count == 1, "Always consumed failed output");
            s.Send(.02);
            s.Probe.sendMode = SendMode.OnChange;
            s.Probe.paced++;
            Check(s.Send(.1).Count == 0, "Changing mode reset the minimum interval");
            Check(s.Send(.28).Count == 1, "Mode switch lost the latest changed value");
        }
    }

    private static void IndependentModes()
    {
        using (var s = new Sender())
        {
            s.Probe.changedEnabled = true;
            s.Probe.sendMode = SendMode.Always;
            var other = Create("Independent mode source");
            other.networkId = 2;
            other.pollEnabled = true;
            other.sendMode = SendMode.OnChange;
            s.Sources.Add(other);
            Check(s.Send(0).Count == 2, "Independent first samples missing");
            Check(s.Send(.25).Keys.Single() == Hash("changed"), "One component changed another's mode");
            s.Probe.sendMode = SendMode.OnChange;
            other.sendMode = SendMode.Always;
            Check(s.Send(.5).Keys.Single() == Hash("poll"), "Live per-component mode switch failed");
            var metadata = TransSyncMetadata.GetOrCreate(null, typeof(TransSyncSchedulingProbe)).Fields;
            Check(metadata.Single(f => f.FieldInfo.Name == "changed").Sync.SendOnChange
                && !metadata.Single(f => f.FieldInfo.Name == "poll").Sync.SendOnChange, "Mode override mutated shared attribute metadata");
        }
    }

    private static void ModeInspector()
    {
        var first = Create("Mode inspector first");
        var second = Create("Mode inspector second");
        try
        {
            var serialized = new SerializedObject(new Object[] { first, second });
            var property = serialized.FindProperty("sendMode");
            Check(property != null && property.propertyType == SerializedPropertyType.Enum, "Send Mode is not a serialized enum");
            Check(property.enumDisplayNames.SequenceEqual(new[] { "Default", "On Change", "Always" }), "Dropdown labels differ");
            Undo.IncrementCurrentGroup();
            property.enumValueIndex = (int)SendMode.Always;
            serialized.ApplyModifiedProperties();
            Undo.FlushUndoRecordObjects();
            Check(first.sendMode == SendMode.Always && second.sendMode == SendMode.Always, "Multi-edit failed");
#if UDONSHARP
            Check(EncoderUdonBindingRuntime.GetSendMode(UdonSharpEditorUtility.GetBackingUdonBehaviour(first)) == (int)SendMode.Always, "SDK Editor read stale backing mode instead of proxy");
#endif
            Undo.PerformUndo();
            Check(first.sendMode == SendMode.Default && second.sendMode == SendMode.Default, "Undo failed");
        }
        finally
        {
            Object.DestroyImmediate(first.gameObject);
            Object.DestroyImmediate(second.gameObject);
        }
    }
    private static void Fairness()
    {
        using (var s = new Sender())
        {
            s.Probe.highEnabled = s.Probe.peerEnabled = true;
            uint a = s.Send(0, capacity: 29).Keys.Single();
            uint b = s.Send(.01, capacity: 29).Keys.Single();
            Check(a != b && s.Send(.02, capacity: 29).Keys.Single() == a, "Equal-priority fields starved");
        }
    }
    private static void FailedOutput()
    {
        using (var s = new Sender())
        {
            s.Probe.pacedEnabled = true;
            Check(s.Send(0, false).Count == 1 && s.Send(.01, false).Count == 1, "Failed first frame was marked sent");
            s.Probe.paced = 88;
            Check(Binary.ReadInt32LE(s.Send(.02)[Hash("paced")], 0) == 88, "Retry used stale candidate");
            s.Probe.paced = 99;
            Check(s.Send(.26).Count == 0, "Interval did not start at output success");
            Check(s.Send(.28).ContainsKey(Hash("paced")), "Latest value lost after failed frame");
        }
    }
    private static void Reconfigure()
    {
        using (var s = new Sender())
        {
            s.Probe.changedEnabled = true;
            s.Send(0);
            s.Probe.changedEnabled = false;
            Check(s.Send(.1).Count == 0, "Disabled field sent");
            s.Probe.changedEnabled = true;
            Check(s.Send(.2).Count == 1, "Reenabled field did not send initial state");
            s.Probe.networkId = 9;
            Check(s.Send(.3).Count == 1, "ID change inherited old send state");
        }
    }
    private static void Capacity()
    {
        using (var s = new Sender())
        {
            s.Probe.bytesEnabled = s.Probe.changedEnabled = true;
            s.Probe.bytes = new byte[512];
            s.Rpcs.Add(new EncoderNativeFrameBuilder.QueuedRpc { NetworkId = 1, RpcHash = 123, Arguments = new object[] { "Toggle", 1 }, RepeatsRemaining = 1 });
            var values = s.Send(0, capacity: 70);
            Check(s.RpcCount == 1 && values.ContainsKey(Hash("changed")), "Large variable starved RPC or smaller variable");
            Check(!values.ContainsKey(Hash("bytes")) && s.State.DeferredCount == 1, "Oversized variable was truncated");
        }
    }
    private static void InvalidIntervals()
    {
        foreach (float value in new[] { -1f, float.NaN, float.PositiveInfinity, float.NegativeInfinity })
            Check(TransSyncSendScheduler.NormalizeInterval(value) == 0 && TransSyncSendScheduler.IsDue(true, 1, 1, value), "Invalid interval blocked sending");
    }
    private static void Metadata()
    {
        using (var s = new Sender())
        {
            s.Probe.highEnabled = s.Probe.pacedEnabled = true;
            s.Probe.prefixEnabled = true;
            TransSyncBindingSnapshot snapshot = TransSyncBindingSnapshotBuilder.Build(false);
            Check(snapshot.LengthFields[Array.IndexOf(snapshot.FieldNames, "prefix")] == "used", "Snapshot lost LengthBy");
            int high = Array.IndexOf(snapshot.FieldNames, "high");
            int paced = Array.IndexOf(snapshot.FieldNames, "paced");
            Check(high >= 0 && paced >= 0 && snapshot.Priorities[high] == 100 && !snapshot.SendOnChange[high]
                && snapshot.MinSendIntervals[paced] == .25f && snapshot.SendOnChange[paced], "Snapshot lost scheduling metadata");
            var owner = new GameObject("Scheduling encoder");
#if UDONSHARP
            var encoder = owner.AddUdonSharpComponent<TSMPEncoder>();
#else
            var encoder = owner.AddComponent<TSMPEncoder>();
#endif
            encoder.autoEncode = false;
            var method = typeof(K13A.TSMP.Editor.TransSyncBindingBuilder).GetMethod("AssignEncoderBindings", BindingFlags.NonPublic | BindingFlags.Static);
            method.Invoke(null, new object[] { encoder, s.Sources.ToArray(), 0 });
            high = Array.IndexOf(encoder.bindingFieldNames, "high");
            paced = Array.IndexOf(encoder.bindingFieldNames, "paced");
            Check(encoder.bindingLengthFields[Array.IndexOf(encoder.bindingFieldNames, "prefix")] == "used", "Editor lost LengthBy");
            Check(encoder.bindingPriorities[high] == 100 && !encoder.bindingSendOnChange[high] && encoder.bindingMinSendIntervals[paced] == .25f, "Editor builder lost scheduling metadata");
            Object.DestroyImmediate(owner);
        }
    }

    private static Dictionary<uint, byte[]> ReadValues(byte[] payload, int length)
    {
        var values = new Dictionary<uint, byte[]>();
        int messages = Binary.ReadUInt16LE(payload, 2);
        int offset = 8;
        for (int m = 0; m < messages; m++)
        {
            int end = offset + 8 + Binary.ReadUInt16LE(payload, offset + 6);
            Check(end <= length, "Message exceeds payload");
            if (payload[offset + 2] == NetworkFrameProtocol.MessageTypeVariableState)
            {
                int fields = Binary.ReadUInt16LE(payload, offset + 8);
                Check(fields > 0, "Empty VariableState emitted");
                int cursor = offset + 10;
                for (int f = 0; f < fields; f++)
                {
                    uint hash = Binary.ReadUInt32LE(payload, cursor);
                    int size = Binary.ReadUInt16LE(payload, cursor + 5);
                    Check(cursor + 7 + size <= end, "Value exceeds message");
                    values.Add(hash, payload.Skip(cursor + 7).Take(size).ToArray());
                    cursor += 7 + size;
                }
                Check(cursor == end, "Unexpected message tail");
            }
            offset = end;
        }
        Check(offset == length, "Unexpected payload tail");
        return values;
    }

#if !UDONSHARP
    private static void ManualWrites()
    {
        var source = Create("Manual writer");
        var owner = new GameObject("Manual encoder");
        var encoder = owner.AddComponent<TSMPEncoder>();
        encoder.autoEncode = false;
        var codecOwner = (GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>(
            "Packages/com.kibalab.tsmp.codec.luma4/Runtime/Codec_Luma4.prefab"));
        var output = new RenderTexture(640, 360, 0, RenderTextureFormat.ARGB32);
        try
        {
            output.Create();
            encoder.output = output;
            encoder.selectedCodec = codecOwner.GetComponent<TSMPCodec>();
            encoder.networkBehaviours = new TSMPNetworkBehaviour[] { source };
            encoder.transSyncRefreshInterval = 0;
            source.networkId = 1;
            source.transRpcEncoder = encoder;
            source.manualWrite = source.changedEnabled = true;
            encoder.EncodeNow();
            Check(source.manualWritten && encoder.frameIndex == 1, "Manual API lost its open message context");
            var values = ReadValues((byte[])typeof(TSMPEncoder).GetField("_encodedPayload", Private).GetValue(encoder), encoder.payloadBytes);
            Check(values.Count == 2 && values[1234].SequenceEqual(new byte[] { 1, 2, 3 }), "Manual/automatic fields were not both written");
            encoder.EncodeNow();
            values = ReadValues((byte[])typeof(TSMPEncoder).GetField("_encodedPayload", Private).GetValue(encoder), encoder.payloadBytes);
            Check(encoder.frameIndex == 2 && values.Count == 1 && values.ContainsKey(1234), "Manual write was change-filtered");
        }
        finally
        {
            Object.DestroyImmediate(source.gameObject);
            Object.DestroyImmediate(owner);
            Object.DestroyImmediate(codecOwner);
            Object.DestroyImmediate(output);
        }
    }
#endif

    private static void Test(string name, Action action)
    {
        try { action(); Results.Add("PASS " + name); }
        catch (Exception exception) { failed = true; Results.Add("FAIL " + name + "\n" + exception); }
    }
    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
    private static void Finish()
    {
        File.WriteAllText(Environment.GetEnvironmentVariable("TSMP_VALIDATION_RESULT"), (failed ? "FAIL" : "PASS") + "\nUnity=" + Application.unityVersion + "\n" + string.Join("\n", Results));
        if (failed) throw new InvalidOperationException("TransSync scheduling validation failed");
    }

#if UDONSHARP
    public static void RunVm()
    {
        EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        const string path = "Assets/Validation/TransSync/TransSyncSchedulingProbe.asset";
        var asset = AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(path);
        if (asset == null)
        {
            asset = ScriptableObject.CreateInstance<UdonSharpProgramAsset>();
            asset.sourceCsScript = AssetDatabase.LoadAssetAtPath<MonoScript>("Assets/Validation/TransSync/Runtime/TransSyncSchedulingProbe.cs");
            AssetDatabase.CreateAsset(asset, path);
        }
        bool compileError = false;
        Application.LogCallback callback = (message, stack, type) =>
        {
            if (type == LogType.Error || type == LogType.Exception || type == LogType.Assert) compileError = true;
        };
        Application.logMessageReceived += callback;
        try { UdonSharpCompilerV1.CompileSync(new UdonSharpCompileOptions { IsEditorBuild = false }); }
        finally { Application.logMessageReceived -= callback; }
        Check(!compileError, "Udon client compilation failed");
        AssetDatabase.SaveAssets();
        SessionState.SetBool("TSMP.TransSync.Vm", true);
        AttachVm();
        EditorApplication.isPlaying = true;
    }

    [InitializeOnLoadMethod]
    private static void AttachVm()
    {
        if (!SessionState.GetBool("TSMP.TransSync.Vm", false)) return;
        EditorApplication.playModeStateChanged -= VmEnteredPlay;
        EditorApplication.playModeStateChanged += VmEnteredPlay;
    }

    private static void VmEnteredPlay(PlayModeStateChange state)
    {
        if (state != PlayModeStateChange.EnteredPlayMode) return;
        SessionState.SetBool("TSMP.TransSync.Vm", false);
        EditorApplication.playModeStateChanged -= VmEnteredPlay;
        EditorApplication.delayCall += () =>
        {
            Test("Real Udon Encoder scheduling, snapshots, intervals, capacity and field bridge", VerifyVm);
            try { Finish(); }
            finally { EditorApplication.Exit(failed ? 1 : 0); }
        };
    }

    private sealed class VmProgram
    {
        public readonly IUdonProgram Program;
        public readonly IUdonVM Vm;
        public readonly UdonBehaviour Backing;
        public VmProgram(string path)
        {
            var asset = AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(path);
            asset.UpdateProgram();
            Program = asset.GetRealProgram();
            Check(Program != null && Program.ByteCode.Length > 0, "Missing client bytecode: " + path);
            Vm = UdonEditorManager.Instance.ConstructUdonVM();
            Vm.LoadProgram(Program);
            Backing = new GameObject(asset.name + " VM").AddComponent<UdonBehaviour>();
            var type = typeof(UdonBehaviour);
            Check((bool)type.GetMethod("ResolveUdonHeapReferences", Private).Invoke(Backing, new object[] { Program.SymbolTable, Program.Heap }), "Heap references unresolved");
            type.GetField("_program", Private).SetValue(Backing, Program);
            type.GetField("_udonVM", Private).SetValue(Backing, Vm);
            type.GetField("_udonManager", Private).SetValue(Backing, UdonManager.Instance);
        }
        public void Set<T>(string name, T value)
        {
            Program.Heap.SetHeapVariable(Program.SymbolTable.GetAddressFromSymbol(name), value, typeof(T));
        }
        public T Get<T>(string name) => (T)Program.Heap.GetHeapVariable(Program.SymbolTable.GetAddressFromSymbol(name));
        public void Call(string name)
        {
            Vm.SetProgramCounter(Program.EntryPoints.GetAddressFromSymbol(name));
            Check(Vm.Interpret() == 0, "Udon VM event failed: " + name);
        }
    }

    private static void ConfigureVm(VmProgram encoder, VmProgram source, string[] fields, int[] priorities, bool[] changes, float[] intervals)
    {
        encoder.Set("bindingTargets", new Component[0]);
        encoder.Set("bindingUdonTargets", fields.Select(unused => source.Backing).ToArray());
        encoder.Set("bindingNetworkIds", fields.Select(unused => (ushort)1).ToArray());
        encoder.Set("bindingVariableHashes", fields.Select(Hash).ToArray());
        var metadata = TransSyncMetadata.GetOrCreate(null, typeof(TransSyncSchedulingProbe)).Fields;
        encoder.Set("bindingValueTypes", fields.Select(name => (byte)metadata.Single(f => f.FieldInfo.Name == name).ValueType).ToArray());
        encoder.Set("bindingFieldNames", fields);
        encoder.Set("bindingLengthFields", fields.Select(name => metadata.Single(f => f.FieldInfo.Name == name).Sync.LengthBy ?? "").ToArray());
        encoder.Set("bindingDirections", new int[fields.Length]);
        encoder.Set("bindingPriorities", priorities);
        encoder.Set("bindingSendOnChange", changes);
        encoder.Set("bindingMinSendIntervals", intervals);
    }

    private static Dictionary<uint, byte[]> EncodeVm(VmProgram encoder)
    {
        encoder.Call("ClearFrame");
        uint before = encoder.Get<uint>("frameIndex");
        encoder.Call("EncodeNow");
        Check(string.IsNullOrEmpty(encoder.Get<string>("lastError")), encoder.Get<string>("lastError"));
        if (encoder.Get<uint>("frameIndex") == before)
            return new Dictionary<uint, byte[]>();
        return ReadValues(encoder.Get<byte[]>("_payloadBytes"), encoder.Get<int>("payloadBytes"));
    }

    private static void VerifyVm()
    {
        var source = new VmProgram("Assets/Validation/TransSync/TransSyncSchedulingProbe.asset");
        var encoder = new VmProgram("Packages/com.kibalab.tsmp.core/Runtime/Encoder/TSMPEncoder.asset");
        var output = new RenderTexture(640, 360, 0, RenderTextureFormat.ARGB32);
        output.Create();
        encoder.Set("output", output);
        encoder.Set("autoEncode", false);
        encoder.Set("clearAfterEncode", false);
        encoder.Set("debugLog", false);
        encoder.Set("transSyncRefreshInterval", 0f);
        encoder.Set("codecId", 0);
        encoder.Call("_onEnable");
        ConfigureVm(encoder, source, new[] { "prefix", "low" }, new int[2], new[] { true, false }, new float[2]);
        source.Set("used", 2);
        source.Set("prefix", new byte[] { 4, 2, 0 });
        Check(EncodeVm(encoder)[Hash("prefix")].SequenceEqual(new byte[] { 4, 2 }), "VM prefix");
        source.Get<byte[]>("prefix")[2] = 9;
        Check(EncodeVm(encoder).Keys.Single() == Hash("low"), "VM prefix suffix changed");
        source.Set("used", 4);
        Check(EncodeVm(encoder).Keys.Single() == Hash("low"), "VM invalid prefix");
        encoder.Set("bindingLengthFields", new[] { "bytes", "" });
        Check(EncodeVm(encoder).Keys.Single() == Hash("low"), "VM invalid length type");
        encoder.Set("bindingLengthFields", new[] { "used", "" });
        source.Set("used", 2);
        Check(EncodeVm(encoder)[Hash("prefix")].Length == 2, "VM prefix retry");
        source.Set("used", 0);
        Check(EncodeVm(encoder)[Hash("prefix")].Length == 0, "VM empty prefix");
        Check(source.Get<int>("captures") == 6, "VM prefix capture count");
        source.Set("captures", 0);
        Results.Add("PASS Udon byte prefixes, length changes, invalid count and retry");
        ConfigureVm(encoder, source, new[] { "changed", "bytes", "text" }, new[] { 0, 0, 0 }, new[] { true, true, true }, new float[3]);
        Check(EncodeVm(encoder).Count == 3, "Udon initial fields missing");
        Check(EncodeVm(encoder).Count == 0, "Udon unchanged fields resent");
        byte[] raw = source.Get<byte[]>("bytes");
        raw[1] = 42;
        source.Set("text", "\U0001F441\uFE0F");
        var values = EncodeVm(encoder);
        Check(values.Count == 2 && values[Hash("bytes")][1] == 42, "Udon array alias/change detection failed");
        Check(System.Text.Encoding.UTF8.GetString(values[Hash("text")]) == "\U0001F441\uFE0F", "Udon Unicode corrupted");
        Check(source.Get<int>("captures") == 3, "Udon before-encode event not dispatched once per source");
        Results.Add("PASS Udon scalar/string/array scheduling and real cross-behaviour field/event calls");

        ConfigureVm(encoder, source, new[] { "changed", "poll" }, new int[2], new[] { true, false }, new float[2]);
        Check(EncodeVm(encoder).Count == 2 && EncodeVm(encoder).Keys.Single() == Hash("poll"), "Udon Default ignored field modes");
        source.Set("sendMode", (int)SendMode.OnChange);
        Check(EncodeVm(encoder).Count == 0, "Udon On Change did not suppress polling field");
        encoder.Set("transSyncRefreshInterval", 1f);
        double[] refreshTimes = encoder.Get<double[]>("_sendLastTimes");
        for (int i = 0; i < refreshTimes.Length; i++) refreshTimes[i] = Time.realtimeSinceStartupAsDouble - 2;
        Check(EncodeVm(encoder).Count == 2, "Udon On Change lost refresh");
        encoder.Set("transSyncRefreshInterval", 0f);
        source.Set("sendMode", (int)SendMode.Always);
        int captures = source.Get<int>("captures");
        Check(EncodeVm(encoder).Count == 2 && EncodeVm(encoder).Count == 2, "Udon Always suppressed unchanged fields");
        Check(source.Get<int>("captures") == captures + 2 && encoder.Get<int>("_beforeEncodeTargetCount") == 1
            && encoder.Get<int[]>("_beforeEncodeSendModes")[0] == (int)SendMode.Always, "Udon per-source capture/mode cache failed");
        source.Set("sendMode", (int)SendMode.Default);
        Check(EncodeVm(encoder).Keys.Single() == Hash("poll"), "Udon Default did not restore attributes");
        source.Set("sendMode", 99);
        Check(EncodeVm(encoder).Keys.Single() == Hash("poll"), "Udon invalid mode did not use Default");
        source.Set("sendMode", (int)SendMode.Default);
        Results.Add("PASS Udon live component modes, refresh, fallback and once-per-source mode cache");

        ConfigureVm(encoder, source, new[] { "paced", "poll" }, new int[2], new[] { true, false }, new[] { 1000f, 1000f });
        Check(EncodeVm(encoder).Count == 2, "Udon interval delayed first sample");
        source.Set("paced", 77);
        Check(EncodeVm(encoder).Count == 0, "Udon ignored interval");
        source.Set("sendMode", (int)SendMode.Always);
        Check(EncodeVm(encoder).Count == 0, "Udon Always bypassed the minimum interval or reset timestamps");
        source.Set("sendMode", (int)SendMode.OnChange);
        Check(EncodeVm(encoder).Count == 0, "Udon On Change reset timestamps");
        source.Set("sendMode", (int)SendMode.Default);
        double[] times = encoder.Get<double[]>("_sendLastTimes");
        for (int i = 0; i < times.Length; i++) times[i] = Time.realtimeSinceStartupAsDouble - 2000;
        values = EncodeVm(encoder);
        Check(values.Count == 2 && Binary.ReadInt32LE(values[Hash("paced")], 0) == 77, "Udon interval retry lost latest sample");
        times = encoder.Get<double[]>("_sendLastTimes");
        for (int i = 0; i < times.Length; i++) times[i] = Time.realtimeSinceStartupAsDouble - 2000;
        values = EncodeVm(encoder);
        Check(values.Count == 1 && values.ContainsKey(Hash("poll")), "Udon SendOnChange=false did not poll");
        encoder.Set("transSyncRefreshInterval", 1f);
        values = EncodeVm(encoder);
        Check(values.Count == 1 && values.ContainsKey(Hash("paced")), "Udon refresh did not recover unchanged field");
        encoder.Set("transSyncRefreshInterval", 0f);
        Results.Add("PASS Udon minimum interval, latest-value coalescing, polling and refresh");

        ConfigureVm(encoder, source, new[] { "changed" }, new[] { 0 }, new[] { true }, new[] { 0f });
        EncodeVm(encoder);
        encoder.Set("output", (RenderTexture)null);
        source.Set("changed", 99);
        uint frame = encoder.Get<uint>("frameIndex");
        encoder.Call("EncodeNow");
        Check(encoder.Get<uint>("frameIndex") == frame, "Missing output was marked published");
        encoder.Set("output", output);
        Check(Binary.ReadInt32LE(EncodeVm(encoder)[Hash("changed")], 0) == 99, "Failed output consumed Udon send state");
        var hashes = encoder.Get<uint[]>("bindingVariableHashes");
        hashes[0] = 999;
        Check(EncodeVm(encoder).ContainsKey(999), "Same-size Udon binding mutation retained old snapshot");
        Results.Add("PASS Udon output failure and same-size binding reconfiguration");

        var small = new RenderTexture(640, 128, 0, RenderTextureFormat.ARGB32);
        small.Create();
        encoder.Set("output", small);
        source.Set("bytes", new byte[2000]);
        ConfigureVm(encoder, source, new[] { "bytes", "low", "high" }, new[] { 0, -100, 100 }, new[] { true, false, false }, new float[3]);
        values = EncodeVm(encoder);
        Check(values.ContainsKey(Hash("high")) && values.ContainsKey(Hash("low")) && !values.ContainsKey(Hash("bytes")), "Udon oversized field stopped usable fields");
        Check(encoder.Get<int>("deferredVariableCount") == 1, "Udon capacity deferral missing");
        Check(Binary.ReadUInt32LE(encoder.Get<byte[]>("_payloadBytes"), 18) == Hash("high"), "Udon ignored priority order");
        Check(encoder.Get<Texture2D>("outputTexture").GetPixels32().Any(pixel => pixel.r != 0), "Udon output texture is blank");
        Results.Add("PASS Udon capacity deferral and nonblank Luma4 output");

        var tiny = new RenderTexture(640, 56, 0, RenderTextureFormat.ARGB32);
        tiny.Create();
        encoder.Set("output", tiny);
        ConfigureVm(encoder, source, new[] { "low", "high" }, new[] { -100, 100 }, new[] { false, false }, new float[2]);
        encoder.Set("bindingNetworkIds", new ushort[] { 1, 2 });
        Check(EncodeVm(encoder).Keys.Single() == Hash("high"), "Udon lower priority consumed scarce capacity");
        ConfigureVm(encoder, source, new[] { "high", "peer" }, new[] { 100, 100 }, new[] { false, false }, new float[2]);
        encoder.Set("bindingNetworkIds", new ushort[] { 1, 2 });
        uint first = EncodeVm(encoder).Keys.Single();
        uint second = EncodeVm(encoder).Keys.Single();
        Check(first != second && EncodeVm(encoder).Keys.Single() == first, "Udon equal-priority rotation starved a field");
        Results.Add("PASS Udon strict priority and equal-priority rotation under actual codec capacity");

        encoder.Set("_pendingRpcNetworkIds", new int[32]);
        encoder.Set("_pendingRpcHashes", new uint[32]);
        encoder.Set("_pendingRpcMethodNames", new[] { "Toggle" }.Concat(new string[31]).ToArray());
        encoder.Set("_pendingRpcEventIds", new int[32]);
        encoder.Set("_pendingRpcRepeatsRemaining", new[] { 1 }.Concat(new int[31]).ToArray());
        encoder.Set("_pendingRpcCount", 1);
        Check(EncodeVm(encoder).Count == 0 && encoder.Get<int>("rpcMessageCount") == 1, "Udon variables starved queued RPC");
        Check(encoder.Get<int>("_pendingRpcCount") == 0 && encoder.Get<int>("deferredVariableCount") == 2, "Udon RPC commit/deferral failed");
        Check(EncodeVm(encoder).Count == 1, "Udon fields did not resume after RPC");
        Results.Add("PASS Udon RPC reservation, queue commit and deferred-variable retry");
    }
#endif
}
