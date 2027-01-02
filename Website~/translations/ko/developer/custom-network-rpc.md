# 사용자정의 network RPC

`Ring()`만 호출하면 로컬에서만 소리가 납니다. 이벤트를 보내려면 `SendTransRPC(nameof(Ring), target)`을 호출하세요. 활성 오브젝트에 `BellSync.cs`를 붙이고 클립이 있는 AudioSource를 `bell`에 연결합니다.

## Minimal RPC component {#minimal-rpc-component}

:::choice platform required
::case unity
버튼이나 스크립트에서 `Interact()`를 호출합니다.

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

public class BellSync : TSMPNetworkBehaviour
{
    public AudioSource bell;

    public void Interact()
    {
        SendTransRPC(nameof(Ring), RPCTarget.All);
    }

    public void Ring()
    {
        if (bell != null)
        {
            bell.Play();
        }
    }
}
```
::case vrchat
```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

public class BellSync : TSMPNetworkBehaviour
{
    public AudioSource bell;

    public override void Interact()
    {
        SendTransRPC(nameof(Ring), RPCTarget.All);
    }

    public void Ring()
    {
        if (bell != null)
        {
            bell.Play();
        }
    }
}
```
:::

## `SendTransRPC()` {#sendtransrpc}

```csharp
public virtual bool SendTransRPC(string methodName, RPCTarget target)
```

메서드명이 비어 있지 않으면 `Local`은 로컬 실행을 요청하고 `true`를 반환합니다. `Remote`와 `All`은 수신 확인이 아니라 인코더 큐에 넣은 결과를 반환합니다. `All`은 로컬에서 먼저 실행하므로 인코더가 없으면 효과가 나타난 뒤에도 `false`를 반환합니다. `All`을 다시 호출하면 로컬 효과도 반복됩니다.

## `RPCTarget` {#rpctarget}

| Target | Sender behaviour | Receiver behaviour |
| --- | --- | --- |
| `Local` | Method를 즉시 실행합니다. | Queue하지 않습니다. |
| `Remote` | Local에서는 실행하지 않습니다. | Decoded receivers에 queue합니다. |
| `All` | 즉시 실행합니다. | Decoded receivers에도 queue합니다. |

Sender와 receiver를 OBS 같은 capture path로 loopback하면 `All`은 즉시 한 번, capture delay 뒤에 한 번 더 실행될 수 있습니다.

## Reliability and repeat frames {#reliability-and-repeat-frames}

`transRpcRepeatFrames`는 첫 전송을 포함해 해당 이벤트를 담아 출력에 성공한 프레임 수입니다. 같은 이벤트 ID로 재전송하며 수신기는 최근 중복을 무시합니다. 전부 유실돼도 별도 확인이나 추가 재시도는 없습니다. 횟수를 높이면 뒤의 이벤트도 더 오래 기다립니다.

## Method restrictions {#method-restrictions}

:::choice platform required
::case unity
일치하는 수신 컴포넌트에 인자 없는 public 메서드를 선언합니다.
::case vrchat
인자 없는 public Udon 이벤트를 사용합니다. Interact를 사용할 때는 Collider를 추가합니다.
:::

대기 중인 RPC가 자동 변수보다 먼저 기록됩니다. `Ring()`에서 다른 필드를 읽으면 이전 값일 수 있습니다. 이벤트와 인자가 함께 도착해야 한다면 일련번호와 데이터를 [하나의 필드](custom-network-packed-data.md)에 넣고 새 번호마다 한 번만 처리합니다.

## Debug checklist {#debug-checklist}

로컬 소리를 배제하려면 `Remote`로 시험합니다. 큐 등록 결과, 수신 오브젝트의 Network ID와 활성 상태, 클립 연결을 확인합니다. RPC를 읽어도 대상이 없을 수 있습니다.
