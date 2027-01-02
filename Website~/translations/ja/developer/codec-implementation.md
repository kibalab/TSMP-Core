# コーデック実装ガイド

1 バイトをグレーの 1 ブロックに書くテスト用の `MyCodec` を作ります。テクスチャの直接テスト向けです。非可逆圧縮の映像では隣り合う輝度を区別できない場合があります。

## 実装順序 {#implementation-order}

次の順序でコーデックを構築します。

1. 安定した `codecId` とシンボル モードを選択します。
2. 容量計算を実装します。
3. C# でペイロードの書き込みを実装します。
4. 書き込まれたピクセルからバイトを回復できるデコード シェーダーを作成します。
5. デコードマテリアルを設定します。
6. コーデック プレハブ/カタログを登録します。
7. 実際のシーン データを使用する前に、バイトごとの往復を検証します。

複雑なシェーダから始めないでください。まず、1 つの既知のフレームを介して小さなペイロードを往復させます。

## コーデック パイプライン {#codec-pipeline}

```text
TSMPEncoder
  -> builds header bytes and payload bytes
  -> queries TSMPCodec for symbol mode, start row, capacity, options
  -> passes payload bytes and pixel buffer to TSMPCodec
  -> TSMPCodec writes encoded pixels
  -> output texture is captured or transported

TSMPDecoder
  -> reads frame header
  -> validates CRC
  -> selects codec by codecId
  -> applies codec options
  -> runs codec decode material into a byte texture
  -> reads payload bytes and dispatches messages
```

エンコーダはコーデック固有のクラスを認識しません。選択された `TSMPCodec` をベース API 経由で呼び出します。これにより、オプションのコーデック パッケージがコアから独立した状態になります。

## パッケージレイアウト {#package-layout}

```text
com.example.tsmp.codec.mycodec/
  package.json
  Runtime/
    Scripts/
      TSMPCodecMyCodec.cs
    Shaders/
      TSMPDecodeMyCodecBytes.shader
      TSMPDebugMyCodecCalibration.shader
    Materials/
      GPUDecoderMyCodec.mat
    Prefabs/
      TSMPCodecMyCodec.prefab
  Samples/
```

