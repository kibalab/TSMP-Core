# Synthetic show workloads

Use these cases to compare changes to a receiver under a changing multi-object signal. They run the installed Encoder, codec and Decoder through a local 1280×720 RenderTexture with default 8-pixel blocks and sample size 1. Publication targets 30 Hz and the Unity loop targets 60 Hz.

| Case | State per publication | Remote RPC attempts |
| --- | --- | --- |
| `show-duet` | Two independently driven Shapell Humanoids using the regular pose sender and discrete receiver, one changing Float32 intensity and an eight-byte sequence marker | First publication, then every 15 publications |
| `show-cues` | 32 changing Float32 intensity fields on separately addressed objects and the same marker | First publication, then every three publications |
| `show-cues-rgb16` | Same fields and cue schedule as show-cues, using RGB16 instead of Luma4 | Same as show-cues |
| `show-large-value` | One 4,096-byte RawBytes field containing the marker | None |
| `show-cues-saturated` | Explicit queue-saturation control, otherwise same as show-cues | Same attempts, four repeats per event |

The normal duet fixture uses four RPC repeats and the normal cue fixtures use two. These are fixture settings; the production default is unchanged. Two repeats allow a new event every three publications without exceeding the sender's one-queued-event-per-publication service budget. The saturated control deliberately retains four repeats and reports queue rejection. Compare these controls separately. A large RawBytes value and many small fields have different dispatch costs even when their byte counts are similar.

Each actor's left upper arm rotates at a different rate. The full default pose is captured and applied, fingers enabled and fixed-rig receive caching enabled. Model rendering is disabled. Intensity fields and cue callbacks exercise data dispatch; the fixture has no light, particle simulation, video player or physics workload.

## Run on Windows

Use an isolated Unity 2022.3.22f1 project with VRChat Worlds/UdonSharp, the Core and four codec packages installed from the revisions being compared, and a working graphics device. The existing launcher loads all four codec prefabs. It stages the fixture scripts, compiles the client UdonSharp programs and invokes the SDK VM in the Editor. Run one Unity process at a time. From the Core checkout, supply the validation project path and a fresh results directory for each trial.

```powershell
./Validation~/ContinuousFrames/Run-Validation.ps1 -Mode Udon -Filter 'show-duet,show-cues' -ProjectPath F:/Unity/Validation-Codecs-VRC -ResultsDirectory F:/Unity/Results/show-A1
```

Use the same Unity/SDK version, hardware, codec revision, power settings, scheduling switches and scene settings for both builds. Alternate baseline and candidate run order. Preserve each run's environment, logs, application traces and measurement CSVs. After preflight, two seconds of warm-up, twelve seconds of observation and a one-second tail, the fixture stops publishing state and drains queued RPCs plus readbacks. This drain is outside the CPU window and does not create duplicate marker publications. `udon-programs.csv` records the actual runtime bytecode hashes.

## Interpret the measurements

| File or column | Meaning |
| --- | --- |
| `<case>-show.csv / receiverCpuP95Ms` | Nearest-rank p95 of summed outer decoder VM execution per Unity frame inside the observation window. Nested codec/binding/RPC/pose VM work is included when called by the decoder. Frame gaps with a scheduled Unity update and zero decoder work count as zero. Time spent awaiting the GPU, sender work, independent game scripts and world rendering are outside this timer. |
| `appliedInWindow` | Count of actual marker callbacks timestamped inside the window, independent of when the corresponding frame was sent. The general delivery summary separately tracks published-window IDs and callbacks arriving in the tail. |
| `longestWithoutUpdateMs` | Longest interval lacking a marker callback inside the window. Both edges are included. If no callback falls inside, it equals the window duration. |
| `cuesAttemptedWholeRun`, `cuesReceivedWholeRun` | Remote RPC attempts and observed callbacks, including preflight, warm-up and tail. Aggregate counts alone do not identify individual losses or duplicates. |
| `cuesAcceptedWholeRun`, `cuesRejectedWholeRun`, `cuesEmittedUnique`, `cueWireOccurrences`, `cuesPendingAfterDrain` | Separate queue admission, unique event IDs observed at publication, repeated queue-head observations and remaining work. Normal cases reject queue admission failure. |
| `cueWorkComplete` | Accepted, emitted and received event-ID sets match, with no missing IDs, duplicates, unexpected IDs or remaining queue. Rejections are allowed only in the explicitly saturated control. An incomplete trial writes its evidence and fails. |
| `<case>-cue-attempts.csv`, `-cue-wire.csv`, `-cue-receipts.csv` | Individual event IDs with admission, publication/frame and callback timestamps. Before each state or drain encode, the observer reads the pending queue head. After a successful frame-index increment, it records that ID in `-cue-wire.csv`. To verify the serialized RPC body, inspect the valid payload bytes from that encode. |
| `receiverCpuTotalMs`, `receiverCpuPerApplicationMs` | Total decoder VM time within the same observation window, and total divided by actual window marker callbacks. These supplement the Unity-frame p95; they do not replace throughput and gap comparisons. |
| `<case>-receiver-cpu.csv` | Per-Unity-frame decoder VM milliseconds used for the percentile. |
| `summary.csv`, `<case>-applications.csv`, `<case>-publications.csv` | Publication rate and scheduling misses, unique applications, latency, corruption and order checks, plus individual send and receipt timestamps. The summary's value-byte column is the marker size; inspect the payload-byte column for the complete network frame. |

