---
help:
  tsmp.codec-rgb16: shipped-codec-examples-and-compatibility
  tsmp.codec-rgb20: shipped-codec-examples-and-compatibility
  tsmp.codec-color256: shipped-codec-examples-and-compatibility
---

# TSMPCodec

Namespace: `K13A.TSMP`

Codec handler의 base type입니다.

Codec handler는 encoder가 payload bytes를 pixels로 쓰는 방법과, decoder가 어떤 material/options로 payload bytes를 복원할지 알려줍니다.

## Public fields {#public-fields}

| Field | Type | 용도 |
| --- | --- | --- |
| `codecId` | `ushort` | Frame header에 쓰는 stable codec ID. |
| `displayName` | `string` | Editor-facing name. |
| `supportsNativeBlockRaster` | `bool` | 네이티브 블록 래스터 지원 선언. 기본 false. [계약](#native-encoder-capabilities) 참조. |
| `supportsNativeEncoderOptionBytes` | `bool` | 네이티브 옵션 저장 공간 재사용 지원 선언. 기본 false. [계약](#native-encoder-capabilities) 참조. |
| `codecOptionBytes` | `byte[]` | Frame header에서 복사된 decoder-side option bytes. |
| `selectedDecodeMaterial` | `Material` | Byte decode에 사용할 material. |
| `payloadStartRow` | `int` | Decode할 첫 payload row. |
| `payloadBlockCount` | `int` | Decode할 payload block 수. |
| `byteCount` | `int` | 요청된 payload byte count. |

Runtime encoder query result fields는 Udon event bridge를 위해 public입니다. `OnTSMPEncoderQuery()`와 `OnTSMPEncoderWritePayload()`가 할당합니다.

## Runtime encode methods {#runtime-encode-methods}

| Method | 용도 |
| --- | --- |
| `GetEncoderSymbolMode()` | Frame header용 symbol mode 반환. |
| `GetEncoderPayloadStartRow(width, blockSize)` | 첫 payload row 반환. |
| `GetEncoderPayloadCapacityBytes(width, height, blockSize)` | Payload byte capacity 반환. |
| `GetEncoderCodecOptionByteCount()` | Option byte count 반환, 최대 5. |
| `GetEncoderCodecOptionByte(index)` | Option byte 하나 반환. |
| `WriteEncoderPayload(...)` | Payload bytes를 encoder pixels에 씁니다. |
| `ApplyDecodeOptions()` | Header/options에서 decoder state를 적용합니다. |

:::choice platform required
::case unity
일반 Unity 인코더는 코덱 메서드를 직접 호출합니다.
::case vrchat
VRChat 안에서 codec이 동작해야 한다면 이 methods는 UdonSharp-compatible해야 합니다.
:::

## Helper methods {#helper-methods}

| Method | 용도 |
| --- | --- |
| `ReadCodecOptionByte(index, fallback)` | Fallback과 함께 option byte를 읽습니다. |
| `ReadCodecOptionFlag(index, fallback)` | Option을 boolean으로 읽습니다. |
| `GetEncoderActiveWidthBlocks(width, blockSize)` | Writable block width 계산. |
| `GetEncoderActiveHeightBlocks(height, blockSize)` | Writable block height 계산. |
| `WriteEncoderColorBlockAtIndex(...)` | Encoded block 하나를 color로 채웁니다. |
| `ReadEncoderBits(...)` | Payload bytes에서 arbitrary bits를 읽습니다. |

## Editor/native methods {#editornative-methods}

`COMPILER_UDONSHARP` 밖에서 사용 가능:

| Method | 용도 |
| --- | --- |
| `SymbolMode` | Native symbol mode property. |
| `TryWriteFrame(...)` | Complete frame을 `Texture2D`에 씁니다. |
| `TryWriteFrameBuffered(..., ref Color32[] pixels, out string error)` | 인코더가 소유한 래스터 버퍼를 재사용하는 선택적 네이티브 writer입니다. 기본 구현은 `TryWriteFrame`을 호출하므로 기존 코덱도 그대로 동작합니다. |
| `SupportsGpuLuma4Encoding` | 기본 false인 native 선택 기능입니다. 표준 Luma4 팔레트·헤더 배치·바이트/니블 대응을 그대로 사용하는 코덱만 true로 설정하면 GPU writer를 사용합니다. |
| `GetCodecOptionBytes()` | Native codec option byte array. |
| `DecodeMaterialCount` | Decode material 수. |
| `GetDecodeMaterial(index)` | Decode material lookup. |
| `DebugMaterialCount` | Debug material 수. |
| `GetDebugMaterial(index)` | Debug material lookup. |
| `ConfigureMaterials(context)` | Decode/debug materials 설정. |

## 네이티브 인코더 기능 선언 {#native-encoder-capabilities}

Core 1.2.0-beta.1부터 상속되는 두 public `bool` 필드는 코덱이 지원하는 기능을 선언하는 opt-in 플래그입니다. 프레임마다 요청하는 설정이나 전송 포맷의 플래그가 아닙니다. 기본값은 모두 `false`이며, 구현 검증을 마친 뒤 코덱 프리팹에서 활성화하세요. 두 플래그와 `SupportsGpuLuma4Encoding`은 서로 독립적입니다.

### `supportsNativeBlockRaster` {#supportsnativeblockraster}

일반 Unity(non-Udon) 인코더는 `SupportsGpuLuma4Encoding`이 true일 때 GPU Luma4 writer를 먼저 시도합니다. 이 경로를 사용하지 않으면 `useBlockSymbolTexture`와 `supportsNativeBlockRaster`가 true이고, `blockSize > 1`이며, 설정된 가로·세로 크기가 모두 블록 크기로 나누어떨어질 때만 CPU writer에 축소 staging texture를 사용합니다.

```mermaid
flowchart TD
    A["원래 크기와 블록 크기로 헤더 생성"] --> B{"GPU Luma4 지원 및 작성 성공?"}
    B -->|예| H["성공한 프레임 확정"]
    B -->|아니오| C{"블록 래스터 조건 충족?"}
    C -->|예| D["블록 격자: W/B × H/B, writer 블록 크기 1"]
    C -->|아니오| E["전체 크기: W × H, 원래 블록 크기"]
    D --> F{"TryWriteFrameBuffered 성공?"}
    E --> F
    F -->|true| G["출력으로 Blit (축소 경로는 Point)"]
    F -->|false| I["오류 보고 후 중단 (재시도 없음)"]
    G --> H
```

축소 경로에서 `TryWriteFrameBuffered`는 `(width / blockSize, height / blockSize)` 크기의 텍스처와 writer의 블록 크기 `1`을 받습니다. 인코더는 Point Sampling으로 출력에 확대합니다. 다른 경우에는 설정된 전체 크기와 원래 블록 크기를 전달합니다. 헤더, 용량 계산, 프로토콜 좌표계는 원래 크기와 블록 크기를 사용하므로 staging texture에 맞춰 헤더를 재작성하지 마세요.

Point 확대 후 두 결과가 동일할 때만 활성화하세요. 각 심볼 블록은 균일해야 하며 finder, 헤더, 캘리브레이션, payload, end marker, 미사용 픽셀과 방향이 모두 일치해야 합니다. 용량과 payload 시작 행은 물리적인 심볼 크기가 아닌 논리 블록 격자로 계산해야 합니다. 블록 내부 패턴이나 원본 이미지의 픽셀 위치, 물리적인 최소 블록 크기에 의존한다면 결과가 같음을 확인할 때까지 비활성화하세요. 예를 들어 1280 × 720, 블록 크기 8이면 staging texture는 160 × 90입니다. 텍셀 수가 921,600개에서 14,400개로 줄어듭니다. 실행 시간의 비율은 별도로 측정하세요.

기본 `TryWriteFrameBuffered`는 `TryWriteFrame`을 호출하므로 기존 writer도 계약을 충족하면 별도의 buffered override 없이 활성화할 수 있습니다. writer가 `false`를 반환하면 Core는 오류를 보고하고 인코딩을 중단합니다. 전체 해상도로 재시도하거나 코덱을 바꾸지 않습니다. 전체 해상도 fallback은 경로 선택이지 오류 복구가 아닙니다.

### 네이티브 버퍼 소유권 {#native-buffer-ownership}

일반 인코딩에서 `texture`와 `ref Color32[] pixels` 슬롯은 인코더 소유입니다. `pixels`는 null이거나 길이가 다를 수 있고, 이전 프레임 또는 다른 코덱의 데이터가 남아 있을 수 있습니다. 필요한 경우에만 할당·교체하고 `ref`로 반환하며, 성공한 모든 작성에서 미사용 영역까지 초기화하세요. 코덱 상태에 참조를 보관하거나 독립 인코더 간 공유, 텍스처 파괴, 읽기 불가 상태로 전환, 비동기 사용을 하지 마세요. `headerBytes`와 `payloadBytes`는 읽기 전용으로 빌린 입력입니다. 수정하거나 참조를 보관하지 마세요. `true`를 반환하기 전에 완성된 이미지를 업로드하세요(예: `SetPixels32`, `Apply(false, false)`). `FrameRaster.EnsureClearedPixels`는 정확한 길이의 배열을 재사용하고 중립 RGBA (128, 128, 128, 255)로 초기화합니다. 포맷에 맞는 배경일 때 사용하세요.

다음은 Luma4 native writer의 구현 패턴입니다. `UnityEngine`, `K13A.TSMP`를 사용하는 `TSMPCodec` 하위 클래스에 넣는 예제이며 완전한 코덱은 아닙니다. 전체 프레임 포맷이 Luma4와 일치할 때만 `Luma4Raster`를 사용하세요.

```csharp
#if !COMPILER_UDONSHARP
public override bool TryWriteFrame(Texture2D texture, int blockSize,
    byte[] headerBytes, byte[] payloadBytes, out string error)
{
    Color32[] pixels = null;
    return TryWriteFrameBuffered(texture, blockSize, headerBytes,
        payloadBytes, ref pixels, out error);
}

public override bool TryWriteFrameBuffered(Texture2D texture, int blockSize,
    byte[] headerBytes, byte[] payloadBytes, ref Color32[] pixels,
    out string error)
{
    return Luma4Raster.TryWriteFrameBuffered(texture, blockSize,
        headerBytes, payloadBytes, ref pixels, out error);
}
#endif
```

### `supportsNativeEncoderOptionBytes` {#supportsnativeencoderoptionbytes}

false이면 기존처럼 native header builder가 `GetCodecOptionBytes()`를 사용합니다. true이면 이 override 대신 `GetEncoderCodecOptionByteCount()`와 `GetEncoderCodecOptionByte(index)`를 호출합니다. 개수를 0~5로 제한하고 0이면 null을 반환하며, 각 값은 0~255로 제한합니다. 코덱 인스턴스의 비공개 임시 배열이 없거나 길이가 다르면 0이 아닌 개수에 맞춰 할당하고, 그 외에는 재사용합니다. 헤더 생성마다 유효한 모든 원소를 갱신합니다. 개수 0은 기존 배열을 해제하지 않아도 됩니다. 헤더 writer가 값을 동기적으로 복사하고 CRC를 계산하며 임시 배열 참조는 public API가 아닙니다.

```mermaid
flowchart TD
    A["네이티브 헤더 생성"] --> B{"supportsNativeEncoderOptionBytes?"}
    B -->|false| C["GetCodecOptionBytes()"]
    B -->|true| D["옵션 개수를 0~5로 제한"]
    D --> E{"개수가 0인가?"}
    E -->|예| F["null 반환"]
    E -->|아니오| G{"배열 길이가 일치하는가?"}
    G -->|예| H["배열 재사용"]
    G -->|아니오| I["정확한 길이의 배열 할당"]
    H --> J["모든 원소 갱신 (0~255로 제한)"]
    I --> J
    C --> K["헤더에 옵션 복사 및 CRC 계산"]
    F --> K
    J --> K
```

지원하는 모든 설정에서 개별 getter가 기존 `GetCodecOptionBytes()`와 실질적으로 같은 헤더 옵션 개수 및 바이트 순서를 생성할 때만 활성화하세요. Getter는 가볍고 현재 프레임에 대해 결정적이며 부작용 없이 구현하세요. Core는 임의의 코덱 상태를 원자적으로 스냅샷하지 않으므로 인코딩 도중 송신 설정을 변경하지 마세요. 디코더의 `codecOptionBytes`를 임시 배열로 사용하지 마세요. 재사용하는 것은 저장 공간이지 이전 옵션 값이 아니며 전체 인코더의 무할당을 보장하지 않습니다. 불일치를 자동 검증하거나 기존 getter로 재시도하지 않습니다.

Color256 옵션 배치를 참고한 두 바이트 예제입니다. 직접 호출하는 코드와 플래그가 꺼진 인스턴스를 위해 기존 getter도 유지하세요. 완전한 코덱은 아니며 디코더도 동일한 옵션 배치를 해석해야 합니다.

```csharp
public bool robustChannelDecode = true;
public bool localRefine = true;

public override int GetEncoderCodecOptionByteCount()
{
    return 2;
}

public override int GetEncoderCodecOptionByte(int index)
{
    if (index == 0) return robustChannelDecode ? 1 : 0;
    if (index == 1) return localRefine ? 1 : 0;
    return 0;
}

#if !COMPILER_UDONSHARP
public override byte[] GetCodecOptionBytes()
{
    return new byte[] {
        (byte)GetEncoderCodecOptionByte(0),
        (byte)GetEncoderCodecOptionByte(1)
    };
}
#endif
```

### 프리팹 직렬화와 UdonSharp {#prefab-serialization-and-udonsharp}

두 필드는 C# proxy와 UdonSharp 프로그램에서 동일한 이름·타입으로 존재해야 합니다. 직렬화 필드를 `#if !COMPILER_UDONSHARP` 또는 `#if !UDONSHARP`로 감싸거나 하위 클래스에서 재선언하거나 직렬화 제외하지 마세요. Core는 `UDONSHARP`가 정의되면 `supportsNativeBlockRaster`를, 항상 `supportsNativeEncoderOptionBytes`를 Inspector에서 숨깁니다. 숨겨도 직렬화 대상에서 제외되지 않습니다. 비공개 `_nativeEncoderOptions`는 `[System.NonSerialized]`이며 두 심볼이 모두 정의되지 않은 환경에서만 컴파일됩니다. 코덱에서 노출하거나 중복 구현하지 마세요.

통상적인 직렬화 에디터 작업을 통해 프리팹의 상속 필드를 설정하고 UdonSharp 프로그램을 재생성·컴파일한 뒤 저장, 재임포트, 씬 설정, ClientSim을 검증하세요. 다음은 두 계약을 충족한 코덱(예: RGB16, Color256)의 직렬화 값 예시입니다. 생성된 Udon 에셋을 직접 편집하라는 뜻이 아닙니다.

```yaml
supportsNativeBlockRaster: 1
supportsNativeEncoderOptionBytes: 1
```

:::choice platform required
::case unity
일반 Unity 인코더는 코덱별 래스터 처리와 옵션 처리 경로를 독립적으로 결정합니다.
::case vrchat
Udon 인코더는 두 native 플래그를 참조하지 않습니다. 블록 텍스처 경로는 `useBlockSymbolTexture`와 null이 아닌 `blockExpandMaterial`로 선택하며, `WriteEncoderPayload`에 원래 크기·블록 크기와 `encoderPixelsAreBlocks`를 전달합니다. 제공된 배열에 직접 작성하고 배열 길이 대신 `payloadByteCount`를 사용하세요. Prepared bridge는 교체한 픽셀 배열을 되돌려 복사하지 않습니다. 헤더 옵션은 기존 시도별 query getter(및 개별 필드 bridge fallback)에서 가져옵니다. 두 native 플래그를 변경해도 Udon 래스터나 옵션 동작은 바뀌지 않습니다.
:::

### 배포 코덱 예시 및 호환성 {#shipped-codec-examples-and-compatibility}

| 코덱 패키지 | 블록 래스터 | 옵션 재사용 | 구현 |
| --- | --- | --- | --- |
| Luma4 1.1.1-beta.1 | false (기본) | false (기본) | GPU Luma4 opt-in, buffered CPU fallback, 옵션 없음. |
| RGB16 2.2.0-beta.1 | true | true | 블록 기반 캘리브레이션/payload, 5바이트: R/G/B 비트, local refine, radius. |
| RGB20 2.2.0-beta.1 | true | false (기본) | 블록 기반 캘리브레이션/payload, 옵션 없음. |
| Color256 2.2.0-beta.1 | true | true | 블록 기반 캘리브레이션/payload, robust channel decode와 local refine. |

배포 프리팹의 설정이며 모든 구성에 대한 보장은 아닙니다. RGB16은 이 플래그들과 별개로 지원하지 않는 송신 채널 단계를 거부합니다. 기존 코덱에서 두 플래그가 false이면 GPU Luma4가 성공하지 않는 한 전체 해상도 CPU writer와 기존 옵션 getter를 유지합니다. 기본 buffered writer의 위임도 유지됩니다. 이는 소스·동작 호환성이며, 기존 컴파일된 Udon 프로그램이나 패키지 조합이 재빌드 없이 호환된다는 보장은 아닙니다. 새 필드를 사용하는 패키지는 Unity 및 VPM 의존성에 Core 1.2.0-beta.1 또는 검증한 호환 버전을 명시하세요.

활성화 전 전체 해상도와 Point 확대 결과(미사용 영역 포함)를 비교하고 헤더/CRC 및 payload를 독립적으로 복원하세요. 빈/축소/최대 payload, 나누어떨어지지 않는 크기, 블록 크기 1, 크기 변경, 코덱 전환, 독립 인코더 두 개의 버퍼, 옵션 값·개수 변경, 두 플래그 비활성화를 검증하세요. 기존 writer, GPU 성공/fallback, native writer 실패, Udon 컴파일 및 직렬화도 별도로 검증하세요. 베타 릴리스 노트는 native 및 ClientSim 프레임 검증 성공과 별도의 프리팹 저장·강제 재임포트 중 남아 있는 SDK Editor Odin 예외를 함께 기록합니다. 활성화나 컴파일 성공이 모든 Editor 직렬화 문제의 해결을 보장하지 않습니다.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecRGB16
target: inspector.codec-rgb16
:::

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecRGB20
target: inspector.codec-rgb20
:::

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecColor256
target: inspector.codec-color256
:::

## Udon event bridge {#udon-event-bridge}

`TSMPCodec`은 encoder가 사용하는 public event method를 노출합니다.

| Method | 목적 |
| --- | --- |
| `OnTSMPEncoderQuery()` | Encoder query result fields를 채웁니다. |
| `OnTSMPEncoderWritePayload()` | `WriteEncoderPayload`를 호출하고 결과를 저장합니다. |

Encoder는 이 bridge를 사용해 optional codec package를 hard-code하지 않고 호출합니다.

Udon Encoder는 인코딩 시도마다 한 번 조회합니다. 같은 코덱 인스턴스의 옵션을 바꿔도 용량, payload 시작 행, header 옵션이 함께 갱신됩니다. Getter는 가볍고 부작용 없이 구현하세요. 조회 결과는 해당 인코딩 안에서만 재사용하며 다음 인코딩까지 고정하지 않습니다.

`OnTSMPEncoderQuery()`는 재사용되는 `int[10]`인 `encoderQueryValues`도 채웁니다. 순서는 codec ID, symbol mode, payload 시작 행, 바이트 용량, 옵션 개수, 옵션 바이트 다섯 개입니다. Bridge는 이 배열을 한 번에 읽습니다. 다음 조회에서 변경되는 읽기 전용 결과로 취급하고 설정 저장소로 사용하지 마세요. 기존 개별 결과 필드도 유지됩니다. 사용자 정의 코덱은 기존 Getter를 그대로 구현하면 되며 별도의 캐시 무효화 API는 필요하지 않습니다.

## 런타임 디코드 준비 {#runtime-decode-preparation}

`PrepareDecode(Texture source, Material material)`은 decoder가 입력 크기, 샘플 크기, 바이트 수와 레이아웃을 설정한 뒤, 각 header/payload 바이트 패스 직전에 호출됩니다. `TSMPDecoder`는 자체 입력 스냅샷을 준비 훅과 다음 바이트 Blit에 함께 제공하므로 헤더와 payload가 같은 캡처 이미지를 읽습니다. 전달받은 텍스처를 수정하거나 해제하지 마세요. `TSMPDecoder` 외부에서 코덱을 호출하면 입력을 직접 캡처하거나 고정해야 합니다. GPU 준비 작업이 필요하면 재정의하고, 먼저 `base.PrepareDecode(source, material)`을 호출해 이전 LUT 키워드를 해제하세요. 기존 코덱은 재정의하지 않아도 됩니다.

protected 메서드 `GetDecodeSampleSize(material)`은 자동 샘플 크기를 결정하고 블록 크기 이내로 제한합니다. 디코드 셰이더와 같은 규칙입니다. `PrepareCalibrationLut(source, material, width)`는 `calibrationMaterial`로 재사용 가능한 1행 linear `ARGBFloat` 텍스처를 생성합니다. 바이트 머티리얼의 프로퍼티를 준비 머티리얼에 복사하고, 결과를 `_CalibrationLut`에 연결한 뒤 local `TSMP_CALIBRATION_LUT` 키워드를 켭니다. Player 빌드에도 두 경로가 포함되도록 셰이더에 `#pragma multi_compile_local _ TSMP_CALIBRATION_LUT`을 선언하세요.

준비 머티리얼은 코덱 프리팹에 지정합니다. 준비 셰이더는 LUT의 모든 픽셀을 기록해야 하며, 기록 중인 LUT를 읽으면 안 됩니다. 리소스 누락, Float32 생성 불가, 빈 출력, 추가 패스가 더 느린 모드에는 기존 디코드 경로를 유지하세요. 보정값을 Half나 8-bit로 양자화하면 디코딩된 바이트가 달라질 수 있습니다. LUT는 프레임 사이에 재사용하지 않고 매 패스마다 갱신합니다.

부모 클래스는 비활성화와 파괴 시 LUT를 해제합니다. 해당 라이프사이클 메서드를 재정의한다면 부모 구현도 호출하세요. 준비 훅을 직접 호출할 때는 decoder와 같은 머티리얼 프로퍼티를 설정한 후, 이어서 즉시 바이트 blit을 수행해야 합니다.

| 멤버 | 동작과 조건 |
| --- | --- |
| `public Material calibrationMaterial` | 코덱 프리팹에 지정하는 선택적 준비 머티리얼입니다. 일반 Inspector에서는 숨겨져 있습니다. |
| `public virtual void PrepareDecode(Texture source, Material material)` | 패스별 훅이며 반환값은 없습니다. 부모 구현은 LUT 사용을 끄고, 머티리얼이 바뀌면 이전 연결을 해제합니다. |
| `protected int GetDecodeSampleSize(Material material)` | null이 아닌 머티리얼이 필요합니다. `_SampleSize > 0.5`이면 내림한 값을 사용합니다. 자동값은 블록 크기 8 이상에서 4, 나머지는 3이며, 결과를 `1..min(blockSize, 8)`로 제한합니다. |
| `protected void PrepareCalibrationLut(Texture source, Material material, int width)` | 부모 훅을 먼저 호출해야 합니다. `width`는 바이트 출력 픽셀 수가 아닌 LUT 항목 수입니다. `width x 1` 할당/재사용, 프로퍼티 복사, 준비 셰이더 실행 후 `_CalibrationLut`를 연결합니다. 텍스처 생성이 성공해야 키워드를 켭니다. |
| `protected virtual void OnDisable()` / `OnDestroy()` | 소유한 LUT 연결을 해제하고 생성한 텍스처를 해제·파괴합니다. 지정된 머티리얼은 파괴하지 않습니다. |

부모 훅을 호출했다면 입력 누락, 0 이하 너비나 `_ByteCount`, ARGBFloat가 아닌 실제 포맷, 텍스처 생성 실패 시 기존 경로가 유지됩니다. Native에서는 준비 셰이더 지원과 `SystemInfo.SupportsRenderTextureFormat`도 확인하지만 Udon에는 이 검사가 컴파일되지 않습니다. 잘못 구현된 셰이더까지 자동 복구한다는 뜻은 아닙니다.

머티리얼 인자와 `calibrationMaterial`은 외부에서 지정한 변경 가능한 참조이며, 훅은 복제하지 않습니다. Setup은 준비한 머티리얼 복사본을 소유합니다. 직접 연동한다면 공유와 수명을 직접 관리하세요. 할당 재사용과 패스 사이의 캘리브레이션 값 재사용은 다른 개념입니다.

Luma4 훅은 [구현 가이드](../developer/codec-implementation.md), 준비 출력·키워드 variant·LUT 읽기는 [셰이더 가이드](../developer/codec-shaders.md)를 참고하세요.
