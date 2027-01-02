# 문제 해결

[로컬 루프백](../getting-started/quickstart.md)으로 전송 경로의 문제인지 구분합니다.

## 빠른 진단 순서 {#quick-diagnosis-order}

값을 바꾸거나 새 RPC를 보낸 뒤 순서대로 확인합니다.

1. TX 번호가 증가해야 합니다. 완성된 메시지가 없으면 인코더는 이전 이미지를 유지합니다.
2. RX 입력과 **새** 프레임 번호를 확인합니다. 중복 프레임도 `valid=yes`로 표시될 수 있습니다.
3. 수신값을 적용하려면 `Diagnostics → Advanced Decode → Decode Safety Mode`를 `Off`로 둡니다. `Parse Only`에서는 적용하지 않고도 메시지가 집계됩니다.
4. 변수는 `Applied Variables`와 실제 대상 값, RPC는 호출 결과를 확인합니다. 카운터만으로 전달 여부를 판단할 수 없습니다.

## 출력 텍스처가 회색으로만 보입니다 {#output-is-a-flat-gray-texture}

Play 모드에서 인코더 출력, 선택한 코덱, 활성 바인딩을 확인합니다. 새 RPC를 보내거나 필드를 바꿉니다. 편집 모드에서는 캡처 경로를 점검하기 전에 에디터 인코딩이 켜져 있는지 확인합니다.

## 출력은 바뀌지만 수신 오브젝트가 움직이지 않습니다 {#output-changes-but-receiver-does-not-move}

새 프레임에서 `Last Error`와 `valid`부터 확인합니다. `msg`는 모든 메시지를 검사하기 전에 읽습니다. `Parse Only`에서 `Off`로 전환하면 새 값을 보내세요. 파싱이 성공해도 값이 없으면 Network ID, 키, 타입, 수신 방향과 활성 상태를 확인합니다.

**압축한 필드 하나만 멈추나요?** 먼저 송신 측 해당 필드를 **None**으로 바꾸세요. 일반 값이 들어온다면 [수신 환경](../guides/compression.md#requirements), 키, 프로필, 용량, 허용 오차와 Byte Limit을 확인합니다. 압축을 켰을 때 프레임 전체가 멈춘다면 구형 수신기가 타입 16을 지원하는지 확인하세요. 압축 대상이 없으면 메뉴가 없는 것이 정상입니다.

## CRC mismatch {#crc-mismatch}

수신한 픽셀 값이 송신 시 기록한 헤더와 다릅니다. 다음 항목을 확인하세요.

- 크기 조절이나 필터링.
- OBS 색상 변환.
- TSMP 영역에 적용된 후처리.
- 잘못된 입력 텍스처.
- 잘려 나간 헤더 영역.
- 송신 측과 수신 측의 호환되지 않는 Luma4 설정.

CRC가 일치하지 않으면 페이로드를 처리하기 전에 프레임을 폐기합니다. 이 프레임의 값은 수신 오브젝트에 적용되지 않습니다.

## Payload buffer is full {#payload-buffer-is-full}

선택한 데이터를 현재 프레임에 모두 담을 수 없습니다.

다음 순서로 해결하세요.

1. 동기화할 오브젝트 수를 줄입니다.
2. 선택한 휴머노이드 본이나 블렌드셰이프 수를 줄입니다.
3. 꼭 필요한 경우에만 아바타 전체 포즈를 동기화합니다.
4. 출력 용량을 늘립니다.
5. Setup이 재생과 빌드 전에 바인딩을 갱신합니다. `TSMPSetup → Debug`에서 ID를 확인하세요.

다른 플레이어가 들어올 때만 나타난다면 아바타 포즈 동기화 설정과 플레이어별 페이로드 증가량을 확인하세요.

## RPC가 누락됩니다 {#rpc-calls-are-missed}

이벤트를 담은 영상 프레임이 누락되면 짧은 이벤트가 전달되지 않을 수 있습니다.

다음 항목을 확인하세요.

- 수신 측 프레임 손실률.
- TX와 RX의 `rpc` 횟수.
- 중복 RPC 횟수.
- 수신 오브젝트의 네트워크 ID가 송신 측과 일치하는지.
- `SendTransRPC`에 넘긴 메서드 이름이 public 메서드 이름과 정확히 일치하는지.

루프백 테스트에는 먼저 `TSMPNetworkGameObjectToggle`을 사용하세요.

## 아바타 동작이 끊깁니다 {#avatar-movement-is-choppy}

다음 항목을 확인하세요.

- 수신 측 프레임 손실률.
- 인코더 프레임 속도.
- 페이로드 용량.
- 전체 포즈 데이터가 잘리는지.
- **Receive Interpolation** 설정.
- 수신 아바타 리그에 필요한 휴머노이드 본이 연결되어 있는지.

루트는 움직이지만 팔다리가 늦게 따라오거나 멈춘다면 포즈 데이터가 너무 크거나, 선택한 본이 부족하거나, 수신기가 프레임을 건너뛰는 경우가 많습니다.

## Luma4가 보이지 않습니다 {#luma4-does-not-appear}

다음 항목을 확인하세요.

1. Luma4 패키지를 임포트했습니다.
2. Luma4 코덱 프리팹이 있습니다.
3. `TSMPSetup`에서 코덱 카탈로그를 갱신했습니다.
4. 선택한 코덱 목록이 비어 있지 않습니다.

Setup이 재생과 빌드 전에 바인딩을 갱신합니다. `TSMPSetup → Debug`에서 ID를 확인하세요.

## 스크립트 컴파일 실패 {#udonsharp-compile-fails}

:::choice platform required
::case unity
SDK를 제거했다면 Scripting Define Symbols에 `UDONSHARP`나 `COMPILER_UDONSHARP`가 남아 있는지 확인하세요.
::case vrchat
스크립트나 어셈블리를 크게 변경한 뒤에는 모든 UdonSharp 프로그램을 컴파일하세요. Unity에 이전 Udon 필드가 남아 있다는 경고가 표시되면 Unity C# 컴파일이 끝난 뒤 UdonSharp를 다시 컴파일합니다.

Unsupported Udon API 오류가 나오면 해당 스크립트가 C#에서만 사용할 수 있고 Udon에는 노출되지 않은 Unity API를 호출하는지 확인하세요.
:::

## 에디터에서만 값이 바뀌는 경우 {#a-value-updates-in-editor-but-not-in-vrchat}

:::choice platform required
::case unity
빌드에 포함된 씬에서 수신 컴포넌트가 활성화되어 있는지 확인하세요. Managed Stripping을 켰다면 리플렉션으로 접근하는 TransSync 필드와 RPC 메서드가 제거되지 않도록 설정하세요.
::case vrchat
다음 항목을 확인하세요.

- 필요한 경우 스크립트가 UdonSharp 어셈블리에 속해 있습니다.
- 최신 코드 변경 후 UdonSharp 컴파일이 완료되었습니다.
- TSMP와 UdonSharp가 모두 지원하는 필드 형식입니다.
- 업로드한 월드에서 수신 컴포넌트가 활성화되어 있습니다.
- 런타임 코드가 에디터 전용 API에 의존하지 않습니다.
:::
