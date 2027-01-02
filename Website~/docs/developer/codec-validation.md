# Codec validation

Compare decoded bytes before testing a camera or video encoder. [MyCodec](codec-implementation.md#10-validate-the-codec) gives a deterministic 3,120-byte input and output layout.

## Basic checks {#basic-checks}

| Check | Expected result |
| --- | --- |
| Codec appears in Setup | Catalog and prefab discovery work. |
| Author and description appear | Package metadata can be read. |
| Encode one frame | Output texture changes and header remains readable. |
| Decode one frame | Header CRC passes and payload bytes recover. |
| Switch codec away and back | No stale pixel blocks remain. |

## Byte round-trip test {#byte-round-trip-test}

Use a deterministic payload:

- Increasing bytes `0, 1, 2, ...`.
- Alternating bytes `0x00, 0xFF`.
- Random bytes with a fixed seed.
- Short payload smaller than one row.
- Payload that ends exactly on a row or block boundary.

After decoding, compare every byte up to `PayloadSize`.

## Header and layout test {#header-and-layout-test}

Confirm the codec respects:

- Header size and header location.
- `PayloadSize`.
- Payload start row or block.
- Block size.
- Decode sample size.
- Codec option bytes.

The decoder should never need to guess the payload size from visible pixels.

## Capture path test {#capture-path-test}

Test through the real path users will use:

:::choice platform required
::case unity
- In-editor loopback.
- OBS/Spout or equivalent if the world uses it.
- The intended frame size.
- The intended frame rate.
::case vrchat
- In-editor loopback.
- VRChat runtime capture.
- OBS/Spout or equivalent if the world uses it.
- The intended frame size.
- The intended frame rate.
:::

Watch `TSMPDebugCanvas` for bitrate, loss, frame index, codec ID, and decoder errors.

## Runtime test {#runtime-test}

:::choice platform required
::case unity
Test the codec in Play mode. The decoded bytes must match the input after the full texture path.
::case vrchat
When the codec has UdonSharp runtime code:

- Compile all UdonSharp programs.
- Test in Play mode.
- Test in an uploaded VRChat world when the feature depends on client runtime APIs.
- Avoid generic methods, unsupported APIs, and complex expressions that can trigger UdonSharp binder failures.
:::

## Failure patterns {#failure-patterns}

| Symptom | Likely cause |
| --- | --- |
| Header valid but payload wrong | Payload start/block layout mismatch. |
| CRC warning | Header pixels corrupted or sampled incorrectly. |
| Stale blocks after codec switch | Output texture not fully overwritten or cleared. |
| Works in editor but not runtime | UdonSharp API or VRChat runtime API difference. |
| Works at one size only | Shader assumes a fixed texture size. |
