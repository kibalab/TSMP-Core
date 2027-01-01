#if UNITY_EDITOR && UDONSHARP && !COMPILER_UDONSHARP
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEditor;
using UnityEngine;
using VRC.Udon.Common.Interfaces;
using Object = UnityEngine.Object;
using Stopwatch = System.Diagnostics.Stopwatch;

public static partial class ContinuousFrameUdonValidation
{
    sealed class ReceiverTiming
    {
        public double Begin { get; private set; }
        public double End { get; private set; }
        public readonly SortedDictionary<int, long> FrameTicks = new SortedDictionary<int, long>();
        public readonly Dictionary<string, List<long>> EntryTicks = new Dictionary<string, List<long>>();
        bool timingEvent;

        public void SetWindow(double begin, double end)
        {
            Begin = begin;
            End = end;
        }

        public void RecordUpdate()
        {
            if (!FrameTicks.ContainsKey(Time.frameCount)) FrameTicks.Add(Time.frameCount, 0);
        }

        public uint Interpret(IUdonVM vm, string label = null)
        {
            double now = Time.realtimeSinceStartupAsDouble;
            if (timingEvent || now < Begin || now >= End) return vm.Interpret();
            int frame = Time.frameCount;
            timingEvent = true;
            long start = Stopwatch.GetTimestamp();
            try { return vm.Interpret(); }
            finally
            {
                long elapsed = Stopwatch.GetTimestamp() - start;
                timingEvent = false;
                FrameTicks.TryGetValue(frame, out long previous);
                FrameTicks[frame] = previous + elapsed;
                if (label != null)
                {
                    List<long> values;
                    if (!EntryTicks.TryGetValue(label, out values)) EntryTicks[label] = values = new List<long>(4096);
                    values.Add(elapsed);
                }
            }
        }
    }

    sealed partial class Loopback
    {
        const string ModelPath = "Packages/com.kibalab.tsmp.core/Samples/TSMPExample/Models/Shapell/data/shapell.fbx";
        const string PoseProgramPath = "Packages/com.kibalab.tsmp.core/Runtime/Network/TSMPNetworkHumanoidPoseSync.asset";
        ReceiverTiming showTiming;
        ReceiverTiming showSenderTiming;
        List<KeyValuePair<int,double>> preciseApplications;
        Transform[] sentArms;
        Transform[] receivedArms;
        Program[] sentScalars;
        Program[] receivedScalars;
        int cuesQueued;
        int cueInterval;
        int cueRepeats;
        bool allowCueRejections;
        readonly List<CueAttempt> cueAttempts = new List<CueAttempt>(4096);
        readonly List<CueEmission> cueEmissions = new List<CueEmission>(8192);

        struct CueAttempt
        {
            public int Id, Sequence;
            public double Time;
            public bool Accepted;
        }

        struct CueEmission
        {
            public int Id;
            public uint Frame;
            public double Time;
        }

        void PrepareShow(ContinuousFrameValidation.Case test)
        {
            var senders = new List<Program> { sender };
            var receivers = new List<Program> { receiver };
            var names = new List<string> { nameof(ContinuousFrameProbe.packet) };
            var hashes = new List<uint> { StableHash.VariableHash(typeof(ContinuousFrameProbe), names[0], "continuous-frame") };
            var types = new List<byte> { (byte)NetworkValueType.RawBytes };
            sentArms = new Transform[test.ShowPerformers];
            receivedArms = new Transform[test.ShowPerformers];
            for (int i = 0; i < test.ShowPerformers; i++)
            {
                senders.Add(CreatePose(out sentArms[i]));
                receivers.Add(CreatePose(out receivedArms[i]));
                string field = nameof(TSMPNetworkHumanoidPoseSync.poseBytes);
                names.Add(field);
                hashes.Add(StableHash.VariableHash(typeof(TSMPNetworkHumanoidPoseSync), field, "humanoid.pose"));
                types.Add((byte)NetworkValueType.RawBytes);
            }

            sentScalars = new Program[test.ShowScalars];
            receivedScalars = new Program[test.ShowScalars];
            for (int i = 0; i < test.ShowScalars; i++)
            {
                sentScalars[i] = Add(ProbePath);
                receivedScalars[i] = Add(ProbePath);
                receivedScalars[i].Set(nameof(ContinuousFrameProbe.scalarProbe), true);
                senders.Add(sentScalars[i]);
                receivers.Add(receivedScalars[i]);
                string field = nameof(ContinuousFrameProbe.intensity);
                names.Add(field);
                hashes.Add(StableHash.VariableHash(typeof(ContinuousFrameProbe), field, field));
                types.Add((byte)NetworkValueType.Float32);
            }
            BindShow(encoder, senders, names, hashes, types);
            BindShow(decoder, receivers, names, hashes, types);
            encoder.Set("bindingSendOnChange", new bool[names.Count]);
            encoder.Set("bindingMinSendIntervals", new float[names.Count]);
            decoder.Set("debugLog", false);
            cueInterval = test.ShowCueInterval;
            cueRepeats = test.ShowRpcRepeatFrames;
            allowCueRejections = test.AllowCueRejections;
            encoder.Set("transRpcRepeatFrames", cueRepeats);
            receiver.Set("showRpcProbe", true);
            receiver.Set("showDecoder", decoder.Backing);
            receiver.Set("receivedCueIds", new int[ContinuousFrameValidation.Capacity]);
            receiver.Set("receivedCueTimes", new float[ContinuousFrameValidation.Capacity]);
        }

