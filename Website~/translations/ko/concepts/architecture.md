# TSMP 동작 방식

TSMP는 씬 데이터를 픽셀로 바꾸고, 그 픽셀을 텍스처 또는 영상 경로로 보낸 뒤, 다시 씬 변경으로 되돌립니다.

같은 구조가 Unity 에디터, Play 모드, 업로드된 VRChat 월드에서 모두 사용됩니다. 위험한 부분은 전송 경로입니다. 픽셀이 바뀌면 데이터도 바뀝니다.

## 송신자 {#sender}

선택한 [압축 프로필](../guides/compression.md)은 래스터 인코딩 **전**에 대상 값만 처리합니다. 페이로드 공간을 확보할 수 있지만 전송 중 손상된 이미지를 복구하지는 못합니다. 전송 빈도는 별도로 Send Mode가 제어합니다.

송신자 쪽에서 `TSMPEncoder`는 활성화된 TSMP 네트워크 컴포넌트를 찾습니다. 각 컴포넌트는 인코더가 읽기 전에 현재 상태를 하나 이상의 `[TransSync]` 필드에 복사합니다.

인코더는 다음 작업을 합니다.

1. Variable state message와 queued RPC message로 네트워크 페이로드를 만듭니다.
2. Frame index, codec ID, payload size, CRC가 포함된 56바이트 TSMP 헤더를 씁니다.
3. 선택된 코덱에 헤더와 페이로드를 전달합니다.
4. 결과 픽셀을 출력 렌더 텍스처에 씁니다.

Setup이 재생과 빌드 전에 바인딩을 갱신합니다. `TSMPSetup → Debug`에서 ID를 확인하세요.

## 전송 경로 {#transport}

인코딩된 텍스처는 표시, 캡처, 스트리밍, 루프백될 수 있습니다.

일반적인 전송 경로:

:::choice platform required
::case unity
테스트용 로컬 렌더 텍스처 경로.
::case vrchat
VRChat 카메라가 보는 screen-space TSMP 출력.
:::

- Spout에서 OBS로 전달.
- OBS 출력을 다시 수신 텍스처로 입력.

전송 경로는 TSMP 영역을 보존해야 합니다. 색 보정, 압축, 스케일링, 필터링, 안티앨리어싱, 포스트 프로세싱은 인코딩 영역에 적용하지 마세요.

## 수신자 {#receiver}

헤더 검증 후 디코더가 메시지를 차례로 읽습니다. Network ID로 수신 대상을 찾고, 변수는 타입과 [필드 해시](../scripting-api/protocol.md#hashing-rule)까지 대조합니다. 이름이 있는 RPC는 메서드를 호출합니다. [셰이더](../guides/shader-receive.md)는 CPU 바인딩 없이 필드를 읽을 수 있습니다.

## 실패 경계 {#failure-boundaries}

헤더가 잘못되면 메시지를 적용하지 않습니다. 바인딩이 없으면 해당 값만 건너뜁니다. 뒤의 메시지 파싱이 실패해도 이미 실행한 콜백은 취소되지 않습니다. 같이 적용해야 하는 값은 [하나의 필드](../developer/custom-network-packed-data.md)에 묶습니다.
