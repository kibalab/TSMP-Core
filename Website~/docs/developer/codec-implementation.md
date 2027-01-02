# Codec implementation guide

Implement `MyCodec`, a test codec that writes one byte as a gray block. Its 256 levels make it suitable for a direct texture test; a lossy video path may merge adjacent levels.

## Implementation order {#implementation-order}

Build a codec in this order:

1. Choose a stable `codecId` and symbol mode.
2. Implement capacity calculation.
3. Implement payload writing in C#.
4. Write a decode shader that can recover bytes from the written pixels.
5. Configure decode materials.
6. Register the codec prefab/catalog.
7. Validate byte-for-byte round trip before using real scene data.

Do not start with a complex shader. First make a tiny payload round-trip through one known frame.

## Codec pipeline {#codec-pipeline}

```text
TSMPEncoder
  -> builds header bytes and payload bytes
  -> queries TSMPCodec for symbol mode, start row, capacity, options
  -> passes payload bytes and pixel buffer to TSMPCodec
  -> TSMPCodec writes encoded pixels
  -> output texture is captured or transported

TSMPDecoder
  -> reads frame header
  -> validates CRC
  -> selects codec by codecId
  -> applies codec options
  -> runs codec decode material into a byte texture
  -> reads payload bytes and dispatches messages
```

The encoder does not know codec-specific classes. It calls the selected `TSMPCodec` through the base API. This keeps optional codec packages independent from Core.

## Package layout {#package-layout}

```text
com.example.tsmp.codec.mycodec/
  package.json
  Runtime/
    Scripts/
      TSMPCodecMyCodec.cs
    Shaders/
      TSMPDecodeMyCodecBytes.shader
      TSMPDebugMyCodecCalibration.shader
    Materials/
      GPUDecoderMyCodec.mat
    Prefabs/
      TSMPCodecMyCodec.prefab
  Samples/
```

