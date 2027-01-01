#if !COMPILER_UDONSHARP
using System;
using UnityEngine;

namespace K13A.TSMP
{
    public enum CompressionMode { Default, None, Profile }

    [Serializable]
    public sealed class FieldCompressionOverride
    {
        public string key;
        public CompressionMode mode;
        public TSMPFieldCompression profile;
        public bool fallbackToStandard = true;
        [Min(0)] public int maxBytes;
    }

    [Serializable]
    public sealed class FieldCompressionSettings
    {
        public CompressionMode mode;
        public TSMPFieldCompression profile;
        public FieldCompressionOverride[] fields = Array.Empty<FieldCompressionOverride>();

        public FieldCompressionOverride Find(string key)
        {
            if (fields != null)
                foreach (var item in fields)
                    if (item != null && item.key == key) return item;
            return null;
        }

        public TSMPFieldCompression Resolve(string key, string preference, out FieldCompressionOverride options)
        {
            options = Find(key);
            if (options != null && options.mode != CompressionMode.Default)
                return options.mode == CompressionMode.Profile ? options.profile : null;
            if (mode == CompressionMode.Profile) return profile;
            if (mode == CompressionMode.None) return null;
            return CompressionProviders.FindDefault<TSMPFieldCompression>(preference);
        }
    }
}
#endif