The fixture checks final scalar values and delivery counts, independent arm orientations, marker integrity and ordering, exact cue ID delivery and a nonempty timing series. `window.csv` preserves exact observation boundaries. Scheduling misses include overdue deadlines before the window end even if the next host step is after that boundary. CPU includes the receiver's fixture callback bookkeeping, consistently in both builds. Compare CPU p95 **and** successfully applied state IDs, cue ID sets, total CPU and longest gap. A build that drops updates can report a lower CPU time. For an event budget, repeat with the show's real assets, rendering, receiving device and video transport.

## Frozen-program investigation

Pass `-Workload cues` for two copies of each event or `-Workload cues-repeat3` for three. Both presets publish the same 32 changing fields and queue one event every three states. Compare the same preset on both revisions. When comparing the two presets themselves, include serialized bytes and the final queue drain because three copies send more data.

`Run-Frozen.ps1` exports client-target serialized programs from two isolated projects, records bytecode and normalized initial-heap hashes, and then loads those snapshots in **one** Editor process. It does not compile during measured blocks. Default order is ABBA repeated three times, with ten seconds of warm-up and sixty seconds of observation for each block. Both project manifests must already point at the intended separate runtime revisions. The fixture sources are copied identically to both projects.

```powershell
./Validation~/ContinuousFrames/Run-Frozen.ps1 -BaselineProject C:/Validation/A -CandidateProject C:/Validation/B -ResultsDirectory C:/Results/frozen
```

`-AA` maps both labels to the same baseline snapshot. `-Codec 1 -Bits 4 -Sender -Phases` additionally measures outer Encoder VM calls for the RGB16 show-cues fixture; `-Bits 7` uses 7/7/4. Entry-level diagnostics are opt-in. These timers include synchronous child VM calls and Unity API submission, and exclude GPU completion waits. The small dictionary/label bookkeeping of diagnostic mode remains outside each stopwatch scope, but can change scheduling: report diagnostic results separately from the default receiver run.

`Audit-Frozen.py <results> --blocks 12` independently recomputes nearest-rank p95, total CPU, callback gaps including window edges, unique state delivery, effective-setting equality and agreement among admission IDs, queue-head publication observations and callback IDs. It rejects missing blocks and incomplete runs. Its `localServiceTargetMet` is a separate engineering target (29 applied updates/s and no gap over 100 ms), not a claim of lossless state delivery. Raw traces and actual callback counts remain authoritative. No result from this adapter is a live VRChat client measurement.

The normal fixtures issue successive cue IDs starting at one. Each cue is observed at the queue head on its admission frame and the configured consecutive repeat frames, and the receiver reports each ID once in admission order. The audit checks those sequences, including any repeats that fall in the drain. This schedule applies to the normal fixtures with room between cues.

`-Workload duet` selects two poses, one intensity, and four repeats every fifteen publications. `-Workload large` selects one 4,096-byte RawBytes field without RPC. These reuse the same frozen program snapshots and must be compared within the same workload. `-SingleCandidateSoak` runs a single candidate block for ten minutes; it makes no A/B performance inference.

The ordinary probe stores Udon-compatible float callback timestamps. At a strict threshold, that clock's representation can affect classification. `-PreciseCallbacks` observes the real marker VM callback return with the SDK host's double clock and exports `*-precise-applications.csv`. The auditor requires the complete ID sequence to match the ordinary probe before using these observations for the gap target. This host wrapper's cost is included in the outer receiver timer; do not compare its CPU values with unwrapped runs as an optimization result. The ten-minute single-candidate mode enables it automatically.

The auditor verifies contiguous publication IDs, increasing application IDs and finite, nondecreasing clocks. The VM callback must follow publication and its SDK host observation must follow the VM callback within the precision of the VM clock. All blocks in a run must use the same callback clock. Each block also reports how many states sent during observation arrived after the window closed (`measuredIdsAppliedAfterEnd`). `longestGapThroughMeasuredDeliveryMs` extends the interval to the last of those arrivals when necessary. A gap crossing the end of observation is counted in full. The two original window metrics still use the observation boundaries.

