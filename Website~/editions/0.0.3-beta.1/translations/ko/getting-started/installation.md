# 설치

## 요구사항 {#requirements}

필수:

- Unity 2022.3 LTS.
- UdonSharp가 포함된 VRChat Worlds SDK 3.9.0 이상. 이 버전은 UPM 설치에도 SDK가 필요합니다.

## 패키지 설치 {#package-installation}

:::choice platform required
::case unity
SDK 없이 설치할 수 있는 첫 조합은 Core `0.2.0-beta.1`과 Luma4 `0.0.3-beta.3`입니다.

**UPM 패키지 ID**

Unity Package Manager로 설치하는 경우 같은 패키지 ID를 사용합니다.

```text
com.kibalab.tsmp
```

이 릴리스에서는 SDK를 설치한 뒤 다음 버전의 패키지 소스를 `Packages/`에 넣습니다.

```json
"com.kibalab.tsmp.core": "0.0.3-beta.1",
"com.kibalab.tsmp.codec.luma4": "0.0.3-beta.1"
```
::case vrchat
TSMP는 VRChat Creator Companion 또는 VPM 호환 패키지 매니저로 설치합니다.

일반적인 VRChat 월드 프로젝트에서는 VPM을 권장합니다. VRChat 도구가 기대하는 패키지 메타데이터까지 함께 설치되기 때문입니다.

- VRChat 월드를 빌드하려면 VRChat Worlds SDK 3.9.0 이상.
- VRChat 런타임에서 TSMP를 사용하려면 UdonSharp.

**VPM 저장소**

다음 VPM 저장소를 추가하세요.

```text
https://vpm.kiba.red/
```

그 다음 설치할 패키지는 다음입니다.

```text
TSMP
```

기본 패키지는 Core와 Luma4 코덱을 설치합니다. Luma4는 권장 기본 코덱이며 샘플 컨트롤러 프리팹에서 사용됩니다.

특별한 패키지 관리 이유가 없다면 VRChat 프로젝트에서는 VPM을 사용하세요.
:::

## 설치 후 확인 {#after-installation}

다음 항목이 있는지 확인하세요.

- `Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`
- Luma4 코덱 패키지.
- Add Component 메뉴의 `TSMPSetup`, `TSMPEncoder`, `TSMPDecoder`.

:::choice platform required
::case unity
에셋이 없으면 Unity Package Manager에서 패키지 ID를 확인하세요.
::case vrchat
없다면 VCC 패키지 목록을 새로고침하고 TSMP 저장소가 올바르게 추가되었는지 확인하세요.
:::
