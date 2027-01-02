---
help:
  tsmp.codec-rgb16: shipped-codec-examples-and-compatibility
  tsmp.codec-rgb20: shipped-codec-examples-and-compatibility
  tsmp.codec-color256: shipped-codec-examples-and-compatibility
---

# TSMPCodec

Namespace: `K13A.TSMP`

Base type for codec handlers.

A codec handler tells the encoder how to write payload bytes into pixels and tells the decoder which material/options should be used to recover payload bytes.

## Public fields {#public-fields}

| Field | Type | Use |
| --- | --- | --- |
| `codecId` | `ushort` | Stable codec ID written into the frame header. |
| `displayName` | `string` | Editor-facing name. |
| `supportsNativeBlockRaster` | `bool` | Native compact-raster capability; false by default. See [contract](#native-encoder-capabilities). |
| `supportsNativeEncoderOptionBytes` | `bool` | Native option-storage reuse capability; false by default. See [contract](#native-encoder-capabilities). |
| `codecOptionBytes` | `byte[]` | Decoder-side option bytes copied from the frame header. |
| `selectedDecodeMaterial` | `Material` | Material used for byte decode. |
| `calibrationMaterial` | `Material` | Optional preparation material assigned on the codec prefab; hidden in the ordinary Inspector. |
| `payloadStartRow` | `int` | First payload row for decode. |
| `payloadBlockCount` | `int` | Number of payload blocks to decode. |
| `byteCount` | `int` | Requested payload byte count. |

Runtime encoder query result fields are public for Udon event bridge use. They are assigned by `OnTSMPEncoderQuery()` and `OnTSMPEncoderWritePayload()`.

## Runtime encode methods {#runtime-encode-methods}

| Method | Use |
| --- | --- |
| `GetEncoderSymbolMode()` | Return symbol mode for frame header. |
| `GetEncoderPayloadStartRow(width, blockSize)` | Return first payload row. |
| `GetEncoderPayloadCapacityBytes(width, height, blockSize)` | Return payload byte capacity. |
| `GetEncoderCodecOptionByteCount()` | Return option byte count, max 5. |
| `GetEncoderCodecOptionByte(index)` | Return one option byte. |
| `WriteEncoderPayload(...)` | Write payload bytes into encoder pixels. |
| `ApplyDecodeOptions()` | Apply decoder state from header/options. |

:::choice platform required
::case unity
The native encoder invokes the codec methods directly.
::case vrchat
These methods must be UdonSharp-compatible if the codec should run inside VRChat.
:::

## Helper methods {#helper-methods}

| Method | Use |
| --- | --- |
| `ReadCodecOptionByte(index, fallback)` | Read one codec option with fallback. |
| `ReadCodecOptionFlag(index, fallback)` | Read one option as a boolean. |
| `GetEncoderActiveWidthBlocks(width, blockSize)` | Calculate writable block width. |
| `GetEncoderActiveHeightBlocks(height, blockSize)` | Calculate writable block height. |
| `WriteEncoderColorBlockAtIndex(...)` | Fill one encoded block with a color. |
| `ReadEncoderBits(...)` | Read arbitrary bits from payload bytes. |

## Editor/native methods {#editornative-methods}

Available outside `COMPILER_UDONSHARP`:

| Method | Use |
| --- | --- |
| `SymbolMode` | Native symbol mode property. |
| `TryWriteFrame(...)` | Write complete frame into a `Texture2D`. |
| `TryWriteFrameBuffered(..., ref Color32[] pixels, out string error)` | Optional native writer that reuses an encoder-owned raster buffer. The default calls `TryWriteFrame`, so existing codecs remain compatible. |
| `SupportsGpuLuma4Encoding` | Optional native opt-in, false by default. True lets the encoder use the standard Luma4 GPU raster writer. Only opt in when the codec uses the unchanged Luma4 palette, header layout and byte-to-nibble mapping. |
| `GetCodecOptionBytes()` | Native codec option byte array. |
| `DecodeMaterialCount` | Number of decode materials. |
| `GetDecodeMaterial(index)` | Decode material lookup. |
| `DebugMaterialCount` | Number of debug materials. |
| `GetDebugMaterial(index)` | Debug material lookup. |
| `ConfigureMaterials(context)` | Configure decode/debug materials. |

## Native encoder capabilities {#native-encoder-capabilities}

Since Core 1.2.0-beta.1, these inherited public `bool` fields are opt-in capability declarations, not per-frame requests or transport-format flags. Both default to `false`. Enable them on a codec prefab only after validating its implementation. They are independent of each other and of `SupportsGpuLuma4Encoding`.

### `supportsNativeBlockRaster` {#supportsnativeblockraster}

The ordinary Unity (non-Udon) encoder first attempts the GPU Luma4 writer if `SupportsGpuLuma4Encoding` is true. If that path is not used, the CPU writer uses a compact staging texture only when `useBlockSymbolTexture` and `supportsNativeBlockRaster` are true, `blockSize > 1`, and both configured dimensions are exactly divisible by `blockSize`.

```mermaid
flowchart TD
    A["Build header using original geometry"] --> B{"GPU Luma4 supported and write successful?"}
    B -->|Yes| H["Commit successful frame"]
    B -->|No| C{"Compact raster conditions satisfied?"}
    C -->|Yes| D["Compact staging: W/B × H/B, writer block size 1"]
    C -->|No| E["Full staging: W × H, original block size"]
    D --> F{"TryWriteFrameBuffered succeeds?"}
    E --> F
    F -->|true| G["Blit to output (Point for compact)"]
    F -->|false| I["Report error and abort (no retry)"]
    G --> H
```

In the compact case `TryWriteFrameBuffered` receives a texture of size `(width / blockSize, height / blockSize)` and a writer block size of `1`. The encoder point-samples the staging texture into the output. Otherwise it passes the full configured dimensions and original block size. The header, capacity calculation and protocol geometry still use the original dimensions and block size; do not rewrite the header for the staging texture.

Opt in only if both calls produce identical output after point expansion: each symbol block must be uniform, and finder, header, calibration, payload, end marker, unused pixels and orientation must agree. Capacity and payload-start calculations must depend on the logical block grid, not physical symbol size. A codec that relies on sub-block patterns, absolute pixel coordinates or a minimum physical block size must leave the flag false unless equivalence is demonstrated. For example, 1280 × 720 at block size 8 becomes a 160 × 90 staging texture (14,400 texels instead of 921,600). This ratio describes texture size, not execution time.

The base `TryWriteFrameBuffered` delegates to `TryWriteFrame`, so an existing writer can opt in without a buffered override if it meets the same contract. If the writer returns `false`, Core reports the error and aborts the attempt; it does not retry at full resolution or switch codecs. Full resolution is a selection fallback, not error recovery.

### Native buffer ownership {#native-buffer-ownership}

`texture` and the `ref Color32[] pixels` slot belong to the encoder during normal encoding. `pixels` may be null, have a different length, or contain data from an earlier frame or another codec. Allocate or replace it only when necessary, return the replacement through `ref`, and initialize every output texel (including unused regions) on every successful write. Do not retain it in codec state, share it between independent encoders, destroy the texture, make it non-readable, or use the references asynchronously. Treat `headerBytes` and `payloadBytes` as read-only borrowed inputs; do not mutate or retain them. Upload the completed image before returning `true` (for example, `SetPixels32` and `Apply(false, false)`). `FrameRaster.EnsureClearedPixels` reuses an exact-length array and clears it to neutral RGBA (128, 128, 128, 255); use it if that background matches your format.

Example: the Luma4 native writer pattern, a fragment for a `TSMPCodec` subclass using `UnityEngine` and `K13A.TSMP`. Only use `Luma4Raster` if the complete frame format matches Luma4.

```csharp
#if !COMPILER_UDONSHARP
public override bool TryWriteFrame(Texture2D texture, int blockSize,
    byte[] headerBytes, byte[] payloadBytes, out string error)
{
    Color32[] pixels = null;
    return TryWriteFrameBuffered(texture, blockSize, headerBytes,
        payloadBytes, ref pixels, out error);
}

public override bool TryWriteFrameBuffered(Texture2D texture, int blockSize,
    byte[] headerBytes, byte[] payloadBytes, ref Color32[] pixels,
    out string error)
{
    return Luma4Raster.TryWriteFrameBuffered(texture, blockSize,
        headerBytes, payloadBytes, ref pixels, out error);
}
#endif
```

### `supportsNativeEncoderOptionBytes` {#supportsnativeencoderoptionbytes}

When false, the native header builder uses `GetCodecOptionBytes()` as before. When true, Core bypasses that override and calls `GetEncoderCodecOptionByteCount()` and `GetEncoderCodecOptionByte(index)` instead. It clamps the count to 0–5, returns null for zero, and clamps each value to 0–255. A private scratch array on the codec instance is allocated for a nonzero count when absent or of a different length; otherwise it is reused. All active entries are refreshed on every native header build. Zero count does not require releasing the previous array. The header writer synchronously copies the option values and computes the CRC; the scratch reference is not part of the public API.

```mermaid
flowchart TD
    A["Build native header"] --> B{"supportsNativeEncoderOptionBytes?"}
    B -->|false| C["GetCodecOptionBytes()"]
    B -->|true| D["Clamp option count to 0–5"]
    D --> E{"Count is zero?"}
    E -->|Yes| F["Return null"]
    E -->|No| G{"Buffer has exact length?"}
    G -->|Yes| H["Reuse buffer"]
    G -->|No| I["Allocate exact-length array"]
    H --> J["Refresh every entry (clamp 0–255)"]
    I --> J
    C --> K["Copy options into header and compute CRC"]
    F --> K
    J --> K
```

Opt in only if these getters reproduce the effective native header option count and byte sequence of `GetCodecOptionBytes()` for every supported configuration. Keep getters inexpensive, deterministic for the current frame and side-effect-free. Keep sender settings stable throughout an encode attempt; Core does not take an atomic snapshot of arbitrary codec state. Do not use decoder-side `codecOptionBytes` as native scratch storage. The flag reuses storage, not stale values, and does not promise zero allocations for the entire encoder. There is no automatic comparison or retry with the old getter on mismatch.

Example: a two-byte implementation following Color256's option layout. Keep the legacy getter for direct callers and non-opted-in instances. This fragment is not a complete codec; the decoder must interpret the same layout.

```csharp
public bool robustChannelDecode = true;
public bool localRefine = true;

public override int GetEncoderCodecOptionByteCount()
{
    return 2;
}

public override int GetEncoderCodecOptionByte(int index)
{
    if (index == 0) return robustChannelDecode ? 1 : 0;
    if (index == 1) return localRefine ? 1 : 0;
    return 0;
}

#if !COMPILER_UDONSHARP
public override byte[] GetCodecOptionBytes()
{
    return new byte[] {
        (byte)GetEncoderCodecOptionByte(0),
        (byte)GetEncoderCodecOptionByte(1)
    };
}
#endif
```

### Prefab serialization and UdonSharp {#prefab-serialization-and-udonsharp}

Both fields must exist under the same names and types in the C# proxy and the UdonSharp program. Do not wrap the serialized fields in `#if !COMPILER_UDONSHARP` or `#if !UDONSHARP`, redeclare them in subclasses, or mark them nonserialized. Core hides `supportsNativeBlockRaster` when `UDONSHARP` is defined and always hides `supportsNativeEncoderOptionBytes` in the Inspector; hiding does not remove serialized fields. The private `_nativeEncoderOptions` array is `[System.NonSerialized]` and compiled only outside both symbols; do not expose or duplicate it in a codec.

Set inherited fields on the prefab using the usual serialized editor workflow, then regenerate/compile the UdonSharp program and verify save, reimport, scene setup and ClientSim. The following illustrates serialized values for a codec that has passed both contracts (e.g. RGB16 or Color256); do not hand-edit generated Udon assets.

```yaml
supportsNativeBlockRaster: 1
supportsNativeEncoderOptionBytes: 1
```

:::choice platform required
::case unity
The native encoder selects the raster and option paths independently for each codec.
::case vrchat
The Udon encoder does not read either native flag. Its block texture path is selected by `useBlockSymbolTexture` and a non-null `blockExpandMaterial`; it passes original dimensions/block size and `encoderPixelsAreBlocks` to `WriteEncoderPayload`. Write into the provided array in place and use `payloadByteCount`, not backing array length. The prepared bridge does not copy a replacement pixel array back. Header options already come from per-attempt query getters (with the existing scalar-field bridge fallback). Changing either native flag does not change Udon raster or option behavior.
:::

### Shipped codec examples and compatibility {#shipped-codec-examples-and-compatibility}

| Codec package | Block raster | Option reuse | Implementation |
| --- | --- | --- | --- |
| Luma4 1.1.1-beta.1 | false (default) | false (default) | GPU Luma4 opt-in; buffered Luma4 CPU fallback; no options. |
| RGB16 2.2.0-beta.1 | true | true | Grid-based calibration/payload; five bytes: R/G/B bits, local refine, radius. |
| RGB20 2.2.0-beta.1 | true | false (default) | Grid-based calibration/payload; no options. |
| Color256 2.2.0-beta.1 | true | true | Grid-based calibration/payload; robust channel decode and local refine. |

These are shipped prefab settings, not a guarantee for every configuration. RGB16 rejects unsupported sender channel levels independently of these flags. Existing codecs with both flags false retain the full-resolution CPU writer (unless GPU Luma4 succeeds) and legacy option getter. The base buffered-writer delegation remains intact. This is source/behavior compatibility, not a guarantee that old precompiled Udon programs or package combinations work without rebuilding. Packages using these fields should declare Core 1.2.0-beta.1 or an explicitly tested compatible version in both Unity and VPM dependencies.

Before enabling either flag, compare full-resolution and point-expanded compact output including unused areas; independently recover header/CRC and payload; test empty, shrinking and maximal payloads, non-divisible dimensions, block size 1, resize, codec switches, two independent encoder buffers, changes to option values/counts and both flags off. Verify legacy-only writers, GPU success/fallback, native writer failure and Udon compilation/serialization separately. The beta release notes report successful native and ClientSim frame tests but a remaining SDK Editor Odin exception during a separate prefab save/forced reimport test; opt-in or successful compilation does not guarantee all Editor serialization issues are resolved.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecRGB16
target: inspector.codec-rgb16
:::

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecRGB20
target: inspector.codec-rgb20
:::

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecColor256
target: inspector.codec-color256
:::

## Udon event bridge {#udon-event-bridge}

`TSMPCodec` exposes public event methods used by the encoder:

| Method | Purpose |
| --- | --- |
| `OnTSMPEncoderQuery()` | Populates encoder query result fields. |
| `OnTSMPEncoderWritePayload()` | Calls `WriteEncoderPayload` and stores the result. |

The encoder uses this bridge so optional codec packages can be called without hard-coding codec classes.

The Udon Encoder queries once per encoding attempt, so changing options on the same codec instance updates its capacity, payload row and header options together. Getters should be inexpensive and side-effect-free. A query result is reused within that attempt, not across subsequent encodes.

`OnTSMPEncoderQuery()` also populates `encoderQueryValues`, a reused `int[10]`: codec ID, symbol mode, payload start row, capacity in bytes, option count, then five option bytes. The bridge reads this array in one call. Treat it as a read-only result that changes on the next query, not as persistent configuration. Existing individual result fields remain available; custom codecs continue to override the same getters and need no codec-specific invalidation API.

## Runtime decode preparation {#runtime-decode-preparation}

`PrepareDecode(Texture source, Material material)` is called immediately before each header or payload byte pass, after the decoder has assigned the source dimensions, sample size, byte count and layout. `TSMPDecoder` supplies its owned input snapshot to this hook and the following byte Blit, keeping header and payload on the same captured image. Do not modify or release the supplied texture. Callers outside `TSMPDecoder` must capture or otherwise stabilize their own input. Override the hook for optional GPU preparation, and call `base.PrepareDecode(source, material)` first to clear the previous LUT keyword. Existing codecs need no override.

The protected `GetDecodeSampleSize(material)` helper resolves automatic sampling and clamps it to the block size, matching the decode shader. `PrepareCalibrationLut(source, material, width)` renders the assigned `calibrationMaterial` into a reusable, one-row, linear `ARGBFloat` texture. It copies the byte material's properties to the preparation material, binds the result as `_CalibrationLut`, and enables the local `TSMP_CALIBRATION_LUT` keyword. Declare both shader variants with `#pragma multi_compile_local _ TSMP_CALIBRATION_LUT` so they survive Player builds.

Assign the preparation material on the codec prefab. Its shader must write every LUT texel and must not read the LUT being written. Keep an ordinary decode variant for missing resources, unsupported Float32 allocation, empty output and modes where the extra pass is slower. Do not quantize calibration values to Half or 8-bit: this can change decoded bytes. The LUT is refreshed per pass, not reused across frames.

The base class releases its LUT on disable and destruction. If a codec overrides either lifecycle method, call the base implementation. Direct callers of the preparation hook must set the same material properties as the decoder and perform the byte blit immediately afterwards.

| Member | Contract |
| --- | --- |
| `public virtual void PrepareDecode(Texture source, Material material)` | Per-pass hook; no return value. The base disables LUT use and clears its previous material binding when the material changes. |
| `protected int GetDecodeSampleSize(Material material)` | Requires a non-null material. `_SampleSize > 0.5` uses its floored value; otherwise the default is 4 for blocks at least 8 pixels, or 3. The result is clamped to `1..min(blockSize, 8)`. |
| `protected void PrepareCalibrationLut(Texture source, Material material, int width)` | Requires the base hook first. `width` counts LUT entries, not byte-output pixels. Allocates/reuses `width x 1`, copies material properties, draws the preparation shader, binds `_CalibrationLut` and enables the keyword only after successful texture creation. |
| `protected virtual void OnDisable()` / `OnDestroy()` | Clear the owned LUT binding, release and destroy the generated texture. Do not destroy the assigned materials. |

Missing inputs, non-positive width or `_ByteCount`, a non-ARGBFloat result, or failed texture creation leaves the ordinary shader path selected when the base hook was called. Native compilation additionally checks preparation shader support and `SystemInfo.SupportsRenderTextureFormat`; those checks are not compiled into Udon. This is not a guarantee that a shader with an implementation error will recover automatically.

The material arguments and `calibrationMaterial` are mutable, externally assigned references. The hook does not clone them. Setup owns its prepared material copies; independent integrations must manage material sharing and lifetime themselves. Allocation reuse does not mean reuse of calibration values across passes.

See the [implementation guide](../developer/codec-implementation.md) for the Luma4 hook and the [shader guide](../developer/codec-shaders.md) for preparation output, keyword variants and LUT reads.
