# Custom network RPC

Calling `Ring()` only plays local audio. To send the event, call `SendTransRPC(nameof(Ring), target)`. Attach `BellSync.cs` to an active object and assign an AudioSource with a clip to `bell`.

## Minimal RPC component {#minimal-rpc-component}

:::choice platform required
::case unity
Call `Interact()` from a button or script.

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

A nonempty method name with `Local` returns `true` after requesting local execution. `Remote` and `All` return the encoder's queue result, not a delivery receipt. `All` calls the local method first, so a missing encoder can return `false` after the local effect. Retrying `All` can repeat that effect.

## `RPCTarget` {#rpctarget}

| Target | Sender behaviour | Receiver behaviour |
| --- | --- | --- |
| `Local` | Executes method immediately. | Nothing is queued. |
| `Remote` | Does not execute locally. | Queues method for decoded receivers. |
| `All` | Executes immediately. | Also queues method for decoded receivers. |

If sender and receiver are looped back through OBS or another capture path, `All` can run once immediately and again after the capture delay.

## Reliability and repeat frames {#reliability-and-repeat-frames}

`transRpcRepeatFrames` counts successful output frames carrying the event, including the first. Repeats share an event ID. The receiver suppresses recent repeats. If all copies are lost, no acknowledgement triggers another attempt. Increasing the count also delays queued events.

## Method restrictions {#method-restrictions}

:::choice platform required
::case unity
Expose a public parameterless method on the matching receiver.
::case vrchat
Use a public parameterless Udon event. Add a Collider if using Interact.
:::

The queued RPC precedes automatic variables. Reading another field in `Ring()` may return its previous value. When an event and its data must arrive together, put a sequence number and the data in [one packed field](custom-network-packed-data.md) and process each new sequence once.

## Debug checklist {#debug-checklist}

Test with `Remote` to exclude local audio. Check the queue result, the receiving object's Network ID and active state, and the clip assignment. A parsed RPC may have no matching target.
