# 開発者の概要

状態は[フィールド](custom-network-variables.md)、イベントは [RPC](custom-network-rpc.md) の例から始めます。どちらも既存のテクスチャ形式を使います。

## 拡張できるもの {#what-you-can-extend}

値を小さくするには[フィールド圧縮](compression.md)から始めます。公開フィールドにプロファイル設定を追加するか、別パッケージで圧縮方式を拡張します。新規ラスターコーデックは不要です。

| 拡大 | こんなときに使います | ここから始めましょう |
| --- | --- | --- |
| カスタム同期コンポーネント | 組み込みの同期コンポーネントはデータをカバーしません。 | [カスタムネットワーク動作](./custom-network-behaviour.md) |
| フィールド同期 | パブリックフィールドをエンコードするには TSMP が必要です。 | [スクリプト API: TransSync](../scripting-api/transsync.md) |
| TSMP RPC イベント | テクスチャ ストリームを介した遅延イベント配信が必要です。 | [スクリプト API: TSMPNetworkBehaviour](../scripting-api/network-behaviour.md) |
| コーデックパッケージ | 別のバイトからピクセルへの表現が必要です。 | [カスタムコーデック](./custom-codec.md) |
| コーデックシェーダ | 専用のエンコード/デコード シェーダ ロジックが必要です。 | [コーデック実装ガイド](./codec-implementation.md) |
| プロトコルツール | テスト、バリデータ、またはデバッグ ツールが必要です。 | [フレームアルゴリズム](./frame-algorithms.md) |

メンバーレベルの API の詳細については、別の [スクリプト API](../scripting-api/index.md) セクションを参照してください。

## 詳細なパス {#detailed-paths}

| ゴール | 読む |
| --- | --- |
| 同期変数を追加する | [カスタム ネットワーク変数](./custom-network-variables.md) |
| 遅延テクスチャ ストリーム イベントを追加する | [カスタム ネットワーク RPC](./custom-network-rpc.md) |
| 高密度のデータを 1 つのフィールドに詰め込む | [カスタムパックデータ](./custom-network-packed-data.md) |
| コーデック パッケージをビルドする | [コーデックパッケージ定義](./codec-package-definition.md) |
| コーデック シェーダ パスの書き込み | [コーデック シェーダ](./codec-shaders.md) |
| バイトリカバリとランタイムサポートを検証する | [コーデックの検証](./codec-validation.md) |

## 互換性の目標 {#compatibility-goals}

TSMP コードは、次の 2 つの環境で実行されるように記述されています。

:::choice platform required
::case unity
Unity C# およびエディター ランタイム。
::case vrchat
UdonSharp コンパイル済みランタイム。
:::

通常、同じコンポーネントが両方の環境で動作するはずです。 UdonSharp がコンパイルできない API は避け、リフレクションの多いランタイム ロジックよりも単純なフィールド、配列、明示的なメソッドを優先します。

## 拡張機能の設計ルール {#design-rules-for-extensions}

- シーンに面したコンポーネントを明示的に保ち、検査しやすくします。
- `[TransSync]` フィールドは副作用ではなくデータに使用します。
- Udon ブリッジのコストを削減するために、高周波の値を `byte[]` にパックします。
- シーン構造の変更後に `TSMPSetup` がバインディングを再構築できるようにします。
- コア コードまたはエンコーダー コードにオプションのコーデック パッケージをハードコーディングしないでください。
- カスタム コーデックを `TSMPCodec` API の背後に保持します。
- テクスチャ パスを信頼できないものとして扱い、デバッグ カウンターで検証します。

## 名前空間のレイアウト {#namespace-layout}

| 名前空間 | 目的 |
| --- | --- |
| `K13A.TSMP` | コア ランタイム、プロトコル、エンコーダー、デコーダー、コーデック ベース タイプ、セットアップ、デバッグ ユーティリティ。 |
| `K13A.TSMP.Udon` | ネットワーク動作の基本タイプと組み込みの TSMP ネットワーク コンポーネント。 |

Unity 側のコンポーネント名には `TSMP` プレフィックスが保持されます。内部ヘルパー型はそうではない場合があります。

## 推奨される開発ループ {#recommended-development-loop}

:::choice platform required
::case unity
1. 最小のコンポーネントまたはコーデック パスを実装します。
2. Setup が再生とビルドの前にバインディングを更新します。`TSMPSetup → Debug` で ID を確認します。
3. `TSMPDebugCanvas` でペイロードのバイト数とメッセージ数を確認します。
4. Unity Play モードをテストします。
::case vrchat
1. 最小のコンポーネントまたはコーデック パスを実装します。
2. Setup が再生とビルドの前にバインディングを更新します。`TSMPSetup → Debug` で ID を確認します。
3. `TSMPDebugCanvas` でペイロードのバイト数とメッセージ数を確認します。
4. Unity Play モードをテストします。
5. UdonSharp をコンパイルします。
6. 機能が Udon またはキャプチャの動作に依存する場合は、実際の VRChat ランタイム パスでテストします。
:::
