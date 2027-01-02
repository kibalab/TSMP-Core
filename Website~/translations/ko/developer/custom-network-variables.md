# 사용자정의 network variables

`TSMPNetworkBehaviour`가 매 frame 또는 값 변경 시 data를 보내야 한다면 `[TransSync]`를 사용합니다. Encoder가 field를 읽어 variable message를 만들고, decoder가 matching receiver field에 적용합니다.

## Minimal component {#minimal-component}

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

public class DoorStateSync : TSMPNetworkBehaviour
{
    [TransSync("door.open")]
    public bool isOpen;

    public override void TSMPBeforeEncode()
    {
        isOpen = Mathf.Abs(Mathf.DeltaAngle(0f, transform.localEulerAngles.y)) > 45f;
    }

    public override void OnTSMPVariableReceived()
    {
        transform.localRotation = Quaternion.Euler(0f, isOpen ? 90f : 0f, 0f);
    }
}
```

## `[TransSync]` keys {#transsync-keys}

`[TransSync("positions")]` 옆에 `[Compressable(Capacity = 32)]`를 붙이면 `Vector3[]`를 직접 패킹하지 않아도 됩니다. 키를 바꾸면 [필드 재정의](compression.md#example)를 찾는 기준도 바뀝니다.

```csharp
[TransSync("health.current")]
public int health;
```

Key는 stable `variableHash`로 변환됩니다. Field name이 나중에 바뀔 수 있다면 field name에 의존하지 말고 explicit key를 사용하세요.

## Supported value types {#supported-value-types}

| Type group | Examples |
| --- | --- |
| Boolean and numeric | `bool`, `int`, `float` |
| Unity structs | `Vector2`, `Vector3`, `Quaternion` |
| Text | `string` |
| Packed data | `byte[]` |
| Arrays | Supported primitive and struct arrays |

고빈도 값은 많은 작은 field message보다 `byte[]`로 직접 layout을 제어하는 편이 좋습니다.

## Direction {#direction}

```csharp
[TransSync("state", Direction = NetworkSyncDirection.SendReceive)]
public int state;
```

| Direction | 의미 |
| --- | --- |
| `SendReceive` | Sender가 쓰고 receiver가 적용합니다. |
| `SendOnly` | Sender가 쓰지만 receiver target으로 사용하지 않습니다. |
| `ReceiveOnly` | Receiver가 적용하지만 sender field로 쓰지 않습니다. |

## Conditional enable {#conditional-enable}

```csharp
public bool sendVelocity = true;

[TransSync("velocity", EnabledBy = nameof(sendVelocity))]
public Vector3 velocity;
```

Setup이 바인딩을 생성할 때 `sendVelocity`를 평가합니다. 재생 중 값을 바꿔도 바인딩이 추가되거나 제거되지 않습니다. 런타임 조건은 [패킹한 필드](custom-network-packed-data.md)에 포함하세요.

## Receive interpolation {#receive-interpolation}

각 `TSMPNetworkBehaviour`는 `receiveInterpolation`을 가집니다.

| Mode | Behaviour |
| --- | --- |
| `None` | Received values를 무시합니다. |
| `Discrete` | Frame decode 시점에 값을 적용합니다. |
| `Continuous` | Component가 continuous application을 구현한 경우 목표값으로 smooth합니다. |

Custom component는 `GetReceiveInterpolationStep()`으로 자체 smoothing을 구동할 수 있습니다.

## Setup requirement {#setup-requirement}

Setup이 재생과 빌드 전에 바인딩을 갱신합니다. `TSMPSetup → Debug`에서 ID를 확인하세요.
