# Compressing synchronized fields

Use `[Compressable]` to let the scene author choose how to store one field. Write a provider only if existing formats cannot represent your data efficiently. Changing the byte-to-pixel mapping instead? That is a [custom codec](custom-codec.md).

## Expose a field {#example}

This is the component used in the [interactive guide](../guides/compression.md#try-it). It needs Core only. The string on the class names a preferred provider, not an assembly reference.

```csharp
using K13A.TSMP.Udon;
using UnityEngine;

namespace K13A.TSMP.Examples
{
    [TSMPCompression("com.kibalab.andc")]
    public sealed class StageLightSync : TSMPNetworkBehaviour
    {
        [TransSync("positions"), Compressable(MaxError = 0.0005f, Capacity = 32)]
        public Vector3[] positions = new Vector3[32];

        [TransSync("flags"), Compressable(Lossless = true, Capacity = 128)]
        public bool[] flags = new bool[128];

        [TransSync("cue")] public int cue;
    }
}
```

Fill the arrays before encoding, for example in `TSMPBeforeEncode()`. Use the same namespace, type, keys and Network ID on both ends. Native Unity restores the declared types before `OnTSMPVariableReceived()`. Inspect `lastVariableHash` inside the callback rather than assuming all three values arrived together.

- `[TransSync]`: key, direction, priority and send schedule. `cue` stays standard.
- `[Compressable]`: eligibility and limits, not a compressor. Positions allow at most 0.0005 per axis with ANDC. Flags require exact recovery.
- `[TSMPCompression]`: class preference. An explicit field choice wins over the component, which wins over the class. No installed match for Default means standard. Overrides are keyed by `TransSync.Key`; migrate them when changing a key.

## A model for one numeric array {#numeric-models}

On a native Unity sender, add this field to the component above. Use **Field Compression** to assign a separate **ANDC Fields** profile to `dimmers` on both ends. Do not assign a 128-channel predictor to the positions field.

```csharp
[TransSync("dimmers"), Compressable(Capacity = 128, MaxError = 0.002f)]
public float[] dimmers = new float[128];
```

1. Set **Range** to 0–1 and **Max Error** to 0.002. Start without a model to measure packing alone. Then assign the same trained 128-channel ANDV asset to **Model** on both peers. Preserve channel order. The stricter of the field and profile limits applies.
2. Use **Standard** for variable lengths. Prediction requires a full array. For a fixed length, set **Layout → Bounded Compact** on both ends. This requires a model and the full element count. A short array cannot produce this packet; the standard TSMP fallback still needs room. Regenerate the [shader layout](../scripting-api/field-compression.md#shader) after changing the model or layout.
3. Update CPU readers and rebuild shaders with ANDC 0.3.0 before enabling **Quantize Corrections** in the numeric model importer. [Compact/2 control 28](https://kibalab.github.io/ANDC/packets/#numeric-corrections) is optional and off by default.

For multiple numeric predictors use `Bounded Compact` and assign a compatible primary model and all alternatives on both ends in the same order. Rebuild the shader layout after changing the list. Keep `Standard` for variable lengths.

In the [128-channel test](https://github.com/kibalab/TSMPCompression-ANDC/blob/v0.2.0/Validation~/Results.md#numeric-field-measurements), a 141 B packed body plus the 7 B prefix needed **148 B** of field budget. This single-field NetworkFrame also needed 25 B of framing, for a 173 B peak. With 8-bit corrections the mean fell from 61.64 to 59.47 B, not the peak. A 148 B cap cannot carry the uncompressed 512 B value.

## What travels on the wire {#pipeline}

```text
[TransSync] + [Compressable]
  -> key + policy -> profile -> per-binding context
  -> standard type OR type 16 [original type | 80 01 | format LE32 | body]
  -> NetworkFrame -> raster codec -> texture -> raster decoder
  -> standard value OR checked decompression -> typed field -> callback
```

Core compares the complete encoded value against the standard length when fallback is enabled. With 32 identical bytes and the provider below, 7 header bytes + 2 body bytes win over 32. With 9 bytes the sizes tie, so Core uses the original. A Byte Limit of 8 fits neither representation of the 32-byte input. The field is deferred, not truncated.

Do not wrap the already packed `poseBytes`, `blendShapeBytes` or `transformBytes` again. They remain RawBytes (8) and a specialized profile replaces the body, starting with the six bytes `80 01 | format LE32`. Use `TSMPPoseCompression` for a rig or `TSMPArrayCompression` for synchronized columns. Only manually grouped columns need an `ArrayStream`. RPC arguments never use type 16.

## Build an independent provider {#provider}

Place this in `RepeatByteCompression.cs` in a separate assembly referencing `K13A.TSMP.Core`. The provider needs no ANDC assembly reference. Its basic body is a run length followed by the repeated byte. It declines mixed data. The provider ID selects a class in the editor; the nonzero FormatId identifies the actual binary format. Assign your own identifiers before shipping.

**Why the 50-byte case?** This example also serves as a [budget retry test](https://github.com/kibalab/TSMP-Core/blob/v1.3.0/Validation~/TransSync/Editor/TransSyncSchedulingValidation.cs). For a run of 50 bytes it deliberately repeats the value once if three bytes fit. With only two bytes available the same input still round-trips. The extra byte is a test fixture, not part of TSMP. A real provider should return the shorter representation whenever possible.

```csharp
#if !UDONSHARP && !COMPILER_UDONSHARP
using K13A.TSMP;
using UnityEngine.Scripting;

[Preserve, TSMPCompressionProvider("test.repeated-byte", "Repeated byte")]
public sealed class RepeatByteCompression : TSMPFieldCompression
{
    public override uint FormatId => 0x31504252;
    public override bool Supports(NetworkValueType type) => type == NetworkValueType.RawBytes;

    public override bool TryCreateContext(CompressionFieldDescriptor field,
        out FieldCompressionContext context, out string error)
    {
        error = null;
        context = new RepeatContext();
        return true;
    }

    private sealed class RepeatContext : FieldCompressionContext
    {
        private byte[] _bytes;
        public override int MaxPacketSize => 3;
        public override bool IsLossless => true;

        public override bool TryCompress(object value, int count, byte[] destination, int offset,
            int capacity, out int written)
        {
            written = 0;
            if (!(value is byte[] bytes) || count < 1 || count > byte.MaxValue || capacity < 2) return false;
            for (int i = 1; i < count; i++)
                if (bytes[i] != bytes[0]) return false;
            destination[offset] = (byte)count;
            destination[offset + 1] = bytes[0];
            written = count == 50 && capacity >= 3 ? 3 : 2;
            if (written == 3) destination[offset + 2] = bytes[0];
            return true;
        }

        public override bool TryDecompress(byte[] source, int offset, int length, out object value)
        {
            value = null;
            if (length != 2 && (length != 3 || source[offset + 2] != source[offset + 1])) return false;
            if (source[offset] == 0) return false;
            int count = source[offset];
            if (_bytes == null || _bytes.Length != count) _bytes = new byte[count];
            for (int i = 0; i < count; i++) _bytes[i] = source[offset + 1];
            value = _bytes;
            return true;
        }
    }
}
#endif
```

Add the following field to a network component. Select **New → Repeated byte** on both sides in native Unity. Send the initial zeros and then change one element. Expect type 16 first, then type 8 with fallback enabled.

```csharp
[TransSync("lights.mask"), Compressable(Lossless = true, Capacity = 32)]
public byte[] mask = new byte[32];
```

## Contract and failure tests {#contract}

1. Keep mutable buffers in the context, not the shared profile. Report the worst-case body length in `MaxPacketSize`. For a lossy context return a finite nonnegative `MaxError` no higher than requested. Release resources in `Dispose()`; call `Invalidate()` after changing a profile in code.
2. Use the supplied slice. `count` is the valid prefix for `LengthBy`, not the size of the backing buffer. Return false for a short destination or malformed body. Decode to the exact declared type. Test wrong FormatId, a zero count, a truncated body and a receiver with a smaller capacity. An invalid field must not trigger its callback.
3. Test standard fallback, disabled fallback and a receiver missing the provider. Upgrade receivers first. For GPU consumers supply a [matching shader reader](../scripting-api/field-compression.md#shader); registering a C# class does not teach a shader or Udon how to read a new format.

[Field limits and wire format](../scripting-api/field-compression.md) · [Custom packed data](custom-network-packed-data.md)
