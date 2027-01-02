# 필드별 압축

[인스펙터 실습](../guides/compression.md#try-it) · [압축기 구현](../developer/compression.md#provider)

영상 코덱이나 인코더를 바꾸거나 `ArrayStream`을 직접 만들지 않고 특정 필드만 압축할 수 있습니다. **수신기부터 업데이트하세요.** 타입 16을 모르는 구버전 디코더는 다른 필드와 RPC를 포함한 네트워크 프레임 전체를 거부할 수 있습니다.

## 설정 {#setup}

1. 일반 Unity 송수신 양쪽에 Core를 설치합니다. Core는 `com.kibalab.tsmp.compression.andc`를, 어댑터는 `com.kibalab.andc`를 함께 설치합니다. Core와 ANDC를 모두 참조하는 어셈블리는 어댑터뿐입니다. 사용자 컴포넌트는 Core만 참조하면 됩니다.
2. 송수신 양쪽에 같은 컴포넌트를 붙이고 Network ID를 맞춥니다. [TransSync](transsync.md)와 동일하게 송수신 대상을 설정하고 Setup을 적용합니다. **두 어트리뷰트가 모두 붙은 필드**만 선택 목록에 표시됩니다.
3. 동기화 옵션 옆 **Compression**에서 컴포넌트 기본값을 고릅니다. **Default**는 상속된 클래스의 선호 압축기를 따르며, 선호값이나 제공 패키지가 없으면 표준 TSMP를 씁니다. **None**은 컴포넌트 기본 압축을 끕니다. 기존 프로필을 고르거나 **New**에서 만들 수도 있습니다. 패키지를 설치해도 표시하지 않은 필드는 바뀌지 않습니다.
4. **Field Compression**을 펼칩니다. 필드에서 지정한 프로필이나 **None**이 컴포넌트 설정보다 우선합니다. **Inherit**는 컴포넌트를 따릅니다. 설정은 필드 순서가 아닌 키로 저장됩니다. 수신 측 프로필과 스키마도 맞추세요. 예제의 `cue`는 항상 표준 형식입니다.

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

[TSMPCompression("com.kibalab.andc")]
public sealed class StageLightSync : TSMPNetworkBehaviour
{
    [TransSync("positions"), Compressable(MaxError = 0.0005f, Capacity = 32)]
    public Vector3[] positions = new Vector3[32];

    [TransSync("flags"), Compressable(Lossless = true, Capacity = 128)]
    public bool[] flags = new bool[128];

    [TransSync("cue")] public int cue;

    public override void OnTSMPVariableReceived()
    {
        if (lastVariableHash == StableHash.VariableHash(typeof(StageLightSync), nameof(positions), "positions")
            && positions != null && positions.Length > 0)
            transform.localPosition = positions[0];
    }
}
```

예제는 수신 오브젝트를 첫 번째 좌표로 이동합니다. 다른 필드가 먼저 들어온다고 가정하지 않습니다. 일반 Unity에서는 선언한 타입으로 값을 복원한 뒤 해당 필드의 콜백을 호출합니다. Receive Interpolation이 None이면 수신 대상을 변경하지 않습니다. Humanoid Pose, Transform Array, BlendShapes는 같은 위치에서 기존 전용 프로필을 설정하며 이중 압축하지 않습니다.

## 제한과 원본 전환 {#limits}

`FieldCompressionSettings.Resolve(key, preference, out options)`는 필드 명시값, 컴포넌트 모드, 선호 압축기 순으로 결정합니다. `FieldCompressionMode.Default`인 필드도 프로필만 상속할 뿐 `maxBytes`와 `fallbackToStandard`는 별도로 지정할 수 있습니다. 두 필드가 모두 Inherit여도 동작이 달라질 수 있는 이유입니다.

- `[TransSync]`는 방향, 우선순위, 주기와 `LengthBy`(`byte[]` 앞부분의 유효 길이)를 담당합니다. 변경 검사는 직렬화된 바이트를 비교하므로 양자화 결과가 같다면 값이 조금 바뀌어도 전송하지 않을 수 있습니다. 전송 이벤트는 로컬 출력 성공만 의미합니다.
- 정확한 표기는 `[Compressable]`입니다. `Lossless = true` 또는 `MaxError = 0`이면 무손실입니다. `-1`은 프로필 기본값, 양수는 허용 오차의 상한입니다. ANDC는 회전은 각도(도), 실수는 성분별 절대 오차로 판단합니다. 정수, 불리언, 바이트, 문자열은 무손실입니다.
- `Capacity`는 원소 수입니다. 문자열은 UTF-8 바이트 수로 제한하며 문자열 배열은 개수와 길이 정보도 포함합니다. 0이면 ANDC는 프로필 기본값(원소 256개 또는 문자열 1024바이트)을 사용하되 [숫자 배열 모델](../developer/compression.md#numeric-models)이 있으면 모델에서 원소 수를 구합니다. 0이 아닌 값은 모델과 일치해야 합니다. 회전 모델은 `Quaternion[]`, 그 외에는 입력 바이트 수가 맞는 `float[]`, `Vector2[]`, `Vector3[]`를 사용합니다.
- `MaxBytes`와 인스펙터의 **Byte Limit**은 압축 헤더를 포함한 값의 크기를 제한합니다. 바깥쪽 변수 엔트리 헤더는 제외합니다. 0은 제한을 추가하지 않고, 양수 중 작은 쪽이 우선합니다.
- 기본적으로 **Fallback to Standard**가 켜져 있습니다. 압축에 실패하거나 더 작아지지 않으면 한도 내에서 원본을 보냅니다. 이 옵션을 끄면 압축기가 선택된 동안에는 크기가 늘어나더라도 압축본만 허용합니다. 보낼 수 있는 형식이 없으면 해당 필드만 보류합니다. 압축기 자체가 없을 때는 표준 모드입니다.

## 패킷 형식 {#wire}

```text
NetworkFrame  1.0: standard only    1.1: at least one compressed entry
VariableState entry (little-endian)
+0   u32    variableHash
+4   u8     valueType = 16
+5   u16    valueLength = 7 + N
+7   u8     originalType = 1..15
+8   u8     marker = 0x80
+9   u8     envelopeVersion = 1
+10  u32    formatId != 0
+14  N      provider packet, 1..65528 bytes
```

ANDC로 압축한 `Vector3[]`는 값이 `0D 80 01 41 4E 44 43`으로 시작하고 그 뒤에 ANDC 프레임 하나가 옵니다. 원본 전환 시에도 필드 해시는 같습니다. 56바이트 영상 헤더, 코덱 ID, RPC 형식은 바뀌지 않습니다. 기존 전용 패킷은 타입 8이며 `80 01`로 시작하는 6바이트 확장 헤더를 유지합니다. 잘못된 압축 값은 콜백 없이 건너뜁니다. 엔트리 길이가 메시지 범위를 넘으면 프레임 구조 자체가 잘못된 것입니다.

## 셰이더 수신 {#shader}

UdonSharp의 CPU 경로는 표준 형식만 처리합니다. 압축된 값으로 Udon 변수를 직접 갱신할 수는 없습니다. 일반 Unity에서 VRChat 셰이더로 보낼 때는 디코더의 Shader Channel을 켜고 채널, Network ID, 필드 해시를 맞춥니다. `TSMP.cginc`의 `TSMPTryGetCompressedField(channel, id, hash, type, format, body)`는 외부 형식을 확인하고 **7바이트 헤더를 제외한** 본문을 반환합니다. 본문 검증은 압축기가 담당합니다.

ANDC에서는 Unity의 `ANDCFieldCompression` 프로필로 레이아웃을 만들고 월드 빌드 전에 텍스처를 에셋으로 저장하세요. 필드와 설정 조합마다 해당 스키마가 필요합니다. 키, 타입, 정밀도, 용량이 바뀌면 다시 생성합니다.

```csharp
var policy = new CompressableAttribute { MaxError = 0.0005f, Capacity = 32 };
var field = new CompressionFieldDescriptor("positions", NetworkValueType.Vector3Array, policy);
Texture2D layout = profile.CreateShaderLayout(field);
material.SetTexture("_ANDCSchema", layout);
```

```hlsl
#include "Packages/com.kibalab.tsmp.compression.andc/Shaders/TSMPANDC.cginc"

bool TryPosition(uint channel, uint id, uint hash, uint index, out float3 p)
{
    p = 0;
    ANDCFieldView f;
    if (TSMPTryGetANDCField(channel, id, hash, TSMP_TYPE_VECTOR3_ARRAY, f))
    {
        float4 v;
        if (!ANDCTryRead(f, index, v)) return false;
        p = v.xyz;
        return true;
    }
    TSMPArrayView raw;
    if (!TSMPTryGetVector3Array(channel, id, hash, raw)) return false;
    return TSMPTryReadVector3At(raw, index, p);
}
```

반환값을 확인하고 실패 시 직전 출력을 유지하세요. 정점마다 검사하지 말고 작은 텍스처 처리 단계에서 필드가 갱신될 때 한 번 검증하는 편이 좋습니다. ANDC 함수가 타입, 스키마 식별값, CRC를 검사합니다. 두 번째 경로는 원본으로 전환됐을 때 사용합니다.

## 새 압축기 추가 {#providers}

Core를 참조하는 별도 어셈블리에서 `TSMPFieldCompression`을 상속하고 `[TSMPCompressionProvider("your.id", "Name")]`, `[UnityEngine.Scripting.Preserve]`를 붙입니다. 0이 아닌 고유한 `FormatId`를 지정하고 `Supports`로 지원 타입을 제한합니다. 바인딩마다 `FieldCompressionContext`를 만들고 `MaxPacketSize`, `IsLossless`, `MaxError`에는 실제 보장 범위를 반환합니다. 지정된 오프셋, 용량, 원소 수를 준수하고 잘린 입력을 거부한 뒤 원래 타입을 반환합니다. 임시 버퍼는 컨텍스트에서 재사용하고 `Dispose`로 해제합니다. 코드에서 프로필을 바꿨다면 `Invalidate()`를 호출하세요.

Core의 `Validation~/TransSync/Runtime/RepeatByteCompression.cs`는 ANDC 없이 동작하는 전체 구현 예제입니다. 동일한 바이트가 1~255회 반복되면 개수와 값으로 바꿔 보냅니다.
