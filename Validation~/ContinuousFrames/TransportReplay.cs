#if UNITY_EDITOR && !UDONSHARP && !COMPILER_UDONSHARP
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEditor;
using UnityEngine;
using UnityEngine.Video;

// Local OBS transport control. It is deliberately separate from show CPU measurements.
public static class TransportFixture
{
    static ContinuousFrameValidation.ILoopback Create(bool makeScene=true)
    {
        if(makeScene)ContinuousFrameValidation.CreateScene();
        UnityEngine.Object.FindObjectOfType<ContinuousFrameValidation>().enabled=false;
        return (ContinuousFrameValidation.ILoopback)typeof(ContinuousFrameValidation)
            .GetMethod("CreateNative",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{
                new ContinuousFrameValidation.Case{Name="transport",Codec=0,Width=1280,Height=720,Sample=1,Bytes=743}});
    }
    public static byte[] Packet(int id)
    {
        var packet=new byte[743];
        for(int i=0;i<packet.Length;i++)packet[i]=(byte)(id*13+i*19);
        packet[0]=(byte)id;packet[1]=(byte)(id>>8);packet[2]=(byte)(id>>16);
        for(int i=0;i<3;i++)packet[packet.Length-4+i]=(byte)(255-packet[i]);
        return packet;
    }
    public static void Export()
    {
        try
        {
            string root=Environment.GetEnvironmentVariable("TSMP_TRANSPORT_RESULTS");Directory.CreateDirectory(root);
            var start=new System.Diagnostics.ProcessStartInfo("C:/WINDOWS/ffmpeg.exe",
                "-y -hide_banner -loglevel warning -f rawvideo -pixel_format rgba -video_size 1280x720 -framerate 30 -i pipe:0 -vf vflip -c:v ffv1 -level 3 \""+Path.Combine(root,"source-lossless.mkv")+"\"")
                {UseShellExecute=false,RedirectStandardInput=true,CreateNoWindow=true};
            using(var process=System.Diagnostics.Process.Start(start))
            using(var loop=Create())
            {
                var image=new Texture2D(1280,720,TextureFormat.RGBA32,false,true);
                for(int id=1;id<=1800;id++)
                {
                    loop.Publish(Packet(id));RenderTexture.active=loop.Output;
                    image.ReadPixels(new Rect(0,0,1280,720),0,0);image.Apply(false,false);
                    byte[] raw=image.GetRawTextureData<byte>().ToArray();
                    process.StandardInput.BaseStream.Write(raw,0,raw.Length);
                }
                RenderTexture.active=null;UnityEngine.Object.DestroyImmediate(image);
                process.StandardInput.Close();process.WaitForExit();
                if(process.ExitCode!=0)throw new InvalidOperationException("Lossless fixture encoding failed");
            }
            File.WriteAllText(Path.Combine(root,"export-status.txt"),"PASS 1800 actual TSMPEncoder Luma4 frames, 1280x720, deterministic 743-byte RawBytes field; offline FFV1 lossless fixture; no timing claim\n");
            EditorApplication.Exit(0);
        }
        catch(Exception error){Debug.LogException(error);EditorApplication.Exit(1);}
    }
    public static void Replay()
    {
        ContinuousFrameValidation.CreateScene();
        UnityEngine.Object.FindObjectOfType<ContinuousFrameValidation>().enabled=false;
        new GameObject("OBS transport replay").AddComponent<TransportReplay>();
        EditorApplication.EnterPlaymode();
    }
    public static ContinuousFrameValidation.ILoopback MakeLoop()=>Create(false);
}

public sealed class TransportReplay : MonoBehaviour
{
    IEnumerator Start()
    {
        string root=Environment.GetEnvironmentVariable("TSMP_TRANSPORT_RESULTS");
        Application.targetFrameRate=60;Application.runInBackground=true;QualitySettings.vSyncCount=0;
        // Create() makes a fresh scene: hold this runner through the transition.
        DontDestroyOnLoad(gameObject);
        using(var loop=TransportFixture.MakeLoop())
        {
            var source=new RenderTexture(1280,720,0,RenderTextureFormat.ARGB32,RenderTextureReadWrite.Linear);source.Create();
            var player=gameObject.AddComponent<VideoPlayer>();player.playOnAwake=false;
            player.source=VideoSource.Url;player.url=Environment.GetEnvironmentVariable("TSMP_TRANSPORT_VIDEO");
            player.renderMode=VideoRenderMode.RenderTexture;player.targetTexture=source;
            player.audioOutputMode=VideoAudioOutputMode.None;player.isLooping=false;player.skipOnDrop=false;
            loop.WriteDecoder("sourceTexture",source);loop.WriteDecoder("debugLog",false);
            var target=new GameObject("Transport payload verification").AddComponent<TransportReceiver>();
            target.networkId=1;
            loop.WriteDecoder("bindingTargets",new Component[]{target});
            player.Prepare();float deadline=Time.realtimeSinceStartup+30;
            while(!player.isPrepared&&Time.realtimeSinceStartup<deadline)yield return null;
            if(!player.isPrepared){File.WriteAllText(Path.Combine(root,"replay-status.txt"),"FAIL video preparation timeout");EditorApplication.Exit(1);yield break;}
            player.Play();float started=Time.realtimeSinceStartup;var trace=new List<string>{"seconds,videoFrame,decoderSubmitMs,applied"};
            while((player.isPlaying||player.frame<1)&&Time.realtimeSinceStartup-started<75)
            {
                long ticks=System.Diagnostics.Stopwatch.GetTimestamp();loop.Decode();
                double ms=(System.Diagnostics.Stopwatch.GetTimestamp()-ticks)*1000.0/System.Diagnostics.Stopwatch.Frequency;
                trace.Add(Time.realtimeSinceStartup.ToString("R")+","+player.frame+","+ms.ToString("R",System.Globalization.CultureInfo.InvariantCulture)+","+target.ids.Count);
                yield return null;
            }
            for(int i=0;i<120;i++){loop.Decode();yield return null;}
            File.WriteAllLines(Path.Combine(root,"replay-cpu.csv"),trace);
            File.WriteAllLines(Path.Combine(root,"replay-applications.csv"),new[]{"id,timeSeconds"}.Concat(target.ids.Select((id,i)=>id+","+target.times[i].ToString("R"))));
            File.WriteAllText(Path.Combine(root,"replay-status.txt"),(target.ids.Count>0&&target.corrupt==0?"PASS":"FAIL")+
                " replay delivery only; received="+target.ids.Count+" corrupt="+target.corrupt+"; native synchronous DecodeNow timing excludes async completion CPU\n");
            player.Stop();source.Release();EditorApplication.Exit(target.ids.Count>0&&target.corrupt==0?0:1);
        }
    }
}
public sealed class TransportReceiver : TSMPNetworkBehaviour
{
    public byte[] packet;
    public readonly List<int> ids=new List<int>();
    public readonly List<float> times=new List<float>();
    public int corrupt;
    public override void OnTSMPVariableReceived()
    {
        if(packet==null||packet.Length!=743){corrupt++;return;}
        int id=packet[0]|packet[1]<<8|packet[2]<<16;
        if(!packet.SequenceEqual(TransportFixture.Packet(id)))corrupt++;
        ids.Add(id);times.Add(Time.realtimeSinceStartup);
    }
}
#endif
