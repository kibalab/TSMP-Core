#if UNITY_EDITOR && UDONSHARP && !COMPILER_UDONSHARP
using System;
using System.IO;
using System.Linq;
using K13A.TSMP;
using UdonSharp;
using UdonSharp.Compiler;
using UdonSharpEditor;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using VRC.SDK3.Editor;
using VRC.Editor;
using VRC.SDKBase.Editor;
using VRC.Udon;

// Uses the public SDK local BuildAndTest API only. There is no upload call.
public static class ClientWorldValidation
{
    [InitializeOnLoadMethod]
    static void PreserveManualFixtureBindings()
    {
        // The local loopback has distinct sender/receiver objects with matching
        // wire IDs. Scene-wide auto-discovery would merge the two endpoints.
        // Disable only its editor callbacks in this isolated harness project.
        var type=typeof(K13A.TSMP.Editor.TransSyncBindingBuilder);
        System.Runtime.CompilerServices.RuntimeHelpers.RunClassConstructor(type.TypeHandle);
        const System.Reflection.BindingFlags flags=System.Reflection.BindingFlags.NonPublic|System.Reflection.BindingFlags.Static;
        var queue=(Action)Delegate.CreateDelegate(typeof(Action),type.GetMethod("QueueAutomaticRebuild",flags));
        var run=(EditorApplication.CallbackFunction)Delegate.CreateDelegate(typeof(EditorApplication.CallbackFunction),type.GetMethod("RunQueuedAutomaticRebuild",flags));
        EditorApplication.hierarchyChanged-=queue;EditorApplication.delayCall-=run;
        type.GetField("_rebuildQueued",flags).SetValue(null,true);
    }
    static UdonBehaviour Back(UdonSharpBehaviour value) => UdonSharpEditorUtility.GetBackingUdonBehaviour(value);
    static T Add<T>(string name) where T : UdonSharpBehaviour => (T)UdonSharpUndo.AddComponent(new GameObject(name), typeof(T));
    static TSMPCodec Codec(string name)
    {
        var root=(GameObject)PrefabUtility.InstantiatePrefab(AssetDatabase.LoadAssetAtPath<GameObject>("Packages/com.kibalab.tsmp.codec."+name.ToLowerInvariant()+"/Runtime/Codec_"+name+".prefab"));
        // Use the production setup's native-prefab -> Udon proxy conversion.
        typeof(K13A.TSMP.Editor.SetupPreparation).Assembly.GetType("K13A.TSMP.Editor.CodecInstancePreparation")
            .GetMethod("Prepare").Invoke(null,new object[]{root});
        var codec=root.GetComponent<TSMPCodec>();
        if(Back(codec)==null)throw new InvalidOperationException("Missing codec backing: "+name);
        return codec;
    }
    static RenderTexture Texture(string name, int width, int height)
    {
        var texture = new RenderTexture(width,height,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);
        texture.filterMode=FilterMode.Point;texture.wrapMode=TextureWrapMode.Clamp;texture.name=name;
        AssetDatabase.CreateAsset(texture,"Assets/ClientValidation/"+name+".renderTexture");return texture;
    }
    public static void Prepare()
    {
        try
        {
            Directory.CreateDirectory("Assets/ClientValidation");
            foreach(string name in new[]{"ContinuousFrameProbe","TSMPClientValidation"})
            {
                string path="Assets/ContinuousFrames/"+name+".asset";
                if(AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(path)!=null)continue;
                var asset=ScriptableObject.CreateInstance<UdonSharpProgramAsset>();
                asset.sourceCsScript=AssetDatabase.LoadAssetAtPath<MonoScript>("Assets/ContinuousFrames/"+name+".cs");
                AssetDatabase.CreateAsset(asset,path);
            }
            bool failed=false;Application.LogCallback listener=(message,stack,type)=>{if(type==LogType.Error||type==LogType.Exception)failed=true;};
            Application.logMessageReceived+=listener;
            try{UdonSharpCompilerV1.CompileSync(new UdonSharpCompileOptions{IsEditorBuild=false});}
            finally{Application.logMessageReceived-=listener;}
            if(failed)throw new InvalidOperationException("Client world UdonSharp compile failed");
            EditorSceneManager.OpenScene("Packages/com.vrchat.worlds/Editor/VRCSDK/SDK3/VRCDefaultWorldScene.unity");
            var encoder=Add<TSMPEncoder>("TSMP client encoder");
            var decoder=Add<K13A.TSMP.Udon.TSMPDecoder>("TSMP client decoder");
            var sender=Add<ContinuousFrameProbe>("TSMP client sender");
            var receiver=Add<ContinuousFrameProbe>("TSMP client receiver");
            var driver=Add<TSMPClientValidation>("TSMP client measurement");
            var codec=Codec("Luma4");
            driver.guardCodec=Back(Codec("RGB16"));
            encoder.output=Texture("TSMPSource",1280,720);encoder.autoEncode=false;encoder.sampleSize=1;
            encoder.debugLog=false;encoder.transRpcRepeatFrames=2;encoder.selectedCodec=codec;encoder.selectedCodecUdonTarget=Back(codec);
            encoder.blockExpandMaterial=AssetDatabase.LoadAssetAtPath<Material>("Packages/com.kibalab.tsmp.core/Shaders/TSMPEncoderBlockExpand.mat");
            encoder.luma4EncodeMaterial=Resources.Load<Material>("TSMPEncodeLuma4");
            decoder.sourceTexture=encoder.output;decoder.payloadByteTexture=Texture("TSMPBytes",512,1);decoder.sampleSize=1;
            decoder.readbackPackMaterial=Resources.Load<Material>("TSMPReadbackPack");decoder.applyEveryFrame=false;decoder.debugLog=false;
            decoder.codecHandlers=new[]{codec};decoder.flipY=true;
            sender.networkId=receiver.networkId=1;sender.transRpcEncoder=encoder;
            receiver.showRpcProbe=true;receiver.showDecoder=decoder;
            int size=33;
            var sends=new UdonBehaviour[size];var receives=new UdonBehaviour[size];
            var ids=new ushort[size];var hashes=new uint[size];var types=new byte[size];var names=new string[size];
            sends[0]=Back(sender);receives[0]=Back(receiver);names[0]="packet";ids[0]=1;
            hashes[0]=StableHash.VariableHash(typeof(ContinuousFrameProbe),"packet","continuous-frame");types[0]=(byte)NetworkValueType.RawBytes;
            driver.scalars=new UdonBehaviour[size-1];driver.receiverScalars=new UdonBehaviour[size-1];
            for(int i=1;i<size;i++)
            {
                var a=Add<ContinuousFrameProbe>("Sender scalar "+i);var b=Add<ContinuousFrameProbe>("Receiver scalar "+i);
                a.networkId=b.networkId=(ushort)(i+1);b.scalarProbe=true;
                sends[i]=Back(a);receives[i]=Back(b);ids[i]=(ushort)(i+1);names[i]="intensity";
                hashes[i]=StableHash.VariableHash(typeof(ContinuousFrameProbe),"intensity","intensity");types[i]=(byte)NetworkValueType.Float32;
                driver.scalars[i-1]=sends[i];driver.receiverScalars[i-1]=receives[i];
            }
            encoder.bindingTargets=new Component[0];encoder.bindingUdonTargets=sends;encoder.bindingNetworkIds=ids;
            encoder.bindingVariableHashes=hashes;encoder.bindingValueTypes=types;encoder.bindingFieldNames=names;
            encoder.bindingDirections=new int[size];encoder.bindingPriorities=new int[size];encoder.bindingSendOnChange=new bool[size];encoder.bindingMinSendIntervals=new float[size];
            decoder.bindingTargets=new Component[0];decoder.bindingUdonTargets=receives;decoder.bindingNetworkIds=ids;
            decoder.bindingVariableHashes=hashes;decoder.bindingValueTypes=types;decoder.bindingFieldNames=names;
            decoder.bindingDirections=new int[size];decoder.bindingPriorities=new int[size];
            driver.encoder=Back(encoder);driver.decoder=Back(decoder);driver.sender=Back(sender);driver.receiver=Back(receiver);
            driver.revision=(Environment.GetEnvironmentVariable("TSMP_CLIENT_REVISION")??"unlabelled").Replace(",",";");
            driver.expectEightBitRejection=driver.revision.StartsWith("B");
            foreach(var proxy in UnityEngine.Object.FindObjectsOfType<UdonSharpBehaviour>())
            {
                if(Back(proxy)==null)throw new InvalidOperationException("Unprepared Udon proxy: "+proxy.name);
                UdonSharpEditorUtility.CopyProxyToUdon(proxy,ProxySerializationPolicy.All);
            }
            K13A.TSMP.Editor.SetupPreparation.PrepareAll();
            AssetDatabase.SaveAssets();
            EditorSceneManager.SaveScene(EditorSceneManager.GetActiveScene(),"Assets/ClientValidation/TSMPClient.unity");
            File.WriteAllText("Assets/ClientValidation/prepared.txt","PASS normal serialized Udon world; "+driver.revision);
            EditorApplication.Exit(0);
        }
        catch(Exception error){Debug.LogException(error);EditorApplication.Exit(1);}
    }
    public static async void BuildAndTest()
    {
        System.Reflection.PropertyInfo clients=null;object old=null;
        try
        {
            PreserveManualFixtureBindings();
            var settings=AppDomain.CurrentDomain.GetAssemblies().SelectMany(a=>a.GetTypes()).First(t=>t.Name=="VRCSettings");
            clients=settings.GetProperty("NumClients",System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.Static);
            old=clients.GetValue(null);clients.SetValue(null,1);
            EditorSceneManager.OpenScene("Assets/ClientValidation/TSMPClient.unity");
            if(!UpdateLayers.AreLayersSetup())UpdateLayers.SetupEditorLayers();
            if(!UpdateLayers.IsCollisionLayerMatrixSetup())UpdateLayers.SetupCollisionLayerMatrix();
            EditorWindow.GetWindow<VRCSdkControlPanel>();
            if(!VRCSdkControlPanel.TryGetBuilder<IVRCSdkWorldBuilderApi>(out var builder))throw new InvalidOperationException("SDK builder not available");
            var valid=(bool)builder.GetType().GetMethod("IsValidBuilder").Invoke(builder,new object[]{null});
            if(!valid)throw new InvalidOperationException("SDK world validation failed before build");
            await builder.BuildAndTest();
            File.WriteAllText("Assets/ClientValidation/build-path.txt",SessionState.GetString("VRC.SDK3.Editor_patToLastBuild",""));
            File.WriteAllText("Assets/ClientValidation/built.txt","PASS local BuildAndTest completed");
            for(int i=0;i<80&&System.Diagnostics.Process.GetProcessesByName("VRChat").Length==0;i++)await System.Threading.Tasks.Task.Delay(250);
            File.WriteAllText("Assets/ClientValidation/launch.txt","NumClients="+old+" -> 1 for test; observed VRChat="+(System.Diagnostics.Process.GetProcessesByName("VRChat").Length>0));
            clients.SetValue(null,old);
            EditorApplication.Exit(0);
        }
        catch(Exception error){Debug.LogException(error);EditorApplication.Exit(1);}
        finally{if(clients!=null&&old!=null)clients.SetValue(null,old);}
    }
    public static async void TestLastBuild()
    {
        System.Reflection.PropertyInfo clients=null;object old=null;
        try
        {
            var settings=AppDomain.CurrentDomain.GetAssemblies().SelectMany(a=>a.GetTypes()).First(t=>t.Name=="VRCSettings");
            clients=settings.GetProperty("NumClients",System.Reflection.BindingFlags.Public|System.Reflection.BindingFlags.Static);
            if(clients==null)throw new InvalidOperationException("SDK NumClients setting not found");
            old=clients.GetValue(null);clients.SetValue(null,1);
            EditorSceneManager.OpenScene("Assets/ClientValidation/TSMPClient.unity");
            EditorWindow.GetWindow<VRCSdkControlPanel>();
            if(!VRCSdkControlPanel.TryGetBuilder<IVRCSdkWorldBuilderApi>(out var builder))throw new InvalidOperationException("SDK builder unavailable");
            if(File.Exists("Assets/ClientValidation/build-path.txt"))SessionState.SetString("VRC.SDK3.Editor_patToLastBuild",File.ReadAllText("Assets/ClientValidation/build-path.txt"));
            await builder.TestLastBuild();
            // The SDK's launch work can be deferred beyond the returned Task.
            for(int i=0;i<80&&System.Diagnostics.Process.GetProcessesByName("VRChat").Length==0;i++)await System.Threading.Tasks.Task.Delay(250);
            bool running=System.Diagnostics.Process.GetProcessesByName("VRChat").Length>0;
            File.WriteAllText("Assets/ClientValidation/launch.txt","SDK prior NumClients="+old+"; client process observed="+running);
            if(!running)throw new InvalidOperationException("SDK returned without an observed VRChat process; no client run claimed");
            EditorApplication.Exit(0);
        }
        catch(Exception error){Debug.LogException(error);EditorApplication.Exit(1);}
        finally{if(clients!=null&&old!=null)clients.SetValue(null,old);}
    }
}
#endif
