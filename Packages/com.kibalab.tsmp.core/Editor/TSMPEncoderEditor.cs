using UnityEditor;
using UnityEngine;

namespace K13A.TSMP.Editor
{
    [CustomEditor(typeof(TSMPEncoder))]
    [CanEditMultipleObjects]
    public sealed class TSMPEncoderEditor : UnityEditor.Editor
    {
        private SerializedProperty _networkBehaviours;
        private SerializedProperty _output;
        private SerializedProperty _blockExpandMaterial;
        private SerializedProperty _frameRate;
        private SerializedProperty _blockSize;
        private SerializedProperty _sampleSize;
        private SerializedProperty _autoEncode;
        private SerializedProperty _clearAfterEncode;
        private SerializedProperty _useBlockSymbolTexture;
        private SerializedProperty _transRpcRepeatFrames;
        private SerializedProperty _transSyncRefreshInterval;
        private SerializedProperty _selectedCodec;
        private SerializedProperty _codecId;
        private SerializedProperty _maxPayloadBytes;
        private SerializedProperty _streamId;
        private SerializedProperty _layoutId;
        private SerializedProperty _autoBuildVariablesFromBindings;
        private SerializedProperty _debugLog;
        private SerializedProperty _debugErrorLogBudget;

        private bool _showAdvanced;
        private bool _showNetwork;
        private bool _showLayout;
        private bool _showDiagnostics;
        private bool _showRuntimeStatus;
#if !UDONSHARP
        private bool _showFields;
        private int _fieldIndex;
        private string[] _fieldLabels;
        private FieldSendStatistics[] _fieldViews;
#endif

        private void OnEnable()
        {
            _networkBehaviours = serializedObject.FindProperty("networkBehaviours");
            _output = serializedObject.FindProperty("output");
            _blockExpandMaterial = serializedObject.FindProperty("blockExpandMaterial");
            _frameRate = serializedObject.FindProperty("frameRate");
            _blockSize = serializedObject.FindProperty("blockSize");
            _sampleSize = serializedObject.FindProperty("sampleSize");
            _autoEncode = serializedObject.FindProperty("autoEncode");
            _clearAfterEncode = serializedObject.FindProperty("clearAfterEncode");
            _useBlockSymbolTexture = serializedObject.FindProperty("useBlockSymbolTexture");
            _transRpcRepeatFrames = serializedObject.FindProperty("transRpcRepeatFrames");
            _transSyncRefreshInterval = serializedObject.FindProperty("transSyncRefreshInterval");
            _selectedCodec = serializedObject.FindProperty("selectedCodec");
            _codecId = serializedObject.FindProperty("codecId");
            _maxPayloadBytes = serializedObject.FindProperty("maxPayloadBytes");
            _streamId = serializedObject.FindProperty("streamId");
            _layoutId = serializedObject.FindProperty("layoutId");
            _autoBuildVariablesFromBindings = serializedObject.FindProperty("autoBuildVariablesFromBindings");
            _debugLog = serializedObject.FindProperty("debugLog");
            _debugErrorLogBudget = serializedObject.FindProperty("debugErrorLogBudget");
        }

        public override void OnInspectorGUI()
        {
            if (InspectorUI.DrawUdonSharpHeader(targets))
                return;

            serializedObject.Update();

            DrawReferenceSection();
            DrawEncodeSection();
            DrawLayoutSection();
            DrawNetworkSection();
            DrawDiagnosticsSection();

            serializedObject.ApplyModifiedProperties();
        }

        private void DrawReferenceSection()
        {
            InspectorUI.SectionLabel("Output");
            EditorGUILayout.PropertyField(_output, new GUIContent("Output Texture"));
            InspectorUI.Property(_selectedCodec);

            if (targets.Length == 1)
                InspectorUI.ReadOnlyText("Output Size", GetOutputSizeLabel());
        }

