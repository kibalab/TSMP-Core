// Run only in the isolated ToraProbe project. Capture the EditorWindow that
// is outside the Inspector runtime. The mesh and both renderers are real bake results.
using System;
using System.IO;
using System.Linq;
using System.Reflection;
using K13A.TSMP;
using K13A.TSMP.Editor;
using K13A.TSMP.Udon;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

public static class BakeWindowCapture
{
    const BindingFlags Instance = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance;
    static readonly Type Host = typeof(EditorWindow).Assembly.GetType("UnityEditor.GUIView");
    static HumanoidSkinBakeWindow window;
    static object parent;
    static double next;
    static int frames;

    static void Set(string name, object value)
        => typeof(HumanoidSkinBakeWindow).GetField(name, Instance).SetValue(window, value);

    public static void Run()
    {
        if (!Application.isBatchMode || !Application.dataPath.Contains("tora-probe-"))
            throw new InvalidOperationException("Use a batch ToraProbe project.");
        try
        {
            var model = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/shapell.fbx");
            var rig = Object.Instantiate(model).GetComponentInChildren<Animator>();
            rig.name = "Receiver";
            var body = rig.GetComponentsInChildren<SkinnedMeshRenderer>(true)
                .Where(r => r.sharedMesh && r.sharedMesh.boneWeights.Length > 0)
                .OrderByDescending(r => r.sharedMesh.vertexCount).First();
            var native = new[] {rig.GetBoneTransform(HumanBodyBones.LeftLowerArm)};
            var sender = new GameObject("Sender").AddComponent<TSMPNetworkHumanoidPoseSync>();
            sender.networkId = 37;
            var decoder = new GameObject("Decoder").AddComponent<TSMPDecoder>();
            decoder.shaderChannel = ShaderReceiveChannel.Channel0;
            var path = AssetDatabase.GenerateUniqueAssetPath("Assets/Receiver Skin.asset");
            var baked = HumanoidSkinBaker.Bake(rig,body,0,37,3,path,native);
            if (!body.enabled || !baked) throw new Exception("Expected a mixed bake");
            window = ScriptableObject.CreateInstance<HumanoidSkinBakeWindow>();
            Set("_animator",rig);
            Set("_mesh",body);
            Set("_nativeBoneRoots",native);
            Set("_sender",sender);
            Set("_decoder",decoder);
            Set("_lastBake",baked);
            Set("_lastNative",body);
            Set("_lastMesh",baked.GetComponent<MeshFilter>().sharedMesh);
            window.titleContent = new GUIContent("Humanoid GPU Skin");
            window.position = new Rect(20, 20, 552, 480);
            window.Show();
            window.position = new Rect(20, 20, 552, 480);
            parent = typeof(EditorWindow).GetField("m_Parent",Instance).GetValue(window);
            EditorApplication.update += Draw;
            next = EditorApplication.timeSinceStartup + 0.6;
        }
        catch(Exception e) { Debug.LogException(e); EditorApplication.Exit(2); }
    }

    static void Draw()
    {
        if (EditorApplication.timeSinceStartup < next) return;
        next = EditorApplication.timeSinceStartup + 0.3;
        try
        {
            var roots = (SerializedProperty)typeof(HumanoidSkinBakeWindow).GetField("_roots",Instance).GetValue(window);
            roots.isExpanded = true;
            window.Repaint();
            Host.GetMethod("RepaintImmediately", Instance, null, Type.EmptyTypes, null)?.Invoke(parent,null);
            if (++frames < 6) return;
            EditorApplication.update -= Draw;
            int w = (int)window.position.width, h = (int)window.position.height;
            var old = RenderTexture.active;
            var rt = RenderTexture.GetTemporary(w,h,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.sRGB);
            var view = RenderTexture.GetTemporary(rt.descriptor);
            var tex = new Texture2D(w,h,TextureFormat.RGB24,false);
            try
            {
                Host.GetMethod("GrabPixels", Instance, null, new[]{ typeof(RenderTexture),typeof(Rect) },null)
                    .Invoke(parent,new object[]{view,new Rect(0,0,w,h)});
                var mat = EditorGUIUtility.Load("SceneView/BlitSceneViewCapture.mat") as Material;
                if(mat) Graphics.Blit(view,rt,mat);
                else Graphics.Blit(view,rt);
                RenderTexture.active = rt;
                tex.ReadPixels(new Rect(0,0,w,h),0,0);
                tex.Apply();
                File.WriteAllBytes("Results/bake-results.png",tex.EncodeToPNG());
            }
            finally
            {
                RenderTexture.active = old;
                RenderTexture.ReleaseTemporary(rt);
                RenderTexture.ReleaseTemporary(view);
                Object.DestroyImmediate(tex);
            }
            window.Close();
            EditorApplication.Exit(0);
        }
        catch(Exception e) { Debug.LogException(e); EditorApplication.Exit(2); }
    }
}
