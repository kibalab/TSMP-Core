# Frame and payload algorithms

A request to encode does not necessarily produce a frame. The automatic path writes the following data in order.

## Encoder frame flow {#encoder-frame-flow}

```text
EncodeNow
  → NetworkFrame header
  → up to one pending TransRPC
  → TSMPBeforeEncode → eligible fields → omit empty VariableState
  → no messages? stop without advancing frameIndex
  → finalize message count → frame header + CRC32 → raster output
```

A TransRPC queued in the callback waits for a later frame. A receiver dispatches messages in wire order, so an RPC can observe the previous value of a field updated in the same frame.

## Network payload layout {#network-payload-layout}

```text
+-----------------------+-----------------------------+
| Network frame header  | Message 0 | Message 1 | ... |
| 8 bytes               | variable state or RPC       |
+-----------------------+-----------------------------+
```

Network frame header:

| Offset | Size | Field |
| --- | ---: | --- |
| `0` | 1 | Network major version. |
| `1` | 1 | Network minor version. |
| `2` | 2 | Message count. |
| `4` | 4 | Sequence. |

Message header:

| Offset | Size | Field |
| --- | ---: | --- |
| `0` | 2 | Network ID. |
| `2` | 1 | Message type. |
| `3` | 1 | Flags. |
| `4` | 2 | Message sequence. |
| `6` | 2 | Body length. |

## Variable state message {#variable-state-message}

Native bindings choose a [representation](compression.md#pipeline) before comparing serialized bytes. Quantized values can remain identical as the input changes. Type 16 and standard fallback share the same hash.

```text
+----------------+------------------+------------------+
| Variable count | Variable value 0 | Variable value N |
| 2 bytes        | 7-byte header + data                 |
+----------------+------------------+------------------+
```

Variable value header:

| Offset | Size | Field |
| --- | ---: | --- |
| `0` | 4 | Variable hash. |
| `4` | 1 | Value type. |
| `5` | 2 | Value byte length. |

The decoder matches variable hash and network ID to a generated binding entry.

Encoder rule: if no variables were written for a behaviour, the message is canceled and the message count is not increased.

## RPC message {#rpc-message}

```text
+----------+----------------+----------------+----------------+
| RPC hash | Argument count | Argument 0     | Argument N     |
| 4 bytes  | 1 byte         | 3-byte header + data             |
+----------+----------------+----------------+----------------+
```

RPC argument header:

| Offset | Size | Field |
| --- | ---: | --- |
| `0` | 1 | Value type. |
| `1` | 2 | Value byte length. |

The decoder resolves the method name through payload data and dispatches the event through `TSMPBehaviour.SendCustomEvent`.

RPC events are repeated by the encoder for a small number of frames to tolerate texture frame loss.

## Header validation {#header-validation}

`FrameHeaderReader.TryValidate` checks the buffer range, magic, header size, major version and CRC32. The CRC covers bytes 0–51; bytes 52–55 store it. It does not cover the payload. `TSMPDecoder` then checks the codec, payload type and minimum network header length. A valid header can describe an unsupported payload.

## Decode flow {#decode-flow}

The following is the cold/fallback path. The default predicted path runs both byte passes before a single readback and validates the current header before accepting its payload. A metadata or exact payload-length mismatch reuses the frozen image for ordinary payload decoding; a CRC failure discards the frame. No custom codec change or wire-format change is required. See [predicted readback](../scripting-api/decoder.md#predicted-readback) for comparison fields, buffer layout and ownership.

```text
Update / decode tick
  -> capture input into the decoder-owned snapshot
  -> read header area from the snapshot
  -> validate header and CRC
  -> choose codec by codecId
  -> request payload bytes from the same snapshot according to PayloadSize
  -> decode network frame header
  -> iterate messages
  -> apply variable values or dispatch RPC calls
  -> update diagnostics
```

Malformed payload data stops further processing and records diagnostics. This does not roll back variables or RPC effects already applied earlier in the payload; whole-frame transactional application is a separate issue.

### GPU preparation within each byte pass {#gpu-preparation-within-each-byte-pass}

Both the header pass (Luma4) and the selected payload codec use this sequence:

```text
ApplyDecodeOptions
  -> configure byte material for this pass
  -> PrepareDecode(source, byteMaterial)
       -> disable the previous LUT keyword
       -> optionally sample reference symbols into a float LUT
       -> bind the LUT and enable its byte-shader variant
  -> byte Blit from the same snapshot as preparation
  -> read back separately, or pack header/payload for one predicted readback
```

Without a LUT, the byte shader repeatedly samples reference blocks while classifying payload symbols. With a LUT, those reference samples are calculated once per enabled pass; payload sampling and classification remain unchanged. The extra pass is useful only when its cost is lower than the repeated work it removes. Measure preparation plus decoding for both small and large payloads.

Luma4 prepares 16 entries when the effective sample size exceeds one; single-sample decoding retains the original path. The generated texture is linear ARGBFloat (32-bit float per channel), point-filtered, with no mipmaps. Half/8-bit quantization can change classification at boundaries and is not part of this algorithm.

The texture allocation is reused, not its values across frames: contents are redrawn for every enabled byte pass. Missing resources keep the original shader path. Each codec owns its generated LUT and releases it on disable/destruction; material ownership is handled separately.

Before the header pass, `TSMPDecoder` captures the source into a reusable, same-size, format-preserving RenderTexture owned by its slot. Every header, calibration and payload pass reads this snapshot until the operation finishes. A producer may update or replace the original input during readback without mixing image generations. Each idle slot can resize its snapshot before capture. Disabling cancels occupied slots and releases idle resources; pending requests drain without application before their resources can be released or reused. Destruction releases owned textures. Capture failures reject the operation rather than falling back to a changing source.

The copy adds one full-image GPU Blit per accepted decode attempt and 4, 8 or 16 bytes per pixel of snapshot storage **per allocated slot**; no extra CPU readback or wire-format field is added. Default-enabled [bounded overlap](../scripting-api/decoder.md#bounded-readback-overlap) admits up to two captured frames with independent request state and applies them in capture order. A ready successor waits for any preceding fallback. Full capacity skips new captures, so no unbounded backlog accumulates. Recognized 8-bit and half-float inputs retain their storage precision and color interpretation; Float32 and unrecognized inputs retain Float32. Udon conservatively uses Float32 for inputs other than RenderTexture. See the [decoder API](../scripting-api/decoder.md#input-snapshot) for ownership and resource requirements. This does not make a producer's already-corrupted image valid or make variable/RPC application transactional.

See the [implementation guide](./codec-implementation.md), [shader guide](./codec-shaders.md), and [preparation API](../scripting-api/codec.md#runtime-decode-preparation) for the hook, material setup, lifecycle and fallback contract.

## Where to add tests {#where-to-add-tests}

Add protocol tests around:

- Header CRC generation and rejection.
- Message count patching.
- Empty variable message rollback.
- RPC-only frames.
- Payload capacity boundaries.
- Duplicate frame and duplicate RPC handling.
