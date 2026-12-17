# Unity 6 Worlds SDK motion lab

Local experiment based on Core `9e26ac3`. No publisher, account credentials or world upload is needed.

## Try it

Run from the repository root in PowerShell with an activated Windows Unity Editor. The script refuses an existing project path, verifies the SDK and codec ZIPs, and copies Core from **this checkout**. It does not migrate the checkout or modify another project's manifest or scripting symbols.

```powershell
& './Validation~/Unity6Motion/Run-Lab.ps1' -Editor '<6000.0.67f1>/Editor/Unity.exe' -Project 'D:/Labs/TSMP-U6'
& './Validation~/Unity6Motion/Run-Lab.ps1' -Editor '<2022.3.22f1>/Editor/Unity.exe' -Project 'D:/Labs/TSMP-legacy' -LegacySdk
& './Validation~/Unity6Motion/Run-Lab.ps1' -Editor '<2022.3.22f1>/Editor/Unity.exe' -Project 'D:/Labs/TSMP-plain' -WithoutSdk
```

The Unity 6 run pins Worlds and Base **3.11.0-beta.3** and Luma4 **1.1.0**. It imports the SDK, enables both input backends in the disposable project for ClientSim, then restarts the Editor for validation. The legacy runs use no SDK or Worlds **3.10.6**. See `initial-import.log` (SDK only) and `motion-lab.log` in each generated project.

Open the first generated project to try the two lab components under **TSMP / Experimental**. Use the usual TSMP Controller and matching sender/receiver network IDs. Only the optional tracker field is in Core. The bone anchor and light cue live in the lab's `Assets/MotionLab/Runtime`, not the distributed package. The automated test uses temporary scenes; it does not replace your world or save a demo scene.

### Send motion without a sender Rigidbody

Add a VRC Velocity Tracker to the moving prop. On its TSMP Network Transform Sync, enable **Sync Rigidbody** and assign **Velocity Tracker**. Timeline- or Animator-driven props can now send the observed world-space linear velocity (m/s) and angular velocity (rad/s) even without a sender Rigidbody. On the receiver, use the usual Rigidbody setup. No tracker is needed there.

The assigned, enabled tracker must be on the target Transform. Otherwise the existing Rigidbody route is used, or no velocities are sent if there is no body. The two vectors are sampled per encode from the last rendered frame, not the last physics step. A physical sender should generally keep using its Rigidbody. The tracker uses the same v2 flags and two Float32 vectors: 24 bytes more than pose alone, zero extra bytes over an existing velocity-bearing packet. It does not predict motion or introduce a new codec.

### Track one performer's hand

Add **Local Bone Anchor** to a dedicated sender-side GameObject, choose a humanoid bone, and make that GameObject the Transform Sync target. A tracker on that same object also makes hand velocity available. Disable the anchor to detach. There is no per-frame Udon bone lookup, and no reparenting. This follows the local player on each running client: use it on the designated performer sender, not on the received replica. Without the selected humanoid bone, the SDK stops moving the anchor; a stationary anchor is not evidence of valid tracking.

### Fade a stage light without sending intermediate samples

Add **Network Light Cue** to the sender and receiver. Change the sender's **Intensity** to the *destination* brightness, for example from 0 to 5. Assign **Target Light** on the receiver. The existing `light.intensity` TransSync key is a Float32, not a new RPC or packet. Do not animate the sender's field through every intermediate value if you want one cue.

- **Discrete** applies immediately; **None** ignores new cues.
- **Continuous** snaps the first value, then uses a native linear fade lasting `1 / continuousInterpolationRate` seconds (set rate to 1 for a one-second fade). A refresh of the same destination does not restart it. A new destination cancels only this component's tween. Stream reset or disabling the component cancels the fade.
- There is no Udon Update loop for the fade. Native tweens still have a cost, particularly if retargeted every frame. This is for sparse commands, not a replacement for humanoid pose interpolation or an absolute-time show clock.

## Capability boundaries

The tracker is from Worlds **3.10.6** and tweening from **3.10.4**; bone attachment is from **3.11.0 beta**. This lab deliberately opts in as a group on Unity 6 and Worlds **3.11.0-beta.2 or newer** using an assembly version define, not a global scripting define. Future SDK versions satisfying the expression have not been certified. Core itself still builds below the gate. No change to Core's dependency floor or wire protocol.

The lab assembly selects `DetachTransformFromBone` on beta.2 and `DetachTransform` from beta.3 via `TSMP_VRC_DETACH_TRANSFORM`. The controls are compiled into Udon as well as the Editor. An older project does not need scripting define changes, a new Rigidbody setting or a packet migration.

## What the probes measure

| Probe | Evidence |
| --- | --- |
| Unity 2022, plain and Worlds 3.10.6 | No tracker field, pose-only packet by default, existing Rigidbody flags and 24-byte tail. The SDK run also compiles client Udon. |
| Unity 6, client UdonSharp compile | Disassemble and check velocity, attach/detach, tween and cancellation calls. |
| Unity 6, Controller | Bind one light field to the sample Controller's encoder and decoder. With the default send mode and a 30-second refresh interval, sending 1, 1, 5 in quick succession produced **29, 0, 29 payload bytes**. The middle encode emitted no frame. This is not total video bandwidth. |
| Unity 6, proxy checks | Read both velocity vectors on a Rigidbody receiver. Verify a one-second fade from 3 to 5 at its midpoint (4), then check duplicate delivery, interruption, reset, non-finite input and mute. |
| Unity 6, Play Mode | Load client bytecode into the SDK VM. Compare both transmitted vectors to a moving tracker's nonzero samples. Disable the tracker and compare the pose bytes. Dispatch two light goals in the VM and wait for the native tween to reach 5 without another Udon update. |

On Unity 6000.0.67f1 the beta.2 and beta.3 runs both reached the nonzero velocity comparison and native fade completion. For a successful beta run, check the exit code and the final `[MotionLab] PASS moving tracker and native fade in client VM` line, not only the earlier Editor result.

The encoder and VM probes run separately. They do not establish an end-to-end video decode, a performance gain or a live VRChat result. A real performer avatar is needed to validate attachment timing, avatar swaps and missing-bone behavior.

The Editor reported two Persistent allocations and one TransformAccessArray allocation on shutdown. Importing only Base and Worlds beta.3, with the same Unity version and manifest but no TSMP or Luma4, reproduced the same warnings. This comparison does not identify the allocator.

[SDK beta notes](https://vrc-beta-docs.netlify.app/releases/release-3-11-0/) · [Version defines](https://creators.vrchat.com/sdk/detecting-vrcsdk/) · [VRCVelocityTracker](https://creators.vrchat.com/worlds/components/vrc_velocitytracker/) · [VRCTween](https://creators.vrchat.com/worlds/udon/vrctween/) · [Bone attachment](https://vrc-beta-docs.netlify.app/scripting/core/players/player-positions/#attachtransformtobone)
