# Field compression

[Interactive setup](../guides/compression.md#try-it) · [Implement a provider](../developer/compression.md#provider)

Use a compressor for selected fields without changing the video codec, replacing the encoder or writing an `ArrayStream`. Update receivers **before** sending compressed values. An older decoder that rejects type 16 can drop the entire network frame, including other fields and RPCs.

## Setup {#setup}

1. Install Core on both native Unity endpoints. Core installs `com.kibalab.tsmp.compression.andc`, which installs `com.kibalab.andc`. Only the adapter assembly references both Core and ANDC. Your component needs only a Core reference.
2. Add the same component on both ends, match Network IDs, configure sending and receiving as for [TransSync](transsync.md), and apply Setup. Only fields with **both** attributes are selectable.
3. Select **Compression** beside the sync controls. **Default** follows the inherited class preference; no preference or provider means standard TSMP. **None** disables the component default. Pick a profile asset or create one under **New**. Installing a package alone does not opt in unmarked fields.
4. Expand **Field Compression**. A specific profile or **None** overrides the component. **Inherit** follows it. The override is stored under the stable key, not the order of fields. Match the profile and schema on the receiver. Keep `cue` standard.

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

[TSMPCompression("com.kibalab.andc")]
public sealed class StageLightSync : TSMPNetworkBehaviour
{
    [TransSync("positions"), Compressable(MaxError = 0.0005f, Capacity = 32)]
    public Vector3[] positions = new Vector3[32];

    [TransSync("flags"), Compressable(Lossless = true, Capacity = 128)]
    public bool[] flags = new bool[128];

    [TransSync("cue")] public int cue;

    public override void OnTSMPVariableReceived()
    {
        if (lastVariableHash == StableHash.VariableHash(typeof(StageLightSync), nameof(positions), "positions")
            && positions != null && positions.Length > 0)
            transform.localPosition = positions[0];
    }
}
```

The example moves the receiver to the first position. It does not rely on callback order. Native Unity restores the declared type before each callback. With Receive Interpolation set to None the target stays untouched. Packed Humanoid Pose, Transform Array and BlendShapes use their existing specialized profiles in the same section, not a second compression pass.

## Limits and fallback {#limits}

`FieldCompressionSettings.Resolve(key, preference, out options)` resolves an explicit override first, then the component mode, then the preferred provider. An override stored with `FieldCompressionMode.Default` inherits the profile but can still define its own `maxBytes` and `fallbackToStandard`. This is why two inherited fields can behave differently.

- `[TransSync]` still controls direction, priority, timing and `LengthBy` (valid prefix of a `byte[]`). Change detection compares serialized bytes, so different inputs in the same quantization bin can be suppressed. A sent event confirms local output only.
- `[Compressable]` is spelled exactly this way. `Lossless = true` or `MaxError = 0` requires exact data. `-1` uses the profile; positive values limit the provider's error. ANDC uses degrees for rotations and absolute error per component for floating-point values. Integer, boolean, byte and string data remain lossless.
- `Capacity` counts elements. For strings it limits UTF-8 bytes, including count and lengths for string arrays. At zero, ANDC uses the profile defaults (256 elements or 1024 string bytes) unless a [numeric array model](../developer/compression.md#numeric-models) supplies the count. A nonzero count must match the model. A rotation model requires `Quaternion[]`; other models accept `float[]`, `Vector2[]` or `Vector3[]` with the matching input byte count.
- `MaxBytes` and the inspector's **Byte Limit** bound the value, including its compression header, but not the surrounding entry. Zero adds no limit. The smaller positive limit wins.
- **Fallback to Standard** is on by default. With a selected provider, use the original bytes if compression fails or saves no space and the original fits. Turn fallback off to require the selected compressed representation even if larger. If neither allowed representation fits, defer just this field. A missing provider is standard mode, not a way to force compression.

## Wire format {#wire}

```text
NetworkFrame  1.0: standard only    1.1: at least one compressed entry
VariableState entry (little-endian)
+0   u32    variableHash
+4   u8     valueType = 16
+5   u16    valueLength = 7 + N
+7   u8     originalType = 1..15
+8   u8     marker = 0x80
+9   u8     envelopeVersion = 1
+10  u32    formatId != 0
+14  N      provider packet, 1..65528 bytes
```

For ANDC `Vector3[]` the value starts with `0D 80 01 41 4E 44 43`. The body is one ANDC frame. The field hash does not change on fallback. The 56-byte raster header, codec ID and RPC format do not change. Specialized packed values remain type 8 with their original six-byte extension header starting at `80 01`. A bad compressed value is skipped without a callback; an out-of-bounds entry length invalidates framing.

## Shader reception {#shader}

With UdonSharp the CPU path stays standard. Do not use a compressed field to drive Udon variables. A native sender can drive a VRChat shader: enable the decoder's Shader Channel and pass the same channel, Network ID and field hash to the shader. The generic `TSMPTryGetCompressedField(channel, id, hash, type, format, body)` in `TSMP.cginc` checks the envelope and returns a byte view **without** the seven-byte header. The provider validates its own body.

For ANDC, generate the matching layout with an `ANDCFieldCompression` profile in Unity. Save the resulting texture as an asset for a world build. Use a separate schema per distinct field and configuration. Regenerate it after changing key, type, precision or capacity.

```csharp
var policy = new CompressableAttribute { MaxError = 0.0005f, Capacity = 32 };
var field = new CompressionFieldDescriptor("positions", NetworkValueType.Vector3Array, policy);
Texture2D layout = profile.CreateShaderLayout(field);
material.SetTexture("_ANDCSchema", layout);
```

```hlsl
#include "Packages/com.kibalab.tsmp.compression.andc/Shaders/TSMPANDC.cginc"

bool TryPosition(uint channel, uint id, uint hash, uint index, out float3 p)
{
    p = 0;
    ANDCFieldView f;
    if (TSMPTryGetANDCField(channel, id, hash, TSMP_TYPE_VECTOR3_ARRAY, f))
    {
        float4 v;
        if (!ANDCTryRead(f, index, v)) return false;
        p = v.xyz;
        return true;
    }
    TSMPArrayView raw;
    if (!TSMPTryGetVector3Array(channel, id, hash, raw)) return false;
    return TSMPTryReadVector3At(raw, index, p);
}
```

Check the return value and keep the previous output on failure. Validate once per field update in a small texture pass, not per mesh vertex. The ANDC helper checks type, fingerprint and CRC. The second path reads standard fallback values.

## Third-party providers {#providers}

Implement `TSMPFieldCompression` in a separate assembly referencing Core. Mark the class with `[TSMPCompressionProvider("your.id", "Name")]` and `[UnityEngine.Scripting.Preserve]`. Use a unique nonzero `FormatId`, filter types in `Supports` and create a separate `FieldCompressionContext` per binding. Report real bounds via `MaxPacketSize`, `IsLossless` and `MaxError`. Respect the supplied offsets, capacity and count; reject truncated input before returning a typed result. Keep scratch buffers in the context and release them in `Dispose`. Call `Invalidate()` when changing the profile from code.

For a complete independent example, see `Validation~/TransSync/Runtime/RepeatByteCompression.cs` in Core. It encodes 1 to 255 identical bytes as count and value. The test requires no ANDC code.
