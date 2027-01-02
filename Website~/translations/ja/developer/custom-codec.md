# カスタムコーデック

バイトをピクセルで表現する方法を変えるにはコーデックを作成します。値自体を小さくするには[フィールド圧縮](compression.md)を使います。[ハンドラー](codec-implementation.md#2-implement-the-c-handler)と[デコードシェーダー](codec-implementation.md#5-write-a-decode-shader)は対で使います。

## コア シェーダに含まれるもの {#core-shader-includes}

| 含む | 用途: | API |
| --- | --- | --- |
| `TSMPDecodeCommon.cginc` | 共有デコード ユニフォーム、`appdata`/`v2f`、頂点関数、ブロック サンプリング ヘルパー、輝度サンプリング、および YCoCg 変換ヘルパー。 | [スクリプト API: `TSMPDecodeCommon.cginc`](../scripting-api/decode-common.md) |
| `TSMPDecodeByteOutput.cginc` | バイトインデックス付きの `DecodeByte(index)` 関数を、デコーダによって読み取られた RGBA バイト出力テクスチャに変換します。 | [スクリプト API: `TSMPDecodeByteOutput.cginc`](../scripting-api/decode-byte-output.md) |

この順で読み込み、2 つの include の間に `int DecodeByte(int byteIndex)` を定義します。`_FlipY` はファイルではなく uniform です。

## パッケージの形状 {#package-shape}

[package.json](codec-package-definition.md#package-identity) · [Runtime](codec-implementation.md#package-layout)

:::choice platform required
::case unity
UPM: `dependencies` で Core のバージョンを固定します。ローカルプロジェクトから Core と依存先を解決できるようにします。
::case vrchat
VPM: `vpmDependencies` で Core の対応範囲を指定します。ランタイムアセンブリに UdonSharp のアセンブリ定義を追加します。
:::

## ランタイムクラス {#runtime-class}

`codecId`（UInt16）はハンドラー、`SymbolMode`（byte）はブロックの表現を指定します。どちらも 0 は Luma4 用です。例ではプレハブの ID とコード内のモードにそれぞれ 128 を使います。正式な割り当てではないため既存の ID と照合します。独自ペイロードでも 56 バイトのヘッダーは Luma4 が読むため、Luma4 を残します。

## 必要なエンコーダ メソッド {#required-encoder-methods}

| 方法 | 要件 |
| --- | --- |
| `GetEncoderSymbolMode()` | フレームヘッダーに書き込まれたシンボルモードを返します。 |
| `GetEncoderPayloadStartRow(...)` | ペイロード ブロックがどこから始まるかを Core に伝えます。 |
| `GetEncoderPayloadCapacityBytes(...)` | 適合するペイロード バイト数を Core に伝えます。 |
| `WriteEncoderPayload(...)` | 提供されたピクセル バッファにペイロード バイトを書き込みます。 |

UdonSharp の互換性を維持するために、ロジックを単純にし、サポートされていない C# 構造を避けてください。

パッケージに安定したシンボル モード値を選択し、インストールされている他のコーデックとの衝突を回避します。コアのエンコーダーとデコーダーは、フレーム ヘッダーを通じてこの値を渡します。コーデック パッケージにはその意味があります。

## コーデックのオプション {#codec-options}

`GetEncoderCodecOptionByteCount()` と `GetEncoderCodecOptionByte(int index)` をオーバーライドし、最大 5 バイトのオプションを指定します。デコーダーは `ApplyDecodeOptions()` を呼ぶ**前に** `codecOptionBytes` を設定します。このメソッドで固有のマテリアルプロパティを設定します。

## デコーダーマテリアル {#decoder-materials}

ネイティブ/エディターのデコードをサポートするには、Udon 以外のパス内でこれらをオーバーライドします。

```csharp
public override int DecodeMaterialCount => 1;
public override Material GetDecodeMaterial(int index) => byteDecodeMaterial;
public override void ConfigureMaterials(CodecMaterialContext context)
```

実行時デコードの場合、`ApplyDecodeOptions()` は次のようなフィールドを設定する必要があります。

- `selectedDecodeMaterial`
- `payloadStartRow`
- `payloadBlockCount`
- シェーダに必要なコーデック固有の状態

## ネイティブエディターの作成 {#native-editor-writing}

コーデックがエディター/ネイティブ C# パスにフレームを書き込む必要がある場合は、次を実装します。

```csharp
public override bool TryWriteFrame(
    Texture2D texture,
    int blockSize,
    byte[] headerBytes,
    byte[] payloadBytes,
    out string error)
```

UdonSharp が使用できない API を使用する場合は、このメソッドを `#if !COMPILER_UDONSHARP` 内に保持してください。

## 登録 {#registration}

`TSMPSetup` に掲載するには:

1. コーデック コンポーネントをプレハブに配置します。
2. 安定した `codecId` を設定します。
3. 読み取り可能な `displayName` を設定します。
4. `package.json` にパッケージのメタデータを含めます。
5. プレハブを参照する `TSMPCodecCatalog` を追加または生成します。
6. `TSMPSetup` でコーデックを更新します。

エンコーダはコーデック クラスを直接参照しないでください。 `TSMPCodec` API を介して検出して呼び出す必要があります。

## 検証チェックリスト {#validation-checklist}

- エンコーダのペイロード容量は正しい。
- ヘッダー領域とペイロード領域は重なりません。
- コーデック オプション バイトはデコーダ状態に往復します。
- 出力は未使用領域をクリアします。
- デコーダーは破損したヘッダーを拒否します。
- コーデックは Unity Play モードおよび UdonSharp ランタイムで動作します。

## カスタム コーデックを作成する場合 {#when-to-write-a-custom-codec}

フィールドを小さくするには[圧縮プロバイダー](compression.md#provider)を実装します。ラスターコーデックは結果のバイトを扱います。

カスタム コーデックは、デフォルトの Luma4 パスがトランスポート要件を満たせない場合にのみ作成します。問題がセットアップ、容量、または OBS フィルタリングにある場合、新しいコーデックでは問題は解決されません。
