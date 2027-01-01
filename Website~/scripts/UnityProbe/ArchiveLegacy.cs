using System;
using K13A.TSMP;
using UnityEditor;
using UnityEngine;

// The earliest controller prefabs include the Spout component under "Streamer".
// Keep its real serialized fields, prevent ExecuteAlways from opening a sender,
// and discard only the orphaned KlakSpout script on this disposable instance.
public static class ArchiveLegacy
{
    public static GameObject Instantiate(GameObject prefab)
    {
        var holder = new GameObject("Inactive archive container");
        holder.SetActive(false);
        var controller = (GameObject)PrefabUtility.InstantiatePrefab(prefab, holder.transform);
        var streamer = controller.transform.Find("Streamer");
        if (streamer)
        {
            streamer.gameObject.SetActive(false);
            PrefabUtility.UnpackPrefabInstance(controller, PrefabUnpackMode.OutermostRoot, InteractionMode.AutomatedAction);
            GameObjectUtility.RemoveMonoBehavioursWithMissingScript(streamer.gameObject);
            streamer.name = "Spout Output";
        }
        controller.transform.SetParent(null, false);
        UnityEngine.Object.DestroyImmediate(holder);
        return controller;
    }

    public static TSMPSpoutOutput Spout(Transform root)
    {
        var existing = root.Find("Spout Output");
        if (existing) return existing.GetComponent<TSMPSpoutOutput>();
        var go = new GameObject("Spout Output");
        go.SetActive(false);
        go.transform.SetParent(root, false);
        return go.AddComponent<TSMPSpoutOutput>();
    }
}