        Program CreatePose(out Transform arm)
        {
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(ModelPath);
            if (!prefab) throw new FileNotFoundException("Missing benchmark humanoid", ModelPath);
            var model = Object.Instantiate(prefab);
            owned.Add(model);
            foreach (var renderer in model.GetComponentsInChildren<Renderer>()) renderer.enabled = false;
            var animator = model.GetComponentInChildren<Animator>();
            if (!animator || !animator.isHuman) throw new InvalidOperationException("Benchmark requires a humanoid Animator.");
            animator.enabled = false;
            arm = animator.GetBoneTransform(HumanBodyBones.LeftUpperArm);
            if (!arm) throw new InvalidOperationException("Benchmark humanoid has no left upper arm.");
            var pose = Add(PoseProgramPath);
            pose.Set("animator", animator);
            pose.Set("autoResolveBones", true);
            pose.Set("includeFingerBones", true);
            pose.Set("cacheFixedReceiveRig", true);
            pose.Call("_start");
            return pose;
        }

        static void BindShow(Program owner, List<Program> targets, List<string> names, List<uint> hashes, List<byte> types)
        {
            var ids = Enumerable.Range(1, targets.Count).Select(i => (ushort)i).ToArray();
            for (int i = 0; i < ids.Length; i++) targets[i].Set("networkId", ids[i]);
            owner.Set("bindingTargets", new Component[0]);
            owner.Set("bindingUdonTargets", targets.Select(p => p.Backing).ToArray());
            owner.Set("bindingNetworkIds", ids);
            owner.Set("bindingVariableHashes", hashes.ToArray());
            owner.Set("bindingFieldNames", names.ToArray());
            owner.Set("bindingValueTypes", types.ToArray());
            owner.Set("bindingDirections", new int[ids.Length]);
            owner.Set("bindingPriorities", new int[ids.Length]);
        }

        static Quaternion ArmRotation(int sequence, int index) =>
            Quaternion.AngleAxis((sequence * (index + 1) * 7 + 31 * index) % 360, Vector3.up);

        static float Intensity(int sequence, int index) => ((sequence * 13 + 19 * index) % 101) / 100f;

        void SetShowFrame(int sequence)
        {
            for (int i = 0; i < sentArms.Length; i++) sentArms[i].rotation = ArmRotation(sequence, i);
            for (int i = 0; i < sentScalars.Length; i++) sentScalars[i].Set("intensity", Intensity(sequence, i));
            if (cueInterval <= 0 || (sequence - 1) % cueInterval != 0) return;
            cuesQueued++;
            sender.Set("showQueueId", cuesQueued);
            sender.Call("QueueShowRpc");
            cueAttempts.Add(new CueAttempt { Id = cuesQueued, Sequence = sequence,
                Time = Time.realtimeSinceStartupAsDouble, Accepted = sender.Get<bool>("lastQueueAccepted") });
        }

        int PendingShowCue() => encoder.Get<int>("queuedRpcCount") > 0 ? encoder.Get<int[]>("_pendingRpcEventIds")[0] : 0;

