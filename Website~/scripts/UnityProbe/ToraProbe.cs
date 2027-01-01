using System;
using System.IO;
using System.Linq;
using K13A.TSMP;
#if !TSMP_ARCHIVE
using K13A.TSMP.Compression;
#endif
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

#if !TSMP_ARCHIVE
    static T Profile<T>(string name) where T : TSMPCompressionProfile
    {
        var path = "Assets/" + name + ".asset";
        var existing = AssetDatabase.LoadAssetAtPath<T>(path);
        if (existing) return existing;
        var profile = ScriptableObject.CreateInstance<T>();
        AssetDatabase.CreateAsset(profile, path);
        return profile;
    }

    static void CaptureCompression(JObject data, GameObject root, TSMPCompressionProfile[] profiles)
    {
        var assets = PortableExporter.Build(profiles[0], profiles.Skip(1).ToArray());
        data["compressionProfiles"] = new JArray(profiles.Select(p => {
            var item = assets["objects"].Single(o => (int)o["id"] == p.GetInstanceID());
            return new JObject {
                ["id"] = item["id"], ["name"] = item["name"], ["type"] = item["type"],
                ["fields"] = new JArray(item["fields"].Where(f => !(bool)f["hidden"] && (string)f["name"] != "m_Script"))
            };
        }));
        foreach (var behaviour in root.GetComponentsInChildren<TSMPNetworkBehaviour>(true))
        {
            var type = behaviour.GetType();
            var cache = TransSyncMetadata.GetOrCreate(null, type);
            var fields = cache.Fields.Where(f => f.Compression != null).ToArray();
            var packet = type.GetField("compression")?.FieldType;
            var compatible = profiles.Where(p => packet != null && packet.IsInstanceOfType(p)).ToArray();
            if (fields.Length == 0 && compatible.Length == 0) continue;
            var item = data["objects"].Single(o => (int)o["id"] == behaviour.GetInstanceID());
            var preferred = CompressionProviders.FindDefault<TSMPFieldCompression>(cache.PreferredCompression);
            item["compressionMenu"] = JObject.FromObject(new {
                packet = compatible.Select(p => p.GetInstanceID()),
                preferred = preferred ? CompressionProviders.Get(preferred.GetType()).DisplayName : null,
                fields = fields.Select(f => new {
                    key = f.Key, label = ObjectNames.NicifyVariableName(f.FieldInfo.Name),
                    maxBytes = f.Compression.MaxBytes > 0 ? f.Compression.MaxBytes : ushort.MaxValue,
                    profiles = profiles.OfType<TSMPFieldCompression>().Where(p => p.Supports(f.ValueType)).Select(p => p.GetInstanceID())
                })
            });
        }
    }

#endif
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
#if !TSMP_ARCHIVE
            Child(root,"Stage Lights").AddComponent<K13A.TSMP.Examples.StageLightSync>();
            Child(root,"Transform Array").AddComponent<TSMPNetworkTransformArraySync>().targets=new[]{cube.transform};
#endif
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
#if !TSMP_ARCHIVE
            var profiles = new TSMPCompressionProfile[] {
                Profile<ANDCPoseCompression>("ANDC Pose"),
                Profile<ANDCArrayCompression>("ANDC Arrays"),
                Profile<ANDCFieldCompression>("ANDC Fields")
            };
            CaptureCompression(data, controller, profiles);
#endif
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
