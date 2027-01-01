# Texture Stream Messaging Protocol

[문서 보기](./intro.md) · [빠른 시작](./getting-started/quickstart.md)

:::choice platform required
::case unity
TSMP는 Unity 씬의 런타임 데이터를 텍스처 프레임에 담아 전송합니다.

[설치 · UPM](./getting-started/installation.md?platform=unity)
::case vrchat
TSMP는 렌더링한 텍스처 프레임으로 런타임 데이터를 전송합니다. 인코더, 디코더, 네트워크 컴포넌트가 UdonSharp를 지원하며 기본 코덱은 Luma4입니다.

[설치 · VPM](./getting-started/installation.md?platform=vrchat)
:::

**[VRChat 런타임](./components/network-behaviour.md)**  
UdonSharp 상태를 텍스처 스트림에 기록하고 수신 측 TSMP 네트워크 컴포넌트에서 복원합니다.

**[기본 코덱 Luma4](./codecs/overview.md)**  
기본 Luma4 코덱으로 전송 경로를 먼저 확인합니다.

**[설정과 진단](./components/setup.md)**  
Setup과 코덱 검색, 디버그 캔버스, 문제 해결 방법을 설명합니다.
