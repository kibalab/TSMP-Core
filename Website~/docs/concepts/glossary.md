# Glossary

For byte offsets see [Frame format](protocol.md). For runtime counters see [Debug Canvas](../components/debug-canvas.md).

## Common debug phrases {#common-debug-phrases}

| Phrase | Usually means |
| --- | --- |
| `Payload buffer is full` | Selected synchronized data does not fit in the current frame. |
| `Header CRC mismatch` | The transport changed header pixels or the receiver is reading the wrong region. |
| `ReceiveInterpolation=None` | The component intentionally ignores received values. |

In Udon, `clearAfterEncode` clears the pending message buffer and counters after output, not the texture. A zero TX counter alone does not mean the frame was empty.
