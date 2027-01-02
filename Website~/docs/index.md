# Trans Sync Media Protocol

:::choice platform required
::case unity
TSMP encodes scene data such as object positions and poses into texture frames. A second Unity scene reads those frames to reproduce the motion.

[About TSMP](./intro.md) · [Install with UPM](./getting-started/installation.md?platform=unity)
::case vrchat
TSMP encodes object positions and avatar poses into texture frames. A VRChat world can read those frames from a video stream to reproduce the motion.

[About TSMP](./intro.md) · [Install with VPM](./getting-started/installation.md?platform=vrchat)
:::

**[Quickstart](./getting-started/quickstart.md)**  
Add the controller prefab, select Luma4 and send your first frame.

**[TSMPSetup](./components/setup.md)**  
Connect the encoder and decoder, select a codec and check the network IDs.

**[Developer guide](./developer/index.md)**  
Implement a network behaviour, a codec or a shader decoder.

[Compression guide](guides/compression.md) · [Writing a compression provider](developer/compression.md)
