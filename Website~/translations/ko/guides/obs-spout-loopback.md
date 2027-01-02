---
help:
  tsmp.spout: sender-path
---

# OBS와 Spout 루프백

텍스처 두 개를 구분합니다. **A**는 로컬 인코더 출력, **B**는 OBS에서 돌려받은 영상입니다. 먼저 A로 [로컬 루프백](../getting-started/quickstart.md)을 확인합니다.

## Sender path {#sender-path}

1. Windows Unity 송신기에 KlakSpout(`jp.keijiro.klak.spout`)을 설치합니다. `TSMPSpoutOutput`에 인코더를 연결하고 `Prefer Encoder Output`을 켜서 A를 직접 공유합니다.
2. OBS용 Spout2 플러그인을 설치한 다음 Spout 소스를 추가하고 Unity 송신기를 선택합니다.
3. 캔버스와 출력 해상도를 A와 맞춥니다. 자르기, 리사이즈, 색상 필터 없이 미리보기에 헤더 전체가 보여야 합니다.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPSpoutOutput
target: inspector.spout
:::

## Receiver path {#receiver-path}

로컬 테스트에서는 OBS의 Spout 출력에 별도 이름을 지정하고 Unity의 Spout 수신기가 새 RenderTexture B에 쓰도록 합니다. Unity가 아니라 **OBS** 송신기를 선택합니다. 스트리밍 경로라면 동영상 플레이어의 출력 텍스처가 B입니다.

`TSMPSetup → Setup → Decoder Source Override`에 B를 지정합니다. 디코더 입력만 바꾸면 다음 설정 갱신 때 다시 A가 연결될 수 있습니다.

## 6. 수신값 확인 {#recommended-first-test}

:::choice platform required
::case unity
Play 중 `ChatChannel.outgoingText`를 바꾸고 `incomingText`를 관찰합니다.
::case vrchat
Unity에서 움직이는 Transform을 보냅니다. 월드에서 플레이어 영상을 B로 연결하고 로컬 애니메이션이 없는 수신 Transform을 확인합니다.
:::

## 예상 동작 {#expected-behaviour}

입력값을 계속 바꾸면서 **OBS 반환 경로만** 끊습니다. 버퍼가 소진되면 TX는 증가하고 RX는 멈춰야 합니다. 둘 다 증가하면 B가 OBS를 우회하는지 확인합니다. 반환 경로를 복구하고 새 값을 보내세요.

## Receiver가 움직이지 않을 때 {#if-the-receiver-does-not-move}

A와 B를 비교합니다. 헤더가 없다면 잘린 영역과 입력 소스를 확인합니다. 헤더가 정상이면 [적용된 변수와 바인딩](../troubleshooting/index.md)을 확인합니다.

## 움직임이 지연되거나 끊길 때 {#if-motion-is-delayed-or-choppy}

일정한 움직임에서 프레임 번호를 비교합니다. RX가 번호를 건너뛰면 캡처 주기와 디코더 부하를 확인합니다. 번호가 일정하게 증가하면 지원하는 컴포넌트에서 `Continuous`를 시도합니다. 보간으로 누락된 이벤트를 복원할 수는 없습니다.
