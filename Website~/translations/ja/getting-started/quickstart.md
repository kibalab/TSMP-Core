---
help:
  tsmp.controller: 1-add-the-controller-prefab
  tsmp.sync-cube: 3-pick-data-to-synchronize
---

# クイックスタート

OBS や動画プレイヤーを使わず、1 シーンで確認します。ボタンを一度押すと、ローカル呼び出しと受信した RPC で Cube の表示が二度切り替わります。

## 1. コントローラープレハブを追加します {#1-add-the-controller-prefab}

[Core と Luma4 をインストール](installation.md)し、空のシーンに次のプレハブを配置します。

`Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab`

:::unity-inspector
source: "@shared/inspector/main.json"
component: TSMPController
target: inspector.controller
:::

## 2. ローカル接続を確認する {#2-assign-textures}

`TSMPSetup → Setup → Decoder Source Override` は空欄にします。Setup がレンダーテクスチャを作成し、エンコーダーの出力をデコーダーの入力に接続します。Codec タブに `Luma4` が表示されることを確認します。

## 3. スイッチと Cube を作成する {#3-pick-data-to-synchronize}

表示状態の Cube と、別の有効な GameObject `Switch` を作成します。**Switch** に `TSMPNetworkGameObjectToggle` を追加し、`Target Object` に **Cube** を指定します。自分自身を無効にすると、戻ってきた RPC を受け取れません。

下の Transform インスペクターは手順 6 のモーション確認用です。RPC のテストには不要です。

:::unity-inspector
source: "@shared/inspector/main.json"
component: Sync Cube
target: inspector.sync-cube
:::

## 4. 設定を確認する {#4-check-the-setup}

`TSMPSetup` の Debug タブに `Switch` があることを確認します。バインディングは再生またはビルド前に更新されます。手動で更新する場合のみ `Apply Setup` を使います。

## 5. ストリームをテストする {#5-test-the-stream}

:::choice platform required
::case unity
Unity UI Button の `On Click ()` に `Switch → TSMPNetworkGameObjectToggle.Interact()` を登録し、再生モードで一度クリックします。
::case vrchat
`Switch` に Collider を追加し、ワールドのローカルテストで一度 Interact します。
:::

`RPCTarget.All` で Cube がすぐに消え、受信した RPC で再表示されます。間隔が短い場合は、受信側の RPC メソッド（`ToggleObject`）とフレーム番号も確認します。再送が終わり、送信する値がなければフレーム番号は止まります。

## 6. 受信値を確認する {#recommended-first-test}

[ChatChannel](../scripting-api/transsync.md#key) で受信を確認します。`outgoingText` だけを変更し、`incomingText` が同じ値になることを確認します。高速な 2 回の切り替えは見えない場合があり、メソッド名だけでは呼び出しを確認できません。次にローカルで動かしていない対象で [Transform Sync](../components/sync-components.md#transform-sync) を試します。

## 何も動かない場合 {#if-nothing-moves}

Cube が消えないときはボタンと対象の接続を、消えたままのときは[受信側の診断](../troubleshooting/index.md)を確認します。両方の呼び出しを確認してから [OBS の戻り経路](../guides/obs-spout-loopback.md) を試します。
