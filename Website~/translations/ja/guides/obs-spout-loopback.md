---
help:
  tsmp.spout: sender-path
---

# OBS および Spout ループバック

**A** はローカルのエンコーダー出力、**B** は OBS から戻る映像です。別々のテクスチャを使います。先に A で[ローカルループバック](../getting-started/quickstart.md)を確認します。

## 送信者のパス {#sender-path}

1. Windows の Unity 送信側に KlakSpout（`jp.keijiro.klak.spout`）をインストールします。`TSMPSpoutOutput` にエンコーダーを指定し、`Prefer Encoder Output` をオンにして A を直接共有します。
2. OBS に Spout2 プラグインを導入し、Spout ソースに Unity の送信元を選択します。
3. キャンバスと出力解像度を A に合わせます。切り抜き、拡縮、色フィルターを使わず、ヘッダー全体がプレビューに映ることを確認します。

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPSpoutOutput
target: inspector.spout
:::

## 受信側パス {#receiver-path}

ローカルでは OBS の Spout 出力に別名を付け、Unity の Spout 受信側から新しい RenderTexture B に書き込みます。送信元には Unity ではなく **OBS** を選択します。配信経由なら動画プレイヤーの出力テクスチャが B です。

`TSMPSetup → Setup → Decoder Source Override` に B を指定します。デコーダーだけを変更すると、次の設定更新で A に戻る場合があります。

## 6. 受信値を確認する {#recommended-first-test}

:::choice platform required
::case unity
再生中に `ChatChannel.outgoingText` を変更し、`incomingText` を確認します。
::case vrchat
Unity から動く Transform を送信します。ワールドでは動画出力を B に接続し、ローカルアニメーションのない受信 Transform を確認します。
:::

## 予想される動作 {#expected-behaviour}

入力を変えながら **OBS の戻り経路だけ**を止めます。バッファが空になると TX は進み、RX は止まります。両方進むなら B が OBS を迂回していないか確認します。経路を戻して新しい値を送ります。

## 受信機が動かない場合 {#if-the-receiver-does-not-move}

A と B を比較します。ヘッダーがない場合は切り抜きと入力元を、正常なら[適用した変数とバインディング](../troubleshooting/index.md)を確認します。

## 動きが遅れたり途切れたりする場合 {#if-motion-is-delayed-or-choppy}

一定の動きでフレーム番号を比較します。RX の番号が飛ぶ場合はキャプチャ間隔とデコーダー負荷を確認します。規則的なら対応コンポーネントで `Continuous` を試します。補間で失われたイベントは復元できません。
