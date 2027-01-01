#if !UDONSHARP
using K13A.TSMP.Udon;
using UnityEditor;

namespace K13A.TSMP.Editor
{
    [CustomEditor(typeof(TSMPNetworkTransformArraySync)), CanEditMultipleObjects]
    public sealed class TSMPNetworkTransformArraySyncEditor : TSMPNetworkBehaviourEditor
    {
        public override void OnInspectorGUI()
        {
            serializedObject.Update();
            DrawTSMPNetworkSection(true);
            CompressionInspector.Draw<TSMPArrayCompression>(serializedObject);
            EditorGUILayout.PropertyField(serializedObject.FindProperty("targets"), true);
            using (new EditorGUI.DisabledScope(true)) DrawProperty("encodedBytes");
            serializedObject.ApplyModifiedProperties();
            var sync = (TSMPNetworkTransformArraySync)target;
            if (sync.compression && !string.IsNullOrEmpty(sync.lastCompressionError))
                EditorGUILayout.HelpBox(sync.lastCompressionError, MessageType.Warning);
        }
    }
}
#endif
