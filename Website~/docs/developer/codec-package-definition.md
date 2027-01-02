# Codec package definition

A custom codec package should be installable on its own and discovered by `TSMPSetup` after import. Core should not reference the codec's concrete C# classes.

## Package identity {#package-identity}

Use your own reverse domain and author. This example targets Core 1.3.0.

```json
{
  "name": "com.example.tsmp.codec.mycodec",
  "displayName": "TSMP Codec MyCodec",
  "version": "1.0.0",
  "unity": "2022.3",
  "author": { "name": "Example" },
  "description": "Encodes one grayscale byte per block.",
  "dependencies": { "com.kibalab.tsmp.core": "1.3.0" },
  "vpmDependencies": { "com.kibalab.tsmp.core": ">=1.3.0" }
}
```

:::choice platform required
::case unity
UPM: pin Core in `dependencies`. A local project must also resolve Core and its dependencies.
::case vrchat
VPM: specify supported Core versions in `vpmDependencies`. Include a UdonSharp assembly definition for the runtime assembly.
:::

## Recommended package contents {#recommended-package-contents}

| Path | Contents |
| --- | --- |
| `Runtime` | Codec component, runtime helpers, shaders, materials, prefabs. |
| `Editor` | Optional codec editor or setup helpers. |
| `Samples` | Example scene or prefab for users to import. |
| `package.json` | Package metadata. |
| `README.md` | Short user-facing usage summary. |
| `CHANGELOG.md` | Version changes. |
| `LICENSE.md` | License text. |

## Assembly rules {#assembly-rules}

- Runtime assembly should depend on `K13A.TSMP.Core`.
- Editor assembly should depend on runtime assembly and Unity editor assemblies.
- UdonSharp-compatible scripts should be in assemblies that UdonSharp can compile.
- Avoid references from Core to optional codec assemblies.

## Catalog rule {#catalog-rule}

Add a `TSMPCodecCatalog` asset or prefab reference that lists codec prefabs. Setup uses it to populate the Codec tab.

The codec prefab should include:

- One `TSMPCodec` component.
- Encode/decode materials.
- Any codec-specific settings with clear inspector names.

## Versioning rule {#versioning-rule}

Changing byte layout, shader symbol mapping, or `codecId` compatibility is a breaking codec change. Use semantic versioning and explain migration in the changelog.
