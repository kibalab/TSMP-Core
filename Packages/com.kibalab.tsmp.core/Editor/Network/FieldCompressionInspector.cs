using System;
using System.Linq;
using K13A.TSMP.Udon;
using UnityEditor;
using UnityEngine;
using Object = UnityEngine.Object;

namespace K13A.TSMP.Editor
{
    internal sealed class FieldCompressionInspector
    {
        private TransSyncMetadata.Cache _cache;
        private TransSyncMetadata.Field[] _fields;
        private bool _expanded;

        internal void Draw(SerializedObject owner)
        {
            if (_cache == null)
            {
                _cache = TransSyncMetadata.GetOrCreate(null, owner.targetObject.GetType());
                _fields = _cache.Fields.Where(f => f.Compression != null).ToArray();
            }
            bool packed = owner.targetObject is TSMPNetworkHumanoidPoseSync ||
                          owner.targetObject is TSMPNetworkBlendShapesSync;
#if UDONSHARP
            if (!packed && _fields.Length == 0) return;
            using (new EditorGUI.DisabledScope(true))
                EditorGUILayout.TextField("Compression", "Standard (Udon CPU)");
            EditorGUILayout.HelpBox("Managed compression profiles run in Unity without UdonSharp. Use a shader channel for GPU reception.", MessageType.Info);
#else
            string title = _fields.Length == 0 ? "Compression" : "Packet Compression";
            if (owner.targetObject is TSMPNetworkHumanoidPoseSync)
                CompressionInspector.Draw<TSMPPoseCompression>(owner, title);
            else if (packed || owner.targetObject is TSMPNetworkTransformArraySync)
                CompressionInspector.Draw<TSMPArrayCompression>(owner, title);
            if (_fields.Length == 0) return;
            var settings = owner.FindProperty("fieldCompression");
            DrawChoice(owner, settings, null);
            _expanded = EditorGUILayout.Foldout(_expanded, $"Field Compression ({_fields.Length})", true);
            if (!_expanded) return;
            using (new EditorGUI.IndentLevelScope())
            {
                foreach (var field in _fields)
                {
                    var item = owner.isEditingMultipleObjects ? null : Find(settings, field.Key, false);
                    DrawChoice(owner, item, field);
                    if (owner.isEditingMultipleObjects) continue;
                    var target = (TSMPNetworkBehaviour)owner.targetObject;
                    var profile = target.fieldCompression.Resolve(field.Key, _cache.PreferredCompression, out _);
                    if (profile && !profile.Supports(field.ValueType))
                        EditorGUILayout.HelpBox($"{profile.name} does not support {field.ValueType}.", MessageType.Warning);
                    if (!profile) continue;
                    using (new EditorGUI.IndentLevelScope())
                        DrawOptions(settings, field, item);
                }
            }
#endif
        }

#if !UDONSHARP
        private static void DrawOptions(SerializedProperty settings, TransSyncMetadata.Field field, SerializedProperty item)
        {
            var fallback = new GUIContent("Fallback to Standard", "Use the original value if compression fails or saves no bytes.");
            var budget = new GUIContent("Byte Limit", "Includes the compression header. Zero uses the field limit.");
            int maximum = field.Compression.MaxBytes;
            if (maximum <= 0) maximum = ushort.MaxValue;
            if (item != null)
            {
                EditorGUILayout.PropertyField(item.FindPropertyRelative("fallbackToStandard"), fallback);
                var limit = item.FindPropertyRelative("maxBytes");
                EditorGUI.BeginChangeCheck();
                EditorGUILayout.PropertyField(limit, budget);
                if (EditorGUI.EndChangeCheck()) limit.intValue = Mathf.Clamp(limit.intValue, 0, maximum);
                return;
            }

            EditorGUI.BeginChangeCheck();
            bool allow = EditorGUILayout.Toggle(fallback, true);
            int bytes = EditorGUILayout.IntField(budget, 0);
            if (!EditorGUI.EndChangeCheck()) return;
            item = Find(settings, field.Key, true);
            item.FindPropertyRelative("fallbackToStandard").boolValue = allow;
            item.FindPropertyRelative("maxBytes").intValue = Mathf.Clamp(bytes, 0, maximum);
        }

        private static SerializedProperty Find(SerializedProperty settings, string key, bool create)
        {
            if (key == null) return settings;
            var fields = settings.FindPropertyRelative("fields");
            for (int i = 0; i < fields.arraySize; i++)
            {
                var field = fields.GetArrayElementAtIndex(i);
                if (field.FindPropertyRelative("key").stringValue == key) return field;
            }
            if (!create) return null;
            int index = fields.arraySize++;
            var item = fields.GetArrayElementAtIndex(index);
            item.FindPropertyRelative("key").stringValue = key;
            item.FindPropertyRelative("mode").enumValueIndex = (int)FieldCompressionMode.Default;
            item.FindPropertyRelative("profile").objectReferenceValue = null;
            item.FindPropertyRelative("fallbackToStandard").boolValue = true;
            item.FindPropertyRelative("maxBytes").intValue = 0;
            return item;
        }