        void RecordShowEmission(int id, uint frame)
        {
            if (id > 0) cueEmissions.Add(new CueEmission { Id = id, Frame = frame, Time = Time.realtimeSinceStartupAsDouble });
        }

        public IEnumerator Drain()
        {
            // Stop state publication while finishing queued RPCs. Repeating the last marker
            // would create false duplicate applications in the delivery trace.
            encoder.Set("autoBuildVariablesFromBindings", false);
            int accepted = cueAttempts.Count(c => c.Accepted);
            double deadline = Time.realtimeSinceStartupAsDouble + 10;
            double due = Time.realtimeSinceStartupAsDouble;
            while ((encoder.Get<int>("queuedRpcCount") > 0 || RpcCount < accepted || Busy)
                && Time.realtimeSinceStartupAsDouble < deadline)
            {
                double now = Time.realtimeSinceStartupAsDouble;
                if (encoder.Get<int>("queuedRpcCount") > 0 && now >= due)
                {
                    int cue = PendingShowCue();
                    uint before = encoder.Get<uint>("frameIndex");
                    encoder.Call("EncodeNow");
                    if (encoder.Get<uint>("frameIndex") != before + 1)
                        throw new InvalidOperationException("RPC drain encoder failure: " + Error);
                    RecordShowEmission(cue, before);
                    due = now + 1.0 / 30;
                }
                Decode();
                yield return null;
            }
        }

        public void SetWindow(double begin, double end)
        {
            showTiming.SetWindow(begin, end);
            showSenderTiming?.SetWindow(begin, end);
            if (programVariant != null) SnapshotEffectiveSettings();
        }

        void SnapshotEffectiveSettings()
        {
            var rows = new List<string> { "owner,field,value" };
            var owners=new List<KeyValuePair<string,Program>> { new KeyValuePair<string,Program>("encoder",encoder),new KeyValuePair<string,Program>("decoder",decoder) };
            owners.AddRange(codecs.OrderBy(p=>p.Key).Select(p=>new KeyValuePair<string,Program>("codec"+p.Key,p.Value)));
            foreach (var pair in owners)
            foreach (string name in new[] { "width", "height", "blockSize", "sampleSize", "useGpuLuma4", "lastFrameUsedGpuLuma4",
                "useBlockSymbolTexture", "usePredictedReadback", "useCombinedByteOutput", "overlapReadbacks", "retryAfterReadback",
                "flipY", "maxPayloadBytes", "applyEveryFrame", "autoEncode", "transRpcRepeatFrames", "debugLog",
                "bindingNetworkIds", "bindingVariableHashes", "bindingFieldNames", "bindingValueTypes", "bindingDirections",
                "bindingPriorities", "bindingSendOnChange", "bindingMinSendIntervals", "readbackPackMaterial", "luma4EncodeMaterial",
                "rBits","gBits","bBits","localRefine","refineRadius","useBilinear4","preferCalibrationLut" })
                rows.Add(pair.Key + "," + name + ",\"" + FrozenUdonComparison.Value(pair.Value.GetOptional(name)).Replace("\"", "\"\"") + "\"");
            File.WriteAllLines(Path.Combine(Environment.GetEnvironmentVariable("TSMP_CONTINUOUS_RESULTS"), caseName + "-settings.csv"), rows);
            var materials=new List<string>{"owner,material,property,value"};
            foreach(var pair in owners)
            foreach(string name in new[]{"blockExpandMaterial","luma4EncodeMaterial","readbackPackMaterial","shaderChannelMaterial",
                "direct444ByteDecodeMaterial","refine444ByteDecodeMaterial","variableByteDecodeMaterial","variableRefineByteDecodeMaterial"})
            {
                var material=pair.Value.GetOptional(name) as Material;if(!material)continue;
                Action<string,string> add=(property,value)=>materials.Add(pair.Key+","+name+",\""+property+"\",\""+value.Replace("\"","\"\"")+"\"");
                add("shader",material.shader.name);add("keywords",string.Join(";",material.shaderKeywords.OrderBy(s=>s)));
                for(int i=0;i<material.shader.GetPropertyCount();i++)
                {
                    string property=material.shader.GetPropertyName(i);var type=material.shader.GetPropertyType(i);
                    object value;
                    if(type==UnityEngine.Rendering.ShaderPropertyType.Texture)value=material.GetTexture(property);
                    else if(type==UnityEngine.Rendering.ShaderPropertyType.Color)value=material.GetColor(property);
                    else if(type==UnityEngine.Rendering.ShaderPropertyType.Vector)value=material.GetVector(property);
                    else value=material.GetFloat(property);
                    add(property,FrozenUdonComparison.Value(value));
                    if(type==UnityEngine.Rendering.ShaderPropertyType.Texture){add(property+".scale",FrozenUdonComparison.Value(material.GetTextureScale(property)));add(property+".offset",FrozenUdonComparison.Value(material.GetTextureOffset(property)));}
                }
            }
            File.WriteAllLines(Path.Combine(Environment.GetEnvironmentVariable("TSMP_CONTINUOUS_RESULTS"), caseName+"-materials.csv"),materials);
        }

