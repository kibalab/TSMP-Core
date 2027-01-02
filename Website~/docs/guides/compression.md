# Choosing compression

When a pose or a group of lights no longer fits in one frame, reduce the bytes **before** TSMP draws the texture. Keep the current encoder, resolution and Luma4 settings. A smaller payload leaves room for other messages; it does not set the bitrate of the video stream.

## Check the receiver first {#requirements}

:::choice platform required
::case unity
For native Unity CPU playback, update the receiver first, then the sender. Use matching Core revisions that expose **Compression**. A decoder predating compressed fields may reject an entire frame, RPCs included.
::case vrchat
For an Udon script receiving a value, leave the corresponding sender on **None**. Standard (Udon CPU) is read-only. For visuals, a native Unity sender can instead feed a [shader channel](shader-receive.md) with a matching GPU reader. Switch this page to **Native Unity** to try the sender controls.
:::

[Installing Core](../getting-started/installation.md#package-installation) on both native Unity endpoints also installs TSMP Compression ANDC and its dependency, ANDC. You do not need to install the adapter separately. Choose a profile to use compression.

## Pick the data to compress {#choose}

| Data | Where to set it | What must match |
| --- | --- | --- |
| [Humanoid Pose](../components/sync-components.md#humanoid-pose-sync) | Compression → New → ANDC Pose Compression | Imported v2 model, selected joints, root space, rig parents and rest pose. Not a retargeter. |
| [Blend Shapes](../components/sync-components.md#blend-shape-sync) | Compression → New → ANDC Array Compression | Shape indices and scalar precision. The receiver still filters by its selection. |
| [Transform Array](../components/sync-components.md#transform-array) | Compression → New → ANDC Array Compression | Ordered target list, local coordinate frames, vector ranges and angular precision. |
| [TransSync](../scripting-api/transsync.md) + `[Compressable]` | Compression → New → ANDC | Field key, type, profile and capacity. No motion model needed. |

For one Transform use its own **Compression Mode**. It is built in and does not select an ANDC profile. An Animator, Timeline, Toggle or VRChat Avatar Pose does not gain a profile menu just because the adapter is installed.

## Try two fields independently {#try-it}

The [StageLightSync example](../developer/compression.md#example) sends 32 positions, 128 on/off flags and a cue number. The web inspector provides sample profiles instead of Unity's asset creation dialog. Changes here do not modify your project.

1. Select **None** on the component, then open **Field Compression (2)**. Both fields inherit standard transmission.
2. Choose **ANDC Fields** for **Positions** only. Leave **Flags** on **Inherit**. The override now applies to positions even with the component set to None.
3. Restore **Default (ANDC)** and set Positions to Inherit. Both are eligible again. **Cue** has no override because it is not marked for compression.

:::unity-inspector
source: "@shared/inspector/main.json"
component: StageLightSync
target: inspector.stage-lights
:::

## Budget and fallback {#budget}

Start with **Automatic Budget** on for packed components, or **Byte Limit** at 0 for typed fields. A limit applies per value including compression headers, not to the video or the entire frame. The profile asset is shared. Duplicate it before adjusting error tolerances for a single object.

Leave **Fallback to Standard** on when the receiver understands both formats. A typed field that saves no bytes can go out uncompressed. If compression fails and the standard value also exceeds the limit, the field is deferred. Disabling fallback does not increase capacity. A shader that only handles the compressed form needs either a standard read path or fallback turned off.

On a native sender, compare **Diagnostics → Field Statistics** with [Fit Remaining Payload](../scripting-api/encoder.md#shared-payload) off and on. With four poses and a 600 B frame cap, deferrals fell from 168 to 131 out of 4,800 scheduled updates, but mean send time rose from 279 to 296 µs. At 560 B and 1,024 B the retry sent no additional fields. [Test conditions](https://github.com/kibalab/TSMPCompression-ANDC/blob/v0.2.0/Validation~/Results.md#shared-payload-retry)

## Verify the result {#verify}

Compare the same motion and Send Mode with compression set to **None**, then with the profile. Inspect the received value and bytes, not just TX frame rate. For a `float[]`, type 16 means compressed and 11 means standard. For `poseBytes` inspect the body: `80 01` is the compressed prefix, `04` is the standard v4 pose. Both poses use RawBytes.

Example measurement: 32 animated positions, 128 flags and one cue, Always, 4,096 frames in Unity 2022.3.22f1 on Windows. A complete NetworkFrame went from **555 to 327 bytes**. Mean CPU construction time went from **7.01 to 15.59 μs**. This is a size/CPU trade-off, not a speedup or a video bandwidth measurement. See [performance tuning](performance-tuning.md).
