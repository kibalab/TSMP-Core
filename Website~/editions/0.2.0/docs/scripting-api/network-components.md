# Built-in network components

TSMP includes several `TSMPNetworkBehaviour` components that cover common VRChat world synchronization cases. They all share `networkId`, receive interpolation, active-state checks, and setup binding.

## Common behaviour {#common-behaviour}

| Feature | Meaning |
| --- | --- |
| `networkId` | Stable ID used to match sender and receiver components. |
| `receiveInterpolation` | `None`, `Discrete`, or `Continuous` received-value handling. |
| Active state | Disabled components or inactive GameObjects do not participate. |
| `TSMPBeforeEncode()` | Captures component state before the encoder reads `[TransSync]` fields. |
| `OnTSMPVariableReceived()` | Applies decoded state after a frame is received. |

## Component overview {#component-overview}

| Component | What it synchronizes |
| --- | --- |
| `TSMPNetworkTransformSync` | Transform position, rotation, scale, compression range, and optional Rigidbody state. |
| `TSMPNetworkHumanoidPoseSync` | Selected humanoid bones plus root motion position. |
| `TSMPNetworkBlendShapesSync` | Selected blendshape weights for one `SkinnedMeshRenderer`. |
| `TSMPNetworkVrchatAvatarPoseSync` | VRChat player tracking pose for avatar-pool playback. |
| `TSMPNetworkAnimatorSync` | Animator parameters and layer-related state supported by the runtime path. |
| `TSMPNetworkTimelineSync` | PlayableDirector timeline time/play state where supported by Udon. |
| `TSMPNetworkGameObjectToggle` | Toggle event through TSMP RPC. |
| `TSMPDebugCanvas` | Text UI for frame counters, bitrate, loss, and header metadata. |

## Timeline controls {#timeline-controls}

`TSMPNetworkTimelineSync` exposes four parameterless methods, also callable as Udon custom events:

| Method | Effect |
| --- | --- |
| `Play()` | Starts the assigned Director and records Playing. |
| `Pause()` | Pauses the assigned Director and records Paused, including at time zero. |
| `Resume()` | Resumes the assigned Director and records Playing. |
| `Stop()` | Stops the assigned Director and records Stopped. |

These calls control local playback; the Encoder transmits the resulting state on its next capture.

:::choice platform required
::case unity
Native Unity reads `director.state` and graph validity, including changes made by other scripts.
::case vrchat
Udon tracks the commands instead: route playback commands through this component and issue an explicit end-of-sequence command. Udon cannot reliably observe external Director commands or automatic completion. Replacing the Director resets tracked state from its `playOnAwake` setting.
:::

## Choosing a component {#choosing-a-component}

Use built-in components when the data model matches your object. Write a custom `TSMPNetworkBehaviour` when:

- You need a different packed byte format.
- You need to synchronize several fields as one packet.
- You need a custom receive interpolation policy.
- You need to run logic from a TSMP RPC.

## Binding rule {#binding-rule}

After adding or removing network components, run `Apply Setup`. The encoder and decoder do not discover fields every frame in runtime worlds; setup creates explicit binding tables for performance and Udon compatibility.
