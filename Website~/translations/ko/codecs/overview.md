---
help:
  tsmp.codec-luma4: luma4
---

# 코덱

코덱은 페이로드 바이트를 픽셀 블록으로 변환하고 복원합니다. 필드 압축은 이보다 앞서 수행됩니다.

## Luma4 {#luma4}

Luma4는 밝기 16단계로 블록당 4비트를 표현합니다. 페이로드 1바이트는 두 블록을 차지합니다. 본문 코덱과 관계없이 디코더에는 헤더를 읽을 Luma4가 필요합니다.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecLuma4
target: inspector.codec-luma4
:::

## Luma4 선택 {#selecting-luma4}

`TSMPSetup → Codec`에서 `Luma4`를 선택합니다. 목록에 없다면 [설치된 패키지](../getting-started/package-layout.md)를 확인하고 `Refresh Codecs`를 누릅니다. 양쪽의 블록 크기가 같은지 확인합니다.

## Decode frame이 실패할 때 {#if-the-decoded-frame-fails}

[직접 입력](../getting-started/quickstart.md)으로 먼저 확인합니다. 캡처한 영상만 실패한다면 코덱을 바꾸기 전에 인코더 출력과 영상의 가장자리, 방향, 밝기를 비교합니다.
