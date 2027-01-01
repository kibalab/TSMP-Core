using System.Collections.Generic;
using K13A.TSMP.Udon;
using UnityEditor;
using UnityEngine;

namespace K13A.TSMP.Editor
{
    internal static class HumanoidPoseBake
    {
        internal static string Key(int channel, int networkId, uint hash, TSMPPoseCompression profile,
            HumanoidRootSyncSpace space)
        {
            string source = $"TSMP.Pose.v1:{channel}:{networkId}:{hash}:{(int)space}";
            if (!profile) return source;

            var settings = Hash128.Compute(EditorJsonUtility.ToJson(profile));
            using var serialized = new SerializedObject(profile);
            var property = serialized.GetIterator();
            while (property.Next(true))
            {
                if (property.propertyType != SerializedPropertyType.ObjectReference) continue;
                var target = property.objectReferenceValue;
                if (!target) continue;
                string path = AssetDatabase.GetAssetPath(target);
                if (string.IsNullOrEmpty(path)) return null;
                settings.Append(AssetDatabase.GetAssetDependencyHash(path).ToString());
            }
            return $"{source}:{profile.FormatId}:{settings}";
        }

        internal static CustomRenderTexture Find(Transform root, string key, Vector4 field)
        {
            if (key == null) return null;
            foreach (Transform child in root)
            {
                if (!child.TryGetComponent<MeshRenderer>(out var renderer)) continue;
                Material surface = renderer.sharedMaterial;
                if (!surface || !surface.HasProperty("_TSMPSkinPalette")) continue;
                var skin = surface.GetTexture("_TSMPSkinPalette") as CustomRenderTexture;
                if (!skin || !skin.material || !skin.material.HasProperty("_Pose")) continue;
                var pose = skin.material.GetTexture("_Pose") as CustomRenderTexture;
                if (!pose || !pose.material || !AssetDatabase.IsMainAsset(pose) ||
                    pose.updateMode != CustomRenderTextureUpdateMode.Realtime) continue;
                if (pose.material.HasProperty("_Field") && pose.material.GetVector("_Field") != field) continue;
                var importer = AssetImporter.GetAtPath(AssetDatabase.GetAssetPath(pose));
                if (importer && importer.userData == key) return pose;
            }
            return null;
        }

        internal static void Save(CustomRenderTexture pose, List<Object> assets, string path, string key)
        {
            Material decoder = pose.material;
            AssetDatabase.CreateAsset(pose, path);
            foreach (Object item in assets)
                if (item != pose) AssetDatabase.AddObjectToAsset(item, pose);
            pose.material = decoder;
            EditorUtility.SetDirty(pose);
            if (key == null) return;
            var importer = AssetImporter.GetAtPath(path);
            importer.userData = key;
            AssetDatabase.WriteImportSettingsIfDirty(path);
        }
    }
}
