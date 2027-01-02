# Package layout

:::choice platform required
::case unity
Install Core and Luma4 through Unity Package Manager.
::case vrchat
Most users should install the default `TSMP` package from the VPM repository. It brings in the required runtime and the default Luma4 codec.
:::

## Default package {#default-package}

The VPM bundle `com.kibalab.tsmp` installs Core and Luma4 together. For UPM, follow [Installation](installation.md) instead.

## Core package {#core-package}

`com.kibalab.tsmp.core` provides Setup, the encoder, decoder, network components and diagnostics. Its package dependency is `com.kibalab.tsmp.compression.andc`, which installs `com.kibalab.andc`. Installing these packages does not enable compression on your fields.

## Luma4 codec package {#luma4-codec-package}

`com.kibalab.tsmp.codec.luma4` depends on Core, not the reverse. Keep the Luma4 handler (ID 0) on the decoder even when another codec encodes the payload: it reads the header.

## Samples {#samples}

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`