        private void DrawEncodeSection()
        {
            InspectorUI.SectionLabel("Encode");
            InspectorUI.Property(_autoEncode);
            InspectorUI.Property(_frameRate);
            InspectorUI.Property(_maxPayloadBytes);

            using (new EditorGUI.DisabledScope(targets.Length != 1))
            {
                if (GUILayout.Button("Encode Now"))
                    ((TSMPEncoder)target).EncodeNow();
            }
        }

        private void DrawLayoutSection()
        {
            if (!InspectorUI.SectionFoldout(ref _showLayout, "Frame Layout")) return;
            InspectorUI.Property(_blockSize);
            InspectorUI.Property(_sampleSize);
        }

        private void DrawNetworkSection()
        {
            if (!InspectorUI.SectionFoldout(ref _showNetwork, "Network")) return;
            InspectorUI.Property(_streamId);
            InspectorUI.Property(_layoutId);
            InspectorUI.Property(_autoBuildVariablesFromBindings);
            InspectorUI.Property(_transRpcRepeatFrames);
            InspectorUI.Property(_transSyncRefreshInterval);
#if !UDONSHARP
            InspectorUI.Property(serializedObject.FindProperty(nameof(TSMPEncoder.fitRemainingPayload)));
#endif

            if (_networkBehaviours != null)
                EditorGUILayout.PropertyField(_networkBehaviours, new GUIContent("Explicit Network Behaviours"), true);

            if (targets.Length == 1)
            {
                TSMPEncoder encoder = (TSMPEncoder)target;
                InspectorUI.ReadOnlyInt("Binding Count", encoder.bindingCount);
                InspectorUI.ReadOnlyInt("Auto Variables", encoder.autoVariableCount);
                InspectorUI.ReadOnlyInt("Deferred Variables", encoder.deferredVariableCount);
            }
        }

        private void DrawDiagnosticsSection()
        {
            if (!InspectorUI.SectionFoldout(ref _showDiagnostics, "Diagnostics")) return;
            InspectorUI.Property(_debugLog);
            InspectorUI.Property(_debugErrorLogBudget);

            if (targets.Length == 1)
            {
                TSMPEncoder encoder = (TSMPEncoder)target;
                InspectorUI.ReadOnlyText("Last Error", encoder.lastError);
                DrawFrameIndex(encoder);
                InspectorUI.ReadOnlyInt("Payload Bytes", encoder.payloadBytes);
                InspectorUI.ReadOnlyInt("Usable Payload Bytes", encoder.usablePayloadBytes);
                InspectorUI.ReadOnlyInt("Messages", encoder.messageCount);
#if !UDONSHARP
                DrawFieldStatistics(encoder);
#endif
            }

            _showAdvanced = InspectorUI.Foldout(_showAdvanced, "Advanced Rendering");
            if (_showAdvanced)
            {
                InspectorUI.Property(_codecId);
                InspectorUI.Property(_blockExpandMaterial);
                InspectorUI.Property(_clearAfterEncode);
                InspectorUI.Property(_useBlockSymbolTexture);
            }

            if (targets.Length == 1)
            {
                _showRuntimeStatus = InspectorUI.Foldout(_showRuntimeStatus, "Runtime Status");
                if (_showRuntimeStatus)
                    DrawRuntimeStatus((TSMPEncoder)target);
            }
        }

#if !UDONSHARP
        private void DrawFieldStatistics(TSMPEncoder encoder)
        {
            int count = encoder.FieldStatisticsCount;
            if (count == 0) return;
            _showFields = InspectorUI.Foldout(_showFields, "Field Statistics");
            if (!_showFields) return;
            if (_fieldViews == null || _fieldViews.Length != count)
            {
                _fieldViews = new FieldSendStatistics[count];
                _fieldLabels = new string[count];
            }
            for (int i = 0; i < count; i++)
            {
                var field = encoder.GetFieldStatistics(i);
                if (_fieldViews[i] == field) continue;
                _fieldViews[i] = field;
                _fieldLabels[i] = $"{field.NetworkId}: {field.Key}";
            }
            _fieldIndex = EditorGUILayout.Popup("Field", Mathf.Clamp(_fieldIndex, 0, count - 1), _fieldLabels);
            var stats = _fieldViews[_fieldIndex];
            EditorGUILayout.LabelField("Byte Limit", stats.ByteLimit > 0 ? stats.ByteLimit.ToString() : "Automatic");
            EditorGUILayout.LabelField("Last / Mean / Peak (B)", $"{stats.LastBytes} / {stats.MeanBytes:F1} / {stats.PeakBytes}");
            EditorGUILayout.LabelField("Sent", stats.Sent.ToString());
            EditorGUILayout.LabelField("Compressed", stats.Compressed.ToString());
            EditorGUILayout.LabelField("Standard Fallbacks", stats.StandardFallbacks.ToString());
            EditorGUILayout.LabelField("Rejected", stats.Rejected.ToString());
            EditorGUILayout.LabelField("Rejected With Limit", stats.RejectedWithLimit.ToString());
            EditorGUILayout.LabelField("Frame Deferrals", stats.FrameDeferrals.ToString());
            EditorGUILayout.LabelField("Fitted to Frame", stats.Fitted.ToString());
            EditorGUILayout.LabelField("Pending", stats.Pending ? $"{stats.PendingMs:F1} ms" : "No");
            DrawTiming("Send Delay", stats.SendDelay);
            DrawTiming("Update Interval", stats.UpdateInterval);
        }

