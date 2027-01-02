# Trans Sync Media Protocol

:::choice platform required
::case unity
TSMP はオブジェクトの位置やポーズをテクスチャフレームに記録します。別の Unity シーンでそのフレームを読み取ると、動きを再現できます。

[TSMP とは](./intro.md) · [UPM でインストール](./getting-started/installation.md?platform=unity)
::case vrchat
TSMP はオブジェクトの位置やアバターのポーズをテクスチャフレームに記録します。VRChat ワールドで映像ストリームからそのフレームを読み取ると、動きを再現できます。

[TSMP とは](./intro.md) · [VPM でインストール](./getting-started/installation.md?platform=vrchat)
:::

**[クイックスタート](./getting-started/quickstart.md)**  
コントローラーのプレハブを配置し、Luma4 を選んで最初のフレームを送信します。

**[TSMPSetup](./components/setup.md)**  
エンコーダーとデコーダーを接続し、コーデックを選んでネットワーク ID を確認します。

**[開発者向けドキュメント](./developer/index.md)**  
独自のネットワーク動作やコーデックの実装方法、シェーダーでのデコード方法を説明します。

[圧縮の選び方と設定](guides/compression.md) · [圧縮プロバイダーの実装](developer/compression.md)
