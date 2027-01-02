---
help:
  tsmp.controller: 1-add-the-controller-prefab
  tsmp.sync-cube: 3-pick-data-to-synchronize
---

# Quickstart

Test one scene without OBS or a video player. A single button press should change a Cube twice: once locally and once when the decoder receives the RPC.

## 1. Add the controller prefab {#1-add-the-controller-prefab}

After [installing Core and Luma4](installation.md), drag this prefab into an empty scene:

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPController
target: inspector.controller
:::

## 2. Check the local connection {#2-assign-textures}

Leave `TSMPSetup → Setup → Decoder Source Override` empty. Setup creates the render textures and connects the decoder directly to the encoder output. Confirm that `Luma4` appears in the Codec tab.

## 3. Create a switch and a Cube {#3-pick-data-to-synchronize}

Create a visible Cube and a separate, active GameObject called `Switch`. Add `TSMPNetworkGameObjectToggle` to **Switch**, then drag **Cube** into `Target Object`. If the script deactivates its own GameObject, it cannot receive the return call.

The Transform inspector below is for the motion test in step 6. Leave it out of the RPC test.

:::unity-inspector
source: "@shared/inspector/main.json"
component: Sync Cube
target: inspector.sync-cube
:::

## 4. Check the setup {#4-check-the-setup}

Find `Switch` in the Debug tab of `TSMPSetup`. Setup refreshes bindings before Play or build. Use `Apply Setup` only to refresh them manually.

## 5. Test the stream {#5-test-the-stream}

:::choice platform required
::case unity
Connect a Unity UI Button’s `On Click ()` to `Switch → TSMPNetworkGameObjectToggle.Interact()`. Enter Play mode and click once.
::case vrchat
Add a Collider to `Switch`. Use Interact once in a local world test.
:::

`RPCTarget.All` hides the Cube immediately. The return RPC shows it again. The gap can be very short: check the receiver’s RPC method (`ToggleObject`) and frame index as well. A stationary frame index after the repeat window is normal when there is nothing else to send.

## 6. Verify the received value {#recommended-first-test}

Confirm reception with [ChatChannel](../scripting-api/transsync.md#key). Change only `outgoingText` and check that `incomingText` matches it. Two toggles in rapid succession can be invisible, and a parsed RPC name does not prove the target was called. Next, try [Transform Sync](../components/sync-components.md#transform-sync) on a target not driven by local animation.

## If nothing moves {#if-nothing-moves}

If the Cube stays visible, check the button and target first. If it disappears and stays hidden, check [receiver diagnostics](../troubleshooting/index.md). Once both calls work, [test the OBS return](../guides/obs-spout-loopback.md).
