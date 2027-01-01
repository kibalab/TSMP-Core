# Texture Stream Messaging Protocol

[Read the docs](./intro.md) · [Quickstart](./getting-started/quickstart.md)

:::choice platform required
::case unity
TSMP sends structured runtime data between Unity scenes through rendered texture frames.

[Installation · UPM](./getting-started/installation.md?platform=unity)
::case vrchat
TSMP transports structured runtime data through rendered texture frames, with UdonSharp-compatible encoder, decoder, network behaviours, and a default Luma4 texture path.

[Installation · VPM](./getting-started/installation.md?platform=vrchat)
:::

**[VRChat-first runtime](./components/network-behaviour.md)**  
Encode UdonSharp state into a visible texture stream and decode it back into TSMP network behaviours.

**[Luma4 default path](./codecs/overview.md)**  
Start with the included Luma4 codec and verify the texture transport before changing advanced settings.

**[Operational tooling](./components/setup.md)**  
Setup, codec discovery, debug canvas, and troubleshooting docs are part of the workflow.
