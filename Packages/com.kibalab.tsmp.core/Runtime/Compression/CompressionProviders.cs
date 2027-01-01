#if !COMPILER_UDONSHARP
using System;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;

namespace K13A.TSMP
{
    public static class CompressionProviders
    {
        private static readonly Dictionary<Type, TSMPCompressionProviderAttribute> Providers = Discover();
        private static readonly Dictionary<Type, TSMPCompressionProfile> Defaults = new Dictionary<Type, TSMPCompressionProfile>();

        public static IEnumerable<Type> Types => Providers.Keys;

        public static TSMPCompressionProviderAttribute Get(Type type) =>
            Providers.TryGetValue(type, out var provider) ? provider : null;

        public static T FindDefault<T>(string id) where T : TSMPCompressionProfile
        {
            if (string.IsNullOrEmpty(id)) return null;
            Type match = null;
            foreach (var entry in Providers)
            {
                if (entry.Value.Id != id || !typeof(T).IsAssignableFrom(entry.Key)) continue;
                if (match != null) return null;
                match = entry.Key;
            }
            if (match == null) return null;
            if (!Defaults.TryGetValue(match, out var instance) || !instance)
            {
                instance = (T)ScriptableObject.CreateInstance(match);
                instance.hideFlags = HideFlags.HideAndDontSave;
                Defaults[match] = instance;
            }
            return (T)instance;
        }

        private static Dictionary<Type, TSMPCompressionProviderAttribute> Discover()
        {
            var found = new Dictionary<Type, TSMPCompressionProviderAttribute>();
#if UNITY_EDITOR
            var types = UnityEditor.TypeCache.GetTypesDerivedFrom<TSMPCompressionProfile>();
#else
            var types = GetPlayerTypes();
#endif
            foreach (var type in types)
            {
                if (type.IsAbstract || type.ContainsGenericParameters) continue;
                var info = type.GetCustomAttribute<TSMPCompressionProviderAttribute>();
                if (info != null && !string.IsNullOrWhiteSpace(info.Id) && !string.IsNullOrWhiteSpace(info.DisplayName))
                    found.Add(type, info);
            }
            return found;
        }

#if !UNITY_EDITOR
        private static IEnumerable<Type> GetPlayerTypes()
        {
            var profile = typeof(TSMPCompressionProfile);
            string core = profile.Assembly.GetName().Name;
            foreach (var assembly in AppDomain.CurrentDomain.GetAssemblies())
            {
                if (assembly.IsDynamic) continue;
                if (assembly != profile.Assembly &&
                    !Array.Exists(assembly.GetReferencedAssemblies(), name => name.Name == core)) continue;
                Type[] types;
                try { types = assembly.GetTypes(); }
                catch (ReflectionTypeLoadException e) { types = e.Types; }
                foreach (var type in types)
                    if (type != null && profile.IsAssignableFrom(type)) yield return type;
            }
        }
#endif
    }
}
#endif