        public void RecordUpdate() { showTiming.RecordUpdate(); showSenderTiming?.RecordUpdate(); }

        public void WriteRawEvidence(string root, string name)
        {
            if(preciseApplications!=null)
            {
                File.WriteAllLines(Path.Combine(root,name+"-precise-applications.csv"),new[]{"id,callbackObservedSeconds"}.Concat(preciseApplications.Select(p=>p.Key+","+p.Value.ToString("R",CultureInfo.InvariantCulture))));
            }
            var frames = showTiming.FrameTicks.Select(pair => pair.Key + "," + Number(pair.Value * 1000.0 / Stopwatch.Frequency));
            File.WriteAllLines(Path.Combine(root, name + "-receiver-cpu.csv"), new[] { "unityFrame,receiverCpuMs" }.Concat(frames));
            File.WriteAllLines(Path.Combine(root, name + "-cue-attempts.csv"), new[] { "eventId,publicationId,timeSeconds,accepted" }
                .Concat(cueAttempts.Select(c => string.Join(",", c.Id, c.Sequence, c.Time.ToString("R", CultureInfo.InvariantCulture), c.Accepted))));
            File.WriteAllLines(Path.Combine(root, name + "-cue-wire.csv"), new[] { "eventId,frameIndex,timeSeconds" }
                .Concat(cueEmissions.Select(c => string.Join(",", c.Id, c.Frame, c.Time.ToString("R", CultureInfo.InvariantCulture)))));
            WriteVmDetails(root, name, "receiver", showTiming);
            if (showSenderTiming != null) WriteVmDetails(root, name, "sender", showSenderTiming);
            int receivedCount = receiver.Get<int>("receivedCueCount");
            int[] receivedIds = receiver.Get<int[]>("receivedCueIds");
            float[] receivedTimes = receiver.Get<float[]>("receivedCueTimes");
            var receipts = new List<string> { "eventId,timeSeconds" };
            for (int i = 0; i < receivedCount; i++) receipts.Add(receivedIds[i] + "," + receivedTimes[i].ToString("R", CultureInfo.InvariantCulture));
            File.WriteAllLines(Path.Combine(root, name + "-cue-receipts.csv"), receipts);
        }

