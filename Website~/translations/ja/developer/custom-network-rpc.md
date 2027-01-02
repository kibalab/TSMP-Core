# カスタムネットワーク RPC

`Ring()` を直接呼ぶとローカルでのみ音が鳴ります。送信には `SendTransRPC(nameof(Ring), target)` を使います。有効なオブジェクトに `BellSync.cs` を追加し、クリップを設定した AudioSource を `bell` に指定します。

## 最小限の RPC コンポーネント {#minimal-rpc-component}

:::choice platform required
::case unity
ボタンやスクリプトから `Interact()` を呼び出します。

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

public class BellSync : TSMPNetworkBehaviour
{
    public AudioSource bell;

    public void Interact()
    {
        SendTransRPC(nameof(Ring), RPCTarget.All);
    }

    public void Ring()
    {
        if (bell != null)
        {
            bell.Play();
        }
    }
}
```
::case vrchat
```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

public class BellSync : TSMPNetworkBehaviour
{
    public AudioSource bell;

    public override void Interact()
    {
        SendTransRPC(nameof(Ring), RPCTarget.All);
    }

    public void Ring()
    {
        if (bell != null)
        {
            bell.Play();
        }
    }
}
```
:::

## `SendTransRPC()` {#sendtransrpc}

```csharp
public virtual bool SendTransRPC(string methodName, RPCTarget target)
```

メソッド名が空でなければ `Local` はローカル実行を要求し `true` を返します。`Remote` と `All` は受信確認ではなくキュー登録の結果を返します。`All` はローカルで先に実行するため、エンコーダーがなければ処理後でも `false` になります。`All` の再試行でローカル処理も繰り返されます。

## `RPCTarget` {#rpctarget}

| ターゲット | 送信者の動作 | 受信機の動作 |
| --- | --- | --- |
| `Local` | メソッドをすぐに実行します。 | 何もキューに入れられていません。 |
| `Remote` | ローカルでは実行されません。 | デコードされた受信者のキューメソッド。 |
| `All` | すぐに実行されます。 | デコードされた受信者のキューメソッドも使用します。 |

送信者と受信者が OBS または別のキャプチャ パスを介してループバックされる場合、`All` はすぐに 1 回実行され、キャプチャ遅延後に再度実行される可能性があります。

## 信頼性とリピートフレーム {#reliability-and-repeat-frames}

`transRpcRepeatFrames` は初回を含め、イベントを載せて出力に成功したフレーム数です。同じイベント ID を再送し、受信側は直近の重複を無視します。全て失われても確認応答による再送はありません。回数を増やすと後続イベントの待ち時間も増えます。

## メソッドの制限 {#method-restrictions}

:::choice platform required
::case unity
対応する受信コンポーネントに引数なしの public メソッドを定義します。
::case vrchat
引数なしの public Udon イベントを使います。Interact を使う場合は Collider を追加します。
:::

予約した RPC は自動変数より先に記録されます。`Ring()` から別の値を読むと、前の値の場合があります。イベントと引数を一緒に受け取るには、連番とデータを[同じフィールド](custom-network-packed-data.md)に格納し、新しい番号ごとに一度だけ処理します。

## デバッグチェックリスト {#debug-checklist}

ローカル再生を除外するには `Remote` で試します。キュー登録結果、受信オブジェクトの Network ID と有効状態、クリップを確認します。RPC を解析しても対象が存在しない場合があります。
