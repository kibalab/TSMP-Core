# Codec validation

카메라나 비디오 인코더를 시험하기 전에 복원된 바이트부터 대조하세요. [MyCodec](codec-implementation.md#10-validate-the-codec)에는 반복해서 만들 수 있는 3,120바이트 입력과 출력 배치가 있습니다.

## Basic checks {#basic-checks}

| Check | Expected result |
| --- | --- |
| Codec appears in Setup | Catalog와 prefab discovery가 동작. |
| Author and description appear | Package metadata를 읽을 수 있음. |
| Encode one frame | Output texture가 바뀌고 header를 읽을 수 있음. |
| Decode one frame | Header CRC가 통과하고 payload bytes가 복구됨. |
| Switch codec away and back | Stale pixel block이 남지 않음. |

## Byte round-trip test {#byte-round-trip-test}

Deterministic payload를 사용하세요.

- Increasing bytes `0, 1, 2, ...`.
- Alternating bytes `0x00, 0xFF`.
- Fixed seed random bytes.
- 한 row보다 짧은 payload.
- Row 또는 block boundary에서 정확히 끝나는 payload.

Decode 후 `PayloadSize`까지 모든 byte를 비교합니다.

## Header and layout test {#header-and-layout-test}

Codec이 다음을 지키는지 확인하세요.

- Header size와 header location.
- `PayloadSize`.
- Payload start row 또는 block.
- Block size.
- Decode sample size.
- Codec option bytes.

Decoder가 visible pixels에서 payload size를 추측해야 하면 안 됩니다.

## Capture path test {#capture-path-test}

사용자가 실제로 쓸 path로 test하세요.

:::choice platform required
::case unity
- In-editor loopback.
- World가 사용하는 경우 OBS/Spout 또는 equivalent.
- Intended frame size.
- Intended frame rate.
::case vrchat
- In-editor loopback.
- VRChat runtime capture.
- World가 사용하는 경우 OBS/Spout 또는 equivalent.
- Intended frame size.
- Intended frame rate.
:::

`TSMPDebugCanvas`에서 bitrate, loss, frame index, codec ID, decoder errors를 확인하세요.

## 런타임 테스트 {#runtime-test}

:::choice platform required
::case unity
Play 모드에서 전송 경로를 거친 뒤 복원한 바이트와 입력이 일치해야 합니다.
::case vrchat
Codec에 UdonSharp runtime code가 있다면:

- 모든 UdonSharp program을 compile합니다.
- Play mode에서 test합니다.
- Client runtime API에 의존하는 기능은 uploaded VRChat world에서 test합니다.
- Generic methods, unsupported APIs, UdonSharp binder failure를 유발하는 복잡한 expression을 피하세요.
:::

## Failure patterns {#failure-patterns}

| Symptom | Likely cause |
| --- | --- |
| Header valid but payload wrong | Payload start/block layout mismatch. |
| CRC warning | Header pixels corrupted 또는 sampling issue. |
| Stale blocks after codec switch | Output texture가 완전히 overwrite 또는 clear되지 않음. |
| Works in editor but not runtime | UdonSharp API 또는 VRChat runtime API difference. |
| Works at one size only | Shader가 fixed texture size를 가정함. |