        internal static void Assign(Object[] targets, string key, FieldCompressionMode mode, TSMPFieldCompression profile)
        {
            foreach (var target in targets)
            {
                using var so = new SerializedObject(target);
                var item = Find(so.FindProperty("fieldCompression"), key, true);
                item.FindPropertyRelative("mode").enumValueIndex = (int)mode;
                item.FindPropertyRelative("profile").objectReferenceValue = profile;
                so.ApplyModifiedProperties();
            }
        }

        private void DrawChoice(SerializedObject owner, SerializedProperty item, TransSyncMetadata.Field field)
        {
            string key = field?.Key;
            string inherit = field == null ? "Default" : "Inherit";
            if (field == null && !string.IsNullOrEmpty(_cache.PreferredCompression))
            {
                var preferred = CompressionProviders.FindDefault<TSMPFieldCompression>(_cache.PreferredCompression);
                inherit += preferred ? " (" + CompressionProviders.Get(preferred.GetType()).DisplayName + ")" : " (Unavailable)";
            }
            var first = ((TSMPNetworkBehaviour)owner.targetObject).fieldCompression;
            Read(first, key, out var mode, out var profile);
            bool mixed = false;
            if (owner.isEditingMultipleObjects)
            {
                foreach (TSMPNetworkBehaviour target in owner.targetObjects)
                {
                    Read(target.fieldCompression, key, out var other, out var asset);
                    if (other != mode || asset != profile) mixed = true;
                }
            }
            string name = mixed ? "-" : mode == FieldCompressionMode.Default ? inherit :
                mode == FieldCompressionMode.None ? "None" : profile ? profile.name : "Missing Profile";
            var label = field == null ? new GUIContent("Compression") :
                new GUIContent(ObjectNames.NicifyVariableName(field.FieldInfo.Name), field.Key + " : " + field.ValueType);
            Rect rect = EditorGUILayout.GetControlRect();
            if (item != null) label = EditorGUI.BeginProperty(rect, label, item);
            rect = EditorGUI.PrefixLabel(rect, label);
            bool open = EditorGUI.DropdownButton(rect, new GUIContent(name), FocusType.Keyboard);
            if (item != null) EditorGUI.EndProperty();
            if (!mixed && mode == FieldCompressionMode.Profile && !profile)
                EditorGUILayout.HelpBox("The selected compression profile is missing.", MessageType.Warning);
            if (!open) return;

            var targets = owner.targetObjects;
            var menu = new GenericMenu();
            menu.AddItem(new GUIContent(inherit), !mixed && mode == FieldCompressionMode.Default,
                () => Assign(targets, key, FieldCompressionMode.Default, null));
            menu.AddItem(new GUIContent("None"), !mixed && mode == FieldCompressionMode.None,
                () => Assign(targets, key, FieldCompressionMode.None, null));
            bool Compatible(TSMPFieldCompression candidate) => candidate &&
                (field == null ? _fields.Any(f => candidate.Supports(f.ValueType)) : candidate.Supports(field.ValueType));
            var profiles = AssetDatabase.FindAssets("t:TSMPFieldCompression")
                .Select(AssetDatabase.GUIDToAssetPath).Select(AssetDatabase.LoadAssetAtPath<TSMPFieldCompression>)
                .Where(Compatible).OrderBy(p => p.name).ToList();
            foreach (var asset in profiles)
            {
                string path = profiles.Count(p => p.name == asset.name) > 1 ? AssetDatabase.GetAssetPath(asset) : asset.name;
                menu.AddItem(new GUIContent(path), !mixed && asset == profile,
                    () => Assign(targets, key, FieldCompressionMode.Profile, asset));
            }
            bool available = false;
            foreach (var type in CompressionProviders.Types.OrderBy(t => t.Name))
            {
                if (!typeof(TSMPFieldCompression).IsAssignableFrom(type)) continue;
                var provider = CompressionProviders.Get(type);
                if (!Compatible(CompressionProviders.FindDefault<TSMPFieldCompression>(provider.Id))) continue;
                available = true;
                menu.AddItem(new GUIContent("New/" + provider.DisplayName), false, () =>
                {
                    string path = EditorUtility.SaveFilePanelInProject("New Field Compression", type.Name, "asset", "");
                    if (string.IsNullOrEmpty(path)) return;
                    var asset = (TSMPFieldCompression)ScriptableObject.CreateInstance(type);
                    AssetDatabase.CreateAsset(asset, path);
                    Assign(targets, key, FieldCompressionMode.Profile, asset);
                });
            }
            if (!available && profiles.Count == 0) menu.AddDisabledItem(new GUIContent("No compatible providers"));
            menu.ShowAsContext();
        }

        private static void Read(FieldCompressionSettings settings, string key, out FieldCompressionMode mode,
            out TSMPFieldCompression profile)
        {
            var item = key == null ? null : settings.Find(key);
            mode = key == null ? settings.mode : item?.mode ?? FieldCompressionMode.Default;
            profile = key == null ? settings.profile : item?.profile;
        }
#endif
    }
}
