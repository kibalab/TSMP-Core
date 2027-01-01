# Texture Stream Messaging Protocol

[ドキュメント](./intro.md) · [クイックスタート](./getting-started/quickstart.md)

:::choice platform required
::case unity
TSMP は Unity シーンのランタイムデータをテクスチャフレームに記録して送信します。

[インストール · UPM](./getting-started/installation.md?platform=unity)
::case vrchat
TSMP は描画したテクスチャフレームを使ってランタイムデータを送信します。エンコーダー、デコーダー、ネットワークコンポーネントは UdonSharp に対応し、標準コーデックは Luma4 です。

[インストール · VPM](./getting-started/installation.md?platform=vrchat)
:::

**[VRChat ランタイム](./components/network-behaviour.md)**  
UdonSharp の状態をテクスチャストリームに記録し、受信側の TSMP ネットワークコンポーネントで復元します。

**[標準コーデック Luma4](./codecs/overview.md)**  
標準の Luma4 コーデックでテクスチャの伝送経路を確認します。

**[設定と診断](./components/setup.md)**  
Setup、コーデックの検出、デバッグキャンバスとトラブルシューティングを扱います。
