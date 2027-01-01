using System;

namespace K13A.TSMP
{
    [AttributeUsage(AttributeTargets.Field)]
    public sealed class CompressableAttribute : Attribute
    {
        public bool Lossless { get; set; }
        public float MaxError { get; set; } = -1f;
        public int Capacity { get; set; }
        public int MaxBytes { get; set; }
    }

    [AttributeUsage(AttributeTargets.Class, Inherited = true)]
    public sealed class TSMPCompressionAttribute : Attribute
    {
        public string ProviderId { get; }

        public TSMPCompressionAttribute(string providerId) => ProviderId = providerId;
    }

    [AttributeUsage(AttributeTargets.Class, Inherited = false)]
    public sealed class TSMPCompressionProviderAttribute : Attribute
    {
        public string Id { get; }
        public string DisplayName { get; }

        public TSMPCompressionProviderAttribute(string id, string displayName)
        {
            Id = id;
            DisplayName = displayName;
        }
    }
}
