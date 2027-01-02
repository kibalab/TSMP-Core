# Custom network behaviour

Create a custom network component when built-in sync components do not cover the data you need.

Custom components should inherit from `K13A.TSMP.Udon.TSMPNetworkBehaviour`. This gives the component a network ID, receive interpolation setting, TSMP RPC helpers, and encode/receive lifecycle hooks.

## Basic shape {#basic-shape}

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

The `[TransSync]` key should be stable. Changing it changes the variable hash, so existing sender/receiver bindings no longer match.

## Encoding lifecycle {#encoding-lifecycle}

The encoder calls `TSMPBeforeEncode()` **before** reading fields. Populate existing buffers here. The field can still be skipped by scheduling or capacity limits; use [SentEvent](../scripting-api/transsync.md#sentevent) to observe a successful local write.

## Receiving lifecycle {#receiving-lifecycle}

For each applied field, the decoder writes the value and `lastVariableHash`, then calls `OnTSMPVariableReceived()`. The base implementation calls `OnTSMPVariableChanged(lastVariableHash)` unless reception is set to `None`. Do not assume the rest of the fields have arrived.

## Packed byte arrays {#packed-byte-arrays}

For high-frequency data, pack your state into a `byte[]`.

Good candidates:

- Transforms.
- Bone rotations.
- Blend shape weights.
- Multiple small numeric fields.
- Per-player pose records.

Packed arrays keep payload size predictable and reduce Udon bridge calls. A single `byte[]` field is usually cheaper than many scalar fields.

## RPC events {#rpc-events}

Add these members inside the component and assign `target` to an object outside its own hierarchy. Deactivating the receiver blocks the return RPC.

:::choice platform required
::case unity
Call `Interact()` from a button or script.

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

`RPCTarget.All` runs the method locally immediately and queues it for receivers through the TSMP stream. In a loopback test, this means the event happens once now and once again after the transport delay.

Use RPC for events, not continuous state. Continuous state belongs in `[TransSync]` fields.

## Setup requirements {#setup-requirements}

After adding a custom behaviour:

1. Add it to a scene or prefab.
2. Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.
3. Confirm it receives a network ID.
4. Confirm its `[TransSync]` fields appear in generated bindings.
5. Test with `TSMPDebugCanvas` visible.

If your component sends no data, check active state, `[TransSync]` direction, and whether `TSMPBeforeEncode()` is producing a non-empty field.

## Runtime compatibility {#runtime-compatibility}

:::choice platform required
::case unity
In Play mode, check the generated bindings and the receive callback after changing field types.
::case vrchat
- Avoid generic methods on UdonSharp behaviours.
- Avoid LINQ and reflection in runtime paths.
- Use explicit `for` loops.
- Prefer `byte[]` for packed data.
- Keep public synced fields simple.
- Test UdonSharp compile after changing field types.
:::
