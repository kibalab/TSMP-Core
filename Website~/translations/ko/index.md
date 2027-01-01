# Trans Sync Media Protocol

[압축 선택과 설정](guides/compression.md) · [압축기 구현](developer/compression.md)

:::choice platform required
::case unity
TSMP는 오브젝트의 위치와 포즈를 텍스처 프레임에 기록합니다. 다른 Unity 씬에서 이 프레임을 읽어 움직임을 재현할 수 있습니다.

[TSMP 소개](./intro.md) · [UPM으로 설치](./getting-started/installation.md?platform=unity)
::case vrchat
TSMP는 오브젝트의 위치와 아바타 포즈를 텍스처 프레임에 기록합니다. VRChat 월드에서 영상 스트림으로 전달된 프레임을 읽어 움직임을 재현할 수 있습니다.

[TSMP 소개](./intro.md) · [VPM으로 설치](./getting-started/installation.md?platform=vrchat)
:::

**[퀵스타트](./getting-started/quickstart.md)**  
컨트롤러 프리팹을 배치하고 Luma4를 선택해 첫 프레임을 전송합니다.

**[TSMPSetup](./components/setup.md)**  
인코더와 디코더를 연결하고 코덱을 선택한 뒤 네트워크 ID를 확인합니다.

**[개발자 문서](./developer/index.md)**  
네트워크 동작과 코덱을 직접 구현하거나 셰이더로 데이터를 디코딩합니다.
