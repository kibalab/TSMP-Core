---
help:
  tsmp.controller: 1-add-the-controller-prefab
  tsmp.sync-cube: 3-pick-data-to-synchronize
---

# 퀵스타트

OBS나 동영상 플레이어 없이 한 씬에서 확인합니다. 버튼을 한 번 누르면 Cube 상태가 두 번 바뀌어야 합니다. 첫 번째는 로컬 호출, 두 번째는 디코더가 받은 RPC입니다.

## 1. 컨트롤러 프리팹 추가 {#1-add-the-controller-prefab}

[Core와 Luma4를 설치](installation.md)한 뒤 빈 씬에 다음 프리팹을 추가합니다.

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPController
target: inspector.controller
:::

## 2. 로컬 연결 확인 {#2-assign-textures}

`TSMPSetup → Setup → Decoder Source Override`를 비워 둡니다. Setup이 렌더 텍스처를 만들고 인코더 출력을 디코더 입력에 연결합니다. Codec 탭에 `Luma4`가 표시되는지 확인합니다.

## 3. 스위치와 Cube 만들기 {#3-pick-data-to-synchronize}

화면에 보이는 Cube와 별도의 활성 게임 오브젝트 `Switch`를 만듭니다. **Switch**에 `TSMPNetworkGameObjectToggle`을 붙이고 `Target Object`에 **Cube**를 연결합니다. 자기 자신을 끄면 돌아오는 RPC를 받을 수 없습니다.

아래 Transform 인스펙터는 6단계 모션 테스트용입니다. RPC 테스트에는 추가하지 않습니다.

:::unity-inspector
source: "@shared/inspector/main.json"
component: Sync Cube
target: inspector.sync-cube
:::

## 4. 설정 확인 {#4-check-the-setup}

`TSMPSetup`의 Debug 탭에서 `Switch`를 찾습니다. 재생이나 빌드 전에 바인딩이 자동으로 갱신됩니다. 즉시 다시 구성할 때만 `Apply Setup`을 사용합니다.

## 5. 스트림 테스트 {#5-test-the-stream}

:::choice platform required
::case unity
Unity UI Button의 `On Click ()`에 `Switch → TSMPNetworkGameObjectToggle.Interact()`를 연결합니다. Play 모드에서 한 번 클릭합니다.
::case vrchat
`Switch`에 Collider를 추가하고 로컬 월드 테스트에서 한 번 상호작용합니다.
:::

`RPCTarget.All`이 즉시 Cube를 숨기고 수신한 RPC가 다시 표시합니다. 간격이 짧을 수 있으니 수신 측 RPC 메서드(`ToggleObject`)와 프레임 번호도 확인합니다. 재전송이 끝나고 보낼 값이 없으면 프레임 번호가 멈추는 것이 정상입니다.

## 6. 수신값 확인 {#recommended-first-test}

[ChatChannel](../scripting-api/transsync.md#key)로 수신을 확인합니다. `outgoingText`만 바꿔 `incomingText`에 같은 값이 들어오는지 확인하세요. 두 번의 토글은 눈에 보이지 않을 수 있고 메서드 이름만으로는 호출 여부를 알 수 없습니다. 이후 로컬 애니메이션이 없는 수신 대상에서 [Transform Sync](../components/sync-components.md#transform-sync)를 확인합니다.

## 아무것도 움직이지 않을 때 {#if-nothing-moves}

Cube가 계속 보이면 버튼과 대상 연결을 확인합니다. 사라진 뒤 돌아오지 않으면 [수신 진단](../troubleshooting/index.md)을 확인합니다. 두 호출 모두 성공한 다음 [OBS 반환 경로](../guides/obs-spout-loopback.md)를 시험합니다.
