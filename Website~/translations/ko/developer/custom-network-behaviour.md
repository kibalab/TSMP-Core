# Custom network behaviour

기본 sync component가 필요한 데이터를 다루지 못할 때 custom network component를 만듭니다.

Custom component는 `K13A.TSMP.Udon.TSMPNetworkBehaviour`를 상속해야 합니다. 이렇게 하면 network ID, receive interpolation 설정, TSMP RPC helper, encode/receive lifecycle hook을 사용할 수 있습니다.

## 기본 형태 {#basic-shape}

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

public class ExampleCounterSync : TSMPNetworkBehaviour
{
    public int localCounter;

    [TransSync("counter.value")]
    public int syncedCounter;

    public override void TSMPBeforeEncode()
    {
        syncedCounter = localCounter;
    }

    public override void OnTSMPVariableReceived()
    {
        base.OnTSMPVariableReceived();

        if (receiveInterpolation == ReceiveInterpolationMode.None)
            return;

        localCounter = syncedCounter;
    }
}
```

`[TransSync]` key는 안정적으로 유지해야 합니다. Key를 바꾸면 variable hash가 바뀌어 기존 sender/receiver binding이 맞지 않습니다.

## Encoding lifecycle {#encoding-lifecycle}

인코더는 필드를 읽기 **전에** `TSMPBeforeEncode()`를 호출합니다. 여기서 기존 버퍼를 채웁니다. 전송 주기나 용량 때문에 필드가 빠질 수 있으므로 실제 로컬 출력 성공은 [SentEvent](../scripting-api/transsync.md#sentevent)로 확인합니다.

## Receiving lifecycle {#receiving-lifecycle}

필드가 적용될 때마다 디코더가 값과 `lastVariableHash`를 먼저 기록하고 `OnTSMPVariableReceived()`를 호출합니다. 기본 구현은 수신이 `None`이 아니면 `OnTSMPVariableChanged(lastVariableHash)`를 호출합니다. 다른 필드까지 모두 도착했다고 가정하지 마세요.

## Packed byte arrays {#packed-byte-arrays}

고빈도 데이터는 `byte[]`로 pack하는 것이 좋습니다.

적합한 대상:

- Transforms.
- Bone rotations.
- Blend shape weights.
- 여러 작은 numeric fields.
- Per-player pose records.

Packed array는 payload size를 예측 가능하게 만들고 Udon bridge call을 줄입니다. 많은 scalar field보다 하나의 `byte[]` field가 보통 더 저렴합니다.

## RPC events {#rpc-events}

아래 멤버를 컴포넌트 안에 추가하고 `target`에는 별도 계층의 오브젝트를 지정합니다. 수신기를 비활성화하면 돌아오는 RPC를 받지 못합니다.

:::choice platform required
::case unity
버튼이나 스크립트에서 `Interact()`를 호출합니다.

```csharp
public GameObject target;

public void Interact()
{
    SendTransRPC(nameof(ToggleObject), RPCTarget.All);
}

public void ToggleObject()
{
    if (target != null)
        target.SetActive(!target.activeSelf);
}
```
::case vrchat
```csharp
public GameObject target;

public override void Interact()
{
    SendTransRPC(nameof(ToggleObject), RPCTarget.All);
}

public void ToggleObject()
{
    if (target != null)
        target.SetActive(!target.activeSelf);
}
```
:::

`RPCTarget.All`은 method를 local에서 즉시 실행하고 receiver를 위해 TSMP stream에 queue합니다. Loopback test에서는 event가 지금 한 번, transport delay 뒤 한 번 더 일어납니다.

RPC는 event에 사용하고 continuous state에는 사용하지 마세요. Continuous state는 `[TransSync]` field에 넣어야 합니다.

## Setup requirements {#setup-requirements}

Custom behaviour를 추가한 뒤:

1. Scene 또는 prefab에 추가합니다.
2. Setup이 재생과 빌드 전에 바인딩을 갱신합니다. `TSMPSetup → Debug`에서 ID를 확인하세요.
3. Network ID가 할당되었는지 확인합니다.
4. `[TransSync]` field가 generated bindings에 나타나는지 확인합니다.
5. `TSMPDebugCanvas`를 켠 상태로 테스트합니다.

Component가 아무 데이터도 보내지 않으면 active state, `[TransSync]` direction, `TSMPBeforeEncode()`가 non-empty field를 만드는지 확인하세요.

## 런타임 호환성 {#runtime-compatibility}

:::choice platform required
::case unity
필드 형식을 바꾼 후 Play 모드에서 생성된 바인딩과 수신 콜백을 확인합니다.
::case vrchat
- UdonSharp behaviour의 generic method를 피합니다.
- Runtime path에서 LINQ와 reflection을 피합니다.
- 명시적인 `for` loop를 사용합니다.
- Packed data에는 `byte[]`를 선호합니다.
- Public synced field는 단순하게 유지합니다.
- Field type 변경 후 UdonSharp compile을 테스트합니다.
:::
