# Scene checklist

Use this checklist before testing in VRChat, recording an OBS loopback, or sharing a sample scene with someone else.

## Controller {#controller}

Check that the controller has one encoder, one decoder and the Luma4 handler. Confirm the objects and IDs in `TSMPSetup → Debug`.

## Textures {#textures}

- Encoder output is a valid `RenderTexture`.
- Decoder input points to the captured TSMP texture, not an unrelated preview texture.
- Payload byte texture exists and is large enough for the decoded payload.
- Sender and receiver use the same visible TSMP area.
- The encoded texture is not scaled, blurred, color-corrected, post-processed, or compressed before decode.
- Filter mode is point where possible, mipmaps are off, and anti-aliasing is not applied to data textures.

## Network components {#network-components}

- Objects that should send data have a TSMP sync component.
- The GameObject and component are enabled.
- Network IDs are unique.
- Receiver objects have matching TSMP components and bindings.
- Receive interpolation is not set to `None` unless you intentionally want to ignore incoming values.
- For `TSMPNetworkBlendShapesSync`, only the blend shapes you actually need are selected.
- For humanoid sync, the selected bones include the animated body parts you expect to see.

## Capacity {#capacity}

Test the busiest cue, including simultaneous pose changes and RPCs. Check deferred fields, not just the average payload.

## Runtime check {#runtime-check}

Change a known value. Check for a new frame index on each end and observe the new value on the receiving object. No pending messages means no new frame.

## Isolate the transport {#before-blaming-the-decoder}

Compare [direct loopback](quickstart.md) with the [captured return](../guides/obs-spout-loopback.md). If both fail, inspect [receiver diagnostics](../troubleshooting/index.md).
