# TSMP

**TSMP (Trans Sync Media Protocol)** carries scene data in a texture.

:::choice platform required
::case unity
An encoder writes poses, variables or events to a RenderTexture. The receiver can read that texture directly or use a captured copy.
::case vrchat
A world can reproduce a performance from a video feed. Each receiving world needs the corresponding rigs and bindings; the video carries their state, not the avatar models.
:::

## Where to start {#where-to-start}

[Try a loopback](getting-started/quickstart.md) before connecting a stream. To send your own data, start with [a synchronized field](scripting-api/transsync.md#key).

## Data path {#mental-model}

`Scene → TSMPEncoder → RenderTexture → TSMPDecoder → Scene`

Transport the entire image. Scaling or cropping can move block boundaries; color correction can change the values inside them.

## Start with the prefab {#start-with-the-prefab}

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`

Drag the prefab into the scene. Setup prepares the local loopback. Assign a Decoder Source Override only when you have a return texture.

## What TSMP adds to a scene {#what-tsmp-adds-to-a-scene}

| Component | What you use it for |
| --- | --- |
| `TSMPSetup` | Configures references, codec selection, render textures, bindings, network IDs, and runtime tables. |
| `TSMPEncoder` | Creates the outgoing TSMP frame in an output render texture. |
| `TSMPDecoder` | Reads an incoming TSMP texture and dispatches decoded messages. |
| `TSMPNetwork*` components | Select which scene data should be sent or received. |
| `TSMPDebugCanvas` | Shows frame, bandwidth, loss, payload, header, and error diagnostics in-game. |

## State or event? {#what-tsmp-is-good-at}

Use [sync components](components/sync-components.md) for poses or animation, [RPC](developer/custom-network-rpc.md) for one-off actions and [field compression](guides/compression.md) when arrays or poses exceed your frame budget.

## What the header verifies {#what-tsmp-does-not-hide}

The header CRC covers the header only. Check a known value at the receiving object even when the header passes.

## Next steps {#next-steps}

:::choice platform required
::case unity
1. [Install TSMP](./getting-started/installation.md) through Unity Package Manager.
2. Follow the [quickstart](./getting-started/quickstart.md) with `TSMPController.prefab`.
3. Use the [scene checklist](./getting-started/scene-checklist.md) before testing in Unity.
4. Keep [troubleshooting](./troubleshooting/index.md) open while setting up your first transport path.
::case vrchat
1. [Install TSMP](./getting-started/installation.md) from the VPM repository.
2. Follow the [quickstart](./getting-started/quickstart.md) with `TSMPController.prefab`.
3. Use the [scene checklist](./getting-started/scene-checklist.md) before testing in VRChat.
4. Keep [troubleshooting](./troubleshooting/index.md) open while setting up your first transport path.
:::
