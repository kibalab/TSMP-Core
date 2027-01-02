---
help:
  tsmp.debug: what-to-assign
  tsmp.transsync: reading-common-states
---

# TSMPDebugCanvas

:::choice platform required
::case unity
`TSMPDebugCanvas` は Play モードで TSMP の状態を表示します。
::case vrchat
`TSMPDebugCanvas` を使用して、再生モード内の TSMP ステータスまたはアップロードされた VRChat ワールドを確認します。

インスペクターフィールドはゲーム内では表示されないため、これは重要です。 VRChat でストリームが失敗した場合、通常、どのステージが失敗したかを特定するには、デバッグ キャンバスが最も早い方法です。
:::

## 何を割り当てるか {#what-to-assign}

コントローラーのプレハブには含まれないため、`TSMPDebugCanvas` を別途追加します。

- `Encoder`: 送信者 `TSMPEncoder` (このキャンバスに TX データを表示する場合)。
- `Decoder`: 受信者 `TSMPDecoder` (このキャンバスに RX データを表示する場合)。
- `Target Text`: Unity UI `Text` コンポーネント。

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPDebugCanvas
target: inspector.debug
:::

## 送信フィールド {#tx-fields}

| 分野 | 意味 |
| --- | --- |
| `TX` ビットレート | TSMP の推定送信データ速度。 |
| `frame` | 現在のエンコーダ フレーム インデックス。エンコード中に増加するはずです。 |
| `payload` | 使用可能なペイロード バイトが使用可能なペイロード バイトを超えています。 |
| `msg` | このフレームに書き込まれたペイロード メッセージの合計。 |
| `var` | 変数状態メッセージ。 |
| `rpc` | RPC メッセージ。 |
| `codec` | 選択したコーデック ID。 |
| `size` | 出力フレームサイズ。 |

## RX フィールド {#rx-fields}

| 分野 | 意味 |
| --- | --- |
| `RX` ビットレート | TSMP の推定受信データ速度。 |
| `loss` | スキップされたフレームの推定パーセンテージ。 |
| `valid` | フレーム状態。スキップや検査だけでも真になります。 |
| `header` | ヘッダーが有効かどうか。 |
| `payload` | ヘッダーによって要求されたペイロード バイト。 |
| `available` | デコードされたテクスチャから利用可能なペイロード バイト。 |
| `msg` | 宣言されたメッセージ数。 |
| `var` | 変数値が適用されます。 |
| `rpc` | 呼び出し成功数ではなく、解析した RPC 数。 |
| `dupFrame` | デコーダによってスキップされた重複フレーム。 |
| `dupRpc` | 重複した RPC 呼び出しがデコーダーによってスキップされました。 |

## 一般的な状態の読み取り {#reading-common-states}

Udon の `clearAfterEncode` が出力後にクリアするのはメッセージバッファとカウンターです。テクスチャではありません。TX が 0 でも空のフレームとは限りません。

`header=yes` でも `valid=no` の場合は、ペイロード型とレイアウトを確認します。`msg` は成功件数ではなく宣言された件数です。スキップ時には以前のカウンターが残ることがあります。

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPTransSyncDebugCanvas
target: inspector.transsync
:::

## デバッグ時に使用する方法 {#how-to-use-it-while-debugging}

入力を 1 つ変更して TX と RX の番号を比較します。番号が止まる場合や受信しても変化がない場合は[診断手順](../troubleshooting/index.md#quick-diagnosis-order)を確認します。