        public void WriteResults(string root, string name)
        {
            int count = AppliedCount;
            var cpu = showTiming.FrameTicks.Values.Select(t => t * 1000.0 / Stopwatch.Frequency).OrderBy(t => t).ToArray();
            int rank = (int)Math.Ceiling(cpu.Length * 0.95) - 1;
            int applications;
            float[] times = AppliedTimes;
            double longest = MeasurementMath.LongestWithoutCallback(times, count, showTiming.Begin, showTiming.End, out applications);
            var accepted = new HashSet<int>(cueAttempts.Where(c => c.Accepted).Select(c => c.Id));
            var emitted = new HashSet<int>(cueEmissions.Select(c => c.Id));
            int receivedCount = receiver.Get<int>("receivedCueCount");
            int[] receivedIds = receiver.Get<int[]>("receivedCueIds");
            var received = new HashSet<int>(receivedIds.Take(receivedCount));
            int duplicates = receivedCount - received.Count;
            int rejected = cueAttempts.Count - accepted.Count;
            int missing = accepted.Except(received).Count();
            int unexpected = received.Except(accepted).Count();
            int pending = encoder.Get<int>("queuedRpcCount");
            bool complete = missing == 0 && unexpected == 0 && duplicates == 0 && pending == 0
                && accepted.SetEquals(emitted) && (allowCueRejections || rejected == 0);
            double totalCpu = cpu.Sum();
            string summary = string.Join(",", name, cpu.Length, cpu.Length == 0 ? "" : Number(cpu[rank]), applications, Number(longest * 1000),
                cuesQueued, RpcCount, accepted.Count, rejected, emitted.Count, cueEmissions.Count, pending, missing, duplicates,
                unexpected, cueRepeats, complete, Number(totalCpu), applications == 0 ? "" : Number(totalCpu / applications),
                showTiming.Begin.ToString("R", CultureInfo.InvariantCulture), showTiming.End.ToString("R", CultureInfo.InvariantCulture));
            File.WriteAllLines(Path.Combine(root, name + "-show.csv"), new[] {
                "case,unityFrames,receiverCpuP95Ms,appliedInWindow,longestWithoutUpdateMs,cuesAttemptedWholeRun,cuesReceivedWholeRun,cuesAcceptedWholeRun,cuesRejectedWholeRun,cuesEmittedUnique,cueWireOccurrences,cuesPendingAfterDrain,cuesMissingAfterDrain,cueDuplicates,cueUnexpected,rpcRepeatFrames,cueWorkComplete,receiverCpuTotalMs,receiverCpuPerApplicationMs,beginSeconds,endSeconds",
                summary });
            if (preciseApplications != null && preciseApplications.Count != count)
                throw new InvalidOperationException("Incomplete high precision callback observations");
            if (cpu.Length == 0 || cpu[cpu.Length - 1] <= 0)
                throw new InvalidOperationException("No decoder VM CPU samples in the measurement window.");
            if (count == 0) throw new InvalidOperationException("Show marker delivery failed.");
            int latest = AppliedIds[count - 1];
            for (int i = 0; i < receivedScalars.Length; i++)
            {
                if (receivedScalars[i].Get<int>("appliedCount") != count ||
                    Mathf.Abs(receivedScalars[i].Get<float>("intensity") - Intensity(latest, i)) > 0.0001f)
                    throw new InvalidOperationException("Incorrect received intensity at index " + i);
            }
            for (int i = 0; i < receivedArms.Length; i++)
            {
                if (Quaternion.Angle(receivedArms[i].rotation, ArmRotation(latest, i)) > 0.25f)
                    throw new InvalidOperationException("Incorrect received upper-arm rotation for performer " + i);
            }

            if (!complete) throw new InvalidOperationException("Show RPC work incomplete; inspect cue ID traces: " + summary);
        }

        static void WriteVmDetails(string root, string name, string role, ReceiverTiming timer)
        {
            var frames = timer.FrameTicks.Select(p => p.Key + "," + Number(p.Value * 1000.0 / Stopwatch.Frequency));
            File.WriteAllLines(Path.Combine(root, name + "-" + role + "-vm-frames.csv"), new[] { "unityFrame,vmMs" }.Concat(frames));
            var rows = new List<string> { "entry,calls,totalMs,p95Ms" };
            foreach (var entry in timer.EntryTicks)
            {
                if (role == "sender" && entry.Key == "TSMPEncoder.EncodeNow")
                {
                    var samples = entry.Value.Select(t => (t * 1000.0 / Stopwatch.Frequency).ToString("R", CultureInfo.InvariantCulture));
                    File.WriteAllLines(Path.Combine(root, name + "-sender-encode-samples.csv"), new[] { "ms" }.Concat(samples));
                }
                var values = entry.Value.OrderBy(t => t).ToArray();
                int rank = (int)Math.Ceiling(values.Length * .95) - 1;
                rows.Add(entry.Key + "," + values.Length + "," + Number(values.Sum(t => (double)t) * 1000 / Stopwatch.Frequency) + "," + Number(values[rank] * 1000.0 / Stopwatch.Frequency));
            }
            File.WriteAllLines(Path.Combine(root, name + "-" + role + "-vm-entries.csv"), rows);
        }

        static string Number(double value) => value.ToString("F4", CultureInfo.InvariantCulture);
    }
}
#endif
