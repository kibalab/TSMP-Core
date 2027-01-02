# 프레임 포맷

이미지에는 56바이트 헤더와 `PayloadSize`바이트의 본문이 들어갑니다. 그림은 실제 픽셀 행이 아니라 논리적인 바이트 순서를 나타냅니다.

## 전체 프레임 {#whole-frame}

```text
+----------------------+-------------------------------+----------------------+
| Frame header         | Frame body / payload          | Unused texture area  |
| 56 bytes             | PayloadSize bytes             | codec/padding space  |
+----------------------+-------------------------------+----------------------+
```

- Header는 수신자가 프레임을 읽는 방법을 알려줍니다.
- Body에는 동기화 값과 RPC 호출이 들어 있습니다.
- 남은 텍스처 용량은 디코더가 무시합니다.
- 사용하지 않는 영역은 오래된 데이터가 현재 payload처럼 보이지 않도록 clear되거나 무시되어야 합니다.

## 프레임 헤더 {#frame-header}

```text
byte 0                                                        byte 55
+--------+---------+---------+---------+---------+----------+---------+
| Magic  | Version | Layout  | Stream  | Codec   | Payload  | CRC32   |
| 0..3   | 4..11   | 12..19  | 20..31  | 32..39  | 40..51   | 52..55  |
+--------+---------+---------+---------+---------+----------+---------+
```

주요 header field:

| Offset | Size | 의미 |
| --- | ---: | --- |
| `0` | 4 | TSMP를 식별하는 magic value. |
| `4` | 2 | Protocol major/minor version. |
| `7` | 1 | 코덱이 사용하는 symbol mode. |
| `8` | 2 | Header size. 현재 값은 `56`. |
| `12` | 8 | Block 및 active layout 정보. |
| `20` | 4 | Stream ID. |
| `24` | 4 | Frame index. |
| `28` | 4 | Timestamp in milliseconds. |
| `32` | 8 | Codec ID와 codec options. |
| `40` | 2 | Payload type. |
| `42` | 2 | Payload size in bytes. |
| `44` | 6 | Reserved payload bytes. |
| `50` | 1 | Decode sample size. |
| `51` | 1 | Quantization mode. |
| `52` | 4 | Header CRC32. |

CRC는 CRC field를 0으로 둔 상태에서 bytes `0..51`에 대해 계산됩니다. 수신자가 계산한 CRC가 다르면 프레임을 버리고 경고를 기록합니다.

## 프레임 바디 {#frame-body}

일반 동기화에서 payload type은 TSMP network frame입니다.

```text
+-----------------------+---------------------------------------------+
| Network frame header  | Message 0 | Message 1 | ... | Message N     |
| 8 bytes               | variable state or RPC call                  |
+-----------------------+---------------------------------------------+
```

Network frame header:

| Offset | Size | 의미 |
| --- | ---: | --- |
| `0` | 1 | Network payload major version. |
| `1` | 1 | Network payload minor version. |
| `2` | 2 | Message count. |
| `4` | 4 | Network sequence. |

각 message는 8바이트 message header로 시작합니다.

```text
+------------+------+-------+----------+-------------+
| Network ID | Type | Flags | Sequence | Body length |
| 2 bytes    | 1    | 1     | 2 bytes  | 2 bytes     |
+------------+------+-------+----------+-------------+
```

Message body는 다음 중 하나입니다.

- Variable state: `TransSync` field 값.
- RPC call: `SendTransRPC`로 queue된 method hash와 encoded arguments.

## Variable state body {#variable-state-body}

[압축 필드](../scripting-api/field-compression.md#wire)는 해시를 유지하고 값 타입 16을 사용합니다. 길이는 7바이트 압축 헤더를 포함합니다. 일반 형식으로 대체하면 원래 타입으로 돌아갑니다. 패킹된 포즈와 배열은 타입 8을 유지합니다. 외부 프레임 헤더로는 압축기를 판별하지 않습니다.

Variable state message는 하나의 network behaviour에 대한 하나 이상의 field 값을 담습니다.

```text
+----------------+------------------+------------------+
| Variable count | Variable value 0 | Variable value N |
| 2 bytes        | 7-byte header + data                 |
+----------------+------------------+------------------+
```

각 값은 다음을 저장합니다.

- Stable variable hash.
- Value type.
- Byte length.
- Encoded value bytes.

빈 variable state message는 쓰지 않습니다. 현재 프레임에서 enabled field가 하나도 없는 behaviour는 encoder가 해당 message를 rollback합니다.

## RPC body {#rpc-body}

RPC message에는 다음이 들어 있습니다.

- Stable method hash.
- Argument count.
- Encoded argument values.

RPC-only frame은 유효합니다. 즉 variable state가 바뀌지 않은 프레임에도 짧은 이벤트만 보낼 수 있습니다.

## 디버깅할 때 볼 것 {#what-to-check-when-debugging}

Udon의 `clearAfterEncode`는 출력 후 텍스처가 아니라 대기 중인 메시지 버퍼와 카운터를 초기화합니다. TX가 0이라고 해서 빈 프레임이었다는 뜻은 아닙니다.

수신 측에서 헤더의 `PayloadSize`를 확인합니다. 카운터를 해석하기 전에 [새 프레임인지 확인](../troubleshooting/index.md#quick-diagnosis-order)하세요.

## 호환성 메모 {#compatibility-notes}

56바이트 헤더의 44~49번 바이트는 예약 영역으로 0을 씁니다. NetworkFrame 1.1은 타입 16 필드가 있음을 나타냅니다. 압축한 포즈는 1.0에서도 RawBytes로 전송할 수 있습니다.
