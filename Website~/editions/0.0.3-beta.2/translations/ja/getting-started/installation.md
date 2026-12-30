# インストール

## 要件 {#requirements}

必須：

- Unity 2022.3 LTS。
- UdonSharp を含む VRChat Worlds SDK 3.9.0 以降。このバージョンでは UPM での導入にも SDK が必要です。

## パッケージのインストール {#package-installation}

:::choice platform required
::case unity
SDK なしで導入できる最初の組み合わせは Core `0.2.0-beta.1` と Luma4 `0.0.3-beta.3` です。

**UPM パッケージ ID**

Unity Package Manager を通じてインストールする場合は、同じパッケージ ID を使用します。

```text
com.kibalab.tsmp
```

このリリースでは SDK を導入した上で、次のバージョンのソースを `Packages/` に配置します。

```json
"com.kibalab.tsmp.core": "0.0.3-beta.2",
"com.kibalab.tsmp.codec.luma4": "0.0.3-beta.1"
```
::case vrchat
VRChat Creator Companion または別の VPM 互換パッケージ マネージャーを介して TSMP をインストールします。

通常の VRChat ワールド プロジェクトの場合は、VPM を使用します。 TSMP ツールが期待するパッケージ メタデータを使用して TSMP をインストールします。

- VRChat ワールドを構築する場合は Worlds SDK 3.9.0 以降。
- UdonSharp VRChat 内で TSMP を実行する場合。

**VPM リポジトリ**

この VPM リポジトリを追加します。

```text
https://vpm.kiba.red/
```

次に、以下をインストールします。

```text
TSMP
```

デフォルトのパッケージでは、Core と Luma4 コーデックがインストールされます。 Luma4 は推奨される最初のコーデックであり、サンプル コントローラー プレハブで使用されます。

UPM を直接使用する特定のパッケージ管理理由がない限り、VRChat プロジェクトには VPM を使用します。
:::

## インストール後 {#after-installation}

これらのアセットが利用可能であることを確認します。

- `Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`
- Luma4 コーデック パッケージ。
- コンポーネントの追加の `TSMPSetup`、`TSMPEncoder`、および `TSMPDecoder` コンポーネント。

:::choice platform required
::case unity
アセットがない場合は Unity Package Manager でパッケージ ID を確認します。
::case vrchat
これらのいずれかが欠落している場合は、VCC パッケージ リストを更新し、TSMP リポジトリが正しく追加されたことを確認します。
:::
