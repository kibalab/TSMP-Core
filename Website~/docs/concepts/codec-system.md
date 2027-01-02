# Codec selection

A raster codec controls how much data fits into an image. A field compressor controls how many bytes a value needs. Changing one does not change the other.

## Luma4 {#luma4}

At 640 × 360 with 8 px blocks, the grid is 80 × 45. Subtract five rows before the payload and one end row: 80 × 39 blocks remain. [Luma4](../codecs/overview.md) uses two blocks per byte, so the payload capacity is **1,560 B**, including network message headers.

## Luma4 in setup {#luma4-in-setup}

`TSMPSetup` shows the Luma4 handler in the Codec tab. If it does not appear:

1. Confirm the Luma4 package is installed.
2. Click `Refresh Codecs`.
3. Confirm the codec prefab and catalog assets are present.
4. Keep the Luma4 handler on the decoder for headers.

Sender and receiver must use compatible Luma4 settings. A codec mismatch can still produce visible pixels, but the decoder may read the wrong blocks or wrong byte values.

## Capture quality matters {#capture-quality-matters}

The codec can only decode what survives the transport path. Avoid:

- Bilinear or trilinear scaling on the encoded area.
- Color correction or tone mapping.
- Video compression over the TSMP region.
- OBS filters that alter pixel values.
- Cropping that removes header or payload blocks.
- Camera effects that draw over the TSMP output.

If the decoder reports CRC mismatch, debug the transport before changing network components.

## Capacity and quality tradeoff {#capacity-and-quality-tradeoff}

Higher texture resolution gives more payload capacity, but it also costs more rendering, capture, and decode work.

Start with the sample defaults. Increase resolution only when the debug canvas shows payload usage near capacity and you have already reduced unnecessary synchronized data.