`Compare-Frozen.py` is an exploratory receiver alert screen, not an equivalence test. It retains throughput and CPU per application, rejects material work reduction and can consume `--aa-root`. A same-program control's false speedup is noise just like a false slowdown: either sign of material median shift, per-application CPU shift, throughput shift, a failed service target, or an all-block p95 spread above 5% makes the A/B assessment inconclusive. These exploratory thresholds are not a statistical equivalence bound. `Compare-Sender.py` requires an independently audited complete run and separately checks successful Encoder calls and entry-level timing; it does not reuse receiver CPU as sender CPU. It requires both publication and independently audited receiver service targets. `senderServiceTargetMet` and `receiverServiceTargetMet` remain separate so a receiving failure is visible even if a noisy control changes the decision to inconclusive. Do not pool multiple environments or hide a failed control.

By default both comparison commands report evidence and exit successfully even when their JSON decision is HOLD or inconclusive. For automation use `--require-qualified --aa-root <same-program-results>`: exit code 2 means a failed/inconclusive screen or missing stable control; exit code 0 means the exploratory screen observed no regression with a stable same-program control. It does not certify a bounded performance regression or zero overhead. Audit failures still raise errors. Preserve the written JSON for the reason.

If a block delivers zero states in the observation window, the receiver comparison still reports completed work and the service failure. A CPU cost per delivered state with a zero denominator is written as JSON `null`. The run cannot qualify a CPU comparison.

If no measured publication arrives even after draining, the fixture saves the block's raw traces and marks the run failed. An interruption before the block closes saves the available traces under `partial/`. For zero deliveries, `receiverCpuPerApplicationMs` in the show CSV is empty. Legacy latency percentile columns in `summary.csv` use 0.0000 for an empty sample. Check the receipt count before interpreting those columns.

Keep the raw A/B and A/A files with the saved audit. The comparison recomputes the audit from both sets of current evidence before evaluating a run. An old PASS summary cannot qualify missing or inconsistent observations.

An optional Windows diagnostic, `-PinnedLogicalCore <index>`, constrains only Unity's main thread for that process before scene construction. Select a processor using the machine's CPU-set topology, record the placement, and compare it with an A/A control under the same placement. Workers remain unchanged. This is a separate diagnostic environment, not the normal scheduling result or an application configuration recommendation.

The SDK adapter owns every output texture created by its temporary Encoder; its disposal explicitly destroys that upload Texture2D after the backing behaviour is destroyed. It does not change production Encoder lifetime behavior. Optional lifecycle inventories run after disposal and GC, outside measurement windows.

### Qualifying an RGB16 sender comparison

Use a fresh output directory for each run. Measure each RGB16 profile independently. For example, the following commands test R/G/B 4/4/4. Use `-Bits 7` and separate directories for 7/7/4.

```powershell
$fixture = './Validation~/ContinuousFrames'
$common = @{ BaselineProject = 'C:/Validation/A'; CandidateProject = 'C:/Validation/B'; Codec = 1; Bits = 4; Sender = $true; Phases = $true; Seconds = 60; Warmup = 10 }
& "$fixture/Run-Frozen.ps1" @common -AA -Blocks 12 -ResultsDirectory C:/Results/r4-control
python "$fixture/Compare-Sender.py" C:/Results/r4-control --control-only --require-qualified
if ($LASTEXITCODE -ne 0) { throw 'Inspect sender-control-gate.json before running A/B.' }
& "$fixture/Run-Frozen.ps1" @common -Blocks 24 -ResultsDirectory C:/Results/r4-comparison
python "$fixture/Compare-Sender.py" C:/Results/r4-comparison --aa-root C:/Results/r4-control --require-qualified
```

The launcher records the assigned programs and verifies the staged asset hashes. The raw audit checks each block's effective profile, completed work per second, and service gaps at both ends of the observation window. New sender runs also save one elapsed-time sample per outer `EncodeNow` call after the window closes. Keep these files with `run-config.json`. The independent comparison can then recompute p95 and the total time and verify that the calibration used the matching settings.

Keep the frozen `A/` and `B/` asset directories if a staged file other than `TSMPCodecRGB16` differs across variants. Pass their parent to `Compare-Sender.py --frozen-assets <archive>`. The checker verifies both files against their recorded hashes. It accepts a difference confined to the generated Unity display name of the SDK's serialized program asset. Other byte differences or missing evidence yield `INCONCLUSIVE_NON_TARGET_PROGRAM_IDENTITY`. Runs with identical non-target files require no archive.
