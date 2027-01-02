# `TSMPCodecCatalog`

`TSMPCodecCatalog` lets a codec package advertise its codec prefabs and package metadata to `TSMPSetup`.

Users should see imported codecs in the Setup Codec tab without manually searching package folders.

## Catalog fields {#catalog-fields}

Use `Assets → Create → TSMP → Codec Catalog`. The asset has three fields. Author and description come from package metadata.

- `packageName`: `com.example.tsmp.codec.mycodec`
- `packageJson`: `package.json` (`TextAsset`)
- `codecPrefabs`: `TSMPCodecMyCodec.prefab` → `TSMPCodecMyCodec` (`TSMPCodec[]`)

## Setup discovery flow {#setup-discovery-flow}

1. `TSMPSetup.RefreshInstalledCodecs()` scans installed catalogs.
2. Catalogs provide codec prefab references.
3. Setup instantiates or reuses codec handlers under the codec root.
4. The selected codec exposes `codecId` to the encoder and decoder.
5. Setup displays package metadata for the selected codec.

## Package authoring rules {#package-authoring-rules}

- Each codec prefab should contain one primary `TSMPCodec`.
- The codec component should expose a stable `codecId`.
- Package metadata should be user-facing and concise.
- Optional codecs should not require Core or the encoder to reference their concrete C# type.

## Troubleshooting {#troubleshooting}

| Problem | Check |
| --- | --- |
| Codec does not appear | The package contains a catalog asset and the prefab reference is assigned. |
| Metadata is empty | The package has readable package data and catalog `packageName` matches it. |
| Wrong codec selected | `TSMPSetup → Codec → Refresh Codecs` |
