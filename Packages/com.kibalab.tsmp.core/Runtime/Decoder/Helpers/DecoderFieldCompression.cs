#if !UDONSHARP && !COMPILER_UDONSHARP
using System;
using System.Collections.Generic;
using K13A.TSMP.Udon;
using UnityEngine;

namespace K13A.TSMP
{
    public sealed class DecoderFieldCompression : IDisposable
    {
        private readonly Dictionary<Type, TransSyncMetadata.Cache> _metadata = new Dictionary<Type, TransSyncMetadata.Cache>();
        private readonly Dictionary<int, FieldCompressionBinding> _bindings = new Dictionary<int, FieldCompressionBinding>();

        public void Dispose()
        {
            foreach (var binding in _bindings.Values) binding.Dispose();
            _bindings.Clear();
            _metadata.Clear();
        }

        public bool TryRead(Component component, int index, string name, uint hash, byte[] bytes, int offset,
            int length, out object value)
        {
            value = null;
            if (!(component is TSMPNetworkBehaviour target) || !target) return false;
            if (_bindings.TryGetValue(index, out var binding))
            {
                if (binding.Matches(target, name, hash)) return binding.TryRead(bytes, offset, length, out value);
                binding.Dispose();
                _bindings.Remove(index);
            }

            var metadata = TransSyncMetadata.GetOrCreate(_metadata, target.GetType());
            foreach (var field in metadata.Fields)
            {
                if (field.VariableHash != hash || field.FieldInfo.Name != name ||
                    field.Compression == null || !TransSyncMetadata.CanReceive(field)) continue;
                binding = new FieldCompressionBinding(target, field, metadata.PreferredCompression);
                _bindings.Add(index, binding);
                return binding.TryRead(bytes, offset, length, out value);
            }
            return false;
        }
    }
}
#endif
