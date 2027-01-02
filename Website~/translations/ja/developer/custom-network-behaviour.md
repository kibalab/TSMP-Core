# カスタムネットワーク動作

組み込みの同期コンポーネントでは必要なデータをカバーできない場合は、カスタム ネットワーク コンポーネントを作成します。

カスタム コンポーネントは `K13A.TSMP.Udon.TSMPNetworkBehaviour` から継承する必要があります。これにより、コンポーネントにネットワーク ID、受信補間設定、TSMP RPC ヘルパー、およびエンコード/受信ライフサイクル フックが与えられます。

## 基本形状 {#basic-shape}

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;

public class ExampleCounterSync : TSMPNetworkBehaviour
{
    public int localCounter;

    [TransSync("counter.value")]
    public int syncedCounter;

    public override void TSMPBeforeEncode()
    {
        syncedCounter = localCounter;
    }

    public override void OnTSMPVariableReceived()
    {
        base.OnTSMPVariableReceived();

        if (receiveInterpolation == ReceiveInterpolationMode.None)
            return;

        localCounter = syncedCounter;
    }
}
```

`[TransSync]` キーは安定している必要があります。これを変更すると変数ハッシュが変更されるため、既存の送信者/受信者のバインディングは一致しなくなります。

## エンコーディングのライフサイクル {#encoding-lifecycle}

エンコーダーはフィールドを読む**前に** `TSMPBeforeEncode()` を呼びます。ここで既存のバッファを更新します。送信間隔や容量によって省略される場合があるため、ローカル出力の成功は [SentEvent](../scripting-api/transsync.md#sentevent) で確認します。

## 受信ライフサイクル {#receiving-lifecycle}

デコーダーは適用するフィールドごとに値と `lastVariableHash` を書き、`OnTSMPVariableReceived()` を呼びます。既定では受信が `None` でなければ `OnTSMPVariableChanged(lastVariableHash)` を呼びます。他のフィールドも届いているとは限りません。

## パックされたバイト配列 {#packed-byte-arrays}

高頻度データの場合は、状態を `byte[]` にパックします。

良い候補者:

- 変身します。
- 骨の回転。
- シェイプのウェイトをブレンドします。
- 複数の小さな数値フィールド。
- プレイヤーごとのポーズ記録。

パックされた配列により、ペイロード サイズが予測可能に保たれ、Udon ブリッジの呼び出しが削減されます。通常、単一の `byte[]` フィールドは、多数のスカラー フィールドよりも安価です。

## RPC イベント {#rpc-events}

以下のメンバーをコンポーネント内に追加し、`target` には別の階層のオブジェクトを割り当てます。受信側を無効にすると戻りの RPC を受信できません。

:::choice platform required
::case unity
ボタンやスクリプトから `Interact()` を呼び出します。

```csharp
public GameObject target;

public void Interact()
{
    SendTransRPC(nameof(ToggleObject), RPCTarget.All);
}

public void ToggleObject()
{
    if (target != null)
        target.SetActive(!target.activeSelf);
}
```
::case vrchat
```csharp
public GameObject target;

public override void Interact()
{
    SendTransRPC(nameof(ToggleObject), RPCTarget.All);
}

public void ToggleObject()
{
    if (target != null)
        target.SetActive(!target.activeSelf);
}
```
:::

`RPCTarget.All` はメソッドをローカルで即座に実行し、TSMP ストリームを通じて受信者のキューに入れます。ループバック テストでは、イベントが今一度発生し、トランスポート遅延後にもう一度発生することを意味します。

連続状態ではなく、イベントに対して RPC を使用します。連続状態は `[TransSync]` フィールドに属します。

## セットアップ要件 {#setup-requirements}

カスタム動作を追加した後:

1. シーンまたはプレハブに追加します。
2. Setup が再生とビルドの前にバインディングを更新します。`TSMPSetup → Debug` で ID を確認します。
3. ネットワーク ID を受信して​​いることを確認します。
4. `[TransSync]` フィールドが生成されたバインディングに表示されることを確認します。
5. `TSMPDebugCanvas` を表示してテストします。

コンポーネントがデータを送信しない場合は、アクティブ状態、`[TransSync]` の方向、`TSMPBeforeEncode()` が空ではないフィールドを生成しているかどうかを確認してください。

## ランタイムの互換性 {#runtime-compatibility}

:::choice platform required
::case unity
フィールド型の変更後は Play モードで生成したバインドと受信コールバックを確認します。
::case vrchat
- UdonSharp の動作に対する一般的なメソッドは避けてください。
- 実行時パスでの LINQ とリフレクションを回避します。
- 明示的な `for` ループを使用します。
- パックされたデータには `byte[]` を優先します。
- 公開同期フィールドはシンプルにしてください。
- フィールドタイプを変更した後、UdonSharp コンパイルをテストします。
:::
