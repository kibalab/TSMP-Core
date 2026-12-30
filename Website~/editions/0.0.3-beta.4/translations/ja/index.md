# Texture Stream Message Protocol

[ドキュメントを読む](./intro.md) · [セットアップを始める](./getting-started/quickstart.md)

:::choice platform required
::case unity
TSMP は Unity シーンのランタイムデータをテクスチャフレームに記録して送信します。

[インストール · UPM](./getting-started/installation.md?platform=unity)
::case vrchat
VRChat ワールド内で、表示されるテクスチャ フレームを通して構造化されたランタイム データを送信します。

[インストール · VPM](./getting-started/installation.md?platform=vrchat)
:::

**[クイック スタート](./getting-started/quickstart.md)**  
controller prefab を配置し、Luma4 を選択して最初の TSMP frame を送信します。

**[セットアップ](./components/setup.md)**  
codec を更新し、binding を適用して Encoder と Decoder の構成を保ちます。

**[開発者向けドキュメント](./developer/index.md)**  
カスタム network behaviour、codec、shader decode path を実装します。
