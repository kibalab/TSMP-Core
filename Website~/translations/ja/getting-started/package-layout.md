# パッケージレイアウト

:::choice platform required
::case unity
Unity Package Manager で Core と Luma4 をインストールします。
::case vrchat
ほとんどのユーザーは、VPM リポジトリからデフォルトの `TSMP` パッケージをインストールする必要があります。これにより、必要なランタイムとデフォルトの Luma4 コーデックが導入されます。
:::

## デフォルトのパッケージ {#default-package}

VPM の一括パッケージ `com.kibalab.tsmp` は Core と Luma4 を一緒に導入します。UPM の場合は[インストール手順](installation.md)を参照してください。

## コアパッケージ {#core-package}

`com.kibalab.tsmp.core` は Setup、エンコーダー、デコーダー、ネットワークコンポーネント、診断機能を提供します。依存先の `com.kibalab.tsmp.compression.andc` が `com.kibalab.andc` を導入します。インストールだけではフィールド圧縮は有効になりません。

## Luma4 コーデック パッケージ {#luma4-codec-package}

`com.kibalab.tsmp.codec.luma4` が Core に依存します。逆ではありません。ペイロードが別のコーデックでもヘッダーを読むため、デコーダーには Luma4 ハンドラー（ID 0）を残します。

## サンプル {#samples}

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`
