namespace K13A.TSMP
{
    public static class NetworkValueEntryWriter
    {
        public static int WriteVariableBytes(byte[] buffer, int offset, uint variableHash, object value, object count)
        {
            if (count == null || value == null || !count.GetType().Equals(typeof(int)) || !value.GetType().Equals(typeof(byte[])))
                return offset;
            byte[] bytes = (byte[])value;
            int length = (int)count;
            if (length < 0 || length > bytes.Length || length > NetworkFrameProtocol.UInt16MaxValue)
                return offset;
            int start = NetworkFrameWriter.BeginVariableValue(buffer, offset, variableHash, NetworkFrameProtocol.ValueTypeRawBytes);
            if (start < 0 || length > buffer.Length - start)
                return -1;
            System.Array.Copy(bytes, 0, buffer, start, length);
            return CompleteVariableValue(buffer, offset, start + length);
        }

#if !COMPILER_UDONSHARP
        internal static int WriteField(byte[] buffer, int offset, Udon.TSMPNetworkBehaviour target, TransSyncMetadata.Field field)
        {
            object value = field.FieldInfo.GetValue(target);
            return field.LengthField == null
                ? WriteVariableValue(buffer, offset, field.VariableHash, (int)field.ValueType, value)
                : WriteVariableBytes(buffer, offset, field.VariableHash, value, field.LengthField.GetValue(target));
        }
#endif

        public static int WriteVariableValue(byte[] buffer, int offset, uint variableHash, int valueType, object value)
        {
            int valueStartOffset = offset;
            int nextOffset = NetworkFrameWriter.BeginVariableValue(buffer, offset, variableHash, valueType);
            if (nextOffset < 0)
                return -1;

            nextOffset = NetworkValueWriter.WriteObject(buffer, nextOffset, valueType, value);
            return CompleteVariableValue(buffer, valueStartOffset, nextOffset);
        }

        public static int WriteRpcArgument(byte[] buffer, int offset, int valueType, object value)
        {
            int valueStartOffset = offset;
            int nextOffset = NetworkFrameWriter.BeginRpcArgument(buffer, offset, valueType);
            if (nextOffset < 0)
                return -1;

            nextOffset = NetworkValueWriter.WriteObject(buffer, nextOffset, valueType, value);
            return CompleteRpcArgument(buffer, valueStartOffset, nextOffset);
        }

        private static int CompleteVariableValue(byte[] buffer, int valueStartOffset, int nextOffset)
        {
            if (nextOffset < 0)
                return -1;
            if (!NetworkFrameWriter.EndVariableValue(buffer, valueStartOffset, nextOffset))
                return -1;

            return nextOffset;
        }

        private static int CompleteRpcArgument(byte[] buffer, int valueStartOffset, int nextOffset)
        {
            if (nextOffset < 0)
                return -1;
            if (!NetworkFrameWriter.EndRpcArgument(buffer, valueStartOffset, nextOffset))
                return -1;

            return nextOffset;
        }
    }

}
