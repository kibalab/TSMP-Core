# `FrameHeader`

`FrameHeader` describes the fixed 56-byte header at the start of every TSMP frame. It lets the decoder identify protocol version, codec, payload size, frame index, and layout metadata before reading payload bytes.

## Header validation {#header-validation}

`FrameHeaderReader.TryValidate` checks the buffer range, magic, header size, major version and CRC32. The CRC covers bytes 0–51; bytes 52–55 store it. It does not cover the payload. `TSMPDecoder` then checks the codec, payload type and minimum network header length. A valid header can describe an unsupported payload.

## Important fields {#important-fields}

| Field | Purpose |
| --- | --- |
| `Magic` | Identifies the frame as TSMP. |
| `HeaderSize` | Fixed header byte length. |
| `VersionMajor` / `VersionMinor` | Protocol compatibility. |
| `FrameIndex` | Sender frame counter. |
| `PayloadSize` | Number of payload bytes to decode. |
| `PayloadType` | Payload interpretation. Network frames use the TSMP network payload type. |
| `CodecId` | Selects the codec handler. |
| `StreamId` | Logical stream identifier. |
| `LayoutId` | Logical payload layout identifier. |
| `BlockSize` | Codec block size metadata. |
| `DecodeSampleSize` | Decoder sample size metadata. |
| `QuantizationMode` | Codec option or legacy quantization byte. |
| `HeaderCrc32` | CRC32 of bytes 0–51. Stored at offsets 52–55. |

## Reserved bytes {#reserved-bytes}

The header keeps reserved bytes for layout stability. Writers should set reserved bytes to zero. Readers should not attach meaning to reserved bytes unless a later protocol version defines them.

## Writer rule {#writer-rule}

The writer always writes a CRC:

1. Fill header bytes.
2. Write zero to the CRC field.
3. Compute CRC over the header bytes before the CRC field.
4. Write the CRC into the final four bytes.

## Reader rule {#reader-rule}

On CRC failure, discard the frame. [Predicted readback](decoder.md#predicted-readback) may already have calculated payload bytes; none are dispatched.
