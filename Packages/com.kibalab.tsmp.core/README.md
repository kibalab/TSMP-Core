# TSMP Core

Core runtime package for TSMP, the Trans Sync Media Protocol.

Install this package with a codec package such as `TSMP Codec Luma4`, then add `Samples/TSMPController.prefab` to the scene and assign any external input texture in `TSMPSetup`.

Ordinary Unity and VRChat use the same `Samples/TSMPController.prefab`. After placing it in a scene, Setup automatically prepares components, codecs and bindings. No conversion menu is required. Keep automatically prepared resources in `Assets/TSMPGenerated` with your scene. UPM installation does not require VRCSDK.

Existing scene instances retain their original prefab through `Samples/Legacy/TSMPControllerLegacy.prefab`, which preserves the old GUID and component IDs. They are not silently converted. New scene instances use the shared Controller; the legacy sample still needs its original optional dependencies.

Windows x64 Mono (managed stripping disabled) is validated with Unity 2022.3.22f1. VRChat player capture requires the SDK; Animator-based humanoid capture and pose reception do not. IL2CPP and stripping require separate validation of reflection-based fields and RPC methods. See the installation guide for local package paths and migration details.

## Optional field compression

UPM and VPM install TSMP Compression ANDC (`com.kibalab.tsmp.compression.andc`) with Core. This adapter installs the ANDC library (`com.kibalab.andc`). Both packages must be available from your configured sources. For local checkouts, include all three packages in the project manifest. Only the adapter assembly references both Core and ANDC.

In native Unity, mark a field `[TransSync, Compressable]` and choose a compatible profile in the component's **Compression** settings. **Field Compression** overrides individual fields. No encoder changes or custom byte buffers are needed. Standard fields do not require a provider.

Upgrade receivers before enabling compressed traffic. For VRChat, consume compressed data through the shader channel, not CPU Udon variables. See the manual under **Scripting API > Field compression** for the wire format, a shader example and provider requirements.

## Requirements

- Unity 2022.3
- VRChat Worlds SDK 3.9.0 or newer when used in VRChat worlds
- UdonSharp from the VRChat Worlds package when compiling Udon behaviours

## Documentation

https://kibalab.github.io/TSMP-Core/

## Release Status

TSMP Core 1.3.0 installs TSMP Compression ANDC 0.2.0 and ANDC 0.3.0. In native Unity, [inspect per-field send statistics](https://kibalab.github.io/TSMP-Core/scripting-api/encoder/#diagnostics), retry one oversized compressed field per frame or assign a trained model to a numeric array. Update receivers and rebuild shaders before enabling new packet options. [Release notes](https://github.com/kibalab/TSMP-Core/releases/tag/v1.3.0)

Install a codec such as Luma4 separately. Compression and Fit Remaining Payload are off by default. See CHANGELOG.md for packet details.
