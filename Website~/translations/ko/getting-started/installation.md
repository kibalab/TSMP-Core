# 설치

일반 Unity 앱인지 VRChat 월드인지에 따라 설치 경로를 선택하세요. 두 환경에서 같은 컴포넌트 소스를 사용하므로 별도의 Standalone 브랜치는 필요하지 않습니다.

## 요구사항 {#requirements}

- Unity 2022.3 LTS. 일반 Unity 검증에는 Windows의 Unity 2022.3.22f1을 사용했습니다.
- Core와 코덱 패키지. 처음에는 Luma4를 사용하세요.
- 코덱 셰이더와 비동기 GPU 리드백을 지원하는 그래픽 장치.

## 패키지 설치 {#package-installation}

:::choice platform required
::case unity
Windows 에디터 루프백 확인 조합: Unity 2022.3.22f1, D3D11, [Core](https://github.com/kibalab/TSMP-Core) 1.3.0, [Luma4](https://github.com/kibalab/TSMPCodec-Luma4) 1.0.0, [어댑터](https://github.com/kibalab/TSMPCompression-ANDC) 0.2.0, [ANDC](https://github.com/kibalab/ANDC) 0.3.0.

SDK가 없으면 컴포넌트는 MonoBehaviour로 동작합니다. Animator 기반 휴머노이드 캡처, Transform 동기화, TransSync 변수, RPC는 Unity Editor와 Windows Player에서 사용할 수 있습니다. VRChat 플레이어 정보를 읽으려면 SDK가 필요합니다. 받은 포즈 패킷을 준비된 아바타 리그에 적용할 때는 플레이어 API가 필요하지 않습니다.

**일반 Unity: UPM**

일반 Unity를 지원하는 Core와 Luma4를 사용하세요. 이전 패키지에는 UPM 메타데이터에도 Worlds SDK 의존성이 남아 있을 수 있습니다. 이 경우 SDK 심볼만 삭제해도 해결되지 않습니다.

Core는 TSMP Compression ANDC(`com.kibalab.tsmp.compression.andc`, `0.2.0`)를, 이 어댑터는 ANDC(`com.kibalab.andc`, `0.3.0`)를 요구합니다. 설정한 UPM 레지스트리에서 두 버전을 모두 제공하면 **Add package from disk**로 Core를 추가할 때 함께 설치됩니다.

1. Core와 Luma4를 준비합니다. 레지스트리에 의존 패키지가 하나라도 없다면 2~4단계 대신 아래 로컬 매니페스트를 사용합니다.
2. Core의 `Packages/com.kibalab.tsmp.core/package.json`을 선택합니다.
3. Luma4의 `Packages/com.kibalab.tsmp.codec.luma4/package.json`을 선택합니다.
4. 패키지 의존성 확인과 스크립트 컴파일이 끝날 때까지 기다립니다.

프로젝트의 `Packages/manifest.json`에서 로컬 패키지 폴더를 지정해도 됩니다. 경로는 실제 위치에 맞추세요.

```json
{
  "dependencies": {
    "com.kibalab.andc": "file:../../ANDC/Packages/com.kibalab.andc",
    "com.kibalab.tsmp.compression.andc": "file:../../TSMPCompression-ANDC/Packages/com.kibalab.tsmp.compression.andc",
    "com.kibalab.tsmp.core": "file:../../TSMP-Core/Packages/com.kibalab.tsmp.core",
    "com.kibalab.tsmp.codec.luma4": "file:../../TSMPCodec-Luma4/Packages/com.kibalab.tsmp.codec.luma4"
  }
}
```

기존 `dependencies`에 위 항목들을 한 번에 추가합니다. 레지스트리에서 어댑터와 ANDC를 모두 제공한다면 두 로컬 항목은 생략합니다. UPM은 VRCSDK를 설치하지 않습니다.

SDK가 없는 프로젝트에 `UDONSHARP`나 `COMPILER_UDONSHARP`를 수동 정의하지 마세요. 기존 프로젝트에서 SDK를 제거했다면 남아 있는 SDK 관련 사용자 정의 심볼도 제거하세요.

**Player 설정**

검증된 일반 Unity 구성은 **Windows x64, Mono, Managed Stripping 비활성화**입니다. 다른 앱에 포커스가 있어도 송수신을 계속하려면 **Run In Background**를 켜세요.

IL2CPP와 코드 스트리핑은 해당 앱에서 별도로 검증해야 합니다. TransSync 필드 검색과 RPC 호출에 리플렉션을 사용하므로, 코드 스트리핑을 켤 때는 리플렉션으로만 접근하는 필드와 메서드가 제거되지 않도록 보존해야 합니다. Mono 빌드에 성공해도 IL2CPP 빌드가 동작한다는 보장은 없습니다.
::case vrchat
**VRChat 월드**에는 VRChat Worlds SDK 3.9.0 이상과 여기에 포함된 UdonSharp가 필요합니다.

**VRChat: VPM**

VRChat Creator Companion 또는 VPM 호환 매니저에 다음 저장소를 추가하세요.

```text
https://vpm.kiba.red/
```

**TSMP Core**와 **TSMP Codec Luma4**를 설치합니다. VPM은 Core에 필요한 Worlds SDK와 TSMP Compression ANDC(`>=0.2.0`)를 설치하고, 어댑터에 필요한 ANDC(`>=0.3.0`)도 가져옵니다. 압축을 켜기 전에 수신 측을 먼저 업데이트하고 셰이더를 다시 빌드하세요.

패키지 임포트와 SDK의 스크립트 컴파일이 끝나면 아래의 공용 컨트롤러를 사용하세요. TSMP가 Udon 컴포넌트와 바인딩을 자동으로 준비합니다.
:::

## 컨트롤러 배치 {#add-the-controller}

먼저 기본 형식으로 송수신을 확인하세요. ANDC 프로필이 설치되어도 모든 필드가 자동으로 압축되지는 않습니다. 일반 Unity 송신기에서 압축을 쓰려면 [압축 설정](../guides/compression.md#requirements)을 참고하세요.

일반 Unity와 VRChat 모두 `Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`을 씬에 드래그하세요. 변환 메뉴나 수동 Apply Setup 작업은 필요하지 않습니다. Setup이 필요한 컴포넌트를 생성하고 설치된 코덱을 자동으로 찾습니다.

로컬 루프백은 `TSMPSetup → Setup → Decoder Source Override`를 비워 둡니다. 외부 스트림을 받을 때는 이 항목에 반환 텍스처를 지정합니다. 디코더 입력만 지정하면 설정 갱신 때 덮어쓸 수 있습니다.

작업용 텍스처와 머티리얼은 `Assets/TSMPGenerated` 아래에 자동 생성됩니다. 씬과 함께 버전 관리에 포함하세요. 설치된 패키지 리소스를 수정하지 않으면서 컨트롤러마다 독립적인 출력을 유지합니다.

패키지의 Udon Program Asset은 SDK 환경에서만 사용합니다. 공용 컨트롤러는 SDK 없이 사용할 수 있지만, 다른 데모 씬은 아바타 에셋이나 스트리밍 플러그인, VRChat 컴포넌트 등이 필요할 수 있습니다.

## 기존 씬 {#existing-scenes}

기존 Controller 인스턴스의 프리팹 참조와 오버라이드를 유지하기 위해 이전 프리팹은 원래 GUID 그대로 `Samples/Legacy/TSMPControllerLegacy.prefab`에 보관합니다. 새 인스턴스에는 공용 `Samples/TSMPController.prefab`을 사용합니다. 기존 SDK 씬을 변환하는 명령은 필요하지 않습니다. 다만 이전 씬을 SDK 없는 프로젝트로 옮길 때는 공용 Controller를 사용하고 나머지 선택적 의존성도 확인하세요. Legacy 프리팹 자체가 SDK 없는 환경의 공용 샘플은 아닙니다.

다음으로 [퀵스타트](quickstart.md)를 진행하세요.
