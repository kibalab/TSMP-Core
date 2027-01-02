# フィールド単位の圧縮

[インスペクターで試す](../guides/compression.md#try-it) · [プロバイダーの実装](../developer/compression.md#provider)

映像コーデックやエンコーダーを変更したり、`ArrayStream` を自分で作成したりせず、必要なフィールドだけを圧縮できます。**先に受信側を更新してください。** 型 16 を認識しない旧デコーダーは、他のフィールドや RPC を含むネットワークフレーム全体を破棄する場合があります。

## 設定 {#setup}

1. 通常の Unity の送受信側それぞれに Core をインストールします。Core が `com.kibalab.tsmp.compression.andc` を、アダプターが `com.kibalab.andc` を取得します。Core と ANDC の両方を参照するのはアダプターのアセンブリだけです。自作コンポーネントは Core の参照だけで使えます。
2. 両側に同じコンポーネントを追加し、Network ID を合わせます。[TransSync](transsync.md) と同様に送受信対象を設定し、Setup を適用します。選択できるのは **両方の属性が付いたフィールド** だけです。
3. 同期設定の **Compression** でコンポーネントの既定値を選びます。**Default** は継承したクラスの指定に従い、指定やプロバイダーがなければ標準形式を使います。**None** はコンポーネントの既定の圧縮を無効にします。既存のプロファイルを選ぶか **New** で作成することもできます。パッケージを追加しただけでは属性のないフィールドは変わりません。
4. **Field Compression** を開きます。個別に指定したプロファイルや **None** が優先され、**Inherit** はコンポーネントの設定に従います。設定はフィールドの順番ではなくキーで保持されます。受信側もプロファイルとスキーマを合わせてください。例の `cue` は標準形式のままです。

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

[TSMPCompression("com.kibalab.andc")]
public sealed class StageLightSync : TSMPNetworkBehaviour
{
    [TransSync("positions"), Compressable(MaxError = 0.0005f, Capacity = 32)]
    public Vector3[] positions = new Vector3[32];

    [TransSync("flags"), Compressable(Lossless = true, Capacity = 128)]
    public bool[] flags = new bool[128];

    [TransSync("cue")] public int cue;

    public override void OnTSMPVariableReceived()
    {
        if (lastVariableHash == StableHash.VariableHash(typeof(StageLightSync), nameof(positions), "positions")
            && positions != null && positions.Length > 0)
            transform.localPosition = positions[0];
    }
}
```

この例では受信オブジェクトを配列の先頭の座標に移動します。他のフィールドの受信順序には依存しません。通常の Unity では宣言した型に復元した後でフィールドごとにコールバックが実行されます。Receive Interpolation が None の場合は受信対象を変更しません。Humanoid Pose、Transform Array、BlendShapes は同じ位置から従来の専用プロファイルを選び、二重には圧縮しません。

## 制限と標準形式への切り替え {#limits}

`FieldCompressionSettings.Resolve(key, preference, out options)` は個別指定、コンポーネント、優先プロバイダーの順で解決します。`FieldCompressionMode.Default` のフィールドはプロファイルを継承しても `maxBytes` と `fallbackToStandard` を個別指定できます。両方 Inherit でも挙動が異なる場合があります。

- `[TransSync]` が方向、優先度、送信間隔、`LengthBy`（`byte[]` の先頭からの有効長）を制御します。変更判定はシリアライズ後のバイト列を比較するため、量子化結果が同じなら入力を少し変えても送信されない場合があります。送信イベントはローカルでの出力成功を表します。
- 属性の綴りは `[Compressable]` です。`Lossless = true` または `MaxError = 0` は可逆圧縮です。`-1` はプロファイルの既定値を使い、正の値は許容誤差の上限になります。ANDC は回転を角度（度）、浮動小数点値を成分ごとの絶対誤差で評価します。整数、真偽値、バイト列、文字列は可逆です。
- `Capacity` は要素数です。文字列では UTF-8 のバイト数で、文字列配列では個数と長さも含めます。0 なら ANDC はプロファイルの既定値（256 要素または文字列 1024 バイト）を使いますが、[数値配列モデル](../developer/compression.md#numeric-models)があればモデルから要素数を求めます。0 以外はモデルと一致させます。回転モデルには `Quaternion[]`、その他には入力バイト数が一致する `float[]`、`Vector2[]`、`Vector3[]` を使います。
- `MaxBytes` とインスペクターの **Byte Limit** は圧縮ヘッダーを含む値の長さを制限します。外側の変数エントリーのヘッダーは含みません。0 は制限を追加せず、正の値のうち小さい方が優先されます。
- **Fallback to Standard** は既定でオンです。圧縮できない場合や短くならない場合、上限に収まれば標準形式で送ります。オフの場合、プロバイダーが選択されている間はサイズが増えても圧縮形式だけを許可します。送信できなければそのフィールドだけを保留します。プロバイダー自体がない場合は標準形式です。

## パケット形式 {#wire}

```text
NetworkFrame  1.0: standard only    1.1: at least one compressed entry
VariableState entry (little-endian)
+0   u32    variableHash
+4   u8     valueType = 16
+5   u16    valueLength = 7 + N
+7   u8     originalType = 1..15
+8   u8     marker = 0x80
+9   u8     envelopeVersion = 1
+10  u32    formatId != 0
+14  N      provider packet, 1..65528 bytes
```

ANDC の `Vector3[]` の値は `0D 80 01 41 4E 44 43` で始まり、ANDC フレームが 1 つ続きます。標準形式に戻ってもフィールドハッシュは同じです。56 バイトの映像ヘッダー、コーデック ID、RPC 形式は変わりません。従来の専用パケットは型 8 と `80 01` で始まる 6 バイトの拡張ヘッダーを維持します。不正な圧縮値はコールバックを呼ばずにスキップします。エントリー長がメッセージの範囲を超える場合はフレーム構造が不正です。

## シェーダーでの受信 {#shader}

UdonSharp の CPU 経路は標準形式のみを処理します。圧縮値で Udon 変数を直接更新することはできません。通常の Unity から VRChat のシェーダーに送る場合は、デコーダーの Shader Channel を有効にし、チャンネル、Network ID、フィールドハッシュを合わせてください。`TSMP.cginc` の `TSMPTryGetCompressedField(channel, id, hash, type, format, body)` は外側の形式を確認し、**7 バイトのヘッダーを除いた** 本体を返します。本体はプロバイダーが検証します。

ANDC では Unity の `ANDCFieldCompression` プロファイルでレイアウトを作り、ワールドをビルドする前にテクスチャをアセットとして保存します。フィールドと設定の組み合わせごとに対応するスキーマが必要です。キー、型、精度、容量を変更したら再生成してください。

```csharp
var policy = new CompressableAttribute { MaxError = 0.0005f, Capacity = 32 };
var field = new CompressionFieldDescriptor("positions", NetworkValueType.Vector3Array, policy);
Texture2D layout = profile.CreateShaderLayout(field);
material.SetTexture("_ANDCSchema", layout);
```

```hlsl
#include "Packages/com.kibalab.tsmp.compression.andc/Shaders/TSMPANDC.cginc"

bool TryPosition(uint channel, uint id, uint hash, uint index, out float3 p)
{
    p = 0;
    ANDCFieldView f;
    if (TSMPTryGetANDCField(channel, id, hash, TSMP_TYPE_VECTOR3_ARRAY, f))
    {
        float4 v;
        if (!ANDCTryRead(f, index, v)) return false;
        p = v.xyz;
        return true;
    }
    TSMPArrayView raw;
    if (!TSMPTryGetVector3Array(channel, id, hash, raw)) return false;
    return TSMPTryReadVector3At(raw, index, p);
}
```

戻り値を確認し、失敗時は前の出力を保持してください。頂点ごとではなく、小さなテクスチャの処理でフィールドの更新ごとに一度検証します。ANDC 関数が型、スキーマ識別子、CRC を確認します。後半は標準形式に切り替わったときの読み取りです。

## プロバイダーの追加 {#providers}

Core を参照する別アセンブリで `TSMPFieldCompression` を継承し、`[TSMPCompressionProvider("your.id", "Name")]` と `[UnityEngine.Scripting.Preserve]` を付けます。一意な 0 以外の `FormatId` を指定し、`Supports` で対応する型を絞ります。バインディングごとに `FieldCompressionContext` を作成し、`MaxPacketSize`、`IsLossless`、`MaxError` には実際に保証できる値を返します。指定されたオフセット、容量、要素数を守り、途中で切れた入力は拒否します。元の型に復元した結果を返し、一時バッファはコンテキスト内で再利用して `Dispose` で解放します。コードからプロファイルを変更したら `Invalidate()` を呼び出します。

Core の `Validation~/TransSync/Runtime/RepeatByteCompression.cs` は ANDC に依存しない完全な実装例です。1～255 回連続する同一バイトを個数と値に置き換えます。
