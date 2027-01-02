# 씬 체크리스트

VRChat 테스트, OBS 루프백 녹화, 샘플 씬 공유 전에 이 체크리스트를 확인하세요.

## 컨트롤러 {#controller}

컨트롤러에 인코더와 디코더가 하나씩 있고 Luma4 핸들러가 있는지 확인합니다. `TSMPSetup → Debug`에서 오브젝트와 ID를 대조합니다.

## 텍스처 {#textures}

- Encoder output이 유효한 `RenderTexture`입니다.
- Decoder input이 관계없는 프리뷰 텍스처가 아니라 캡처된 TSMP 텍스처를 가리킵니다.
- Payload byte texture가 존재하고 디코딩 페이로드를 담을 만큼 큽니다.
- 송신자와 수신자가 같은 TSMP 영역을 봅니다.
- 인코딩된 텍스처가 디코드 전에 스케일, 블러, 색 보정, 포스트 프로세싱, 압축을 거치지 않습니다.
- 가능한 곳에서 point filter를 사용하고, mipmap과 anti-aliasing이 꺼져 있습니다.

## 네트워크 컴포넌트 {#network-components}

- 데이터를 보낼 오브젝트에 TSMP sync 컴포넌트가 있습니다.
- GameObject와 컴포넌트가 활성화되어 있습니다.
- Network ID가 고유합니다.
- 수신 오브젝트에 일치하는 TSMP 컴포넌트와 바인딩이 있습니다.
- 의도적으로 수신 값을 무시하는 경우가 아니라면 Receive interpolation이 `None`이 아닙니다.
- `TSMPNetworkBlendShapesSync`는 실제로 필요한 블렌드셰이프만 선택했습니다.
- Humanoid sync는 보고 싶은 애니메이션 부위의 본을 포함합니다.

## 용량 {#capacity}

포즈 변경과 RPC가 겹치는 가장 복잡한 구간을 재생합니다. 평균 페이로드뿐 아니라 전송이 보류된 필드도 확인합니다.

## 런타임 확인 {#runtime-check}

알고 있는 값을 바꿉니다. 양쪽 프레임 번호가 갱신되고 수신 오브젝트에 새 값이 적용되는지 봅니다. 보낼 메시지가 없으면 새 프레임도 없습니다.

## 전송 경로 분리 {#before-blaming-the-decoder}

[직접 연결](quickstart.md)과 [캡처 반환 경로](../guides/obs-spout-loopback.md)를 비교합니다. 두 경로 모두 실패하면 [수신 진단](../troubleshooting/index.md)을 확인합니다.