[package.json](codec-package-definition.md#package-identity)

:::choice platform required
::case unity
UPM: pin Core in `dependencies`. A local project must also resolve Core and its dependencies.
::case vrchat
VPM: specify supported Core versions in `vpmDependencies`. Include a UdonSharp assembly definition for the runtime assembly.
:::

## 1. Choose the symbol model {#1-choose-the-symbol-model}

`codecId` (UInt16) selects a handler. `SymbolMode` (byte) describes the block encoding. Reserve 0 for Luma4 in both. The example uses ID 128 on the prefab and mode 128 in code. These are examples, not registered assignments. Check installed IDs for collisions. Keep Luma4 installed: it decodes the 56-byte header even for custom payloads.

Check header width separately: 56 bytes need 112 Luma4 blocks across three rows, so at least 38 blocks per row. At block size 8, 296 pixels give only 37 blocks; use at least 304 pixels.

## 2. Implement the C# handler {#2-implement-the-c-handler}

Save the complete handler as `TSMPCodecMyCodec.cs`. The native writer at the end is part of the class.

```csharp
using K13A.TSMP;
using UnityEngine;

[AddComponentMenu("TSMP/Codecs/My Codec")]
public sealed class TSMPCodecMyCodec : TSMPCodec
{
    private const int SymbolModeMyCodec = 128;
    private const int BitsPerSymbol = 8;

    public Material byteDecodeMaterial;

    public override int GetEncoderSymbolMode()
    {
        return SymbolModeMyCodec;
    }

    public override int GetEncoderPayloadStartRow(int width, int blockSize)
    {
        return 5;
    }

    public override int GetEncoderPayloadCapacityBytes(int width, int height, int blockSize)
    {
        int activeWidthBlocks = GetEncoderActiveWidthBlocks(width, blockSize);
        int activeHeightBlocks = GetEncoderActiveHeightBlocks(height, blockSize);
        int payloadRows = Mathf.Max(0, activeHeightBlocks - GetEncoderPayloadStartRow(width, blockSize) - 1);
        return activeWidthBlocks * payloadRows * BitsPerSymbol / 8;
    }

    public override bool WriteEncoderPayload(
        Color32[] pixels,
        int width,
        int height,
        int blockSize,
        byte[] payloadBytes,
        int payloadByteCount)
    {
        int activeWidthBlocks = GetEncoderActiveWidthBlocks(width, blockSize);
        if (payloadBytes == null || payloadByteCount < 0 ||
            payloadByteCount > payloadBytes.Length ||
            payloadByteCount > GetEncoderPayloadCapacityBytes(width, height, blockSize))
            return false;

        int payloadStartBlock = GetEncoderPayloadStartRow(width, blockSize) * activeWidthBlocks;

        for (int i = 0; i < payloadByteCount; i++)
            WriteEncoderColorBlockAtIndex(pixels, width, height, blockSize, payloadStartBlock + i, ByteToColor(payloadBytes[i]));

        return true;
    }

    public override void ApplyDecodeOptions()
    {
        selectedDecodeMaterial = byteDecodeMaterial;
        payloadStartRow = GetEncoderPayloadStartRow(0, 8);
        payloadBlockCount = byteCount;
    }

    private static Color32 ByteToColor(byte value)
    {
        return new Color32(value, value, value, 255);
    }

#if !COMPILER_UDONSHARP
    public override int SymbolMode => SymbolModeMyCodec;
    public override int GetPayloadStartRow(int width, int blockSize)
        => GetEncoderPayloadStartRow(width, blockSize);

    public override int GetPayloadCapacityBytes(int width, int height, int blockSize)
        => GetEncoderPayloadCapacityBytes(width, height, blockSize);

    public override int GetPayloadBlocksForBytes(int byteCount) => byteCount;

    public override bool TryWriteFrame(Texture2D texture, int blockSize,
        byte[] headerBytes, byte[] payloadBytes, out string error)
    {
        if (!ValidateRasterFrame(texture, blockSize, headerBytes, payloadBytes, out error))
            return false;

        int width = texture.width;
        int height = texture.height;
        Color32[] pixels = FrameRaster.CreateClearedPixels(width, height);
        Luma4Raster.WriteBaseRegions(pixels, width, height, blockSize, headerBytes);
        if (!WriteEncoderPayload(pixels, width, height, blockSize, payloadBytes, payloadBytes.Length))
        {
            error = "Payload does not fit the raster.";
            return false;
        }
        FrameRaster.WriteEndMarker(pixels, width, height, blockSize);
        texture.SetPixels32(pixels);
        texture.Apply(false, false);
        return true;
    }

    public override int DecodeMaterialCount => byteDecodeMaterial != null ? 1 : 0;
    public override Material GetDecodeMaterial(int index) => index == 0 ? byteDecodeMaterial : null;
#endif
}
```

## 3. Write encoder logic {#3-write-encoder-logic}

The encoder-facing method is `WriteEncoderPayload`.

It receives:

| Parameter | Meaning |
| --- | --- |
| `pixels` | Writable output pixel or block buffer. |
| `width`, `height` | Output frame dimensions. |
| `blockSize` | Size of one encoded block. |
| `payloadBytes` | Payload buffer. |
| `payloadByteCount` | Number of valid payload bytes. |

Rules:

- Do not write outside the active frame area.
- Keep header/base regions intact.
- Write only the payload area your codec owns.
- Return `false` if required state is missing.
- Clear or ignore unused capacity consistently.

Useful helpers from `TSMPCodec`:

- `GetEncoderActiveWidthBlocks`
- `GetEncoderActiveHeightBlocks`
- `WriteEncoderColorBlockAtIndex`
- `ReadEncoderBits`

### Capacity must match the shader {#capacity-must-match-the-shader}

The most common codec bug is a mismatch between these three values:

- Encoder payload capacity.
- Encoder payload start block.
- Decoder shader `_StartBlock` and `_ByteCount`.

If any of these disagree, the header can decode correctly while payload messages are corrupted or missing.

## 4. Add codec options {#4-add-codec-options}

MyCodec uses no options. If you add a mode, implement `GetEncoderCodecOptionByteCount()` and `GetEncoderCodecOptionByte(index)`, then enable `supportsNativeEncoderOptionBytes` on the prefab. Otherwise the native encoder uses `GetCodecOptionBytes()` instead. Read the same index with `ReadCodecOptionByte(index, fallback)` inside the **existing** `ApplyDecodeOptions()`. Do not replace its material and row assignments.

## 5. Write a decode shader {#5-write-a-decode-shader}

Decode shaders convert encoded pixels back into byte pixels. The output is a byte texture where each RGBA pixel represents four decoded bytes.

The shader contract is:

```text
DecodeByte(byteIndex) -> integer 0..255
```

`TSMPDecodeByteOutput.cginc` handles packing four decoded bytes into one output pixel. Your shader only needs to implement byte recovery for the codec's symbol representation.

Start from this structure:

```hlsl
Shader "Hidden/TSMP/Decode MyCodec Bytes"
{
    Properties
    {
        _MainTex ("TSMP Source", 2D) = "black" {}
        _BlockSize ("Block Size", Float) = 8
        _SampleSize ("Sample Size", Float) = 0
        _StartBlock ("Start Block", Float) = 0
        _ByteCount ("Byte Count", Float) = 0
        _ActiveWidthBlocks ("Active Width Blocks", Float) = 80
        _SourceWidth ("Source Width", Float) = 640
        _SourceHeight ("Source Height", Float) = 360
        _OutputWidth ("Output Width", Float) = 14
        _OutputHeight ("Output Height", Float) = 1
        _FlipY ("Flip Y", Float) = 1
    }

    SubShader
    {
        Cull Off
        ZWrite Off
        ZTest Always

        Pass
        {
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.kibalab.tsmp.core/Runtime/Codecs/Common/Shaders/cgincs/TSMPDecodeCommon.cginc"

            int DecodeByte(int byteIndex)
            {
                if (byteIndex < 0 || byteIndex >= (int)_ByteCount)
                    return 0;

                float blockIndex = _StartBlock + byteIndex;
                float3 rgb = SampleBlockByIndex(blockIndex);
                return (int)round(saturate(rgb.r) * 255.0);
            }

            #include "Packages/com.kibalab.tsmp.core/Runtime/Codecs/Common/Shaders/cgincs/TSMPDecodeByteOutput.cginc"
            ENDCG
        }
    }

    Fallback Off
}
```

`TSMPDecodeCommon.cginc` provides:

- Source texture sampling.
- Block sampling.
- `PayloadBlockIndex`.
- YCoCg helpers.
- Flip-Y handling.

`TSMPDecodeByteOutput.cginc` calls `DecodeByte(byteIndex)` four times per output pixel and writes the RGBA byte texture.

### Include paths {#include-paths}

Use package include paths for shared TSMP shader files. This keeps codec shaders independent from the project `Assets` layout.

### Shader properties {#shader-properties}

Your decode material should support the standard properties used by `TSMPCodec.ConfigureDecodeMaterial`:

| Property | Meaning |
| --- | --- |
| `_MainTex` | Source TSMP texture. |
| `_BlockSize` | Encoded block size in pixels. |
| `_SampleSize` | Decode sample size from the header/setup. |
| `_StartBlock` | First payload block to decode. |
| `_ByteCount` | Number of payload bytes requested. |
| `_ActiveWidthBlocks` | Active block width of the frame. |
| `_SourceWidth` / `_SourceHeight` | Source frame dimensions. |
| `_OutputWidth` / `_OutputHeight` | Byte texture dimensions. |
| `_FlipY` | Whether source sampling should flip vertically. |

## 6. Add calibration if needed {#6-add-calibration-if-needed}

If the transport changes colors, add calibration symbols before payload blocks.

Typical pattern:

1. Encoder writes a known symbol table.
2. Decode shader samples the calibration table.
3. Decode shader classifies payload blocks by nearest calibration entry.

Expose the calibration start block through material properties when needed. Use `ConfigureMaterials(CodecMaterialContext context)` for editor/native paths and `ApplyDecodeOptions()` for runtime paths.

## Optional calibration preparation {#optional-calibration-preparation}

Calibration means measuring the known reference symbols in the received image, then comparing payload samples with those measured values. Reading the same reference blocks for every output byte repeats work. A lookup table (LUT) can move that work into one GPU preparation pass.

The LUT changes where calibration is calculated, not the packet format or the classification algorithm. A codec that does not benefit from this extra pass should keep its original decode path.

### Call order {#call-order}

For **each header or payload byte pass**, the decoder:

1. Selects the handler and calls `ApplyDecodeOptions()` to choose the byte material and layout.
2. Sets `_MainTex`, source dimensions, block/sample size, `_StartBlock`, `_ByteCount`, byte-output dimensions and `_FlipY` on that material.
3. Calls `PrepareDecode(source, material)`. An override may prepare calibration from those exact settings.
4. Immediately blits the same source Texture reference through the byte material.
5. Requests readback from the byte output, not from the LUT.

Do not prepare in `ApplyDecodeOptions()`: the decoder has not yet assigned all properties for this pass. Do not prepare only in `Start()`, on a codec change, or once per frame. Header and payload passes can use different settings and run at different times.

`TSMPDecoder` copies the input into an owned snapshot before the header pass and supplies that snapshot to every preparation and byte pass in the decode operation. Do not modify or release it. Header and payload therefore use the same captured image even when the video producer updates its source texture. The hook itself does not capture an image: integrations that call codecs without `TSMPDecoder` must provide their own stable input.

### Minimal Luma4 hook {#minimal-luma4-hook}

The Luma4 handler uses the following override. It belongs inside the existing codec class, alongside its encode methods and `ApplyDecodeOptions()`.

```csharp
public override void PrepareDecode(Texture source, Material material)
{
    base.PrepareDecode(source, material);
    if (material == null || GetDecodeSampleSize(material) <= 1)
        return;

    PrepareCalibrationLut(source, material, 16);
}
```

Luma4 has 16 reference symbols, so the table is 16 by 1. Effective sampling of one retains the original path because the preparation overhead outweighed the saved sampling in the measured configuration. This is a Luma4 policy, not a rule Core applies to other codecs. Measure your own codec, including preparation cost, before choosing a condition.

Assign a material using the Luma4 preparation shader to the inherited `calibrationMaterial` field on the codec prefab. This field is hidden from the ordinary Inspector; configure the serialized prefab field through your package's editor tooling or Inspector Debug mode. End users should receive an already configured catalog/prefab, not an extra setup step.

The byte shader also needs `_CalibrationLut`, the `TSMP_CALIBRATION_LUT` local variants and the original sampling fallback. The [shader guide](./codec-shaders.md) shows their implementation. Adding only the C# override does not add LUT support to a shader.

### Resource ownership and fallback {#resource-ownership-and-fallback}

- The codec base owns the generated LUT RenderTexture. It reuses the allocation, redraws its contents before each enabled pass, and releases/destroys it on disable or destruction.
- `calibrationMaterial` and the byte material are assigned references, not materials the hook creates. The hook changes their properties. Setup prepares controller-owned material copies; a custom integration must also prevent conflicting use of shared materials.
- Always call `base.PrepareDecode(source, material)` before testing your enable condition. This disables the old LUT keyword, including when the same material now needs the ordinary path.
- If you override `OnDisable()` or `OnDestroy()`, call the corresponding base implementation. Do not destroy package material assets or an externally supplied source/output texture.
- Missing source, material, preparation material, invalid LUT width or empty byte output skips preparation. Native checks also reject unsupported preparation shaders/ARGBFloat devices; both paths check the resulting format and texture creation. Keep the original shader variant available.
- Use one-row, linear `ARGBFloat` with 32-bit float channels, point filtering and no mipmaps. Do not substitute Half, 8-bit or sRGB storage: rounding can change which symbol wins near a classification boundary.
- If there are multiple preparation passes, define their order and fully overwrite each target. Never sample a LUT while writing into that same texture.

For method signatures, guards and lifecycle behavior, see [TSMPCodec Scripting API](../scripting-api/codec.md#runtime-decode-preparation). Validate missing-resource fallback, changing sample sizes, disable/re-enable, multiple codec instances and both Player shader variants with byte-for-byte comparisons.

## 7. Configure materials {#7-configure-materials}

Create a material using `Hidden/TSMP/Decode MyCodec Bytes` from step 5. Assign it to `byteDecodeMaterial` on the handler prefab. Step 2 already selects this material and sets `payloadStartRow = 5` and `payloadBlockCount = byteCount`. No calibration pass is needed.

## 8. Implement editor/native frame writing {#8-implement-editornative-frame-writing}

The handler in step 2 already implements `TryWriteFrame`. Native Unity calls `TryWriteFrameBuffered`, which delegates to it by default. `ValidateRasterFrame` uses `GetPayloadCapacityBytes`, not `GetEncoderPayloadCapacityBytes`. Both must agree. At 640 × 360 and 8 px per block, there are 80 × 45 blocks. Rows 0–4 and the last row are reserved. The first payload block is 400 and 80 × 39 = **3,120 bytes** fit. Test 3,121 bytes as a rejection case.

## 9. Register the codec {#9-register-the-codec}

To make it appear in `TSMPSetup`:

1. Create a prefab with your codec component.
2. Assign `codecId`, `displayName`, materials, and options.
3. Add a `TSMPCodecCatalog` asset that references the prefab.
4. Put package metadata in `package.json`.
5. Refresh codecs in `TSMPSetup`.

The encoder should never hard-code your codec type. It should call it through `TSMPCodec`.

## 10. Validate the codec {#10-validate-the-codec}

At 640 × 360, use a linear RGBA32 texture, no mipmaps, point sampling, block size 8. Write 3,120 bytes with `payload[i] = (byte)((i * 53 + 1) % 256)`. Blit to a linear 780 × 1 RGBA8 target using `_StartBlock=400`, `_ByteCount=3120`, `_OutputWidth=780`, `_OutputHeight=1` and `_FlipY=1`. Compare every byte, including the last one. This isolates the raster and shader; test a valid NetworkFrame separately.

## Common failure modes {#common-failure-modes}

| Symptom | Likely cause |
| --- | --- |
| Header valid but payload invalid | Payload start row or byte capacity mismatch. |
| CRC mismatch | Header region is damaged or shader reads wrong pixels. |
| Works in editor, fails in Udon | Runtime path uses unsupported API or differs from native path. |
| Old data remains visible | Output clearing or unused-region handling is incomplete. |
| Decoder reads too few bytes | `payloadBlockCount` or `_ByteCount` is wrong. |
| Codec does not appear in setup | Missing catalog, prefab reference, or package metadata. |
