---
help:
  tsmp.encoder: how-to-use-it
---

# TSMPEncoder

Use `TSMPEncoder` on the sender side. It writes TSMP data into an output render texture.

Most users configure it through `TSMPSetup` instead of editing every field directly.

Automatic fields honor [TransSync send scheduling](../scripting-api/transsync.md#priority-sendonchange-and-minsendinterval). Unchanged values normally refresh once per second. A stationary scene can therefore stop incrementing the frame index between refreshes; this is expected. To repeat one component's state more frequently without changing every component's refresh interval, select [Send Mode: Always](./network-behaviour.md#send-mode) on that component. Minimum intervals and capacity still apply.

## What you need {#what-you-need}

- An output `RenderTexture`.
- The Luma4 handler selected through `TSMPSetup`.
- At least one enabled TSMP network component, or a queued RPC call.
- Enough payload capacity for the selected data.

## How to use it {#how-to-use-it}

1. Assign the output texture through `TSMPSetup`.
2. Choose Luma4 through the Codec tab.
3. Set the target frame rate.
4. Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.
5. Watch the output texture while synchronized objects move.

The output texture should visibly change when payload data changes. If it stays flat or only shows a static pattern, check setup references and payload diagnostics.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPEncoder
target: inspector.encoder
:::

## What the output should look like {#what-the-output-should-look-like}

A healthy TSMP output usually has:

- A structured header area.
- A changing payload area when synchronized values change.
- Empty black or unused space when the texture has more capacity than the current payload needs.

Old blocks should not remain after changing settings or payload size. If they do, make sure output clearing is enabled and the output render texture is the one being displayed.

## Payload and capacity {#payload-and-capacity}

The encoder has no global compressor switch. Set [Compression](../guides/compression.md) on a sending component or field. Reducing the serialized value leaves more room in the current frame; it does not increase the displayed codec capacity.

The encoder builds one payload per frame. Payload contains:

- Variable state messages from `[TransSync]` fields.
- RPC messages queued by `SendTransRPC`.

When automatic variables exceed capacity, higher-priority fields are included first and the rest are deferred to later attempts. **Deferred Variables** and a rate-limited warning show this condition. A field larger than a whole payload cannot be delivered until you reduce its size or increase output capacity. Invalid values and oversized RPC/manual messages can still fail an attempt.

High-bandwidth sources include:

- Full VRChat avatar pose sync.
- Humanoid pose with many bones.
- Large blend shape selections.
- Many active players.
- Many independent transform objects.

## RPC use {#rpc-use}

From a `TSMPNetworkBehaviour`, call:

```csharp
SendTransRPC(nameof(MyMethod), RPCTarget.All);
```

The encoder includes queued RPCs in the payload for several frames so short events are less likely to be missed by the texture transport.

Targets:

| Target | Sender | Receiver |
| --- | --- | --- |
| `Local` | Runs immediately. | Not sent. |
| `Remote` | Does not run locally. | Runs after decode. |
| `All` | Runs immediately. | Runs again after decode. |

## Runtime diagnostics {#runtime-diagnostics}

Important fields and warnings:

| Diagnostic | Meaning |
| --- | --- |
| Frame index | Increases when frames are being encoded. |
| Payload bytes | Number of payload bytes written this frame. |
| Message count | Number of network messages in the payload. |
| `Payload buffer is full` | Current frame cannot fit all synchronized data. |
| `Failed to write TSMP value` | A field could not be encoded. |
| Missing codec or output texture | The encoder cannot produce a valid frame. |

On native Unity senders, open [Diagnostics → Field Statistics](../scripting-api/encoder.md#diagnostics). If **Rejected** increases, check the input, profile and field limit. If **Frame Deferrals** increases, check the remaining space and try **Network → Fit Remaining Payload**. Neither counter measures dropped video frames.

## Common fixes {#common-fixes}

| Symptom | Try this |
| --- | --- |
| Frame index does not increase | Enable auto encode or call Encode Now from the Debug tab. |
| Payload is always zero | In Udon, `clearAfterEncode` clears the pending message buffer and counters after output, not the texture. A zero TX counter alone does not mean the frame was empty. |
| Payload buffer is full | Reduce synced data or increase output capacity. |
| RPC is missed | Check frame loss and keep RPC repeat frames enabled. |
| Output looks unchanged after codec change | Check the selected codec and trigger a new frame. |
