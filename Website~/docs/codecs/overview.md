---
help:
  tsmp.codec-luma4: luma4
---

# Codecs

A codec maps payload bytes to blocks of pixels and back. Field compression happens before this step.

## Luma4 {#luma4}

Luma4 encodes four bits per block using 16 brightness levels. One payload byte occupies two blocks. The decoder also needs Luma4 for the header, regardless of the payload codec.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecLuma4
target: inspector.codec-luma4
:::

## Selecting Luma4 {#selecting-luma4}

Choose `Luma4` under `TSMPSetup → Codec`. If missing, check the [installed packages](../getting-started/package-layout.md) and use `Refresh Codecs`. Verify both ends use the same block size.

## If the decoded frame fails {#if-the-decoded-frame-fails}

Test with [direct input](../getting-started/quickstart.md) first. If only the captured image fails, compare its edges, orientation and brightness with the encoder output before changing the codec.
