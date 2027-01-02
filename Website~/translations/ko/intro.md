# TSMP

**TSMP (Trans Sync Media Protocol)**는 텍스처에 씬 데이터를 담아 전송합니다.

:::choice platform required
::case unity
인코더는 포즈, 변수, 이벤트를 RenderTexture에 기록합니다. 수신 측은 이 텍스처를 직접 읽거나 캡처한 영상을 입력으로 사용합니다.
::case vrchat
월드는 영상을 받아 공연을 재현할 수 있습니다. 영상에는 아바타 모델이 아니라 상태가 담기므로 수신 월드마다 해당 리그와 바인딩이 필요합니다.
:::

## 어디서 시작할까 {#where-to-start}

스트림을 연결하기 전에 [로컬 루프백](getting-started/quickstart.md)을 확인합니다. 직접 만든 데이터를 전송하려면 [필드 동기화](scripting-api/transsync.md#key)부터 시작하세요.

## 데이터 경로 {#mental-model}

`Scene → TSMPEncoder → RenderTexture → TSMPDecoder → Scene`

이미지 전체를 전송하세요. 크기를 변경하거나 자르면 블록 경계가 이동하고, 색상을 보정하면 블록 값이 달라질 수 있습니다.

## 프리팹부터 시작하기 {#start-with-the-prefab}

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`

프리팹을 씬에 추가하면 Setup이 로컬 루프백을 구성합니다. 외부에서 돌려받은 텍스처가 있을 때만 Decoder Source Override에 지정합니다.

## TSMP가 씬에 추가하는 것 {#what-tsmp-adds-to-a-scene}

| 컴포넌트 | 용도 |
| --- | --- |
| `TSMPSetup` | 참조, 코덱 선택, 렌더 텍스처, 바인딩, 네트워크 ID, 런타임 테이블을 설정합니다. |
| `TSMPEncoder` | 출력 렌더 텍스처에 송신 TSMP 프레임을 만듭니다. |
| `TSMPDecoder` | 입력 TSMP 텍스처를 읽고 디코딩된 메시지를 전달합니다. |
| `TSMPNetwork*` 컴포넌트 | 어떤 씬 데이터를 보내거나 받을지 선택합니다. |
| `TSMPDebugCanvas` | 인게임에서 프레임, 대역폭, 손실률, 페이로드, 헤더, 오류 상태를 보여줍니다. |

## 상태와 이벤트 구분 {#what-tsmp-is-good-at}

모션과 애니메이션에는 [동기화 컴포넌트](components/sync-components.md), 단발성 동작에는 [RPC](developer/custom-network-rpc.md)를 사용합니다. 배열이나 포즈가 프레임 용량을 초과하면 [필드 압축](guides/compression.md)을 검토하세요.

## 헤더 검증 범위 {#what-tsmp-does-not-hide}

헤더 CRC는 헤더만 검사합니다. 헤더가 정상이더라도 수신 오브젝트에 기대한 값이 적용됐는지 확인하세요.

## 다음 단계 {#next-steps}

:::choice platform required
::case unity
1. Unity Package Manager에서 [TSMP 설치](./getting-started/installation.md)를 진행합니다.
2. `TSMPController.prefab`으로 [퀵스타트](./getting-started/quickstart.md)를 따라 합니다.
3. Unity 테스트 전에 [씬 체크리스트](./getting-started/scene-checklist.md)를 확인합니다.
4. 첫 전송 경로를 설정하는 동안 [문제 해결](./troubleshooting/index.md)을 함께 열어 두세요.
::case vrchat
1. VPM 저장소에서 [TSMP 설치](./getting-started/installation.md)를 진행합니다.
2. `TSMPController.prefab`으로 [퀵스타트](./getting-started/quickstart.md)를 따라 합니다.
3. VRChat 테스트 전에 [씬 체크리스트](./getting-started/scene-checklist.md)를 확인합니다.
4. 첫 전송 경로를 설정하는 동안 [문제 해결](./troubleshooting/index.md)을 함께 열어 두세요.
:::
