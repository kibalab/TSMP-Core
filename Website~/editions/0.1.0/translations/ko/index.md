# Texture Stream Message Protocol

[문서 보기](./intro.md) · [설정 시작](./getting-started/quickstart.md)

:::choice platform required
::case unity
TSMP는 Unity 씬의 런타임 데이터를 텍스처 프레임에 담아 전송합니다.

[설치 · UPM](./getting-started/installation.md?platform=unity)
::case vrchat
VRChat 월드에서 보이는 텍스처 프레임을 통해 구조화된 런타임 데이터를 전송합니다.

[설치 · VPM](./getting-started/installation.md?platform=vrchat)
:::

**[빠른 시작](./getting-started/quickstart.md)**  
컨트롤러 프리팹을 배치하고 Luma4를 선택한 뒤 첫 TSMP 프레임을 전송합니다.

**[설정](./components/setup.md)**  
코덱을 갱신하고 바인딩을 적용해 Encoder와 Decoder 구성을 유지합니다.

**[개발자 문서](./developer/index.md)**  
사용자 정의 네트워크 동작, 코덱, 셰이더 디코드 경로를 구현합니다.
