# TSMP

**TSMP (Trans Sync Media Protocol)** は、テクスチャにシーンのデータを格納して送信します。

:::choice platform required
::case unity
エンコーダーはポーズ、変数、イベントを RenderTexture に書き込みます。受信側はそのテクスチャを直接読むか、キャプチャした映像を使います。
::case vrchat
ワールドは映像を受け取って演技を再現できます。映像が運ぶのは状態だけです。アバターのモデルとバインディングは受信する各ワールドに用意します。
:::

## どこから始めるべきか {#where-to-start}

配信の前に[ローカルループバック](getting-started/quickstart.md)を確認します。独自の値を送る場合は[フィールドの同期](scripting-api/transsync.md#key)から始めます。

## データの経路 {#mental-model}

`Scene → TSMPEncoder → RenderTexture → TSMPDecoder → Scene`

画像全体を転送します。拡縮や切り抜きでブロック境界がずれ、色補正でブロックの値が変わることがあります。

## プレハブから始めます {#start-with-the-prefab}

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`

プレハブをシーンに配置すると Setup がローカルループバックを構成します。外部から戻るテクスチャがある場合だけ Decoder Source Override に指定します。

## TSMP がシーンに追加するもの {#what-tsmp-adds-to-a-scene}

| 成分 | 何に使うのか |
| --- | --- |
| `TSMPSetup` | 参照、コーデックの選択、レンダー テクスチャ、バインディング、ネットワーク ID、およびランタイム テーブルを設定します。 |
| `TSMPEncoder` | 出力レンダー テクスチャ内に発信 TSMP フレームを作成します。 |
| `TSMPDecoder` | 受信した TSMP テクスチャを読み取り、デコードされたメッセージをディスパッチします。 |
| `TSMPNetwork*` コンポーネント | どのシーンデータを送受信するかを選択します。 |
| `TSMPDebugCanvas` | ゲーム内でフレーム、帯域幅、損失、ペイロード、ヘッダー、エラー診断を表示します。 |

## 状態とイベントの使い分け {#what-tsmp-is-good-at}

ポーズやアニメーションには[同期コンポーネント](components/sync-components.md)、単発の操作には [RPC](developer/custom-network-rpc.md) を使います。配列やポーズがフレームに収まらない場合は[フィールド圧縮](guides/compression.md)を検討します。

## ヘッダーの検査範囲 {#what-tsmp-does-not-hide}

ヘッダー CRC の対象はヘッダーだけです。検査に通っても、期待した値が受信オブジェクトに反映されたかを確認します。

## 次のステップ {#next-steps}

:::choice platform required
::case unity
1. Unity Package Manager で [TSMP](./getting-started/installation.md) をインストールします。
2. `TSMPController.prefab` を使用して [クイックスタート](./getting-started/quickstart.md) に従います。
3. Unity でテストする前に、[シーン チェックリスト](./getting-started/scene-checklist.md) を使用します。
4. 最初のトランスポート パスを設定している間、[トラブルシューティング](./troubleshooting/index.md) を開いたままにしてください。
::case vrchat
1. VPM リポジトリから [TSMP](./getting-started/installation.md) をインストールします。
2. `TSMPController.prefab` を使用して [クイックスタート](./getting-started/quickstart.md) に従います。
3. VRChat でテストする前に、[シーン チェックリスト](./getting-started/scene-checklist.md) を使用します。
4. 最初のトランスポート パスを設定している間、[トラブルシューティング](./troubleshooting/index.md) を開いたままにしてください。
:::
