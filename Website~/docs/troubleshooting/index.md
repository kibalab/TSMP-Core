# Troubleshooting

Use the [local loopback](../getting-started/quickstart.md) to isolate transport failures.

## Quick diagnosis order {#quick-diagnosis-order}

Change a known value or send a new RPC. Check these in order:

1. TX advances. With no completed message the encoder leaves the last image in place.
2. RX reads the intended image and a **new** frame index. A duplicate can still show `valid=yes`.
3. Set `Diagnostics → Advanced Decode → Decode Safety Mode` to `Off` for application. `Parse Only` can count messages without applying them.
4. For variables, check `Applied Variables` and the destination value. For an RPC, check the method's effect. Counts alone do not prove delivery.

## Output is a flat gray texture {#output-is-a-flat-gray-texture}

In Play mode check the encoder output, selected codec and active bindings. Send a fresh RPC or change a field. In Edit mode check whether editor encoding is enabled before diagnosing the capture path.

## Output changes, but receiver does not move {#output-changes-but-receiver-does-not-move}

First check `Last Error` and `valid` on a new frame. `msg` is read before all messages are validated. After switching from `Parse Only` to `Off`, send a new value. If the frame parses but the value is missing, check the Network ID, key, type, receive direction and active state.

**Only one compressed field stopped?** First switch its sender to **None**. If standard values work, check the [receiver type](../guides/compression.md#requirements), key, profile, capacity, error settings and Byte Limit. If the entire frame stops when enabling compression, check for a receiver predating type 16. A missing menu can simply mean that no field opted in.

## CRC mismatch {#crc-mismatch}

The received pixels do not match the written header. Check:

- Scaling or filtering.
- OBS color conversion.
- Post processing over the TSMP area.
- Wrong input texture.
- Cropped header area.
- Sender and receiver using incompatible Luma4 settings.

CRC mismatch means the frame is discarded before payload processing. Receiver objects cannot update from that frame.

## Payload buffer is full {#payload-buffer-is-full}

The frame cannot fit all selected data.

Fix in this order:

1. Reduce synchronized objects.
2. Reduce selected humanoid bones or blend shapes.
3. Avoid full avatar pose sync unless it is required.
4. Increase output capacity.
5. Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.

If this appears only when another player joins, check avatar pose sync and per-player payload growth.

## RPC calls are missed {#rpc-calls-are-missed}

Short events can be lost if the video path drops the frames carrying them.

Check:

- Receiver loss percentage.
- `rpc` count on TX and RX.
- Duplicate RPC counters.
- Whether the receiving object has the matching network ID.
- Whether the method name passed to `SendTransRPC` exactly matches the public method.

For loopback tests, use `TSMPNetworkGameObjectToggle` first.

## Avatar movement is choppy {#avatar-movement-is-choppy}

Check:

- Receiver loss percentage.
- Encoder frame rate.
- Payload capacity.
- Whether full pose data is being truncated.
- Receive interpolation mode.
- Whether the receiver avatar rig has the expected humanoid targets.

If root motion moves but limbs lag or freeze, the pose payload is usually too large, selected bones are incomplete, or the receiver is skipping frames.

## Luma4 does not appear {#luma4-does-not-appear}

Verify:

1. The Luma4 package is imported.
2. The Luma4 codec prefab exists.
3. `TSMPSetup` has refreshed the codec catalog.
4. The selected codec list is not empty.

Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.

## Script compilation fails {#udonsharp-compile-fails}

:::choice platform required
::case unity
If you removed the SDK, check Scripting Define Symbols for leftover `UDONSHARP` or `COMPILER_UDONSHARP` entries.
::case vrchat
Compile all UdonSharp programs after large script or assembly changes. If Unity reports stale Udon fields, let Unity finish C# compilation, then compile UdonSharp again.

If errors mention unsupported Udon APIs, check whether the script uses a Unity API that is available in C# but not exposed to Udon.
:::

## Values update only in the editor {#a-value-updates-in-editor-but-not-in-vrchat}

:::choice platform required
::case unity
Check that the receiver is active in the built scene. If managed stripping is enabled, preserve the TransSync fields and RPC methods accessed through reflection.
::case vrchat
Check:

- The script belongs to a UdonSharp assembly when required.
- UdonSharp compile completed after the latest code change.
- The field type is supported by TSMP and UdonSharp.
- The receiver component is active in the uploaded world.
- The runtime path does not depend on editor-only APIs.
:::
