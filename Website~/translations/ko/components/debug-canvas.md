---
help:
  tsmp.debug: what-to-assign
  tsmp.transsync: reading-common-states
---

# TSMPDebugCanvas

:::choice platform required
::case unity
`TSMPDebugCanvas`는 Play 모드에서 TSMP 상태를 표시합니다.
::case vrchat
`TSMPDebugCanvas`는 Play mode 또는 업로드된 VRChat 월드 안에서 TSMP 상태를 보기 위한 컴포넌트입니다.

인게임에서는 Inspector field를 볼 수 없기 때문에 중요합니다. VRChat에서 스트림이 실패하면 debug canvas가 실패 단계를 가장 빠르게 알려줍니다.
:::

## 지정할 것 {#what-to-assign}

컨트롤러 프리팹에 포함되어 있지 않으므로 `TSMPDebugCanvas`를 별도로 추가합니다.

- `Encoder`: TX 데이터를 표시하려면 sender `TSMPEncoder`.
- `Decoder`: RX 데이터를 표시하려면 receiver `TSMPDecoder`.
- `Target Text`: Unity UI `Text` component.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPDebugCanvas
target: inspector.debug
:::

## TX fields {#tx-fields}

| Field | 의미 |
| --- | --- |
| `TX` bitrate | 추정 outgoing TSMP data rate. |
| `frame` | 현재 encoder frame index. Encoding 중 증가해야 합니다. |
| `payload` | 사용한 payload bytes / usable payload bytes. |
| `msg` | 이번 frame에 쓴 전체 payload message 수. |
| `var` | Variable state messages. |
| `rpc` | RPC messages. |
| `codec` | 선택된 codec ID. |
| `size` | Output frame size. |

## RX fields {#rx-fields}

| Field | 의미 |
| --- | --- |
| `RX` bitrate | 추정 received TSMP data rate. |
| `loss` | 추정 skipped frame percentage. |
| `valid` | 프레임 상태. 건너뛰거나 검사만 해도 참일 수 있습니다. |
| `header` | Header가 valid인지. |
| `payload` | Header가 요청한 payload bytes. |
| `available` | Decoded texture에서 사용 가능한 payload bytes. |
| `msg` | 선언된 메시지 수입니다. |
| `var` | 적용된 variable values. |
| `rpc` | 호출 성공 횟수가 아니라 읽은 RPC 수입니다. |
| `dupFrame` | Decoder가 skip한 duplicate frames. |
| `dupRpc` | Decoder가 skip한 duplicate RPC calls. |

## 흔한 상태 읽기 {#reading-common-states}

Udon의 `clearAfterEncode`는 출력 후 텍스처가 아니라 대기 중인 메시지 버퍼와 카운터를 초기화합니다. TX가 0이라고 해서 빈 프레임이었다는 뜻은 아닙니다.

`header=yes`이면서 `valid=no`이면 지원하지 않는 페이로드 유형이나 레이아웃인지 확인합니다. `msg`는 성공한 이벤트 수가 아니라 선언된 메시지 수입니다. 건너뛴 프레임에서는 이전 카운터가 남을 수 있습니다.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPTransSyncDebugCanvas
target: inspector.transsync
:::

## 디버깅할 때 사용 순서 {#how-to-use-it-while-debugging}

입력 하나를 바꾸며 TX와 RX 번호를 비교합니다. 번호가 멈추거나 프레임을 받았는데도 변화가 없다면 [진단 순서](../troubleshooting/index.md#quick-diagnosis-order)를 따르세요.
