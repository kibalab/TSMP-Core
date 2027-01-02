# インストール

通常の Unity アプリか VRChat ワールドかに応じてインストール方法を選びます。両方で同じコンポーネントのソースを使うため、Standalone 専用ブランチは不要です。

## 要件 {#requirements}

- Unity 2022.3 LTS。通常の Unity の検証には Windows 上の Unity 2022.3.22f1 を使用しています。
- Core と実際のコーデックパッケージ。まず Luma4 を使用してください。
- コーデックのシェーダーと非同期 GPU readback に対応したグラフィックスデバイス。

## パッケージのインストール {#package-installation}

:::choice platform required
::case unity
Windows エディターでのループバック確認構成：Unity 2022.3.22f1、D3D11、[Core](https://github.com/kibalab/TSMP-Core) 1.3.0、[Luma4](https://github.com/kibalab/TSMPCodec-Luma4) 1.0.0、[アダプター](https://github.com/kibalab/TSMPCompression-ANDC) 0.2.0、[ANDC](https://github.com/kibalab/ANDC) 0.3.0。

SDK がない場合、コンポーネントは MonoBehaviour として動作します。Animator ベースのヒューマノイドキャプチャ、Transform、TransSync フィールド、RPC は Unity Editor と Windows Player で利用できます。VRChat プレイヤー情報の取得には SDK が必要ですが、受信したポーズを用意したアバターリグに適用する処理にはプレイヤー API は不要です。

**通常の Unity: UPM**

通常の Unity 対応を含む Core と Luma4 を使用してください。古いパッケージでは UPM メタデータにも Worlds SDK への依存が残っている場合があります。その場合、SDK のシンボルを削除するだけでは解決しません。

Core は TSMP Compression ANDC（`com.kibalab.tsmp.compression.andc`、`0.2.0`）に依存し、このアダプターは ANDC（`com.kibalab.andc`、`0.3.0`）に依存します。設定済みの UPM レジストリに両方のバージョンがあれば、**Add package from disk** で Core を追加すると自動でインストールされます。

1. Core と Luma4 を用意します。レジストリに依存パッケージがそろっていない場合は、手順 2～4 の代わりに下記のローカルマニフェストを使います。
2. Core の `Packages/com.kibalab.tsmp.core/package.json` を選択します。
3. Luma4 の `Packages/com.kibalab.tsmp.codec.luma4/package.json` を選択します。
4. パッケージ解決とスクリプトのコンパイルが完了するまで待ちます。

プロジェクトの `Packages/manifest.json` にローカルパッケージのフォルダーを指定することもできます。実際の配置に合わせてパスを変更してください。

```json
{
  "dependencies": {
    "com.kibalab.andc": "file:../../ANDC/Packages/com.kibalab.andc",
    "com.kibalab.tsmp.compression.andc": "file:../../TSMPCompression-ANDC/Packages/com.kibalab.tsmp.compression.andc",
    "com.kibalab.tsmp.core": "file:../../TSMP-Core/Packages/com.kibalab.tsmp.core",
    "com.kibalab.tsmp.codec.luma4": "file:../../TSMPCodec-Luma4/Packages/com.kibalab.tsmp.codec.luma4"
  }
}
```

既存の `dependencies` にこれらの項目をまとめて追加します。レジストリにアダプターと ANDC がそろっていれば、その 2 行は省略できます。UPM は VRCSDK をインストールしません。

SDK のないプロジェクトで `UDONSHARP` や `COMPILER_UDONSHARP` を手動定義しないでください。既存プロジェクトから SDK を削除した場合は、残った SDK 関連のカスタムシンボルも削除します。

**Player 設定**

検証済みの構成は **Windows x64、Mono、Managed Stripping 無効**です。他のアプリにフォーカスが移っても送受信を続ける場合は **Run In Background** を有効にしてください。

IL2CPP と stripping はアプリごとに別途検証が必要です。TransSync フィールドの検索と RPC 呼び出しにはリフレクションを使用します。stripping を有効にする場合、リフレクションからのみ使用するフィールドやメソッドを保持してください。Mono ビルドの成功は IL2CPP の成功を意味しません。
::case vrchat
**VRChat ワールドの場合のみ** Worlds SDK 3.9.0 以降と、同梱の UdonSharp。

**VRChat: VPM**

VRChat Creator Companion または VPM 対応マネージャーに次のリポジトリを追加します。

```text
https://vpm.kiba.red/
```

**TSMP Core** と **TSMP Codec Luma4** をインストールします。VPM は Core に必要な Worlds SDK と TSMP Compression ANDC（`>=0.2.0`）、さらにアダプターに必要な ANDC（`>=0.3.0`）を取得します。圧縮を有効にする前に、受信側を更新してシェーダーを再ビルドしてください。

パッケージの import と SDK のスクリプトコンパイルが完了したら、下記の共通コントローラーを使用します。Udon コンポーネントとバインディングは TSMP が自動で準備します。
:::

## コントローラーを配置する {#add-the-controller}

まず標準形式で送受信を確認します。ANDC プロファイルがインストールされても、すべてのフィールドが自動で圧縮されるわけではありません。通常の Unity 送信側で圧縮を使う場合は[圧縮設定](../guides/compression.md#requirements)を参照してください。

通常の Unity と VRChat のどちらでも `Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab` をシーンにドラッグします。変換メニューや手動の Apply Setup は不要です。Setup が必要なコンポーネントを作成し、インストール済みのコーデックを自動で検出します。

ローカルループバックでは `TSMPSetup → Setup → Decoder Source Override` を空にします。外部配信ではここに戻り映像のテクスチャを設定します。デコーダー側だけで設定した入力は準備時に上書きされることがあります。

作業用テクスチャとマテリアルは `Assets/TSMPGenerated` に自動生成されます。シーンと一緒にバージョン管理へ含めてください。インストール済みパッケージを変更せず、各 Controller の出力を独立させます。

パッケージの Udon Program Asset は SDK 環境でのみ使用します。共通 Controller は SDK なしで利用できますが、他のデモシーンにはアバター、ストリーミングプラグイン、VRChat コンポーネントなどの依存が必要な場合があります。

## 既存のシーン {#existing-scenes}

既存 Controller のプレハブ参照とオーバーライドを維持するため、以前のプレハブは元の GUID のまま `Samples/Legacy/TSMPControllerLegacy.prefab` に保持します。新しいインスタンスには共通の `Samples/TSMPController.prefab` を使用します。既存 SDK シーンの変換コマンドは不要です。ただし、以前のシーンを SDK のないプロジェクトへ移す場合は、共通 Controller を使用し、他の任意依存も確認してください。Legacy プレハブ自体は SDK なしで使う共通サンプルではありません。

次は [クイックスタート](quickstart.md) に進みます。
