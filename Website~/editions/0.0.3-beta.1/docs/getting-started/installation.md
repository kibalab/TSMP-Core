# Installation

## Requirements {#requirements}

Required:

- Unity 2022.3 LTS.
- VRChat Worlds SDK 3.9.0 or later, including UdonSharp. This release requires the SDK even with UPM.

## Package installation {#package-installation}

:::choice platform required
::case unity
SDK-free installation starts with Core `0.2.0-beta.1` and Luma4 `0.0.3-beta.3`.

**UPM package IDs**

If you install through Unity Package Manager, use the same package IDs:

```text
com.kibalab.tsmp
```

For this release, embed the following source versions in `Packages/` with the SDK installed.

```json
"com.kibalab.tsmp.core": "0.0.3-beta.1",
"com.kibalab.tsmp.codec.luma4": "0.0.3-beta.1"
```
::case vrchat
Install TSMP through VRChat Creator Companion or another VPM-compatible package manager.

For normal VRChat world projects, use VPM. It installs TSMP with the package metadata that VRChat tooling expects.

- VRChat Worlds SDK 3.9.0 or newer when building a VRChat world.
- UdonSharp when running TSMP inside VRChat.

**VPM repository**

Add this VPM repository:

```text
https://vpm.kiba.red/
```

Then install:

```text
TSMP
```

The default package installs Core and the Luma4 codec. Luma4 is the recommended first codec and is used by the sample controller prefab.

Use VPM for VRChat projects unless you have a specific package-management reason to use UPM directly.
:::

## After installation {#after-installation}

Confirm these assets are available:

- `Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`
- The Luma4 codec package.
- `TSMPSetup`, `TSMPEncoder`, and `TSMPDecoder` components in Add Component.

:::choice platform required
::case unity
If assets are missing, check the package IDs in Unity Package Manager.
::case vrchat
If any of these are missing, refresh the VCC package list and confirm the TSMP repository was added correctly.
:::
