# 用語集

バイト位置は[フレーム形式](protocol.md)、実行時のカウンターは [Debug Canvas](../components/debug-canvas.md) を参照してください。

## 一般的なデバッグ フレーズ {#common-debug-phrases}

| フレーズ | 通常、意味するのは |
| --- | --- |
| `Payload buffer is full` | 選択した同期データが現在のフレームに収まりません。 |
| `Header CRC mismatch` | トランスポートがヘッダー ピクセルを変更したか、受信機が間違った領域を読み取っています。 |
| `ReceiveInterpolation=None` | コンポーネントは受信した値を意図的に無視します。 |

Udon の `clearAfterEncode` が出力後にクリアするのはメッセージバッファとカウンターです。テクスチャではありません。TX が 0 でも空のフレームとは限りません。
