# 패키지 구조

:::choice platform required
::case unity
Unity Package Manager로 Core와 Luma4를 설치합니다.
::case vrchat
대부분의 사용자는 VPM 저장소에서 기본 `TSMP` 패키지를 설치하면 됩니다. 필요한 런타임과 기본 Luma4 코덱이 함께 들어옵니다.
:::

## 기본 패키지 {#default-package}

VPM 묶음 패키지 `com.kibalab.tsmp`는 Core와 Luma4를 함께 설치합니다. UPM은 [설치 방법](installation.md)을 따르세요.

## Core 패키지 {#core-package}

`com.kibalab.tsmp.core`는 Setup, 인코더, 디코더, 네트워크 컴포넌트와 진단 도구를 제공합니다. 의존 패키지 `com.kibalab.tsmp.compression.andc`가 `com.kibalab.andc`를 설치합니다. 설치만으로 필드 압축이 켜지지는 않습니다.

## Luma4 코덱 패키지 {#luma4-codec-package}

`com.kibalab.tsmp.codec.luma4`가 Core에 의존합니다. 반대 방향은 아닙니다. 다른 코덱으로 본문을 인코딩해도 헤더는 Luma4가 읽으므로 디코더에 ID 0 핸들러를 유지하세요.

## Samples {#samples}

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`
