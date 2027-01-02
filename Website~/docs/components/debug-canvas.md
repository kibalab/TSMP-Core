---
help:
  tsmp.debug: what-to-assign
  tsmp.transsync: reading-common-states
---

# TSMPDebugCanvas

:::choice platform required
::case unity
`TSMPDebugCanvas` displays TSMP status in Play mode.
::case vrchat
Use `TSMPDebugCanvas` to see TSMP status inside Play mode or an uploaded VRChat world.

This is important because Inspector fields are not visible in-game. When a stream fails in VRChat, the debug canvas is usually the fastest way to identify which stage failed.
:::

## What to assign {#what-to-assign}

Add `TSMPDebugCanvas` separately; the controller prefab does not include one.

- `Encoder`: the sender `TSMPEncoder`, if this canvas should show TX data.
- `Decoder`: the receiver `TSMPDecoder`, if this canvas should show RX data.
- `Target Text`: a Unity UI `Text` component.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPDebugCanvas
target: inspector.debug
:::

## TX fields {#tx-fields}

| Field | Meaning |
| --- | --- |
| `TX` bitrate | Estimated outgoing TSMP data rate. |
| `frame` | Current encoder frame index. It should increase while encoding. |
| `payload` | Used payload bytes over usable payload bytes. |
| `msg` | Total payload messages written this frame. |
| `var` | Variable state messages. |
| `rpc` | RPC messages. |
| `codec` | Selected codec ID. |
| `size` | Output frame size. |

## RX fields {#rx-fields}

| Field | Meaning |
| --- | --- |
| `RX` bitrate | Estimated received TSMP data rate. |
| `loss` | Estimated skipped frame percentage. |
| `valid` | Frame status; true can include a skip or a safety check. |
| `header` | Whether the header was valid. |
| `payload` | Payload bytes requested by the header. |
| `available` | Payload bytes available from the decoded texture. |
| `msg` | Declared message count. |
| `var` | Variable values applied. |
| `rpc` | RPC records parsed, not confirmed calls. |
| `dupFrame` | Duplicate frames skipped by the decoder. |
| `dupRpc` | Duplicate RPC calls skipped by the decoder. |

## Reading common states {#reading-common-states}

In Udon, `clearAfterEncode` clears the pending message buffer and counters after output, not the texture. A zero TX counter alone does not mean the frame was empty.

`header=yes` with `valid=no` can mean the payload type or layout is unsupported. `msg` is a declared count, not a count of successful events. On a skipped frame you may still see counters from an earlier frame.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPTransSyncDebugCanvas
target: inspector.transsync
:::

## How to use it while debugging {#how-to-use-it-while-debugging}

Compare the TX and RX indices while changing one input. For a stalled index or an accepted frame with no visible change, follow [the diagnostic steps](../troubleshooting/index.md#quick-diagnosis-order).
