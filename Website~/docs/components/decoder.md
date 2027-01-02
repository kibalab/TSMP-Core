---
help:
  tsmp.decoder: how-to-use-it
---

# TSMPDecoder

Connect the decoder to the received texture. In a scene managed by Setup, use `Decoder Source Override` for external input.

## Combined byte output {#combined-byte-output}

Leave `Use Combined Byte Output` on. Compatible shaders combine header and payload in the predicted path. Older shaders use a separate packing pass. [Readback details](../scripting-api/decoder.md#combined-byte-output).

## What you need {#what-you-need}

- An input texture that contains the encoded TSMP frame.
- A compatible Luma4 handler.
- A payload byte texture.
- You need matching network behaviours and bindings on the receiver only to apply values or dispatch RPCs to scene objects.
- `TSMPSetup` applied after references are assigned.

## How to use it {#how-to-use-it}

1. Assign the input texture.
2. Use the same Luma4 path as the sender.
3. Assign or auto-size the payload byte texture through `TSMPSetup`.
4. For scene objects, check that the receiver components have matching bindings. To consume a value only in a material, no receiver binding is required.
5. Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.
6. Watch logs or `TSMPDebugCanvas` for frame status.

For shaders, choose a **Shader Channel** in the decoder and follow [Read TSMP data in a material](../guides/shader-receive.md). Leave the channel **Off** for CPU-only receivers.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPDecoder
target: inspector.decoder
:::

## Frame window {#frame-window}

In the decoder's **Decode** section, keep **Filter Frames** enabled for live reception. **Window Size** defaults to **256** frames and is adjustable on the receiver; the sender needs no matching setting.

The decoder normally ignores repeated or older frame numbers. It also recognizes frame zero as a possible restart when the last applied number is at least one window: with 256, `256 -> 0` is allowed but `255 -> 0` is not. Natural UInt32 counter wrap is handled separately. No textures are buffered for this window and the datagram is unchanged.

This does not identify sessions: an old zero can look like a restart, and missing frame zero can prevent restart detection. Disable the filter for intentional seeking through recorded frames, understanding that old values may then be applied. See [exact ordering rules and limitations](../scripting-api/decoder.md#frame-window).

## Fixed receiver bindings {#fixed-receiver-bindings}

Leave **Validate Binding Cache On Receive** enabled if your scene changes bindings at runtime. For a fixed show rig, disabling it skips repeated table scans, not packet or target activity checks. Call `_InvalidateBindingCache()` after modifying a binding in place.

## What valid decode looks like {#what-valid-decode-looks-like}

Compare a new frame with the [receiver's actual value](../troubleshooting/index.md#quick-diagnosis-order). For [compressed fields](../guides/compression.md#verify) check profile compatibility. An Udon CPU receiver needs standard data even if the shader can read the compressed packet.

## Decode order {#decode-order}

The first frame and the fallback path work in stages:

1. Read the header area from the input texture.
2. Validate magic, version, header size, and CRC.
3. Choose a codec handler from the codec ID.
4. Decode payload bytes into the payload byte texture.
5. Read payload bytes.
6. Dispatch variable state messages and RPC messages.

After a valid frame, **Use Predicted Readback** is enabled by default. The decoder can recover the current header and payload together using the previous configuration, reducing two sequential GPU readback waits to one. It still checks the current header before applying any values or RPCs. Changed settings or payload length cause the same captured image to be processed through the fallback path.

No extra material assignment is required. You can disable the optimization under **Diagnostics > Advanced Decode** for comparison. Manual layout and safety modes retain sequential decoding. CRC failures discard the frame even when speculative GPU decoding has already run. Measure the applied frame rate separately from the number of readbacks.

## Overlapping readbacks {#overlapping-readbacks}

**Overlap Readbacks** is enabled by default under **Diagnostics > Advanced Decode**. The decoder can retain two images, starting the next capture while the first is waiting on the GPU. Results are applied in capture order. If both slots are occupied, it skips a new capture instead of extending a queue. Disable this option to compare with single-slot operation; no sender change is needed.

This can reduce missing frames when a readback takes longer than one update, but uses more memory and can increase application latency and GPU/CPU load. Each snapshot needs about 3.52 MiB at 640x360 or 31.64 MiB at 1920x1080; two allocated slots double that storage, excluding byte buffers. It cannot recover frames that never reached the input texture. **Pending Frames** shows occupied slots and **Skipped Busy Captures** counts attempts rejected at capacity, not unique lost frames.

## Receive interpolation {#receive-interpolation}

Each `TSMPNetworkBehaviour` has a receive mode:

| Mode | Result |
| --- | --- |
| None | Ignore received values. |
| Discrete | Apply each received value directly. |
| Continuous | Smooth toward received targets where the component supports it. |

Use `None` when a component should send data but not apply incoming data on that object.

## CRC failures {#crc-failures}

If the decoder logs a CRC mismatch, the frame was damaged before decode. Check scaling, filtering, compression, and Luma4 setting mismatch first.

Typical causes:

- OBS resized the TSMP image.
- A material or camera effect altered pixels.
- The receiver input is the wrong texture.
- The header area is cropped.
- Sender and receiver use incompatible texture layout settings.

## Common fixes {#common-fixes}

| Symptom | Try this |
| --- | --- |
| `header=no` | Confirm the full TSMP image reaches the decoder input. |
| `valid=no` with CRC warnings | Remove scaling/filtering/color processing from the transport. |
| `msg=0` | Confirm encoder payload is non-zero and setup bindings exist. |
| RPC count stays zero | Test with `TSMPNetworkGameObjectToggle` and check frame loss. |
| Values are received but not applied | Check receive interpolation and active state. |
