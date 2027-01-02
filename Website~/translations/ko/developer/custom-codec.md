# Custom codec

바이트를 픽셀로 표현하는 방법을 바꾸려면 코덱을 작성합니다. 값 자체를 줄이려면 [필드 압축](compression.md)을 사용합니다. [핸들러](codec-implementation.md#2-implement-the-c-handler)와 [디코드 셰이더](codec-implementation.md#5-write-a-decode-shader)는 한 쌍으로 사용합니다.

## Core shader includes {#core-shader-includes}

| Include | 용도 | API |
| --- | --- | --- |
| `TSMPDecodeCommon.cginc` | Decode 공용 uniforms, `appdata`/`v2f`, vertex function, block sampling helpers, luma sampling, YCoCg conversion helpers. | [Scripting API: `TSMPDecodeCommon.cginc`](../scripting-api/decode-common.md) |
| `TSMPDecodeByteOutput.cginc` | Byte-indexed `DecodeByte(index)` 함수를 decoder가 readback하는 RGBA byte output texture로 변환. | [Scripting API: `TSMPDecodeByteOutput.cginc`](../scripting-api/decode-byte-output.md) |

위 순서대로 포함하고 두 파일 사이에 `int DecodeByte(int byteIndex)`를 정의합니다. `_FlipY`는 파일이 아니라 셰이더 변수입니다.

## Package shape {#package-shape}

[package.json](codec-package-definition.md#package-identity) · [Runtime](codec-implementation.md#package-layout)

:::choice platform required
::case unity
UPM: `dependencies`에 Core 버전을 고정합니다. 로컬 프로젝트에서도 Core와 그 의존 패키지를 찾을 수 있어야 합니다.
::case vrchat
VPM: `vpmDependencies`에 지원하는 Core 버전 범위를 지정합니다. 런타임 어셈블리에 UdonSharp 어셈블리 정의를 추가합니다.
:::

## Runtime class {#runtime-class}

`codecId`(UInt16)는 핸들러를, `SymbolMode`(byte)는 블록 표현을 지정합니다. 두 값 모두 0은 Luma4용입니다. 예제는 프리팹 ID와 코드의 모드에 각각 128을 사용합니다. 공식 할당값이 아니므로 설치된 코덱과 충돌하지 않는지 확인합니다. 커스텀 페이로드도 56바이트 헤더는 Luma4로 읽으므로 Luma4를 유지합니다.

## Required encoder methods {#required-encoder-methods}

| Method | Requirement |
| --- | --- |
| `GetEncoderSymbolMode()` | Frame header에 쓸 symbol mode를 반환합니다. |
| `GetEncoderPayloadStartRow(...)` | Payload block이 시작되는 위치를 Core에 알려줍니다. |
| `GetEncoderPayloadCapacityBytes(...)` | 담을 수 있는 payload byte 수를 Core에 알려줍니다. |
| `WriteEncoderPayload(...)` | 제공된 pixel buffer에 payload bytes를 씁니다. |

UdonSharp 호환성을 위해 logic은 단순하게 유지하고 unsupported C# constructs를 피하세요.

Package용 stable symbol mode를 고르고 다른 installed codecs와 충돌하지 않게 하세요. Core encoder/decoder는 이 값을 frame header로 전달하고, 그 의미는 codec package가 소유합니다.

## Codec options {#codec-options}

`GetEncoderCodecOptionByteCount()`와 `GetEncoderCodecOptionByte(int index)`를 재정의해 헤더 옵션을 최대 5바이트까지 기록합니다. 디코더는 `ApplyDecodeOptions()`를 호출하기 **전에** `codecOptionBytes`를 채웁니다. 이 메서드에서 코덱 전용 머티리얼 속성을 지정합니다.

## Decoder materials {#decoder-materials}

Native/editor decode support에는 non-Udon path 안에서 다음을 override합니다.

```csharp
public override int DecodeMaterialCount => 1;
public override Material GetDecodeMaterial(int index) => byteDecodeMaterial;
public override void ConfigureMaterials(CodecMaterialContext context)
```

Runtime decode에서는 `ApplyDecodeOptions()`가 다음 값을 설정해야 합니다.

- `selectedDecodeMaterial`
- `payloadStartRow`
- `payloadBlockCount`
- Shader에 필요한 codec-specific state

## Native editor writing {#native-editor-writing}

Editor/native C# path에서 frame을 써야 하는 codec은 다음을 구현합니다.

```csharp
public override bool TryWriteFrame(
    Texture2D texture,
    int blockSize,
    byte[] headerBytes,
    byte[] payloadBytes,
    out string error)
```

UdonSharp에서 사용할 수 없는 API를 쓰면 `#if !COMPILER_UDONSHARP` 안에 두세요.

## Registration {#registration}

`TSMPSetup`에 나타나려면:

1. Codec component를 prefab에 넣습니다.
2. Stable `codecId`를 지정합니다.
3. 읽기 쉬운 `displayName`을 지정합니다.
4. `package.json`에 package metadata를 넣습니다.
5. Prefab을 참조하는 `TSMPCodecCatalog`를 추가하거나 생성합니다.
6. `TSMPSetup`에서 codecs를 refresh합니다.

Encoder가 codec class를 직접 참조하면 안 됩니다. 항상 `TSMPCodec` API를 통해 discover/call되어야 합니다.

## Validation checklist {#validation-checklist}

- Encoder payload capacity가 맞습니다.
- Header와 payload region이 겹치지 않습니다.
- Codec option bytes가 decoder state로 round-trip됩니다.
- Output unused region이 clear됩니다.
- Decoder가 corrupted header를 거부합니다.
- Unity Play mode와 UdonSharp runtime에서 codec이 동작합니다.

## 언제 custom codec을 작성할까 {#when-to-write-a-custom-codec}

필드별 바이트 수를 줄이려면 [압축기](compression.md#provider)를 구현하세요. 래스터 코덱은 결과 바이트만 처리합니다.

Default Luma4 path가 전송 요구사항을 만족하지 못할 때만 custom codec을 작성하세요. 문제가 setup, capacity, OBS filtering이라면 새 codec으로 해결되지 않습니다.
