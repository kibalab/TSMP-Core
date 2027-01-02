# Custom codec

Change the payload codec to change how bytes appear as pixels. To shrink the values themselves, use [field compression](compression.md) instead. The [working handler](codec-implementation.md#2-implement-the-c-handler) and [decode shader](codec-implementation.md#5-write-a-decode-shader) belong to the same example.

## Core shader includes {#core-shader-includes}

| Include | Use it for | API |
| --- | --- | --- |
| `TSMPDecodeCommon.cginc` | Shared decode uniforms, `appdata`/`v2f`, vertex function, block sampling helpers, luma sampling, and YCoCg conversion helpers. | [Scripting API: `TSMPDecodeCommon.cginc`](../scripting-api/decode-common.md) |
| `TSMPDecodeByteOutput.cginc` | Converting a byte-indexed `DecodeByte(index)` function into the RGBA byte output texture read by the decoder. | [Scripting API: `TSMPDecodeByteOutput.cginc`](../scripting-api/decode-byte-output.md) |

Include in this order. Define `int DecodeByte(int byteIndex)` between the two includes. `_FlipY` is a uniform, not a file.

## Package shape {#package-shape}

[package.json](codec-package-definition.md#package-identity) · [Runtime](codec-implementation.md#package-layout)

:::choice platform required
::case unity
UPM: pin Core in `dependencies`. A local project must also resolve Core and its dependencies.
::case vrchat
VPM: specify supported Core versions in `vpmDependencies`. Include a UdonSharp assembly definition for the runtime assembly.
:::

## Runtime class {#runtime-class}

`codecId` (UInt16) selects a handler. `SymbolMode` (byte) describes the block encoding. Reserve 0 for Luma4 in both. The example uses ID 128 on the prefab and mode 128 in code. These are examples, not registered assignments. Check installed IDs for collisions. Keep Luma4 installed: it decodes the 56-byte header even for custom payloads.

## Required encoder methods {#required-encoder-methods}

| Method | Requirement |
| --- | --- |
| `GetEncoderSymbolMode()` | Return the symbol mode written to the frame header. |
| `GetEncoderPayloadStartRow(...)` | Tell Core where payload blocks begin. |
| `GetEncoderPayloadCapacityBytes(...)` | Tell Core how many payload bytes fit. |
| `WriteEncoderPayload(...)` | Write payload bytes into the provided pixel buffer. |

For UdonSharp compatibility, keep logic simple and avoid unsupported C# constructs.

Pick a stable symbol mode value for your package and avoid collisions with other installed codecs. The core encoder and decoder pass this value through the frame header; your codec package owns its meaning.

## Codec options {#codec-options}

Override `GetEncoderCodecOptionByteCount()` and `GetEncoderCodecOptionByte(int index)` for up to five header bytes. The decoder fills `codecOptionBytes` **before** calling `ApplyDecodeOptions()`. Set codec-specific material properties there.

## Decoder materials {#decoder-materials}

For native/editor decode support, override these inside the non-Udon path:

```csharp
public override int DecodeMaterialCount => 1;
public override Material GetDecodeMaterial(int index) => byteDecodeMaterial;
public override void ConfigureMaterials(CodecMaterialContext context)
```

For runtime decode, `ApplyDecodeOptions()` should set fields such as:

- `selectedDecodeMaterial`
- `payloadStartRow`
- `payloadBlockCount`
- any codec-specific state required by the shader

## Native editor writing {#native-editor-writing}

If the codec should write frames in editor/native C# paths, implement:

```csharp
public override bool TryWriteFrame(
    Texture2D texture,
    int blockSize,
    byte[] headerBytes,
    byte[] payloadBytes,
    out string error)
```

Keep this method inside `#if !COMPILER_UDONSHARP` if it uses APIs unavailable to UdonSharp.

## Registration {#registration}

To appear in `TSMPSetup`:

1. Put the codec component in a prefab.
2. Set a stable `codecId`.
3. Set a readable `displayName`.
4. Include package metadata in `package.json`.
5. Add or generate a `TSMPCodecCatalog` that references the prefab.
6. Refresh codecs in `TSMPSetup`.

The encoder should not reference your codec class directly. It should discover and call it through the `TSMPCodec` API.

## Validation checklist {#validation-checklist}

- Encoder payload capacity is correct.
- Header and payload regions do not overlap.
- Codec option bytes round-trip into decoder state.
- Output clears unused regions.
- Decoder rejects corrupted headers.
- The codec works in Unity Play mode and UdonSharp runtime.

## When to write a custom codec {#when-to-write-a-custom-codec}

For fewer bytes per field implement a [compression provider](compression.md#provider). The raster codec handles only the resulting bytes.

Write a custom codec only when the default Luma4 path cannot satisfy the transport requirements. If the problem is setup, capacity, or OBS filtering, a new codec will not fix it.
