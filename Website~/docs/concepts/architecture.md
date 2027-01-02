# How TSMP works

TSMP turns scene data into pixels, sends those pixels through a texture or video path, and turns them back into scene changes.

The same idea works in the Unity editor, in Play mode, and in an uploaded VRChat world. The risky part is the transport path: if the pixels change, the data changes.

## Sender {#sender}

An optional [compression profile](../guides/compression.md) runs on eligible values **before** raster encoding. It can free payload space, but it cannot repair a distorted image. Send Mode controls frequency independently.

On the sender side, `TSMPEncoder` looks for enabled TSMP network components. Each component copies its current state into one or more `[TransSync]` fields before the encoder reads them.

The encoder then:

1. Builds a network payload from variable state messages and queued RPC messages.
2. Writes a 56-byte TSMP header with frame index, codec ID, payload size, and CRC.
3. Passes the header and payload to the selected codec.
4. Writes the resulting pixels into the output render texture.

Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.

## Transport {#transport}

The encoded texture can be displayed, captured, streamed, or looped back.

Common transports:

:::choice platform required
::case unity
A local render texture path for testing.
::case vrchat
A VRChat screen-space TSMP output seen by a camera.
:::

- Spout to OBS.
- OBS output back into a receiver texture.

The transport must preserve the TSMP region. Avoid color correction, compression, scaling, filtering, anti-aliasing, or post-processing on the encoded area.

## Receiver {#receiver}

After validating the header, the decoder parses messages in order. Network ID selects a receiver. A variable also requires a compatible type and [field hash](../scripting-api/protocol.md#hashing-rule). A named RPC invokes a method. A [shader consumer](../guides/shader-receive.md) can read a field without a CPU binding.

## Failure boundaries {#failure-boundaries}

A bad header prevents dispatch. A missing binding skips the corresponding value. If a later message fails to parse, callbacks already executed are not rolled back. Group values that must be applied together in [one packed field](../developer/custom-network-packed-data.md).
