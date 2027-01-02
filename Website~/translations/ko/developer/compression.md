# 동기화 필드와 압축기 구현

필드 하나의 압축 방식을 씬 제작자가 고를 수 있게 하려면 `[Compressable]`을 붙이세요. 기존 형식으로 데이터를 효율적으로 표현할 수 없을 때만 압축기를 구현합니다. 바이트와 픽셀의 대응 관계를 바꾸려는 경우에는 [사용자 정의 코덱](custom-codec.md)을 만드세요.

## 필드 열기 {#example}

[조작 예제](../guides/compression.md#try-it)에서 사용하는 컴포넌트입니다. Core만 있으면 컴파일됩니다. 클래스의 문자열은 선호하는 압축기의 ID이지 어셈블리 참조가 아닙니다.

```csharp
using K13A.TSMP.Udon;
using UnityEngine;

namespace K13A.TSMP.Examples
{
    [TSMPCompression("com.kibalab.andc")]
    public sealed class StageLightSync : TSMPNetworkBehaviour
    {
        [TransSync("positions"), Compressable(MaxError = 0.0005f, Capacity = 32)]
        public Vector3[] positions = new Vector3[32];

        [TransSync("flags"), Compressable(Lossless = true, Capacity = 128)]
        public bool[] flags = new bool[128];

        [TransSync("cue")] public int cue;
    }
}
```

`TSMPBeforeEncode()` 등에서 인코딩 전에 배열을 채우세요. 양쪽의 네임스페이스, 타입, 키와 Network ID를 맞춥니다. 일반 Unity에서는 `OnTSMPVariableReceived()` 전에 선언 타입으로 복원됩니다. 세 값이 한꺼번에 도착한다고 가정하지 말고 콜백에서 `lastVariableHash`를 확인하세요.

- `[TransSync]`: 키, 방향, 우선순위와 전송 주기입니다. `cue`는 일반 전송입니다.
- `[Compressable]`: 대상 지정과 한계값입니다. ANDC에서 위치는 축당 오차 0.0005까지 허용하며 플래그는 정확히 복원해야 합니다.
- `[TSMPCompression]`: 클래스의 기본 선호값입니다. 필드 명시값, 컴포넌트 설정, 클래스 기본값 순으로 우선합니다. Default에 맞는 패키지가 없으면 일반 전송입니다. 재정의는 `TransSync.Key`로 찾으므로 키 변경 시 설정도 옮기세요.

## 숫자 배열 한 개에 모델 적용하기 {#numeric-models}

일반 Unity 송신기에서 위 컴포넌트에 다음 필드를 추가합니다. 양쪽의 **Field Compression**에서 `dimmers`에 별도의 **ANDC Fields** 프로필을 지정하세요. 위치 필드에는 이 128채널 예측기를 지정하지 않습니다.

```csharp
[TransSync("dimmers"), Compressable(Capacity = 128, MaxError = 0.002f)]
public float[] dimmers = new float[128];
```

1. **Range**는 0~1, **Max Error**는 0.002로 설정합니다. 먼저 모델 없이 패킹 크기를 측정하세요. 그다음 양쪽의 **Model**에 동일한 128채널용 학습 완료 ANDV 에셋을 지정하고 채널 순서를 맞춥니다. 필드와 프로필 중 더 엄격한 오차 한도를 적용합니다.
2. 길이가 바뀌면 **Standard**를 사용하세요. 배열이 가득 찼을 때만 예측합니다. 길이가 고정이라면 양쪽에서 **Layout → Bounded Compact**를 선택합니다. 모델과 전체 원소가 모두 필요합니다. 배열이 짧으면 이 패킷을 만들 수 없고 TSMP 표준 형식으로 대체하려면 원본을 담을 공간이 필요합니다. 모델이나 레이아웃을 바꾸면 [셰이더 레이아웃](../scripting-api/field-compression.md#shader)도 다시 생성하세요.
3. 숫자 모델 임포터의 **Quantize Corrections**를 켜기 전에 수신 CPU 코드와 셰이더를 ANDC 0.3.0으로 갱신하고 다시 빌드하세요. [Compact/2 제어값 28](https://kibalab.github.io/ANDC/ko/packets/#numeric-corrections) (선택 사항, 기본값 꺼짐).

여러 수치 예측기를 사용하려면 `Bounded Compact`를 선택하고 양쪽에 호환되는 기본 모델과 모든 대안 모델을 같은 순서로 지정합니다. 목록 변경 후 셰이더 레이아웃을 다시 생성합니다. 가변 길이에는 `Standard`를 사용합니다.

[128채널 시험](https://github.com/kibalab/TSMPCompression-ANDC/blob/v0.2.0/Validation~/Results.md#numeric-field-measurements)에서 패킹 본문 141 B와 접두부 7 B를 합쳐 필드 예산 **148 B**가 필요했습니다. 이 필드 하나만 담은 NetworkFrame에는 추가로 25 B가 들어 최대 173 B였습니다. 8비트 보정을 켜면 평균은 61.64 B에서 59.47 B로 줄었지만 최대 크기는 같았습니다. 필드 상한 148 B에는 비압축 원본 512 B를 담을 수 없습니다.

## 송수신 경로 {#pipeline}

```text
[TransSync] + [Compressable]
  -> key + policy -> profile -> per-binding context
  -> standard type OR type 16 [original type | 80 01 | format LE32 | body]
  -> NetworkFrame -> raster codec -> texture -> raster decoder
  -> standard value OR checked decompression -> typed field -> callback
```

대체 전송이 켜져 있으면 Core는 헤더까지 포함해 원본 크기와 비교합니다. 아래 압축기에 같은 바이트 32개를 넣으면 헤더 7바이트와 본문 2바이트로 줄어듭니다. 9개라면 크기가 같아 원본을 씁니다. 32개를 보낼 때 Byte Limit이 8이면 둘 다 들어가지 않아 잘라 보내지 않고 필드를 보류합니다.

이미 패킹된 `poseBytes`, `blendShapeBytes`, `transformBytes`를 다시 감싸지 마세요. 타입은 RawBytes(8)를 유지하고 전용 프로필이 본문을 6바이트 `80 01 | format LE32`로 시작하는 데이터로 교체합니다. 리그는 `TSMPPoseCompression`, 함께 움직이는 여러 열은 `TSMPArrayCompression`을 씁니다. 열을 직접 묶을 때만 `ArrayStream`이 필요합니다. RPC 인자는 타입 16을 쓰지 않습니다.

## 독립 압축기 만들기 {#provider}

`K13A.TSMP.Core`를 참조하는 별도 어셈블리의 `RepeatByteCompression.cs`에 넣습니다. 이 압축기에는 ANDC 어셈블리 참조가 필요 없습니다. 기본 본문은 반복 횟수와 바이트 하나이며 값이 섞이면 압축하지 않습니다. 제공자 ID는 에디터에서 클래스를 찾고 0이 아닌 FormatId는 이진 형식을 식별합니다. 배포할 때는 고유한 두 ID를 지정하세요.

**50바이트 입력만 따로 다루는 이유**: 이 예제는 [예산 재시도 테스트](https://github.com/kibalab/TSMP-Core/blob/v1.3.0/Validation~/TransSync/Editor/TransSyncSchedulingValidation.cs)에도 사용합니다. 같은 바이트가 50개일 때 공간이 3바이트 이상이면 검증을 위해 값을 한 번 더 씁니다. 가용 공간이 2바이트로 줄어도 같은 입력을 복원할 수 있습니다. 추가 바이트는 테스트용이지 TSMP 규격이 아닙니다. 실제 압축기에서는 가능한 한 짧은 표현을 반환하세요.

```csharp
#if !UDONSHARP && !COMPILER_UDONSHARP
using K13A.TSMP;
using UnityEngine.Scripting;

[Preserve, TSMPCompressionProvider("test.repeated-byte", "Repeated byte")]
public sealed class RepeatByteCompression : TSMPFieldCompression
{
    public override uint FormatId => 0x31504252;
    public override bool Supports(NetworkValueType type) => type == NetworkValueType.RawBytes;

    public override bool TryCreateContext(CompressionFieldDescriptor field,
        out FieldCompressionContext context, out string error)
    {
        error = null;
        context = new RepeatContext();
        return true;
    }

    private sealed class RepeatContext : FieldCompressionContext
    {
        private byte[] _bytes;
        public override int MaxPacketSize => 3;
        public override bool IsLossless => true;

        public override bool TryCompress(object value, int count, byte[] destination, int offset,
            int capacity, out int written)
        {
            written = 0;
            if (!(value is byte[] bytes) || count < 1 || count > byte.MaxValue || capacity < 2) return false;
            for (int i = 1; i < count; i++)
                if (bytes[i] != bytes[0]) return false;
            destination[offset] = (byte)count;
            destination[offset + 1] = bytes[0];
            written = count == 50 && capacity >= 3 ? 3 : 2;
            if (written == 3) destination[offset + 2] = bytes[0];
            return true;
        }

        public override bool TryDecompress(byte[] source, int offset, int length, out object value)
        {
            value = null;
            if (length != 2 && (length != 3 || source[offset + 2] != source[offset + 1])) return false;
            if (source[offset] == 0) return false;
            int count = source[offset];
            if (_bytes == null || _bytes.Length != count) _bytes = new byte[count];
            for (int i = 0; i < count; i++) _bytes[i] = source[offset + 1];
            value = _bytes;
            return true;
        }
    }
}
#endif
```

네트워크 컴포넌트에 다음 필드를 추가합니다. 일반 Unity 양쪽에서 **New → Repeated byte**를 선택하세요. 초기값인 0 배열을 보내고 원소 하나를 바꾸세요. 대체 전송이 켜져 있다면 처음은 타입 16, 다음은 타입 8입니다.

```csharp
[TransSync("lights.mask"), Compressable(Lossless = true, Capacity = 32)]
public byte[] mask = new byte[32];
```

## 구현 계약과 실패 테스트 {#contract}

1. 가변 버퍼는 공유 프로필이 아닌 컨텍스트에 둡니다. `MaxPacketSize`에는 최대 본문 크기를 반환합니다. 손실 압축이라면 `MaxError`는 요청 한계 이하의 유한한 음이 아닌 값이어야 합니다. `Dispose()`에서 정리하고 코드로 프로필을 바꿨다면 `Invalidate()`를 호출합니다.
2. 전달된 버퍼 구간만 사용하세요. `LengthBy`가 있으면 `count`는 배열 전체 길이가 아니라 유효한 앞부분 길이입니다. 출력 공간이 부족하거나 본문이 잘못되면 false를 반환합니다. 원래 선언 타입으로 복원하고 FormatId 불일치, 길이 0, 잘린 본문, 수신 용량 초과에서 해당 콜백이 실행되지 않는지 확인하세요.
3. 원본 대체 허용과 금지, 압축기가 없는 수신기까지 테스트합니다. 수신기를 먼저 업데이트하세요. GPU에는 [포맷에 맞는 셰이더 리더](../scripting-api/field-compression.md#shader)가 필요합니다. C# 클래스를 등록해도 셰이더나 우동이 새 형식을 자동으로 읽지는 못합니다.

[필드 제한과 전송 형식](../scripting-api/field-compression.md) · [사용자 정의 패킹](custom-network-packed-data.md)
