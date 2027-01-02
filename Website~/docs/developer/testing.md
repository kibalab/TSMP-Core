# Developer testing

Use this checklist when changing TSMP runtime code, adding a network behaviour, or adding a codec.

Testing should cover two things separately:

- Unity import and UdonSharp compile health.
- Runtime frame behaviour through a real texture path.

## Static checks {#static-checks}

Run Unity C# builds where project files are available:

```powershell
dotnet build .\K13A.TSMP.Core.csproj --no-restore
dotnet build .\K13A.TSMP.Core.Editor.csproj --no-restore
```

These checks do not replace Unity import or UdonSharp compile, but they catch many C# reference issues early.

## Unity checks {#unity-checks}

:::choice platform required
::case unity
- Unity imports without missing scripts.
- `TSMPSetup` can refresh codecs.
- Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.
- Sample prefab references remain valid.
- Encoder and decoder inspectors show expected diagnostics.
- Luma4 appears in the Codec tab.
::case vrchat
- Unity imports without missing scripts.
- UdonSharp compile succeeds.
- `TSMPSetup` can refresh codecs.
- Setup refreshes bindings before Play and build. Check the IDs in `TSMPSetup → Debug`.
- Sample prefab references remain valid.
- Encoder and decoder inspectors show expected diagnostics.
- Luma4 appears in the Codec tab.
:::

## Runtime smoke test {#runtime-smoke-test}

:::choice platform required
::case unity
Run the [Cube test](../getting-started/quickstart.md) from a UI Button. Then run [ChatChannel](../scripting-api/transsync.md#key) with a mixed-language string. Verify the received text, not the input field.
::case vrchat
Compile all UdonSharp programs and run the [Cube test](../getting-started/quickstart.md) with Interact in a local world build. A successful Unity C# compile does not check Udon API exposure.
:::

## Protocol tests {#protocol-tests}

Send a [compressed field](compression.md#contract), then a standard fallback at the same hash. Confirm callbacks see the declared type. A wrong format must not replace the last good value. Repeat in a Player to detect provider stripping.

- Valid frame header passes CRC validation.
- Mutated header byte fails CRC validation.
- Empty `VariableState` messages are not counted.
- RPC-only frames are encoded.
- Payload copy/FEC references are not reintroduced.
- Payload capacity boundaries reject oversized frames.

## Codec tests {#codec-tests}

- Header region decodes correctly.
- Payload capacity matches actual writable data.
- Payload start row matches decoder shader expectations.
- Codec option bytes survive the header.
- Unused output area is cleared or ignored.
- Decode works after texture transport through the target capture path.

## Regression checklist {#regression-checklist}

Before releasing, test:

:::choice platform required
::case unity
- Core plus Luma4 default install.
- Editor-time encoding.
- Unity Play mode encoding and decoding.
- OBS/Spout loopback if the release changes transport, codec, or shader behaviour.
::case vrchat
- Core plus Luma4 default install.
- Editor-time encoding.
- Unity Play mode encoding and decoding.
- Uploaded VRChat runtime.
- OBS/Spout loopback if the release changes transport, codec, or shader behaviour.
:::
