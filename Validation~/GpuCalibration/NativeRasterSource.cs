#if !UDONSHARP && !COMPILER_UDONSHARP
using K13A.TSMP;
using K13A.TSMP.Udon;
public sealed class NativeRasterSource : TSMPNetworkBehaviour
{
    [TransSync("native-raster-benchmark", SendOnChange = false)] public byte[] packet;
}
#endif
