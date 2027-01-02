# スクリプト API の概要

[フィールドの宣言](transsync.md) · [イベントの送信](network-behaviour.md#example-rpc) · [HLSL での読み取り](shader-receive.md)

## 主な名前空間 {#main-namespaces}

| 名前空間 | コンテンツ |
| --- | --- |
| `K13A.TSMP` | コア ランタイム、プロトコル、セットアップ、エンコーダー、デコーダー、コーデックの基本クラス。 |
| `K13A.TSMP.Udon` | ネットワーク動作の基本クラスと組み込みの同期コンポーネント。 |

## 一般的なインポート {#common-imports}

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;
```

## APIカテゴリー {#api-categories}

[フィールド圧縮](field-compression.md)：`[Compressable]`、`[TSMPCompression]`、プロファイル選択、型16とシェーダーでの読み取り。

| ページ | 用途: |
| --- | --- |
| `TSMPBehaviour` | 基本動作、Udon/Mono ブリッジメソッド、ロギングヘルパー。 |
| `TSMPEncoder` | フレーム エンコードのライフサイクル、出力テクスチャ、コーデックの選択、キューに入れられた RPC、ライター API。 |
| `TSMPDecoder` | ソース テクスチャのリードバック、ヘッダー検証、コーデック ディスパッチ、変数/RPC アプリケーション。 |
| [TSMP.cginc](./shader-receive.md) | 公開されたフレームまたは TransSync フィールドをマテリアルで直接読みます。 |
| `TSMPSetup` | シーン バインディング、コーデックの検出、レンダー テクスチャのセットアップ、ワンクリック構成。 |
| `TSMPNetworkBehaviour` | ネットワーク ID、受信補間、ライフサイクル フック、TSMP RPC。 |
| `TransSync` | フィールドレベルの同期属性とサポートされる値のタイプ。 |
| `Built-in network components` | トランスフォーム、ヒューマノイドのポーズ、アバターのポーズ、アニメーター、タイムライン、ブレンドシェイプ、コンポーネントの切り替え。 |
| `TSMPCodec` | コーデック ハンドラー コントラクトとランタイム/エディター メソッド。 |
| `TSMPCodecCatalog` | インストールされているコーデックの検出とパッケージのメタデータが [セットアップ] に表示されます。 |
| `TSMPDecodeCommon.cginc` | 共有デコード シェーダ ユニフォーム、頂点タイプ、サンプリング ヘルパー、および YCoCg ヘルパー。 |
| `TSMPDecodeByteOutput.cginc` | シェーダーには、デコードされたバイトを RGBA バイト テクスチャに書き込むためのコントラクトが含まれています。 |
| `Protocol API` | フレーム ヘッダー、ネットワーク フレーム ヘルパー、バイナリ ヘルパー、ハッシュ、CRC。 |

## 検索のヒント {#search-tips}

イベントは `SendTransRPC`、フィールド照合は `VariableHash`、ヘッダー検査は `TryValidate` で検索します。

## UdonSharp 注意 {#udonsharp-note}

同じコードを Unity C# と UdonSharp で実行できるようにする API がいくつかあります。 API がブリッジまたはランタイム パスとしてマークされている場合は、UdonSharp コンパイラの制限に留意してください。
