---
help:
  tsmp.codec-luma4: luma4
---

# コーデック

コーデックはペイロードのバイト列とピクセルブロックを相互に変換します。フィールド圧縮はこの処理より前に行われます。

## Luma4 {#luma4}

Luma4 は 16 段階の明るさで 1 ブロックに 4 ビットを格納します。ペイロードの 1 バイトには 2 ブロックが必要です。ペイロードのコーデックを問わず、ヘッダーの読み取りにも Luma4 が必要です。

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecLuma4
target: inspector.codec-luma4
:::

## Luma4 を選択 {#selecting-luma4}

`TSMPSetup → Codec` で `Luma4` を選択します。表示されない場合は[インストール済みパッケージ](../getting-started/package-layout.md)を確認し、`Refresh Codecs` を実行します。送受信のブロックサイズを揃えます。

## デコードされたフレームが失敗した場合 {#if-the-decoded-frame-fails}

まず[直接入力](../getting-started/quickstart.md)で確認します。キャプチャ映像だけ失敗する場合は、コーデックを変更する前にエンコーダー出力と映像の端、向き、明るさを比較します。
