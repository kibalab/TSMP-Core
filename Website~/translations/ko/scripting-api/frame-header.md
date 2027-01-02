# `FrameHeader`

`FrameHeader`는 모든 TSMP frame 시작 부분의 fixed 56-byte header를 설명합니다. Decoder가 payload bytes를 읽기 전에 protocol version, codec, payload size, frame index, layout metadata를 식별할 수 있게 합니다.

## Header validation {#header-validation}

`FrameHeaderReader.TryValidate`는 버퍼 범위, 매직, 헤더 크기, 주 버전과 CRC32를 검사합니다. CRC는 0~51바이트에 대해서만 계산하고 52~55바이트에 기록합니다. 본문은 검사 대상이 아닙니다. 그다음 `TSMPDecoder`가 코덱, 페이로드 유형과 네트워크 헤더 최소 길이를 검사합니다. 헤더가 정상이어도 지원하지 않는 페이로드일 수 있습니다.

## Important fields {#important-fields}

| Field | 용도 |
| --- | --- |
| `Magic` | Frame이 TSMP임을 식별합니다. |
| `HeaderSize` | Fixed header byte length. |
| `VersionMajor` / `VersionMinor` | Protocol compatibility. |
| `FrameIndex` | Sender frame counter. |
| `PayloadSize` | Decode할 payload bytes 수. |
| `PayloadType` | Payload 해석 방식. Network frame은 TSMP network payload type을 사용합니다. |
| `CodecId` | Codec handler를 선택합니다. |
| `StreamId` | Logical stream identifier. |
| `LayoutId` | Logical payload layout identifier. |
| `BlockSize` | Codec block size metadata. |
| `DecodeSampleSize` | Decoder sample size metadata. |
| `QuantizationMode` | Codec option 또는 legacy quantization byte. |
| `HeaderCrc32` | 0~51바이트의 CRC32. 52~55바이트에 저장합니다. |

## Reserved bytes {#reserved-bytes}

Header는 layout stability를 위해 reserved bytes를 유지합니다. Writer는 reserved bytes를 zero로 써야 합니다. Reader는 이후 protocol version이 정의하기 전까지 의미를 부여하지 않아야 합니다.

## Writer rule {#writer-rule}

Writer는 항상 CRC를 기록합니다.

1. Header bytes를 채웁니다.
2. CRC field에 zero를 씁니다.
3. CRC field 이전 header bytes로 CRC를 계산합니다.
4. 마지막 4 bytes에 CRC를 씁니다.

## Reader rule {#reader-rule}

CRC가 일치하지 않으면 프레임을 버립니다. [예측 읽기](decoder.md#predicted-readback)로 본문을 이미 계산했더라도 적용하지 않습니다.