        private static void DrawTiming(string name, FieldTiming timing)
        {
            EditorGUILayout.LabelField(name, $"{timing.Count} samples", EditorStyles.boldLabel);
            if (timing.Count == 0) return;
            EditorGUILayout.LabelField("P95 / P99 (ms)", $"{timing.P95Ms:F1} / {timing.P99Ms:F1}");
            EditorGUILayout.LabelField("Max (ms)", $"{timing.MaxMs:F1}");
        }
#endif

        private void DrawFrameIndex(TSMPEncoder encoder)
        {
            EditorGUILayout.BeginHorizontal();
            using (new EditorGUI.DisabledScope(true))
            {
                EditorGUILayout.LongField("Frame Index", encoder.frameIndex);
            }

            if (GUILayout.Button("Reset", GUILayout.Width(56f)))
                ResetFrameIndexes();
            EditorGUILayout.EndHorizontal();
        }

        private void ResetFrameIndexes()
        {
            for (int i = 0; i < targets.Length; i++)
            {
                TSMPEncoder encoder = targets[i] as TSMPEncoder;
                if (encoder == null)
                    continue;

                Undo.RecordObject(encoder, "Reset TSMP frame index");
                encoder.ResetFrameIndex();
                EditorUtility.SetDirty(encoder);
            }
        }

        private static void DrawRuntimeStatus(TSMPEncoder encoder)
        {
            InspectorUI.ReadOnlyInt("Usable Payload Bytes", encoder.usablePayloadBytes);
            InspectorUI.ReadOnlyInt("Variable Messages", encoder.variableMessageCount);
            InspectorUI.ReadOnlyInt("RPC Messages", encoder.rpcMessageCount);
            InspectorUI.ReadOnlyInt("Queued RPCs", encoder.queuedRpcCount);
            InspectorUI.ReadOnlyInt("Encoded Objects", encoder.encodedObjectCount);
            InspectorUI.ReadOnlyUInt("Frame Index", encoder.frameIndex);
            InspectorUI.ReadOnlyInt("Last Stage", encoder.lastEncodeStage);
            InspectorUI.ReadOnlyInt("Symbol Texture Width", encoder.symbolTextureWidth);
            InspectorUI.ReadOnlyInt("Symbol Texture Height", encoder.symbolTextureHeight);
        }

        private string GetOutputSizeLabel()
        {
            RenderTexture renderTexture = _output != null ? _output.objectReferenceValue as RenderTexture : null;
            if (renderTexture == null)
                return string.Empty;

            return renderTexture.width + " x " + renderTexture.height;
        }
    }
}
