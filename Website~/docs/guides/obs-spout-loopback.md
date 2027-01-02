---
help:
  tsmp.spout: sender-path
---

# OBS and Spout loopback

Use two distinct textures: **A** is the local encoder output, **B** is the image returned by OBS. First pass the [local loopback](../getting-started/quickstart.md) on A.

## Sender path {#sender-path}

1. In the Windows Unity sender, install KlakSpout (`jp.keijiro.klak.spout`). On `TSMPSpoutOutput`, assign the encoder and enable `Prefer Encoder Output` to share A directly.
2. Install the Spout2 plugin for OBS. Add a Spout source and select the Unity sender.
3. Match the canvas and output resolution to A. The preview must include the entire header without cropping, rescaling or color filters.

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPSpoutOutput
target: inspector.spout
:::

## Receiver path {#receiver-path}

For a local test, enable a separately named Spout output in OBS and route a Unity Spout receiver to a new RenderTexture B. Select the **OBS** sender, not Unity’s. For a streamed return, B is the video player’s output texture.

Assign B under `TSMPSetup → Setup → Decoder Source Override`. Editing the decoder alone can silently reconnect A the next time Setup runs.

## 6. Verify the received value {#recommended-first-test}

:::choice platform required
::case unity
Change `ChatChannel.outgoingText` during Play and watch `incomingText`.
::case vrchat
Send a moving Transform from Unity. Feed the video player output to B in the world and observe a matching Transform with no local animation.
:::

## Expected behaviour {#expected-behaviour}

Keep changing the input and interrupt **only the OBS return**. After buffered frames drain, TX should advance while RX stops. If both still advance, check whether B bypasses OBS. Restore the return and send a new value.

## If the receiver does not move {#if-the-receiver-does-not-move}

Compare A with B. A missing header suggests cropping or the wrong source. If the header is valid, inspect [applied variables and bindings](../troubleshooting/index.md).

## If motion is delayed or choppy {#if-motion-is-delayed-or-choppy}

Compare frame indices during steady motion. If RX skips indices, check capture cadence and decoder load. If the indices advance regularly, try `Continuous` on components that support it. Interpolation cannot recover a missing event.
