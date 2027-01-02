# 開発者テスト

TSMP ランタイム コードを変更する場合、ネットワーク動作を追加する場合、またはコーデックを追加する場合には、このチェックリストを使用してください。

テストでは次の 2 つのことを個別にカバーする必要があります。

- Unity インポートと UdonSharp コンパイルの健全性。
- 実際のテクスチャ パスを介したランタイム フレームの動作。

## 静的チェック {#static-checks}

プロジェクト ファイルが利用可能な場所で Unity C# ビルドを実行します。

```powershell
dotnet build .\K13A.TSMP.Core.csproj --no-restore
dotnet build .\K13A.TSMP.Core.Editor.csproj --no-restore
```

これらのチェックは Unity インポートや UdonSharp コンパイルに代わるものではありませんが、多くの C# リファレンスの問題を早期に検出します。

## 統一性チェック {#unity-checks}

:::choice platform required
::case unity
- Unity はスクリプトを欠落することなくインポートします。
- `TSMPSetup` はコーデックを更新できます。
- Setup が再生とビルドの前にバインディングを更新します。`TSMPSetup → Debug` で ID を確認します。
- サンプル プレハブ参照は引き続き有効です。
- エンコーダーとデコーダーのインスペクターは、予想される診断を表示します。
- Luma4 が [コーデック] タブに表示されます。
::case vrchat
- Unity はスクリプトを欠落することなくインポートします。
- UdonSharp コンパイルは成功しました。
- `TSMPSetup` はコーデックを更新できます。
- Setup が再生とビルドの前にバインディングを更新します。`TSMPSetup → Debug` で ID を確認します。
- サンプル プレハブ参照は引き続き有効です。
- エンコーダーとデコーダーのインスペクターは、予想される診断を表示します。
- Luma4 が [コーデック] タブに表示されます。
:::

## ランタイムスモークテスト {#runtime-smoke-test}

:::choice platform required
::case unity
UI Button で [Cube のテスト](../getting-started/quickstart.md)を実行します。[ChatChannel](../scripting-api/transsync.md#key) に複数言語の文字列を入力し、入力欄ではなく受信欄を確認します。
::case vrchat
UdonSharp の全プログラムをコンパイルし、ローカルビルドで Interact による [Cube のテスト](../getting-started/quickstart.md)を行います。Unity C# のコンパイルだけでは Udon API の公開状況は確認できません。
:::

## プロトコルのテスト {#protocol-tests}

同じハッシュで[圧縮フィールド](compression.md#contract)と標準の代替値を順に送ります。コールバックで宣言型を確認し、不正な形式で最後の正常値が変わらないことを検証します。Player でも試し、ビルド時のクラス除去を検出します。

- 有効なフレーム ヘッダーは CRC 検証に合格します。
- 変更されたヘッダー バイトは CRC 検証に失敗します。
- 空の `VariableState` メッセージはカウントされません。
- RPC 専用フレームはエンコードされます。
- ペイロード コピー/FEC 参照は再導入されません。
- ペイロード容量の境界により、サイズ超過のフレームが拒否されます。

## コーデックのテスト {#codec-tests}

- ヘッダー領域は正しくデコードされます。
- ペイロード容量は実際の書き込み可能なデータと一致します。
- ペイロードの開始行がデコーダー シェーダーの期待と一致します。
- コーデック オプション バイトはヘッダーに残ります。
- 未使用の出力領域はクリアまたは無視されます。
- デコードは、ターゲット キャプチャ パスを介したテクスチャ転送後に機能します。

## 回帰チェックリスト {#regression-checklist}

リリースする前に、次のテストを行ってください。

:::choice platform required
::case unity
- コアと Luma4 のデフォルトのインストール。
- 編集時のエンコーディング。
- Unity Play モードのエンコードとデコード。
- OBS/Spout リリースでトランスポート、コーデック、またはシェーダーの動作が変更された場合のループバック。
::case vrchat
- コアと Luma4 のデフォルトのインストール。
- 編集時のエンコーディング。
- Unity Play モードのエンコードとデコード。
- VRChat ランタイムをアップロードしました。
- OBS/Spout リリースでトランスポート、コーデック、またはシェーダーの動作が変更された場合のループバック。
:::
