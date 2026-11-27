#if UDONSHARP || COMPILER_UDONSHARP
using UdonSharp;
using UnityEngine;
using VRC.Udon;

// Normal serialized UdonBehaviours in a local SDK world, with no VM replacement.
// Timers below cover synchronous SendCustomEvent only, not asynchronous readback.
[UdonBehaviourSyncMode(BehaviourSyncMode.None)]
public sealed class TSMPClientValidation : UdonSharpBehaviour
{
    public string revision;
    public UdonBehaviour encoder, decoder, sender, receiver;
    public UdonBehaviour guardCodec;
    public bool expectEightBitRejection;
    public UdonBehaviour[] scalars, receiverScalars;
    public float warmupSeconds = 10, observationSeconds = 60;
    private const int Capacity = 16000;
    private float begin, end, due, nextDrain;
    private int sequence, frameSamples, schedulerMisses, attempted, accepted, encodeFailures;
    private bool ready, finished, draining;
    private float[] sent = new float[Capacity], published = new float[Capacity];
    private float[] frameTimes = new float[Capacity], encodeMs = new float[Capacity], decodeSubmitMs = new float[Capacity];
    private int[] cueIds = new int[Capacity];
    private bool[] cueAccepted = new bool[Capacity];

    private void Start()
    {
        // Wait for normal Udon Start/OnEnable of the serialized package behaviours.
        SendCustomEventDelayedSeconds(nameof(Begin), 3);
    }
    public void Begin()
    {
        CheckGuard(8,4);CheckGuard(4,8);CheckGuard(8,8);
        receiver.SetProgramVariable("appliedIds", new int[Capacity]);
        receiver.SetProgramVariable("appliedTimes", new float[Capacity]);
        receiver.SetProgramVariable("receivedCueIds", new int[Capacity]);
        receiver.SetProgramVariable("receivedCueTimes", new float[Capacity]);
        begin = Time.realtimeSinceStartup + warmupSeconds;
        end = begin + observationSeconds;
        due = Time.realtimeSinceStartup;
        ready = true;
        Debug.Log("TSMPCLIENT,begin," + revision + "," + begin.ToString("R") + "," + end.ToString("R"));
    }
    private void CheckGuard(int r,int g)
    {
        guardCodec.SetProgramVariable("rBits",r);guardCodec.SetProgramVariable("gBits",g);guardCodec.SetProgramVariable("bBits",4);
        guardCodec.SetProgramVariable("encoderRequestWidth",640);guardCodec.SetProgramVariable("encoderRequestHeight",360);guardCodec.SetProgramVariable("encoderRequestBlockSize",8);
        guardCodec.SendCustomEvent("OnTSMPEncoderQuery");
        int[] query=(int[])guardCodec.GetProgramVariable("encoderQueryValues");
        var pixels=new Color32[3600];for(int i=0;i<pixels.Length;i++)pixels[i]=new Color32(11,12,13,255);
        guardCodec.SetProgramVariable("encoderPixels",pixels);guardCodec.SetProgramVariable("encoderPixelsAreBlocks",true);
        guardCodec.SetProgramVariable("encoderPayloadBytes",new byte[]{1,2,3});guardCodec.SetProgramVariable("encoderPayloadByteCount",3);
        guardCodec.SendCustomEvent("OnTSMPEncoderWritePayload");
        bool wrote=(bool)guardCodec.GetProgramVariable("encoderWriteResult");
        bool unchanged=true;
        for(int i=0;i<pixels.Length;i++)if(pixels[i].r!=11||pixels[i].g!=12||pixels[i].b!=13||pixels[i].a!=255)unchanged=false;
        // Query index is a shared protocol constant; scene setup supplies the expected index.
        int capacity=query[K13A.TSMP.EncoderCodecRuntime.QueryPayloadCapacityBytes];
        bool ok=expectEightBitRejection?capacity==0&&!wrote&&unchanged:capacity>0&&wrote&&!unchanged;
        Debug.Log("TSMPCLIENTGUARD,"+revision+","+r+","+g+","+capacity+","+wrote+","+unchanged+","+ok);
        if(!ok)Debug.LogError("TSMPCLIENT guard mismatch");
    }
    private void Update()
    {
        if (!ready || finished) return;
        float now = Time.realtimeSinceStartup;
        bool measured = now >= begin && now < end;
        if (now < end + 1 && now >= due)
        {
            int skipped = Mathf.Max(0, Mathf.FloorToInt((now - due) * 30));
            for (int i = 0; i < skipped; i++)
                if (due + i / 30f >= begin && due + i / 30f < end) schedulerMisses++;
            due += (skipped + 1) / 30f;
            sequence++;
            if (sequence >= Capacity) { Debug.LogError("TSMPCLIENT capacity exhausted"); finished = true; return; }
            var packet = new byte[8];
            packet[0] = (byte)sequence; packet[1] = (byte)(sequence >> 8); packet[2] = (byte)(sequence >> 16);
            packet[4] = (byte)(255 - packet[0]); packet[5] = (byte)(255 - packet[1]); packet[6] = (byte)(255 - packet[2]);
            sender.SetProgramVariable("packet", packet);
            for (int i = 0; i < scalars.Length; i++)
                scalars[i].SetProgramVariable("intensity", ((sequence * 13 + 19 * i) % 101) / 100f);
            if ((sequence - 1) % 3 == 0)
            {
                attempted++;
                sender.SetProgramVariable("showQueueId", attempted);
                sender.SendCustomEvent("QueueShowRpc");
                bool ok = (bool)sender.GetProgramVariable("lastQueueAccepted");
                cueIds[attempted] = attempted; cueAccepted[attempted] = ok;
                if (ok) accepted++;
            }
            sent[sequence] = Time.realtimeSinceStartup;
            uint previous=(uint)encoder.GetProgramVariable("frameIndex");
            encoder.SendCustomEvent("EncodeNow");
            if((uint)encoder.GetProgramVariable("frameIndex")!=previous+1)encodeFailures++;
            published[sequence] = Time.realtimeSinceStartup;
        }
        if (now >= end + 1)
        {
            if (!draining) { draining = true; encoder.SetProgramVariable("autoBuildVariablesFromBindings", false); nextDrain = now; }
            int pending = (int)encoder.GetProgramVariable("queuedRpcCount");
            if (pending > 0 && now >= nextDrain) { encoder.SendCustomEvent("EncodeNow"); nextDrain = now + 1 / 30f; }
            if ((pending == 0 && !(bool)decoder.GetProgramVariable("readbackInFlight") && now >= end + 2) || now >= end + 11)
            { Finish(); return; }
        }
        float submit = Time.realtimeSinceStartup;
        decoder.SendCustomEvent("DecodeNow");
        if (measured && frameSamples < Capacity)
        {
            frameTimes[frameSamples] = now;
            encodeMs[frameSamples] = sequence > 0 && sent[sequence] >= now ? (published[sequence] - sent[sequence]) * 1000 : 0;
            decodeSubmitMs[frameSamples] = (Time.realtimeSinceStartup - submit) * 1000;
            frameSamples++;
        }
    }
    private void Finish()
    {
        finished = true;
        // Include deadlines after the last Update when a stall spans the window end.
        while (due < end) { if (due >= begin) schedulerMisses++; due += 1 / 30f; }
        int count = (int)receiver.GetProgramVariable("appliedCount");
        int corrupt = (int)receiver.GetProgramVariable("corruptCount");
        int[] ids = (int[])receiver.GetProgramVariable("appliedIds");
        float[] times = (float[])receiver.GetProgramVariable("appliedTimes");
        int rpcCount = (int)receiver.GetProgramVariable("receivedCueCount");
        int[] rpcIds = (int[])receiver.GetProgramVariable("receivedCueIds");
        float[] rpcTimes = (float[])receiver.GetProgramVariable("receivedCueTimes");
        int scalarErrors = 0;
        int latest = count > 0 ? ids[count - 1] : 0;
        for (int i = 0; i < receiverScalars.Length; i++)
            if ((int)receiverScalars[i].GetProgramVariable("appliedCount") != count ||
                Mathf.Abs((float)receiverScalars[i].GetProgramVariable("intensity") - ((latest * 13 + 19 * i) % 101) / 100f) > .0001f) scalarErrors++;
        Debug.Log("TSMPCLIENT,scope,synchronous event submission only; async callback CPU excluded; diagnostic float clock");
        Debug.Log("TSMPCLIENT,summary," + revision + "," + sequence + "," + count + "," + corrupt + "," + schedulerMisses + "," + attempted + "," + accepted + "," + rpcCount + "," + encoder.GetProgramVariable("queuedRpcCount") + "," + scalarErrors+","+encodeFailures);
        for (int i = 1; i <= sequence; i++) Debug.Log("TSMPCLIENT,pub," + i + "," + sent[i].ToString("R") + "," + published[i].ToString("R"));
        for (int i = 0; i < count; i++) Debug.Log("TSMPCLIENT,app," + ids[i] + "," + times[i].ToString("R"));
        for (int i = 1; i <= attempted; i++) Debug.Log("TSMPCLIENT,cue," + cueIds[i] + "," + cueAccepted[i]);
        for (int i = 0; i < rpcCount; i++) Debug.Log("TSMPCLIENT,rpc," + rpcIds[i] + "," + rpcTimes[i].ToString("R"));
        for (int i = 0; i < frameSamples; i++) Debug.Log("TSMPCLIENT,cpu," + frameTimes[i].ToString("R") + "," + encodeMs[i].ToString("R") + "," + decodeSubmitMs[i].ToString("R"));
        Debug.Log("TSMPCLIENT,end," + revision);
    }
}
#endif
