# TSMPBehaviour

名前空間: `K13A.TSMP`

`TSMPBehaviour` は、TSMP ランタイム コンポーネントの基本型です。

コンパイル シンボルに応じて、次のものを継承します。

:::choice platform required
::case unity
`MonoBehaviour`
::case vrchat
`UdonSharpBehaviour` `UDONSHARP` が定義されている場合。
:::

これにより、TSMP コンポーネントは、UdonSharp ランタイムおよび Unity エディター/ネイティブ ランタイム用にコンパイルしながら 1 つのソース シェイプを共有できます。

## 静的ブリッジメソッド {#static-bridge-methods}

静的メソッドの対象は SDK がない場合は `Component`、UdonSharp では対応する `UdonBehaviour` です。同じコンポーネントのフィールドには直接アクセスします。

```text
SetProgramVariable(target, fieldName, value)
GetProgramVariable(target, fieldName)
SendCustomEvent(target, methodName)
```

## ロギングヘルパー {#logging-helpers}

`TSMPBehaviour` は、ランタイム コンポーネントで使用される保護されたレート制限されたログ ヘルパーを提供します。

| 方法 | 目的 |
| --- | --- |
| `ResetTSMPLogBudget(int budget)` | 許可されるデバッグ/エラー メッセージの数をリセットします。 |
| `LogTSMPError(string prefix, string error, bool enabled)` | 予算が残っている間はエラーが発生します。 |
| `LogTSMPWarning(string prefix, string error, bool enabled, float intervalSeconds)` | 予算と間隔を制御して警告を発します。 |
| `LogTSMPRateLimitedWarning(string prefix, string error, float intervalSeconds)` | インターバル制御のみで警告を発します。 |

これらは、VRChat ログを大量に生成せずに、実行時に表示される診断が必要な TSMP コンポーネントを追加するときに使用します。

## 直接導出する場合 {#when-to-derive-directly}

ユーティリティ コンポーネント、デバッグ UI、アバター リグ ヘルパーなど、ネットワーク ID によって同期されない TSMP ランタイム コンポーネントについては、`TSMPBehaviour` から直接派生します。

コンポーネントが TSMP ネットワーク メッセージを送受信するときに `TSMPNetworkBehaviour` から派生します。
