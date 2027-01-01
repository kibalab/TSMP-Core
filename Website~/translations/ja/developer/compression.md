# 同期フィールドと圧縮プロバイダーの実装

フィールドごとの圧縮方法をシーン制作者が選べるようにするには `[Compressable]` を付けます。既存形式では効率よく表せない場合だけプロバイダーを実装します。バイトとピクセルの対応を変更したい場合は[カスタムコーデック](custom-codec.md)を作ります。

## フィールドを選択可能にする {#example}

[操作例](../guides/compression.md#try-it)で使うコンポーネントです。Core だけでコンパイルできます。クラスに指定した文字列は優先するプロバイダーの ID であり、アセンブリ参照ではありません。

```csharp
using K13A.TSMP.Udon;
using UnityEngine;

namespace K13A.TSMP.Examples
{
    [TSMPCompression("com.kibalab.andc")]
    public sealed class StageLightSync : TSMPNetworkBehaviour
    {
        [TransSync("positions"), Compressable(MaxError = 0.0005f, Capacity = 32)]
        public Vector3[] positions = new Vector3[32];

        [TransSync("flags"), Compressable(Lossless = true, Capacity = 128)]
        public bool[] flags = new bool[128];

        [TransSync("cue")] public int cue;
    }
}
```

`TSMPBeforeEncode()` などで送信前に配列を更新します。両側で名前空間、型、キーと Network ID を合わせて **Apply Setup** を実行します。通常の Unity では `OnTSMPVariableReceived()` の前に宣言型へ復元されます。3つの値がそろって届くと仮定せず、コールバックで `lastVariableHash` を確認してください。

- `[TransSync]`: キー、方向、優先度と送信タイミング。`cue` は標準形式です。
- `[Compressable]`: 対象と上限を指定します。ANDC では位置の各軸に 0.0005 までの誤差を許し、フラグは完全に復元します。
- `[TSMPCompression]`: クラスの既定候補です。フィールド指定、コンポーネント設定、クラスの順に優先します。Default に該当する実装がなければ標準送信です。上書きは `TransSync.Key` に結び付くため、キー変更時は設定も移行してください。

## 送受信の流れ {#pipeline}

```text
[TransSync] + [Compressable]
  -> key + policy -> profile -> per-binding context
  -> standard type OR type 16 [original type | 80 01 | format LE32 | body]
  -> NetworkFrame -> raster codec -> texture -> raster decoder
  -> standard value OR checked decompression -> typed field -> callback
```

フォールバックが有効なら Core はヘッダー込みで元の長さと比較します。下の実装で同一バイト32個ならヘッダー7バイトと本文2バイトに縮みます。9個なら同じ長さなので元の形式を使います。32個に対し Byte Limit が 8 ならどちらも収まらず、切り詰めずにそのフィールドを保留します。

パック済みの `poseBytes`、`blendShapeBytes`、`transformBytes` は二重に圧縮しません。型は RawBytes (8) のまま、専用プロファイルが本文を6バイトの `80 01 | format LE32` で始まるデータに置き換えます。リグは `TSMPPoseCompression`、複数列は `TSMPArrayCompression` を使います。自分で列をまとめるときだけ `ArrayStream` が必要です。RPC 引数には型16を使いません。

## 独自プロバイダーを作る {#provider}

`K13A.TSMP.Core` を参照する別アセンブリに `RepeatByteCompression.cs` として置きます。この実装に ANDC のアセンブリ参照は不要です。本文は繰り返し回数と値の2バイトで、異なる値が混じると圧縮を断ります。プロバイダー ID はエディターでクラスを選び、0 以外の FormatId はバイナリ形式を識別します。配布時は独自の ID を割り当ててください。

```csharp
#if !UDONSHARP && !COMPILER_UDONSHARP
using K13A.TSMP;
using UnityEngine.Scripting;

[Preserve, TSMPCompressionProvider("test.repeated-byte", "Repeated byte")]
public sealed class RepeatByteCompression : TSMPFieldCompression
{
    public override uint FormatId => 0x31504252;
    public override bool Supports(NetworkValueType type) => type == NetworkValueType.RawBytes;

    public override bool TryCreateContext(CompressionFieldDescriptor field,
        out FieldCompressionContext context, out string error)
    {
        error = null;
        context = new RepeatContext();
        return true;
    }

    private sealed class RepeatContext : FieldCompressionContext
    {
        private byte[] _bytes;
        public override int MaxPacketSize => 2;
        public override bool IsLossless => true;

        public override bool TryCompress(object value, int count, byte[] destination, int offset,
            int capacity, out int written)
        {
            written = 0;
            if (!(value is byte[] bytes) || count < 1 || count > byte.MaxValue || capacity < 2) return false;
            for (int i = 1; i < count; i++)
                if (bytes[i] != bytes[0]) return false;
            destination[offset] = (byte)count;
            destination[offset + 1] = bytes[0];
            written = 2;
            return true;
        }

        public override bool TryDecompress(byte[] source, int offset, int length, out object value)
        {
            value = null;
            if (length != 2 || source[offset] == 0) return false;
            int count = source[offset];
            if (_bytes == null || _bytes.Length != count) _bytes = new byte[count];
            for (int i = 0; i < count; i++) _bytes[i] = source[offset + 1];
            value = _bytes;
            return true;
        }
    }
}
#endif
```

ネットワークコンポーネントに次のフィールドを追加し、通常の Unity の両側で **New → Repeated byte** を選びます。初期値のゼロ配列を送ってから1要素を変えます。フォールバックが有効なら最初は型16、次は型8です。

```csharp
[TransSync("lights.mask"), Compressable(Lossless = true, Capacity = 32)]
public byte[] mask = new byte[32];
```

## 実装上の契約と異常系テスト {#contract}

1. 可変バッファは共有プロファイルではなくコンテキストに置きます。`MaxPacketSize` は本文の最大長です。非可逆の場合は要求以下の有限な非負の `MaxError` を返します。`Dispose()` で解放し、コードから設定を変更したら `Invalidate()` を呼びます。
2. 指定されたバッファ範囲だけを使います。`LengthBy` がある場合、`count` は配列全体ではなく先頭の有効な長さです。領域不足や不正な本文では false を返し、復元時は宣言型を厳守します。FormatId 不一致、長さ0、本文の切断、受信容量超過でコールバックされないことを確認します。
3. 標準への切り替えの有無とプロバイダーのない受信側を試します。先に受信側を更新してください。GPU には[形式に合うシェーダーリーダー](../scripting-api/field-compression.md#shader)が必要です。C# クラスを登録してもシェーダーや Udon が新形式を読めるようにはなりません。

[フィールドの制限と伝送形式](../scripting-api/field-compression.md) · [独自パケット](custom-network-packed-data.md)
