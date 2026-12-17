using System;
using UdonSharp;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using VRC.SDK3.Components;
using VRC.Udon.ProgramSources;

[InitializeOnLoad]
public static class MotionLabPlayValidation
{
    private const string Fixture = "TSMP.MotionLab.ClientFixture";
    private static VRCVelocityTracker _tracker;
    private static Light _light;
    private static float _fadeStart;
    private static int _frame;
    private static int _samples;
    private static string _runtimeError;

    static MotionLabPlayValidation()
    {
        if (SessionState.GetInt(Fixture + ".exit", -1) >= 0)
            EditorApplication.update += ExitWhenStopped;
        else if (SessionState.GetString(Fixture, "").Length > 0)
            Monitor();
    }

    public static void ConfigureInput()
    {
        var settings = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset")[0]);
        settings.FindProperty("activeInputHandler").intValue = 2;
        settings.ApplyModifiedPropertiesWithoutUndo();
        AssetDatabase.SaveAssets();
    }

    private static void Monitor()
    {
        EditorApplication.update += Tick;
        Application.logMessageReceived += RecordError;
    }

    private static void RecordError(string message, string stack, LogType type)
    {
        if (type == LogType.Exception || type == LogType.Error || type == LogType.Assert)
            _runtimeError ??= message;
    }

    public static void Start()
    {
        try
        {
            MotionLabValidation.Run();
            string path = PreserveProgram("Packages/com.kibalab.tsmp.core/Runtime/Network/TSMPNetworkTransformSync.asset");
            string cue = PreserveProgram("Assets/MotionLab/Runtime/TSMPNetworkLightCue.asset");
            EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var world = new GameObject("World").AddComponent<VRCSceneDescriptor>();
            var spawn = new GameObject("Spawn").transform;
            spawn.position = Vector3.up * 0.1f;
            world.spawns = new[] { spawn };
            GameObject.CreatePrimitive(PrimitiveType.Plane).name = "Floor";
            SessionState.SetString(Fixture, path);
            SessionState.SetString(Fixture + ".cue", cue);
            SessionState.SetFloat(Fixture + ".deadline", (float)EditorApplication.timeSinceStartup + 300f);
            Monitor();
            EditorApplication.EnterPlaymode();
        }
        catch (Exception error) { Finish(error); }
    }

    private static string PreserveProgram(string asset)
    {
        var program = AssetDatabase.LoadAssetAtPath<UdonSharpProgramAsset>(asset);
        string path = AssetDatabase.GenerateUniqueAssetPath("Assets/MotionLab/" + program.name + "Client.asset");
        if (!AssetDatabase.CopyAsset(AssetDatabase.GetAssetPath(program.SerializedProgramAsset), path))
            throw new InvalidOperationException("Could not preserve client bytecode: " + asset);
        return path;
    }

    private static void Tick()
    {
        string path = SessionState.GetString(Fixture, "");
        if (path.Length == 0) return;
        try
        {
            if (_runtimeError != null) throw new InvalidOperationException(_runtimeError);
            if (EditorApplication.timeSinceStartup > SessionState.GetFloat(Fixture + ".deadline", 0))
                throw new TimeoutException("Play Mode velocity probe: playing=" + Application.isPlaying + ", samples=" + _samples);
            if (!Application.isPlaying || _frame == Time.frameCount || EditorApplication.isCompiling) return;
            _frame = Time.frameCount;
            if (_light != null)
            {
                if (Time.time > _fadeStart + 3f)
                    throw new TimeoutException("Native fade stalled at " + _light.intensity);
                if (!Mathf.Approximately(_light.intensity, 5f)) return;
                Debug.Log("[MotionLab] OK client VM native fade completed without Udon updates");
                Finish(null);
                return;
            }
            if (_tracker == null)
            {
                _tracker = new GameObject("Moving source").AddComponent<VRCVelocityTracker>();
                Debug.Log("[MotionLab] Play Mode entered, sampling motion");
            }
            if (++_samples > 4 && _tracker.GetLinearVelocity().sqrMagnitude > 0.001f && _tracker.GetAngularVelocity().sqrMagnitude > 0.001f)
            {
                var fixture = AssetDatabase.LoadAssetAtPath<SerializedUdonProgramAsset>(path);
                MotionLabValidation.CheckSenderVm(fixture.RetrieveProgram(), _tracker);
                var cue = AssetDatabase.LoadAssetAtPath<SerializedUdonProgramAsset>(SessionState.GetString(Fixture + ".cue", ""));
                _light = new GameObject("Receiver").AddComponent<Light>();
                _fadeStart = Time.time;
                MotionLabValidation.StartFadeVm(cue.RetrieveProgram(), _light);
                return;
            }
            _tracker.transform.SetPositionAndRotation(Vector3.right * (2f * Time.time), Quaternion.Euler(0, 90f * Time.time, 0));
        }
        catch (Exception error) { Finish(error); }
    }

    private static void Finish(Exception error)
    {
        EditorApplication.update -= Tick;
        Application.logMessageReceived -= RecordError;
        if (error != null) Debug.LogException(error);
        SessionState.SetInt(Fixture + ".exit", error == null ? 0 : 1);
        EditorApplication.update += ExitWhenStopped;
        if (EditorApplication.isPlayingOrWillChangePlaymode) EditorApplication.ExitPlaymode();
    }

    private static void ExitWhenStopped()
    {
        if (EditorApplication.isPlayingOrWillChangePlaymode || EditorApplication.isCompiling) return;
        EditorApplication.update -= ExitWhenStopped;
        int status = SessionState.GetInt(Fixture + ".exit", 1);
        SessionState.EraseInt(Fixture + ".exit");
        SessionState.EraseFloat(Fixture + ".deadline");
        foreach (string key in new[] { Fixture, Fixture + ".cue" })
        {
            string path = SessionState.GetString(key, "");
            SessionState.EraseString(key);
            if (path.Length > 0) AssetDatabase.DeleteAsset(path);
        }
        if (status == 0) Debug.Log("[MotionLab] PASS moving tracker and native fade in client VM");
        EditorApplication.Exit(status);
    }
}
