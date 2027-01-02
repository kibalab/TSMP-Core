# Installation

Choose the installation method for the application you are building. TSMP uses the same component sources in ordinary Unity and VRChat; you do not need a separate standalone branch.

## Requirements {#requirements}

- Unity 2022.3 LTS. The standalone validation uses Unity 2022.3.22f1 on Windows.
- Core and an actual codec package. Start with Luma4.
- A graphics device supporting the codec shaders and asynchronous GPU readback.

## Package installation {#package-installation}

:::choice platform required
::case unity
Windows Editor loopback: Unity 2022.3.22f1, D3D11, [Core](https://github.com/kibalab/TSMP-Core) 1.3.0, [Luma4](https://github.com/kibalab/TSMPCodec-Luma4) 1.0.0, [adapter](https://github.com/kibalab/TSMPCompression-ANDC) 0.2.0 and [ANDC](https://github.com/kibalab/ANDC) 0.3.0.

Without the SDK, the components run as MonoBehaviours. Animator-based humanoid capture, Transform synchronization, TransSync fields and RPC can run in Unity Editor and a Windows Player. Capturing VRChat players requires the SDK; receiving their pose packets and playing them on configured avatar rigs does not require player APIs.

**Ordinary Unity: UPM**

Use Core and Luma4 revisions containing standalone Unity support. Older packages may still declare a Worlds SDK dependency in their UPM metadata; merely deleting SDK scripting symbols will not fix those versions.

Core depends on TSMP Compression ANDC (`com.kibalab.tsmp.compression.andc`, `0.2.0`), which depends on ANDC (`com.kibalab.andc`, `0.3.0`). If your UPM registry provides both versions, UPM installs them automatically when you add Core using **Add package from disk**.

1. Obtain Core and Luma4. If either dependency is missing from your registry, use the local manifest below instead of steps 2–4.
2. Select Core's `Packages/com.kibalab.tsmp.core/package.json`.
3. Select Luma4's `Packages/com.kibalab.tsmp.codec.luma4/package.json`.
4. Wait for package resolution and script compilation.

Alternatively, point your project's `Packages/manifest.json` dependencies to those local package folders. Adjust the paths to your machine:

```json
{
  "dependencies": {
    "com.kibalab.andc": "file:../../ANDC/Packages/com.kibalab.andc",
    "com.kibalab.tsmp.compression.andc": "file:../../TSMPCompression-ANDC/Packages/com.kibalab.tsmp.compression.andc",
    "com.kibalab.tsmp.core": "file:../../TSMP-Core/Packages/com.kibalab.tsmp.core",
    "com.kibalab.tsmp.codec.luma4": "file:../../TSMPCodec-Luma4/Packages/com.kibalab.tsmp.codec.luma4"
  }
}
```

Merge the entries into your existing `dependencies` in one edit. If your registry provides both the adapter and ANDC, omit their local entries. UPM does not install VRCSDK.

Do not define `UDONSHARP` or `COMPILER_UDONSHARP` manually in a project without the SDK. If removing an SDK from an existing project, also remove its stale custom scripting symbols.

**Player settings**

Windows x64 with the Mono backend and managed stripping disabled is the validated standalone configuration. Keep **Run In Background** enabled when the sender or receiver must keep updating while another application has focus.

IL2CPP and managed stripping need separate validation for your application: reflection is used to discover TransSync fields and invoke RPC methods. Preserve fields and methods used only through reflection when enabling stripping; a successful Mono build does not prove an IL2CPP build works.
::case vrchat
VRChat Worlds SDK 3.9.0 or newer, including UdonSharp, **only for VRChat worlds**.

**VRChat: VPM**

Add the following repository to VRChat Creator Companion or another VPM-compatible manager:

```text
https://vpm.kiba.red/
```

Install **TSMP Core** and **TSMP Codec Luma4**. VPM installs the Worlds SDK and TSMP Compression ANDC (`>=0.2.0`) for Core. The adapter pulls in ANDC (`>=0.3.0`). Upgrade receivers and rebuild their shaders before enabling compression.

Wait for package import and the SDK's script compilation to finish, then use the shared controller below. TSMP prepares its Udon components and bindings automatically.
:::

## Add the controller {#add-the-controller}

First verify standard transmission. Installing the ANDC profiles does not automatically compress every field. To enable compression on a native Unity sender, follow [compression setup](../guides/compression.md#requirements).

In both ordinary Unity and VRChat, drag `Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab` into your scene. No conversion command or manual Apply Setup step is needed. Setup creates the required components and discovers installed codecs automatically.

For a local loopback, leave `TSMPSetup → Setup → Decoder Source Override` empty. For an external stream, assign the return texture there. Setting the input only on the decoder can be overwritten during preparation.

Working textures and materials are prepared automatically under `Assets/TSMPGenerated`. Keep these assets with your scene in version control. They keep controllers independent without modifying installed package resources.

The package's Udon program assets are used only with the SDK. The shared Controller is SDK-neutral; other demonstration scenes may still use optional avatars, streaming plugins, or VRChat components and require those dependencies.

## Existing scenes {#existing-scenes}

Existing Controller instances keep their original prefab references and overrides: the previous prefab is retained at `Samples/Legacy/TSMPControllerLegacy.prefab` with its original GUID. New instances use the shared `Samples/TSMPController.prefab`. Existing SDK scenes do not need a conversion command. When moving a legacy scene into an SDK-free project, use the shared Controller and review the scene's other optional dependencies; the legacy prefab is not a universal SDK-free sample.

Continue with [Quickstart](quickstart.md).
