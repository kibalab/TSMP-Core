# 압축 선택과 설정

포즈나 조명 여러 개를 한 프레임에 담기 어렵다면 TSMP가 텍스처를 그리기 **전**에 데이터 크기를 줄여 보세요. 인코더, 해상도, Luma4 설정은 그대로 둡니다. 줄어든 만큼 다른 메시지를 담을 수 있지만 영상 송출 비트레이트가 자동으로 낮아지지는 않습니다.

## 먼저 수신 환경 확인하기 {#requirements}

:::choice platform required
::case unity
일반 Unity에서 CPU로 수신할 때는 **수신기부터** 업데이트하고 송신기를 맞추세요. 양쪽 모두 **Compression**을 지원하는 같은 Core 리비전을 사용합니다. 압축 필드를 모르는 구형 디코더는 RPC까지 포함한 프레임 전체를 버릴 수 있습니다.
::case vrchat
우동 스크립트에 값을 대입해야 한다면 송신 측의 해당 항목을 **None**으로 두세요. Standard (Udon CPU)는 읽기 전용입니다. 시각 효과는 일반 Unity에서 송신하고 [셰이더 채널](shader-receive.md)과 해당 포맷을 읽는 GPU 코드를 사용할 수 있습니다. 이 페이지에서 **네이티브 Unity**로 전환하면 송신 설정을 조작할 수 있습니다.
:::

일반 Unity 송수신 양쪽에 [Core를 설치](../getting-started/installation.md#package-installation)하면 TSMP Compression ANDC와 이 어댑터에 필요한 ANDC도 함께 설치됩니다. 어댑터를 따로 설치할 필요 없이 압축을 사용할 대상에 프로필을 지정하면 됩니다.

## 데이터별로 고르기 {#choose}

| 대상 | 설정 위치 | 양쪽에서 맞출 항목 |
| --- | --- | --- |
| [Humanoid Pose](../components/sync-components.md#humanoid-pose-sync) | Compression → New → ANDC Pose Compression | 가져온 v2 모델, 선택한 관절, 루트 공간, 본 부모 구조와 기본 자세. 리타게팅 기능은 아닙니다. |
| [Blend Shapes](../components/sync-components.md#blend-shape-sync) | Compression → New → ANDC Array Compression | 셰이프 인덱스와 스칼라 정밀도. 수신 측에서 선택한 키만 적용됩니다. |
| [Transform Array](../components/sync-components.md#transform-array) | Compression → New → ANDC Array Compression | 대상 순서와 로컬 좌표계, 벡터 범위와 각도 정밀도. |
| [TransSync](../scripting-api/transsync.md) + `[Compressable]` | Compression → New → ANDC | 필드 키, 타입, 프로필과 용량. 모션 모델은 필요 없습니다. |

Transform 한 개는 자체 **Compression Mode**를 사용합니다. 이는 ANDC 프로필 선택이 아닌 내장 기능입니다. 어댑터를 설치해도 Animator, Timeline, Toggle, VRChat Avatar Pose에 프로필 메뉴가 추가되지는 않습니다.

## 필드 두 개를 따로 설정해 보기 {#try-it}

[StageLightSync 예제](../developer/compression.md#example)는 위치 32개, 점등 여부 128개, 큐 번호를 보냅니다. 웹 인스펙터에서는 Unity의 에셋 생성 창 대신 예제 프로필을 선택합니다. 여기서 바꾼 값은 프로젝트에 저장되지 않습니다.

1. 컴포넌트의 **Compression**을 **None**으로 바꾸고 `Field Compression (2)`를 펼치세요. 두 필드 모두 일반 전송을 상속합니다.
2. **Positions**만 **ANDC Fields**로 바꾸고 **Flags**는 **Inherit**로 두세요. 컴포넌트가 None이어도 위치만 압축됩니다.
3. `Default (ANDC)`로 되돌리고 Positions도 Inherit로 바꾸세요. 두 필드가 다시 압축 대상이 됩니다. **Cue**는 압축 대상으로 표시하지 않아 설정 목록에 없습니다.

:::unity-inspector
source: "@shared/inspector/main.json"
component: StageLightSync
target: inspector.stage-lights
:::

## 용량 제한과 대체 전송 {#budget}

패킷 단위 컴포넌트는 **Automatic Budget**을 켜고, 일반 필드는 **Byte Limit**을 0으로 두고 시작합니다. 제한은 압축 헤더를 포함한 값 하나에 적용되며 영상이나 프레임 전체에 적용되지 않습니다. 프로필 에셋을 공유하면 설정도 공유하므로 한 오브젝트만 오차를 바꾸려면 프로필을 복제하세요.

수신기가 두 형식을 모두 읽을 수 있다면 **Fallback to Standard**를 켜 두세요. 일반 필드는 압축해도 작아지지 않으면 원래 형식으로 전송할 수 있습니다. 압축 실패 후 원본도 제한을 넘으면 해당 필드는 보류됩니다. 대체 전송을 꺼도 용량은 늘지 않습니다. 압축 형식만 읽는 셰이더라면 원본 처리 경로도 추가하거나 대체 전송을 끄세요.

일반 Unity 송신기에서 [Fit Remaining Payload](../scripting-api/encoder.md#shared-payload)를 끄고 켜며 **Diagnostics → Field Statistics**를 비교하세요. 포즈 4개와 프레임 상한 600 B 조건에서 전송 대상 4,800건 중 보류가 168건에서 131건으로 줄었지만, 평균 송신 처리 시간은 279 µs에서 296 µs로 늘었습니다. 560 B와 1,024 B에서는 재시도로 추가 전송된 필드가 없었습니다. [시험 조건](https://github.com/kibalab/TSMPCompression-ANDC/blob/v0.2.0/Validation~/Results.md#shared-payload-retry)

## 결과 확인 {#verify}

Network ID를 맞추고 **Apply Setup**을 실행합니다. None으로 측정한 후 같은 **Send Mode**와 같은 동작으로 프로필 적용 전후를 비교하세요. [Debug Canvas](../components/debug-canvas.md)의 페이로드 바이트 수와 수신 측 실제 값을 함께 확인하세요. 프레임 번호만 증가한다고 필드가 복원된 것은 아닙니다.

측정 예: Windows의 Unity 2022.3.22f1에서 움직이는 위치 32개, 플래그 128개와 큐 하나를 Always로 4,096프레임 보냈습니다. NetworkFrame 전체가 **555 → 327바이트**로 줄었지만 CPU의 평균 프레임 구성 시간은 **7.01 → 15.59μs**로 늘었습니다. 이는 크기와 CPU 비용의 비교이지 영상 대역폭이나 전체 속도 향상 수치가 아닙니다. [성능 조정](performance-tuning.md)도 참고하세요.
