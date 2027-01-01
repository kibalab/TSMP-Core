---
help:
  tsmp.codec-rgb16: shipped-codec-examples-and-compatibility
  tsmp.codec-rgb20: shipped-codec-examples-and-compatibility
  tsmp.codec-color256: shipped-codec-examples-and-compatibility
---

# TSMPCodec

名前空間: `K13A.TSMP`

コーデック ハンドラーの基本タイプ。

コーデック ハンドラーは、エンコーダーにペイロード バイトをピクセルに書き込む方法を指示し、デコーダーにペイロード バイトを回復するためにどのマテリアル/オプションを使用する必要があるかを指示します。

## パブリックフィールド {#public-fields}

| 分野 | タイプ | 使用 |
| --- | --- | --- |
| `codecId` | `ushort` | フレームヘッダーに書き込まれる安定したコーデック ID。 |
| `displayName` | `string` | 編集者向けの名前。 |
| `supportsNativeBlockRaster` | `bool` | ネイティブのブロックラスタ対応宣言。既定値 false。[契約](#native-encoder-capabilities)を参照。 |
| `supportsNativeEncoderOptionBytes` | `bool` | ネイティブのオプション格納領域再利用の対応宣言。既定値 false。[契約](#native-encoder-capabilities)を参照。 |
| `codecOptionBytes` | `byte[]` | フレームヘッダーからコピーされたデコーダ側のオプションバイト。 |
| `selectedDecodeMaterial` | `Material` | バイトデコードに使用されるマテリアル。 |
| `payloadStartRow` | `int` | デコード用の最初のペイロード行。 |
| `payloadBlockCount` | `int` | デコードするペイロード ブロックの数。 |
| `byteCount` | `int` | 要求されたペイロードのバイト数。 |

ランタイム エンコーダーのクエリ結果フィールドは、Udon イベント ブリッジで使用するためにパブリックです。これらは `OnTSMPEncoderQuery()` と `OnTSMPEncoderWritePayload()` によって割り当てられます。

## ランタイムエンコードメソッド {#runtime-encode-methods}

| 方法 | 使用 |
| --- | --- |
| `GetEncoderSymbolMode()` | フレームヘッダーのシンボルモードを返します。 |
| `GetEncoderPayloadStartRow(width, blockSize)` | 最初のペイロード行を返します。 |
| `GetEncoderPayloadCapacityBytes(width, height, blockSize)` | ペイロードのバイト容量を返します。 |
| `GetEncoderCodecOptionByteCount()` | オプションのバイト数を返します (最大 5)。 |
| `GetEncoderCodecOptionByte(index)` | 1 つのオプション バイトを返します。 |
| `WriteEncoderPayload(...)` | ペイロード バイトをエンコーダ ピクセルに書き込みます。 |
| `ApplyDecodeOptions()` | ヘッダー/オプションからデコーダーの状態を適用します。 |

:::choice platform required
::case unity
通常の Unity ではエンコーダーがコーデックのメソッドを直接呼び出します。
::case vrchat
コーデックを VRChat 内で実行する必要がある場合、これらのメソッドは UdonSharp と互換性がある必要があります。
:::

## ヘルパー メソッド {#helper-methods}

| 方法 | 使用 |
| --- | --- |
| `ReadCodecOptionByte(index, fallback)` | フォールバックを使用して 1 つのコーデック オプションを読み取ります。 |
| `ReadCodecOptionFlag(index, fallback)` | 1 つのオプションをブール値として読み取ります。 |
| `GetEncoderActiveWidthBlocks(width, blockSize)` | 書き込み可能なブロック幅を計算します。 |
| `GetEncoderActiveHeightBlocks(height, blockSize)` | 書き込み可能なブロックの高さを計算します。 |
| `WriteEncoderColorBlockAtIndex(...)` | 1 つのエンコードされたブロックを色で塗りつぶします。 |
| `ReadEncoderBits(...)` | ペイロードバイトから任意のビットを読み取ります。 |

## エディター/ネイティブ メソッド {#editornative-methods}

`COMPILER_UDONSHARP` 以外でも利用可能:

| 方法 | 使用 |
| --- | --- |
| `SymbolMode` | ネイティブ シンボル モードのプロパティ。 |
| `TryWriteFrame(...)` | 完全なフレームを `Texture2D` に書き込みます。 |
| `TryWriteFrameBuffered(..., ref Color32[] pixels, out string error)` | エンコーダーが所有するラスターバッファーを再利用する任意のネイティブ writer です。既定では `TryWriteFrame` を呼ぶため、既存のコーデックもそのまま動作します。 |
| `SupportsGpuLuma4Encoding` | 既定 false の native オプトインです。標準 Luma4 のパレット・ヘッダー配置・バイト/ニブル対応を変更しないコーデックだけが true にして GPU writer を利用できます。 |
| `GetCodecOptionBytes()` | ネイティブ コーデック オプションのバイト配列。 |
| `DecodeMaterialCount` | デコードマテリアルの数。 |
| `GetDecodeMaterial(index)` | マテリアル ルックアップをデコードします。 |
| `DebugMaterialCount` | デバッグマテリアルの数。 |
| `GetDebugMaterial(index)` | デバッグマテリアルのルックアップ。 |
| `ConfigureMaterials(context)` | デコード/デバッグマテリアルを設定します。 |

## ネイティブエンコーダーの機能宣言 {#native-encoder-capabilities}

Core 1.2.0-beta.1 以降、継承される二つの public `bool` フィールドは、コーデックの対応機能を宣言するオプトインフラグです。フレームごとの要求や伝送フォーマットのフラグではありません。既定値はともに `false` です。実装を検証してからコーデックの Prefab で有効にしてください。二つのフラグと `SupportsGpuLuma4Encoding` は互いに独立しています。

### `supportsNativeBlockRaster` {#supportsnativeblockraster}

通常の Unity（非 Udon）エンコーダーは、`SupportsGpuLuma4Encoding` が true の場合に GPU Luma4 writer を先に試します。その経路を使用しない場合、`useBlockSymbolTexture` と `supportsNativeBlockRaster` が true、`blockSize > 1`、かつ設定された幅と高さがともにブロックサイズで割り切れる場合に限り、CPU writer は縮小した staging texture を使用します。

```mermaid
flowchart TD
    A["元の寸法とブロックサイズでヘッダーを生成"] --> B{"GPU Luma4 に対応し、書き込みに成功？"}
    B -->|はい| H["成功したフレームを確定"]
    B -->|いいえ| C{"縮小ラスタの条件を満たす？"}
    C -->|はい| D["ブロック格子: W/B × H/B、writer のブロックサイズ 1"]
    C -->|いいえ| E["全解像度: W × H、元のブロックサイズ"]
    D --> F{"TryWriteFrameBuffered に成功？"}
    E --> F
    F -->|true| G["出力へ Blit（縮小経路は Point）"]
    F -->|false| I["エラーを報告して中断（再試行なし）"]
    G --> H
```

縮小経路では `TryWriteFrameBuffered` に `(width / blockSize, height / blockSize)` のテクスチャと writer のブロックサイズ `1` が渡されます。エンコーダーは Point Sampling で出力に拡大します。それ以外では設定された全解像度と元のブロックサイズを渡します。ヘッダー、容量計算、プロトコルの座標系は元の寸法とブロックサイズを使用します。staging texture に合わせてヘッダーを書き換えないでください。

Point 拡大後の両方の出力が一致する場合のみ有効にしてください。各シンボルブロックは均一で、finder、ヘッダー、キャリブレーション、payload、end marker、未使用ピクセル、向きがすべて一致する必要があります。容量と payload 開始行は物理的なシンボルサイズではなく論理ブロック格子に基づいて計算してください。ブロック内のパターン、絶対ピクセル座標、最小物理ブロックサイズに依存するコーデックは、等価性を確認できない限り false のままにしてください。例えば 1280 × 720、ブロックサイズ 8 では staging texture は 160 × 90 になります。texel 数は 1/64 ですが、エンコード全体が 64 倍高速になる保証はありません。

既定の `TryWriteFrameBuffered` は `TryWriteFrame` に委譲するため、既存 writer も契約を満たせば buffered override を追加せずに有効化できます。writer が `false` を返すと Core はエラーを報告して処理を中断します。全解像度で再試行したり、コーデックを切り替えたりはしません。全解像度へのフォールバックは経路選択であり、エラー回復ではありません。

### ネイティブバッファーの所有権 {#native-buffer-ownership}

通常のエンコードでは `texture` と `ref Color32[] pixels` のスロットはエンコーダーが所有します。`pixels` は null、長さが異なる配列、あるいは以前のフレームや別のコーデックのデータを含む配列の場合があります。必要な場合のみ確保・置換し、`ref` を通じて返してください。成功する書き込みごとに未使用領域も含め全 texel を初期化します。コーデック状態に参照を保持したり、独立したエンコーダー間で共有したり、テクスチャを破棄・読み取り不可にしたり、非同期に使用したりしないでください。`headerBytes` と `payloadBytes` は読み取り専用の借用入力です。変更や参照の保持は避けてください。`true` を返す前に完成した画像をアップロードします（例: `SetPixels32` と `Apply(false, false)`）。`FrameRaster.EnsureClearedPixels` は長さが一致する配列を再利用し、中立色 RGBA (128, 128, 128, 255) で初期化します。フォーマットに合う背景色の場合に使用してください。

以下は Luma4 native writer の実装例です。`UnityEngine` と `K13A.TSMP` を使用する `TSMPCodec` 派生クラス用の断片で、完全なコーデックではありません。フレームフォーマット全体が Luma4 と一致する場合のみ `Luma4Raster` を使用してください。

```csharp
#if !COMPILER_UDONSHARP
public override bool TryWriteFrame(Texture2D texture, int blockSize,
    byte[] headerBytes, byte[] payloadBytes, out string error)
{
    Color32[] pixels = null;
    return TryWriteFrameBuffered(texture, blockSize, headerBytes,
        payloadBytes, ref pixels, out error);
}

public override bool TryWriteFrameBuffered(Texture2D texture, int blockSize,
    byte[] headerBytes, byte[] payloadBytes, ref Color32[] pixels,
    out string error)
{
    return Luma4Raster.TryWriteFrameBuffered(texture, blockSize,
        headerBytes, payloadBytes, ref pixels, out error);
}
#endif
```

### `supportsNativeEncoderOptionBytes` {#supportsnativeencoderoptionbytes}

false の場合、ネイティブのヘッダー生成は従来どおり `GetCodecOptionBytes()` を使用します。true の場合はその override を経由せず、`GetEncoderCodecOptionByteCount()` と `GetEncoderCodecOptionByte(index)` を呼び出します。個数を 0～5 に制限し、0 なら null を返し、各値を 0～255 に制限します。コーデックインスタンスの非公開作業配列が存在しないか長さが異なる場合、0 以外の個数に合わせて確保し、それ以外は再利用します。ヘッダー生成ごとに有効な全要素を更新します。個数が 0 でも以前の配列を解放する必要はありません。ヘッダー writer は値を同期的にコピーして CRC を計算します。作業配列の参照は public API ではありません。

```mermaid
flowchart TD
    A["ネイティブヘッダーを生成"] --> B{"supportsNativeEncoderOptionBytes?"}
    B -->|false| C["GetCodecOptionBytes()"]
    B -->|true| D["オプション数を 0～5 に制限"]
    D --> E{"個数は 0？"}
    E -->|はい| F["null を返す"]
    E -->|いいえ| G{"配列の長さが一致？"}
    G -->|はい| H["配列を再利用"]
    G -->|いいえ| I["正確な長さの配列を確保"]
    H --> J["全要素を更新（0～255 に制限）"]
    I --> J
    C --> K["ヘッダーにコピーして CRC を計算"]
    F --> K
    J --> K
```

対応する全設定で、個別 getter が従来の `GetCodecOptionBytes()` と同じ実効的なオプション数・バイト列を生成する場合に限り有効化してください。Getter は軽量で、そのフレームについて決定的かつ副作用のない実装にしてください。Core は任意のコーデック状態をアトミックにスナップショットしないため、エンコード中の送信設定変更は避けてください。デコーダー側の `codecOptionBytes` を作業領域に使用しないでください。再利用されるのは格納領域であり、古い値ではありません。エンコーダー全体の割り当てがなくなる保証はありません。不一致の自動検査や従来 getter による再試行は行われません。

Color256 のオプション配置に沿った 2 バイトの例です。直接呼び出すコードやフラグが無効なインスタンスのため、従来の getter も維持してください。完全なコーデックではなく、デコーダーも同じ配置を解釈する必要があります。

```csharp
public bool robustChannelDecode = true;
public bool localRefine = true;

public override int GetEncoderCodecOptionByteCount()
{
    return 2;
}

public override int GetEncoderCodecOptionByte(int index)
{
    if (index == 0) return robustChannelDecode ? 1 : 0;
    if (index == 1) return localRefine ? 1 : 0;
    return 0;
}

#if !COMPILER_UDONSHARP
public override byte[] GetCodecOptionBytes()
{
    return new byte[] {
        (byte)GetEncoderCodecOptionByte(0),
        (byte)GetEncoderCodecOptionByte(1)
    };
}
#endif
```

### Prefab のシリアライズと UdonSharp {#prefab-serialization-and-udonsharp}

両フィールドは C# proxy と UdonSharp プログラムで同じ名前・型として存在する必要があります。シリアライズ対象フィールドを `#if !COMPILER_UDONSHARP` や `#if !UDONSHARP` で囲んだり、派生クラスで再宣言したり、非シリアライズにしないでください。Core は `UDONSHARP` 定義時に `supportsNativeBlockRaster` を、常に `supportsNativeEncoderOptionBytes` を Inspector で非表示にします。非表示でもシリアライズ対象から除外されません。非公開の `_nativeEncoderOptions` は `[System.NonSerialized]` であり、両シンボルが定義されていない環境のみでコンパイルされます。コーデック側で公開・重複実装しないでください。

通常のシリアライズ対応エディター操作で Prefab の継承フィールドを設定し、UdonSharp プログラムを再生成・コンパイルしてから、保存、再インポート、シーン設定、ClientSim を検証してください。以下は両契約を満たすコーデック（例: RGB16、Color256）のシリアライズ値です。生成された Udon アセットの直接編集を推奨するものではありません。

```yaml
supportsNativeBlockRaster: 1
supportsNativeEncoderOptionBytes: 1
```

:::choice platform required
::case unity
通常の Unity ではコーデックごとにラスター処理とオプション処理の経路を個別に決めます。
::case vrchat
Udon エンコーダーはどちらの native フラグも参照しません。ブロックテクスチャ経路は `useBlockSymbolTexture` と null でない `blockExpandMaterial` で選択し、元の寸法・ブロックサイズと `encoderPixelsAreBlocks` を `WriteEncoderPayload` に渡します。提供された配列をその場で更新し、配列長ではなく `payloadByteCount` を使用してください。prepared bridge は置換されたピクセル配列をコピーし戻しません。ヘッダーオプションは従来の試行ごとの query getter（個別フィールドへの bridge fallback を含む）から取得されます。native フラグを変更しても Udon のラスタやオプションの動作は変わりません。
:::

### 配布コーデックの例と互換性 {#shipped-codec-examples-and-compatibility}

| コーデックパッケージ | ブロックラスタ | オプション再利用 | 実装 |
| --- | --- | --- | --- |
| Luma4 1.1.1-beta.1 | false (既定) | false (既定) | GPU Luma4 opt-in、buffered CPU fallback、オプションなし。 |
| RGB16 2.2.0-beta.1 | true | true | 格子ベースのキャリブレーション/payload、5 バイト: R/G/B ビット、local refine、radius。 |
| RGB20 2.2.0-beta.1 | true | false (既定) | 格子ベースのキャリブレーション/payload、オプションなし。 |
| Color256 2.2.0-beta.1 | true | true | 格子ベースのキャリブレーション/payload、robust channel decode と local refine。 |

配布 Prefab の設定であり、すべての構成を保証するものではありません。RGB16 はこれらのフラグとは独立して未対応の送信チャンネルレベルを拒否します。既存コーデックで両フラグが false の場合、GPU Luma4 が成功しない限り全解像度の CPU writer と従来のオプション getter が維持されます。既定の buffered writer の委譲も維持されます。これはソース・動作の互換性であり、古いコンパイル済み Udon プログラムやパッケージの組み合わせが再ビルドなしで動く保証ではありません。新しいフィールドを使用するパッケージは Unity と VPM の両依存関係に Core 1.2.0-beta.1 または検証済みの互換バージョンを指定してください。

有効化前に全解像度と Point 拡大結果（未使用領域を含む）を比較し、ヘッダー/CRC と payload を独立して復元してください。空・縮小・最大 payload、割り切れない寸法、ブロックサイズ 1、サイズ変更、コーデック切り替え、独立した二つのエンコーダーのバッファー、オプション値・個数の変更、両フラグ無効を検証します。従来 writer、GPU 成功/fallback、native writer の失敗、Udon コンパイルとシリアライズも別途検証してください。ベータリリースノートには native と ClientSim のフレーム検証成功に加え、別の Prefab 保存・強制再インポートで SDK Editor の Odin 例外が残ることが記録されています。有効化やコンパイル成功は全 Editor シリアライズ問題の解決を保証しません。

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecRGB16
target: inspector.codec-rgb16
:::

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecRGB20
target: inspector.codec-rgb20
:::

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPCodecColor256
target: inspector.codec-color256
:::

## うどんイベントブリッジ {#udon-event-bridge}

`TSMPCodec` は、エンコーダーによって使用されるパブリック イベント メソッドを公開します。

| 方法 | 目的 |
| --- | --- |
| `OnTSMPEncoderQuery()` | エンコーダのクエリ結果フィールドに値を入力します。 |
| `OnTSMPEncoderWritePayload()` | `WriteEncoderPayload` を呼び出し、結果を保存します。 |

エンコーダはこのブリッジを使用するため、コーデック クラスをハードコーディングせずにオプションのコーデック パッケージを呼び出すことができます。

Udon Encoder はエンコードの試行ごとに一度問い合わせます。同じコーデックのオプションを変更しても、容量、payload 開始行、header オプションが一緒に更新されます。Getter は軽量で副作用のない実装にしてください。結果はそのエンコード内でのみ再利用され、次のエンコードまで固定されません。

`OnTSMPEncoderQuery()` は再利用する `int[10]` の `encoderQueryValues` も更新します。順序は codec ID、symbol mode、payload 開始行、バイト容量、オプション数、五つのオプションバイトです。Bridge はこの配列を一度に取得します。次の問い合わせで変わる読み取り専用の結果として扱い、設定の保存には使用しないでください。既存の個別の結果フィールドも維持されます。カスタムコーデックは従来の Getter を実装すればよく、専用のキャッシュ無効化 API は不要です。

## ランタイムのデコード準備 {#runtime-decode-preparation}

`PrepareDecode(Texture source, Material material)` は、decoder が入力サイズ、サンプル数、バイト数、レイアウトを設定した後、各 header/payload バイトパスの直前に呼ばれます。`TSMPDecoder` は自身の入力スナップショットをこのフックと次のバイト Blit に渡すため、ヘッダーと payload は同じキャプチャ画像を読みます。渡されたテクスチャを変更・解放しないでください。`TSMPDecoder` 以外から呼ぶ場合は入力を自分でキャプチャまたは固定してください。GPU の準備処理が必要な場合にオーバーライドし、最初に `base.PrepareDecode(source, material)` を呼んで前の LUT キーワードを解除してください。既存のコーデックはオーバーライド不要です。

protected メソッド `GetDecodeSampleSize(material)` は、デコードシェーダーと同じ規則で自動サンプリングを解決し、ブロックサイズ以内に制限します。`PrepareCalibrationLut(source, material, width)` は `calibrationMaterial` で再利用可能な1行の linear `ARGBFloat` テクスチャを描画します。バイトマテリアルのプロパティを準備マテリアルにコピーし、結果を `_CalibrationLut` に設定して local `TSMP_CALIBRATION_LUT` キーワードを有効にします。Player ビルドにも両方の経路を含めるため、シェーダーで `#pragma multi_compile_local _ TSMP_CALIBRATION_LUT` を宣言してください。

準備マテリアルはコーデックのプレハブに指定します。準備シェーダーは全 LUT ピクセルを書き込み、書き込み中の LUT を読み取らないでください。リソース不足、Float32 の作成失敗、空の出力、追加パスが遅くなるモードでは従来のデコード経路を維持します。Half や8-bitへの量子化はデコード結果を変える可能性があります。LUT はフレーム間で使い回さず、各パスで更新します。

基底クラスは無効化と破棄時に LUT を解放します。これらのライフサイクルメソッドをオーバーライドする場合は基底実装も呼んでください。準備フックを直接呼ぶ場合は decoder と同じマテリアルプロパティを設定し、直後にバイト blit を実行してください。

| メンバー | 動作と条件 |
| --- | --- |
| `public Material calibrationMaterial` | コーデックのプレハブに設定する任意の準備マテリアルです。通常の Inspector では非表示です。 |
| `public virtual void PrepareDecode(Texture source, Material material)` | パスごとのフックで戻り値はありません。基底実装は LUT 使用を解除し、マテリアル変更時には以前の接続も解除します。 |
| `protected int GetDecodeSampleSize(Material material)` | null でないマテリアルが必要です。`_SampleSize > 0.5` なら切り捨てた値を使用します。自動値はブロックサイズ8以上で4、それ以外で3です。結果を `1..min(blockSize, 8)` に制限します。 |
| `protected void PrepareCalibrationLut(Texture source, Material material, int width)` | 先に基底フックを呼びます。`width` はバイト出力の画素数ではなく LUT 項目数です。`width x 1` の割り当て/再利用、プロパティコピー、準備描画の後に `_CalibrationLut` を接続します。テクスチャ生成の成功後にキーワードを有効にします。 |
| `protected virtual void OnDisable()` / `OnDestroy()` | 所有する LUT の接続を解除し、生成したテクスチャを解放・破棄します。指定されたマテリアルは破棄しません。 |

基底フックを呼んでいれば、入力不足、0以下の幅や `_ByteCount`、ARGBFloat でない実フォーマット、テクスチャ生成失敗では従来経路を維持します。Native は準備シェーダー対応と `SystemInfo.SupportsRenderTextureFormat` も確認しますが、Udon にはこの検査をコンパイルしません。実装が誤ったシェーダーまで自動復旧する保証ではありません。

マテリアル引数と `calibrationMaterial` は外部から渡す変更可能な参照であり、フックは複製しません。Setup は準備したマテリアルコピーを所有します。独自の組み込みでは共有と寿命を管理してください。割り当ての再利用と、パス間でのキャリブレーション値の再利用は別の意味です。

Luma4 フックは[実装ガイド](../developer/codec-implementation.md)、準備出力・キーワード variant・LUT 読み込みは[シェーダーガイド](../developer/codec-shaders.md)を参照してください。
