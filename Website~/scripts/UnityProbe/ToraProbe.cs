using System;
using System.IO;
using System.Linq;
using K13A.TSMP;
using K13A.TSMP.Udon;
using Kiba.WebInspector.Portable;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

public static class ToraProbe
{
    static GameObject Child(Transform parent, string name)
    {
        var go = new GameObject(name);
        go.transform.SetParent(parent, false);
        return go;
    }

    public static void Run()
    {
        try
        {
            if (!Application.isBatchMode) throw new InvalidOperationException("Run in the disposable batch project.");
            var prefab=AssetDatabase.LoadAssetAtPath<GameObject>("Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab");
            var controller=(GameObject)PrefabUtility.InstantiatePrefab(prefab);
            var root=controller.transform;
            var setup=controller.GetComponent<TSMPSetup>();
            setup.ApplyNow();
            if(setup.codecPrefabs.Length!=4) throw new Exception("Expected all four codec packages.");
            var cube=GameObject.CreatePrimitive(PrimitiveType.Cube);
            cube.name="Sync Cube";cube.transform.SetParent(root,false);
            cube.GetComponent<MeshRenderer>().sharedMaterials=Array.Empty<Material>();
            cube.AddComponent<Rigidbody>();
            cube.AddComponent<TSMPNetworkTransformSync>();
            Child(root,"Animator").AddComponent<TSMPNetworkAnimatorSync>();
            Child(root,"Blend Shapes").AddComponent<TSMPNetworkBlendShapesSync>();
            Child(root,"Toggle").AddComponent<TSMPNetworkGameObjectToggle>().targetObject=cube;
            Child(root,"Timeline").AddComponent<TSMPNetworkTimelineSync>();
            Child(root,"Humanoid").AddComponent<TSMPNetworkHumanoidPoseSync>();
            var sync=Child(root,"Avatar Sync").AddComponent<TSMPNetworkVrchatAvatarPoseSync>();
            var rig=Child(root,"Avatar Rig").AddComponent<TSMPNetworkVrchatAvatarPoseRig>();
            rig.rootTarget=rig.transform;
            sync.avatarPoolRoot=Child(sync.transform,"Avatar Pool").transform;
            Child(root,"Identity").AddComponent<TSMPNetworkIdentity>();
            var debug=Child(root,"Debug Canvas").AddComponent<TSMPDebugCanvas>();
            debug.encoder=(TSMPEncoder)setup.encoder;debug.decoder=(TSMPDecoder)setup.decoder;
            Child(root,"TransSync Debug Canvas").AddComponent<TSMPTransSyncDebugCanvas>().decoder=debug.decoder;
            // Keep ExecuteAlways publishers inactive. This fixture never starts
            // a sender, opens a connection or spawns an FFmpeg process.
            var spout=Child(root,"Spout Output");spout.SetActive(false);
            var output=spout.AddComponent<TSMPSpoutOutput>();
            output.encoder=setup.encoder;output.sourceTexture=setup.encoderOutput;
            var publisher=Child(root,"FFmpeg Publisher");publisher.SetActive(false);
            publisher.AddComponent<TSMPFfmpegRtmpPublisher>().sourceTexture=setup.encoderOutput;
            setup.ApplyNow();
            foreach(var c in controller.GetComponentsInChildren<Component>(true))
                if(c)UnityEditorInternal.InternalEditorUtility.SetIsInspectorExpanded(c,true);
            var data=PortableExporter.Build(controller);
            // UWI 0.6 omits native enum names. Include the active Editor's
            // metadata for enum constants and constrained ToString() calls.
            foreach (var entry in data["il"]["types"])
            {
                string name=(string)entry["name"];
                if (!(bool)entry["isEnum"] || !name.StartsWith("UnityEngine.", StringComparison.Ordinal)) continue;
                var type=AppDomain.CurrentDomain.GetAssemblies().Select(a=>a.GetType(name,false)).FirstOrDefault(t=>t!=null);
                if (type==null || !type.IsEnum) continue;
                entry["enumStorage"]=Enum.GetUnderlyingType(type).FullName;
                entry["enumNames"]=JArray.FromObject(Enum.GetNames(type));
                entry["enumValues"]=JArray.FromObject(Enum.GetValues(type).Cast<object>().Select(v=>Enum.Format(type,v,"D")));
            }
            Directory.CreateDirectory("Results");
            File.WriteAllText("Results/inspector.json",data.ToString(Formatting.None));
            Debug.Log("ToraProbe exported "+data["objects"].Count()+" entities.");
            EditorApplication.Exit(0);
        }
        catch(Exception error){Debug.LogException(error);EditorApplication.Exit(1);}
    }
}
