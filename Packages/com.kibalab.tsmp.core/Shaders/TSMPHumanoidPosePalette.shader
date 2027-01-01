Shader "Hidden/TSMP/Humanoid Pose Palette"
{
    Properties { _Field ("Channel, network ID, hash low/high", Vector) = (0,0,0,0) }
    SubShader
    {
        Cull Off ZTest Always ZWrite Off
        Pass
        {
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex CustomRenderTextureVertexShader
            #pragma fragment frag
            #include "UnityCustomRenderTexture.cginc"
            #include "TSMPHumanoidPose.cginc"
            float4 _Field;

            float4 frag(v2f_customrendertexture i) : SV_Target
            {
                TSMPByteView v;
                uint hash = (uint)_Field.z | ((uint)_Field.w << 16);
                if (!TSMPTryGetBytes((uint)_Field.x, (uint)_Field.y, hash, v)) return 0;
                return TSMPReadStandardPose(v, (uint)i.vertex.x);
            }
            ENDCG
        }
    }
}
