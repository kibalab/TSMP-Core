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
