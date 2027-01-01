#if !UDONSHARP
using System;
using System.Linq;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace K13A.TSMP.Editor
{
    internal static class CompressionInspector
    {
        public static void Draw<T>(SerializedObject owner) where T : TSMPCompressionProfile
        {
            var field = owner.FindProperty("compression");
            var profile = field.objectReferenceValue as T;
            var rect = EditorGUILayout.GetControlRect();
            var label = EditorGUI.BeginProperty(rect, new GUIContent("Compression"), field);
            rect = EditorGUI.PrefixLabel(rect, label);
            string name = field.hasMultipleDifferentValues ? "-" : profile ? profile.name : "Default";
            string tooltip = profile ? AssetDatabase.GetAssetPath(profile) : "Standard TSMP packet";
            if (EditorGUI.DropdownButton(rect, new GUIContent(name, tooltip), FocusType.Keyboard))
                ShowMenu(owner.targetObjects, profile);
            EditorGUI.EndProperty();
            if (!profile || field.hasMultipleDifferentValues) return;
            using (new EditorGUI.IndentLevelScope())
            {
                EditorGUILayout.PropertyField(field, new GUIContent("Profile"));
                if (field.objectReferenceValue != profile) return;
                using (var settings = new SerializedObject(profile))
                {
                    var it = settings.GetIterator();
                    for (bool enter = true; it.NextVisible(enter); enter = false)
                        if (it.propertyPath != "m_Script") EditorGUILayout.PropertyField(it, true);
                    settings.ApplyModifiedProperties();
                }
                var limit = owner.FindProperty("packetByteLimit");
                bool auto = limit.intValue == 0;
                EditorGUI.BeginChangeCheck();
                EditorGUI.showMixedValue = limit.hasMultipleDifferentValues;
                auto = EditorGUILayout.Toggle("Automatic Budget", auto);
                EditorGUI.showMixedValue = false;
                if (EditorGUI.EndChangeCheck()) limit.intValue = auto ? 0 : 256;
                if (!auto) EditorGUILayout.PropertyField(limit);
                EditorGUILayout.PropertyField(owner.FindProperty("fallbackToStandard"));
            }
        }

        private static void ShowMenu<T>(Object[] targets, T current) where T : TSMPCompressionProfile
        {
            var menu = new GenericMenu();
            menu.AddItem(new GUIContent("Default"), !current, () => Assign(targets, null));
            var profiles = AssetDatabase.FindAssets("t:" + typeof(T).Name)
                .Select(AssetDatabase.GUIDToAssetPath).Select(AssetDatabase.LoadAssetAtPath<T>)
                .Where(a => a != null).OrderBy(a => a.name, StringComparer.Ordinal).ToArray();
            foreach (var asset in profiles)
            {
                string label = profiles.Count(a => a.name == asset.name) > 1
                    ? AssetDatabase.GetAssetPath(asset) : asset.name;
                menu.AddItem(new GUIContent(label), current == asset, () => Assign(targets, asset));
            }
            menu.AddSeparator("");
            var types = TypeCache.GetTypesDerivedFrom<T>().Where(t => !t.IsAbstract && !t.ContainsGenericParameters)
                .OrderBy(t => t.Name, StringComparer.Ordinal).ToArray();
            if (types.Length == 0) menu.AddDisabledItem(new GUIContent("No compression providers installed"));
            foreach (var type in types)
            {
                var name = ObjectNames.NicifyVariableName(type.Name);
                menu.AddItem(new GUIContent("New/" + name), false, () =>
                {
                    string path = EditorUtility.SaveFilePanelInProject("New " + name, name, "asset", "");
                    if (string.IsNullOrEmpty(path)) return;
                    var asset = ScriptableObject.CreateInstance(type);
                    AssetDatabase.CreateAsset(asset, path);
                    Assign(targets, asset);
                });
            }
            menu.ShowAsContext();
        }

        private static void Assign(Object[] targets, Object value)
        {
            using var so = new SerializedObject(targets);
            so.FindProperty("compression").objectReferenceValue = value;
            so.ApplyModifiedProperties();
        }
    }
}
#endif
