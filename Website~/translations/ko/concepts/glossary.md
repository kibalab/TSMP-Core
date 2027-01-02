# 용어집

바이트 위치는 [프레임 형식](protocol.md), 런타임 카운터는 [Debug Canvas](../components/debug-canvas.md)를 참고하세요.

## 자주 보이는 디버그 문구 {#common-debug-phrases}

| 문구 | 보통 의미 |
| --- | --- |
| `Payload buffer is full` | 선택한 동기화 데이터가 현재 프레임에 들어가지 않습니다. |
| `Header CRC mismatch` | 전송 경로가 헤더 픽셀을 바꿨거나 수신자가 잘못된 영역을 읽고 있습니다. |
| `ReceiveInterpolation=None` | 해당 컴포넌트가 의도적으로 수신 값을 무시합니다. |

Udon의 `clearAfterEncode`는 출력 후 텍스처가 아니라 대기 중인 메시지 버퍼와 카운터를 초기화합니다. TX가 0이라고 해서 빈 프레임이었다는 뜻은 아닙니다.
