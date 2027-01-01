# GPU skinning for a humanoid receiver

Use this for a **visual copy** of a performer in a world. The sender uses the regular `TSMPNetworkHumanoidPoseSync`; the receiver renders a baked MeshRenderer from the [shader channel](./shader-receive.md). It does not move scene bones, colliders or attachments. Keep the CPU receiver when other components need those transforms.

## Bake the receiver {#bake-the-receiver}

For [compressed poses](compression.md#choose) select the sender's pose profile and root space in the bake window. Re-bake after changing the model, tolerance or root space. Leave Blend Shapes on **None**: the built-in expression pass reads standard v1, not compressed arrays.

1. Enable a **Shader Channel** on the receiving decoder. The decoder and codec must already receive valid frames.
2. In Edit Mode, place the receiver's valid Humanoid Animator in its rest pose. Select a child SkinnedMeshRenderer. Its model must have **Read/Write Enabled**, exposed bone transforms and at most four weights per vertex. All weighted bones must be at or below Hips. Use positive uniform scale on the Animator and its parents, and on the transforms between the Animator and Hips.
3. Open **TSMP → Bake Humanoid GPU Skin**, or **Bake Humanoid GPU Skin** in the decoder Inspector to preselect that decoder. Choose the receiving Animator and Source Renderer. Assign the sender pose component and decoder to read their Network ID and shader channel, or leave either reference empty and enter the corresponding value manually (for example, when the sender is in a different project). The values are baked into the asset; re-bake if the sender ID or channel changes. Set **Motion Margin** to cover the performer's travel on each side of the mesh (Animator-local units). With World root motion, put the receiver near the stage. Unity culls against these fixed bounds, not the animated vertices.
4. Click **Bake GPU Skin** and choose a new asset under Assets. Save the scene. Use **Select** under **Last Bake** to locate the GPU renderer, the retained renderer (for a mixed bake), or the baked mesh. A GPU-only bake disables the source renderer; a mixed bake keeps it enabled with just the retained triangles. Neither modifies the imported model asset. Repeat for additional meshes. Keep the generated object at its identity local transform; do not mark it for static batching.
5. Play the sender animation. Both Local and World Hips motion are supported. No receiving pose component is required. Disable a redundant CPU receiver or set its receive mode to **None** if it serves no other purpose.

Bake each part as usual. The first bake creates a separate `… Pose.asset` beside the mesh. Keep its generated renderer under the receiver Animator while baking the other parts. When the shader channel, sender ID, root space and compression settings match, they reuse that pose automatically. Keep the pose asset and its `.meta` file even if you remove the first mesh. Older bakes still work; re-bake the parts from their original renderers to enable sharing.

Each mesh keeps its own rig, skin matrices, materials and optional expression data. The default opaque Built-in shader copies the albedo texture, tiling/offset and tint, **not** the full source shader. Re-bake after changing rig hierarchy, weights or rest pose. Use Edit → Undo immediately to restore the scene objects and original renderer assignments. Generated assets remain in the Project.

## What is animated? {#what-is-animated}

The GPU decodes `humanoid.pose` once per shared pose and builds a matrix palette per mesh. For example, a body and two outfits use one pose palette and three matrix palettes. Sharing saves decoding work, not bandwidth. The material deforms positions, normals and tangents without per-bone Udon writes or skinning readbacks. The decoder still performs its normal frame validation and readback.

Selected humanoid rotations are applied discretely. Unselected and non-humanoid joints keep their baked local transforms. An omitted pose field retains the last received pose; an unavailable channel or an unsupported pose packet leaves the skeleton at rest. Expressions are independent. The shader does not drive the VRChat player pool, simulate physics or perform CPU receive interpolation.

## Stream facial expressions {#stream-facial-expressions}

1. On the sending face renderer, configure `TSMPNetworkBlendShapesSync` and select only the keys to transmit (for example, Blink and MouthOpen).
2. In **Bake Humanoid GPU Skin**, assign that component to **BlendShape Sender**. If the sender is in another project, use a sender prefab with the same mesh and selection, and verify **BlendShape Network ID** against the live sender. The pose and expression IDs can differ; both fields must arrive on the selected decoder channel.
3. Bake the receiver's face mesh. Every selected key must exist there under the same **name**, but key order and vertex topology can differ. Re-bake after changing the sender index mapping, selected keys, ID or receiver shapes. Leave the sender empty for a pose-only bake with no additional pass.

Weights are discrete integers from 0 to 100. The shader applies the receiver's shape frames before skinning, including intermediate frames with increasing positive weights. If a whole field is omitted, its last value is retained; if a key is absent in a new packet, its GPU weight is zero. An unavailable or malformed field gives a neutral expression without disabling the pose. One extra weight texture is updated per expression-enabled bake; each vertex reads only its own baked deltas.

In a mixed bake, this animates only the generated MeshRenderer. To animate the retained triangles as well, keep a native expression receiver or animation on the original SkinnedMeshRenderer. The native network receiver matches by **index**, not by name.

## Exclude bones from outgoing poses {#exclude-bones-from-outgoing-poses}

On the sender's `TSMPNetworkHumanoidPoseSync`, add roots below Hips to **Excluded Send Bone Roots**. Each root and its descendants are omitted from outgoing poses. For example, choose HairRoot instead of Head to keep head tracking. This works without physics or GPU skinning. The receiver needs no matching list: its rig map still decides which incoming bones to apply. Each omitted mapped rotation saves 6 bytes per pose; unmapped helpers were never sent.

**Rendering is a separate choice.** If a receiver uses animation, constraints or physics on part of a mesh, add the corresponding **receiver-side** bones to **Keep on Skinned Renderer** when baking. Triangles with any weight in those subtrees stay on the original renderer with their weights, material slots and BlendShape frames. Leave it empty for GPU-only skinning; do not bake an entirely native accessory.

If those bones must follow streamed anchors, drive their actual ancestors and the non-excluded bones influencing the boundary with a **Discrete** CPU pose receiver bound to the sender ID. CPU and shader updates are not frame-locked. To change a baked partition, restore the original mesh and remove the generated renderer before baking again. Changing the send list needs no re-bake; after reparenting bones at runtime, call `InvalidateReceiveRig()`.

Each side of a split bake keeps only material slots with triangles, in their original order. Extra layers on the original last submesh stay on the side(s) that contain those triangles. If an animation or script changes materials by slot index, update its indices for the baked renderer. Restore the original material list as well as the mesh before re-baking. Existing bakes are not modified automatically.

## Custom materials {#custom-materials}

Use the generated skin palette on your material's `_TSMPSkinPalette` 2D property, disable batching, and apply skinning in every pass that draws geometry (including shadows). UV3 and UV4 on the **baked copy** contain bone indices and weights. Call the helper before transforming vertices to clip space:

For expressions, copy the generated material's `_TSMPShapeWeights` and `_TSMPShapeDeltas` textures and enable `TSMP_BLEND_SHAPES` on the material. UV2.xy is preserved; UV2.zw locates the vertex's sparse deltas.

```hlsl
#pragma target 3.5
#pragma shader_feature_local _ TSMP_BLEND_SHAPES
#include "Packages/com.kibalab.tsmp.core/Shaders/TSMPSkinning.cginc"

void vert(inout appdata_full v)
{
    float3 p = v.vertex.xyz;
    TSMPApplyBlendShapes(p, v.normal, v.tangent, v.texcoord1.zw);
    TSMPSkinVertex(p, v.normal, v.tangent, v.texcoord2, v.texcoord3);
    v.vertex.xyz = p;
}
```
