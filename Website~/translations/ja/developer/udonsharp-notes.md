# UdonSharp メモ

Unity C# のコンパイル成功と Udon のコンパイル成功は別です。SDK 導入済みの環境でも `!COMPILER_UDONSHARP` が有効になるため、この条件だけで通常の Unity 専用機能を判定しないでください。

## シンボルをコンパイルする {#compile-symbols}

[マネージド圧縮](compression.md)は Udon VM ではなく通常の Unity で実行します。ワールドのスクリプトには標準値を、表示には[シェーダーリーダー](../scripting-api/field-compression.md#shader)を使えます。

重要な記号:

| シンボル | 意味 |
| --- | --- |
| `UDONSHARP` | UdonSharp が利用可能です。 TSMP の動作は `UdonSharpBehaviour` から継承されます。 |
| `COMPILER_UDONSHARP` | UdonSharp はスクリプトを Udon アセンブリにコンパイルしています。 |
| `UNITY_EDITOR` | Unityエディター環境。 |

ほとんどのコードを IDE に表示できるようにしておくことをお勧めします。 `COMPILER_UDONSHARP` は、UdonSharp がコンパイルできないコードの周囲でのみ使用してください。

## うどんに面したコードでは避ける {#avoid-in-udon-facing-code}

- UdonSharp の動作に関する一般的なメソッド。
- サポートされていない Unity API。
- Udon が解決できないインターフェイス キャスト。
- 複雑なLINQ。
- 実行時の反映。
- UdonSharp が誤ってバインドする暗黙的な数値変換。
- 配列を別の配列型として扱います。
- 後で一貫性のないランタイム型を保持するオブジェクト配列。

## 好む {#prefer}

- 明示的な `for` ループ。
- 単純な `int`、`float`、`bool`、`byte`、`ushort`、`uint` の値。
- 繰り返し値のパックされた `byte[]` データ。
- 純粋なロジック用の静的ヘルパー クラス。
- うどん橋データのパブリックフィールド。
- シンプルな制御フローを備えた小規模なメソッド。
- 数値型をまたぐ場合の明示的なキャスト。

## ブリッジ通話 {#bridge-calls}

Udon と Mono の両方の動作をターゲットにする必要があるコードを記述する場合は、`TSMPBehaviour.SetProgramVariable`、`GetProgramVariable`、および `SendCustomEvent` を使用します。

:::choice platform required
::case unity
SDK がない場合、ブリッジの対象は MonoBehaviour です。
::case vrchat
ブリッジは可能な場合はエディタ プロキシ ルックアップを処理し、Udon 用にコンパイルされると Udon ランタイム呼び出しにフォールバックします。
:::

ブリッジ呼び出しはフレームワーク コードに役立ちます。通常のカスタム同期コンポーネントは、通常、独自のフィールドに直接アクセスする必要があります。

## ランタイムコスト {#runtime-cost}

うどんブリッジの通話は高価です。高周波同期の場合:

- Pack multiple values into one `byte[]`.
- `SetProgramVariable` をスカラーごとに 1 回ではなくパック フィールドごとに 1 回呼び出します。
- パックされたパケットがすべての値を表すことができる場合は、ボーンごとまたはブレンドシェイプごとのブリッジ呼び出しを避けてください。
- Reuse buffers where possible.
- Keep receive apply code short.

## うどんのみの失敗のデバッグ {#debugging-udon-only-failures}

コンポーネントが Unity C# では動作するが、VRChat では失敗する場合:

1. すべての UdonSharp プログラムをコンパイルします。
2. シリアル化された古い Udon フィールドを確認します。
3. 失敗したメソッドでサポートされていない API を探します。
4. 配列型と数値キャストを確認します。
5. ランタイムに表示される状態の `Debug.LogWarning` 診断を追加します。

インスペクターのみの診断では、アップロードされたワールドには十分ではありません。
