#if !COMPILER_UDONSHARP
using UnityEngine;

namespace K13A.TSMP
{
    public abstract class TSMPCompressionProfile : ScriptableObject
    {
        public abstract uint FormatId { get; }
        public int Revision { get; private set; }

        public void Invalidate() => Revision++;
        protected virtual void OnValidate() => Invalidate();
    }
}
#endif