[package.json](codec-package-definition.md#package-identity)

:::choice platform required
::case unity
UPM: `dependencies` で Core のバージョンを固定します。ローカルプロジェクトから Core と依存先を解決できるようにします。
::case vrchat
VPM: `vpmDependencies` で Core の対応範囲を指定します。ランタイムアセンブリに UdonSharp のアセンブリ定義を追加します。
:::

## 1. シンボル モデルを選択します {#1-choose-the-symbol-model}

`codecId`（UInt16）はハンドラー、`SymbolMode`（byte）はブロックの表現を指定します。どちらも 0 は Luma4 用です。例ではプレハブの ID とコード内のモードにそれぞれ 128 を使います。正式な割り当てではないため既存の ID と照合します。独自ペイロードでも 56 バイトのヘッダーは Luma4 が読むため、Luma4 を残します。

ヘッダー幅も確認します。56 バイトには Luma4 で 112 ブロック必要なので、3 行なら 1 行に最低 38 ブロック必要です。ブロックサイズ 8 の場合、幅 296 px は 37 ブロックなので 304 px 以上にします。

## 2. C# ハンドラーを実装する {#2-implement-the-c-handler}

以下のクラス全体を `TSMPCodecMyCodec.cs` として保存します。末尾のネイティブ書き込み処理もクラスに含まれます。

```csharp
using K13A.TSMP;
using UnityEngine;

[AddComponentMenu("TSMP/Codecs/My Codec")]
public sealed class TSMPCodecMyCodec : TSMPCodec
{
    private const int SymbolModeMyCodec = 128;
    private const int BitsPerSymbol = 8;

    public Material byteDecodeMaterial;

    public override int GetEncoderSymbolMode()
    {
        return SymbolModeMyCodec;
    }

    public override int GetEncoderPayloadStartRow(int width, int blockSize)
    {
        return 5;
    }

    public override int GetEncoderPayloadCapacityBytes(int width, int height, int blockSize)
    {
        int activeWidthBlocks = GetEncoderActiveWidthBlocks(width, blockSize);
        int activeHeightBlocks = GetEncoderActiveHeightBlocks(height, blockSize);
        int payloadRows = Mathf.Max(0, activeHeightBlocks - GetEncoderPayloadStartRow(width, blockSize) - 1);
        return activeWidthBlocks * payloadRows * BitsPerSymbol / 8;
    }

    public override bool WriteEncoderPayload(
        Color32[] pixels,
        int width,
        int height,
        int blockSize,
        byte[] payloadBytes,
        int payloadByteCount)
    {
        int activeWidthBlocks = GetEncoderActiveWidthBlocks(width, blockSize);
        if (payloadBytes == null || payloadByteCount < 0 ||
            payloadByteCount > payloadBytes.Length ||
            payloadByteCount > GetEncoderPayloadCapacityBytes(width, height, blockSize))
            return false;

        int payloadStartBlock = GetEncoderPayloadStartRow(width, blockSize) * activeWidthBlocks;

        for (int i = 0; i < payloadByteCount; i++)
            WriteEncoderColorBlockAtIndex(pixels, width, height, blockSize, payloadStartBlock + i, ByteToColor(payloadBytes[i]));

        return true;
    }

    public override void ApplyDecodeOptions()
    {
        selectedDecodeMaterial = byteDecodeMaterial;
        payloadStartRow = GetEncoderPayloadStartRow(0, 8);
        payloadBlockCount = byteCount;
    }

    private static Color32 ByteToColor(byte value)
    {
        return new Color32(value, value, value, 255);
    }

#if !COMPILER_UDONSHARP
    public override int SymbolMode => SymbolModeMyCodec;
    public override int GetPayloadStartRow(int width, int blockSize)
        => GetEncoderPayloadStartRow(width, blockSize);

    public override int GetPayloadCapacityBytes(int width, int height, int blockSize)
        => GetEncoderPayloadCapacityBytes(width, height, blockSize);

    public override int GetPayloadBlocksForBytes(int byteCount) => byteCount;

    public override bool TryWriteFrame(Texture2D texture, int blockSize,
        byte[] headerBytes, byte[] payloadBytes, out string error)
    {
        if (!ValidateRasterFrame(texture, blockSize, headerBytes, payloadBytes, out error))
            return false;

        int width = texture.width;
        int height = texture.height;
        Color32[] pixels = FrameRaster.CreateClearedPixels(width, height);
        Luma4Raster.WriteBaseRegions(pixels, width, height, blockSize, headerBytes);
        if (!WriteEncoderPayload(pixels, width, height, blockSize, payloadBytes, payloadBytes.Length))
        {
            error = "Payload does not fit the raster.";
            return false;
        }
        FrameRaster.WriteEndMarker(pixels, width, height, blockSize);
        texture.SetPixels32(pixels);
        texture.Apply(false, false);
        return true;
    }

    public override int DecodeMaterialCount => byteDecodeMaterial != null ? 1 : 0;
    public override Material GetDecodeMaterial(int index) => index == 0 ? byteDecodeMaterial : null;
#endif
}
```

## 3. エンコーダロジックの書き込み {#3-write-encoder-logic}

エンコーダ側のメソッドは `WriteEncoderPayload` です。

受け取ります:

| パラメータ | 意味 |
| --- | --- |
| `pixels` | 書き込み可能な出力ピクセルまたはブロック バッファー。 |
| `width`、`height` | 出力フレームの寸法。 |
| `blockSize` | 1 つのエンコードされたブロックのサイズ。 |
| `payloadBytes` | ペイロードバッファ。 |
| `payloadByteCount` | 有効なペイロードのバイト数。 |

ルール:

- アクティブフレーム領域の外側に書き込まないでください。
- ヘッダー/ベース領域をそのまま維持します。
- コーデックが所有するペイロード領域のみを書き込みます。
- 必要な状態が欠落している場合は、`false` を返します。
- 未使用の容量を一貫してクリアまたは無視します。

`TSMPCodec` の便利なヘルパー:

- `GetEncoderActiveWidthBlocks`
- `GetEncoderActiveHeightBlocks`
- `WriteEncoderColorBlockAtIndex`
- `ReadEncoderBits`

### 容量はシェーダーと一致する必要があります {#capacity-must-match-the-shader}

最も一般的なコーデックのバグは、次の 3 つの値の不一致です。

- エンコーダのペイロード容量。
- エンコーダペイロード開始ブロック。
- デコーダ シェーダ `_StartBlock` および `_ByteCount`。

これらのいずれかが一致しない場合、ペイロード メッセージが破損または欠落していても、ヘッダーは正しくデコードできます。

## 4. コーデック オプションを追加する {#4-add-codec-options}

MyCodec はオプションを使いません。モードを追加する場合は `GetEncoderCodecOptionByteCount()` と `GetEncoderCodecOptionByte(index)` を実装し、プレハブの `supportsNativeEncoderOptionBytes` を有効にします。無効の場合は通常の Unity で `GetCodecOptionBytes()` が使われます。**既存の** `ApplyDecodeOptions()` のマテリアルと行の設定を残し、`ReadCodecOptionByte(index, fallback)` で同じ位置を読みます。

## 5. デコードシェーダーを作成する {#5-write-a-decode-shader}

デコード シェーダは、エンコードされたピクセルをバイト ピクセルに変換し直します。出力は、各 RGBA ピクセルがデコードされた 4 つのバイトを表すバイト テクスチャです。

シェーダーコントラクトは次のとおりです。

```text
DecodeByte(byteIndex) -> integer 0..255
```

`TSMPDecodeByteOutput.cginc` は、デコードされた 4 バイトを 1 つの出力ピクセルにパッキングする処理を行います。シェーダで実装する必要があるのは、コーデックのシンボル表現に対するバイト リカバリだけです。

この構造から始めます。

```hlsl
Shader "Hidden/TSMP/Decode MyCodec Bytes"
{
    Properties
    {
        _MainTex ("TSMP Source", 2D) = "black" {}
        _BlockSize ("Block Size", Float) = 8
        _SampleSize ("Sample Size", Float) = 0
        _StartBlock ("Start Block", Float) = 0
        _ByteCount ("Byte Count", Float) = 0
        _ActiveWidthBlocks ("Active Width Blocks", Float) = 80
        _SourceWidth ("Source Width", Float) = 640
        _SourceHeight ("Source Height", Float) = 360
        _OutputWidth ("Output Width", Float) = 14
        _OutputHeight ("Output Height", Float) = 1
        _FlipY ("Flip Y", Float) = 1
    }

    SubShader
    {
        Cull Off
        ZWrite Off
        ZTest Always

        Pass
        {
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.kibalab.tsmp.core/Runtime/Codecs/Common/Shaders/cgincs/TSMPDecodeCommon.cginc"

            int DecodeByte(int byteIndex)
            {
                if (byteIndex < 0 || byteIndex >= (int)_ByteCount)
                    return 0;

                float blockIndex = _StartBlock + byteIndex;
                float3 rgb = SampleBlockByIndex(blockIndex);
                return (int)round(saturate(rgb.r) * 255.0);
            }

            #include "Packages/com.kibalab.tsmp.core/Runtime/Codecs/Common/Shaders/cgincs/TSMPDecodeByteOutput.cginc"
            ENDCG
        }
    }

    Fallback Off
}
```

`TSMPDecodeCommon.cginc` は以下を提供します:

- ソース テクスチャのサンプリング。
- ブロックサンプリング。
- `PayloadBlockIndex`。
- YCoCg ヘルパー。
- フリップ Y 処理。

`TSMPDecodeByteOutput.cginc` は、出力ピクセルごとに `DecodeByte(byteIndex)` を 4 回呼び出し、RGBA バイト テクスチャを書き込みます。

### パスを含める {#include-paths}

共有 TSMP シェーダ ファイルのパッケージ インクルード パスを使用します。これにより、コーデック シェーダがプロジェクト `Assets` レイアウトから独立した状態になります。

### シェーダーのプロパティ {#shader-properties}

デコード マテリアルは、`TSMPCodec.ConfigureDecodeMaterial` で使用される標準プロパティをサポートする必要があります。

| 財産 | 意味 |
| --- | --- |
| `_MainTex` | ソース TSMP テクスチャ。 |
| `_BlockSize` | エンコードされたブロック サイズ (ピクセル単位)。 |
| `_SampleSize` | ヘッダー/セットアップからサンプル サイズをデコードします。 |
| `_StartBlock` | デコードする最初のペイロード ブロック。 |
| `_ByteCount` | 要求されたペイロードのバイト数。 |
| `_ActiveWidthBlocks` | フレームのアクティブなブロック幅。 |
| `_SourceWidth` / `_SourceHeight` | ソースフレームの寸法。 |
| `_OutputWidth` / `_OutputHeight` | バイトテクスチャの寸法。 |
| `_FlipY` | ソースサンプリングを垂直方向に反転するかどうか。 |

## 6. 必要に応じてキャリブレーションを追加します {#6-add-calibration-if-needed}

トランスポートの色が変わる場合は、ペイロード ブロックの前にキャリブレーション シンボルを追加します。

典型的なパターン:

1. エンコーダは既知のシンボル テーブルを書き込みます。
2. デコード シェーダがキャリブレーション テーブルをサンプリングします。
3. デコード シェーダは、最も近いキャリブレーション エントリによってペイロード ブロックを分類します。

必要に応じて、材料プロパティを通じてキャリブレーション開始ブロックを公開します。エディタ/ネイティブ パスには `ConfigureMaterials(CodecMaterialContext context)` を、ランタイム パスには `ApplyDecodeOptions()` を使用します。

## 任意のキャリブレーション準備 {#optional-calibration-preparation}

キャリブレーションは、受信映像内の既知の基準シンボルを測定し、ペイロードのサンプルと比較する処理です。出力バイトごとに同じ基準ブロックを読むと処理が重複します。LUT（ルックアップテーブル）を使うと、その計算を一度の GPU 準備パスへ移せます。

LUT は計算する場所だけを変えます。パケット形式やシンボルの判定アルゴリズムは変えません。追加パスの費用が上回るコーデックは、従来のデコード経路を維持してください。

### 呼び出し順序 {#call-order}

Decoder は**ヘッダーまたはペイロードの各バイトパスで**次の順に処理します。

1. コーデックを選び、`ApplyDecodeOptions()` でバイトマテリアルとレイアウトを決めます。
2. `_MainTex`、入力サイズ、ブロック/サンプルサイズ、`_StartBlock`、`_ByteCount`、バイト出力サイズ、`_FlipY` を設定します。
3. `PrepareDecode(source, material)` を呼びます。コーデックは今回の設定でキャリブレーションを準備できます。
4. 直後に同じ入力 Texture 参照をバイトマテリアルで Blit します。
5. LUT ではなく、バイト出力テクスチャから readback を要求します。

`ApplyDecodeOptions()` 内で準備しないでください。その時点ではパスの全プロパティがまだ設定されていません。`Start()`、コーデック変更時、フレームごとに一度だけの準備も不十分です。ヘッダーとペイロードのパスは設定と実行時点が異なる場合があります。

`TSMPDecoder` はヘッダーパスの前に入力を自身のスナップショットへコピーし、そのデコード処理のすべての準備・バイトパスへ渡します。渡されたテクスチャを変更・解放しないでください。映像側が元画像を更新しても、ヘッダーと payload は同じキャプチャ画像を読みます。フック自体は画像をコピーしないため、`TSMPDecoder` を使わずにコーデックを呼ぶ実装では入力を自分で固定してください。

### Luma4 の最小フック {#minimal-luma4-hook}

Luma4 ハンドラーは次のオーバーライドを使います。既存のコーデッククラス内で、エンコードメソッドと `ApplyDecodeOptions()` に加えて実装します。

```csharp
public override void PrepareDecode(Texture source, Material material)
{
    base.PrepareDecode(source, material);
    if (material == null || GetDecodeSampleSize(material) <= 1)
        return;

    PrepareCalibrationLut(source, material, 16);
}
```

Luma4 の基準シンボルは16個なので、テーブルは16×1です。有効サンプルサイズが1の場合、計測環境では準備費用が削減量を上回ったため従来経路を使います。これは Luma4 の方針であり、Core が他のコーデックへ強制する条件ではありません。独自コーデックでは準備費用も含めて計測し、条件を決めてください。

コーデックのプレハブで、継承した `calibrationMaterial` フィールドに Luma4 準備シェーダーのマテリアルを設定します。このフィールドは通常の Inspector では非表示です。パッケージのエディターツールまたは Inspector の Debug モードで設定してください。利用者には、追加操作が不要な設定済み catalog/プレハブを提供します。

バイトシェーダーにも `_CalibrationLut`、`TSMP_CALIBRATION_LUT` の local variant、従来サンプリング経路が必要です。[シェーダーガイド](./codec-shaders.md)に実装を示します。C# フックだけを追加してもシェーダーは LUT を使いません。

### 所有権とフォールバック {#resource-ownership-and-fallback}

- コーデックの基底クラスが生成した LUT RenderTexture を所有します。割り当ては再利用し、有効な各パスで内容を描き直し、無効化・破棄時に解放して破棄します。
- `calibrationMaterial` とバイトマテリアルは外部から渡す参照です。フックは生成しませんが、プロパティを変更します。Setup はコントローラーごとのマテリアルコピーを用意します。独自の組み込みでも共有マテリアルの競合を防いでください。
- 有効条件を調べる前に、必ず `base.PrepareDecode(source, material)` を呼びます。同じマテリアルが従来経路に戻る場合も、前の LUT キーワードを解除する必要があります。
- `OnDisable()` または `OnDestroy()` をオーバーライドしたら対応する基底実装も呼んでください。パッケージのマテリアルアセットや外部の入力/出力テクスチャを破棄しないでください。
- 入力、バイトマテリアル、準備マテリアルがない場合、不正な LUT 幅、空のバイト出力では準備を省略します。Native は準備シェーダーと ARGBFloat の対応状況も確認します。両経路で実際のフォーマットとテクスチャ生成結果を確認するため、従来のシェーダー variant を残してください。
- 1行の linear `ARGBFloat`（各チャネル32-bit float）、Point フィルター、mipmap なしを使います。Half・8-bit・sRGB 保存への変更は丸めにより判定境界のシンボルを変える可能性があります。
- 準備パスが複数なら順序を定め、各出力を完全に上書きします。書き込み中の LUT を同時に読まないでください。

宣言、ガード条件、ライフサイクルは [TSMPCodec Scripting API](../scripting-api/codec.md#runtime-decode-preparation) を参照してください。リソース不足、サンプル変更、無効化と再有効化、複数インスタンス、Player の両 variant をバイト単位で比較検証してください。

## 7. マテリアルを構成する {#7-configure-materials}

手順 5 の `Hidden/TSMP/Decode MyCodec Bytes` でマテリアルを作り、プレハブの `byteDecodeMaterial` に割り当てます。手順 2 でマテリアルの選択と `payloadStartRow = 5`、`payloadBlockCount = byteCount` の設定は済んでいます。補正パスは不要です。

## 8. エディタ/ネイティブフレーム書き込みの実装 {#8-implement-editornative-frame-writing}

手順 2 のクラスに `TryWriteFrame` が含まれています。通常の Unity が呼ぶ `TryWriteFrameBuffered` は既定でこのメソッドに委譲します。`ValidateRasterFrame` が参照するのは `GetEncoderPayloadCapacityBytes` ではなく `GetPayloadCapacityBytes` です。両方の値を揃えます。640 × 360、8 px なら 80 × 45 ブロックです。行 0～4 と最終行を除くと、開始ブロックは 400、容量は 80 × 39 = **3,120 バイト**です。3,121 バイトを拒否することも確認します。

## 9. コーデックを登録する {#9-register-the-codec}

`TSMPSetup` に表示するには:

1. コーデック コンポーネントを使用してプレハブを作成します。
2. `codecId`、`displayName`、マテリアル、オプションを割り当てます。
3. プレハブを参照する `TSMPCodecCatalog` アセットを追加します。
4. パッケージのメタデータを `package.json` に配置します。
5. `TSMPSetup` でコーデックを更新します。

エンコーダはコーデック タイプをハードコーディングしないでください。 `TSMPCodec` を通じて呼び出す必要があります。

## 10. コーデックを検証する {#10-validate-the-codec}

640 × 360 のリニア RGBA32 テクスチャでミップマップを切り、ポイントサンプリング、ブロックサイズ 8 を使います。`payload[i] = (byte)((i * 53 + 1) % 256)` で 3,120 バイトを生成します。`_StartBlock=400`、`_ByteCount=3120`、`_OutputWidth=780`、`_OutputHeight=1`、`_FlipY=1` でリニア 780 × 1 RGBA8 の出力に Blit します。最後のバイトまで照合します。ここで確認するのはラスターとシェーダーだけです。有効な NetworkFrame も別途テストします。

## 一般的な障害モード {#common-failure-modes}

| 症状 | 考えられる原因 |
| --- | --- |
| ヘッダーは有効ですが、ペイロードが無効です | ペイロードの開始行またはバイト容量が一致しません。 |
| CRC の不一致 | ヘッダー領域が破損しているか、シェーダーが間違ったピクセルを読み取っています。 |
| エディターでは動作するが、Udon では失敗する | ランタイム パスはサポートされていない API を使用しているか、ネイティブ パスと異なります。 |
| 古いデータは引き続き表示されます | 出力のクリアまたは未使用領域の処理が不完全です。 |
| デコーダーが読み取るバイト数が少なすぎます | `payloadBlockCount` または `_ByteCount` は間違っています。 |
| セットアップにコーデックが表示されない | カタログ、プレハブ参照、またはパッケージのメタデータが欠落しています。 |
