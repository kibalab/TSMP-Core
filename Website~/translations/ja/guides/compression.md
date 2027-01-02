# 圧縮の選び方と設定

ポーズや複数の照明のデータが1フレームに収まらなければ、TSMP がテクスチャを描く**前**にデータ量を減らせます。エンコーダー、解像度、Luma4 はそのままです。ほかのメッセージを入れる余地は増えますが、映像の配信ビットレートが自動で下がるわけではありません。

## 受信環境を先に確認する {#requirements}

:::choice platform required
::case unity
通常の Unity で CPU 再生する場合は**受信側から**更新し、送信側も **Compression** に対応した同じ Core リビジョンにそろえます。古いデコーダーは圧縮フィールドがあると RPC を含むフレーム全体を破棄することがあります。
::case vrchat
Udon スクリプトに値を渡す場合、送信側の該当項目は **None** にしてください。Standard (Udon CPU) は読み取り専用です。映像表現なら通常の Unity から送り、[シェーダーチャンネル](shader-receive.md) と対応する GPU リーダーで受け取れます。このページを**ネイティブ Unity** に切り替えると送信設定を試せます。
:::

通常の Unity の送受信側それぞれに [Core をインストール](../getting-started/installation.md#package-installation)すると、TSMP Compression ANDC と、その依存先の ANDC もインストールされます。アダプターを別途追加する必要はありません。圧縮したい対象にプロファイルを指定してください。

## 対象に合わせて選ぶ {#choose}

| 対象 | 設定場所 | 両側でそろえる項目 |
| --- | --- | --- |
| [Humanoid Pose](../components/sync-components.md#humanoid-pose-sync) | Compression → New → ANDC Pose Compression | インポートした v2 モデル、対象関節、ルート空間、親子構造と基準姿勢。リターゲットは行いません。 |
| [Blend Shapes](../components/sync-components.md#blend-shape-sync) | Compression → New → ANDC Array Compression | シェイプのインデックスとスカラー精度。受信側で選択した項目だけ反映します。 |
| [Transform Array](../components/sync-components.md#transform-array) | Compression → New → ANDC Array Compression | 対象の順番、ローカル座標系、ベクトル範囲と角度精度。 |
| [TransSync](../scripting-api/transsync.md) + `[Compressable]` | Compression → New → ANDC | フィールドキー、型、プロファイル、容量。モーションモデルは不要です。 |

単体の Transform には内蔵の **Compression Mode** を使います。ANDC の選択ではありません。アダプターを入れても Animator、Timeline、Toggle、VRChat Avatar Pose にプロファイルのメニューは追加されません。

## 2つのフィールドを別々に設定する {#try-it}

[StageLightSync の例](../developer/compression.md#example) は位置32個、点灯フラグ128個とキュー番号を送ります。Web インスペクターでは Unity のアセット作成画面の代わりにサンプルを選べます。実際のプロジェクトには保存されません。

1. コンポーネントで **None** を選び、**Field Compression (2)** を開きます。両フィールドとも標準送信を継承します。
2. **Positions** だけ **ANDC Fields** にし、**Flags** は **Inherit** のままにします。コンポーネントが None でも位置だけ圧縮対象になります。
3. **Default (ANDC)** に戻し、Positions も Inherit に戻します。両方が圧縮対象になります。**Cue** は圧縮対象に指定していないので設定欄には出ません。

:::unity-inspector
source: "@shared/inspector/main.json"
component: StageLightSync
target: inspector.stage-lights
:::

## サイズ制限とフォールバック {#budget}

パケット単位なら **Automatic Budget** をオンにし、通常のフィールドなら **Byte Limit** を 0 にして始めます。制限は圧縮ヘッダーを含む値1つに適用され、映像やフレーム全体には適用されません。プロファイルの編集は共有先にも反映されます。個別に誤差を変える場合は複製してください。

受信側が両形式を読めるなら **Fallback to Standard** をオンにします。通常のフィールドでは小さくならない場合に標準形式を送れます。圧縮に失敗し元の値も上限を超えると、そのフィールドは保留されます。オフにしても容量は増えません。圧縮形式しか読めないシェーダーには標準の読み取り処理を追加するか、フォールバックをオフにしてください。

通常の Unity 送信側で [Fit Remaining Payload](../scripting-api/encoder.md#shared-payload) を切り替え、**Diagnostics → Field Statistics** を比較します。ポーズ 4 件、フレーム上限 600 B では送信対象 4,800 件のうち保留が 168 件から 131 件に減る一方、平均送信処理時間は 279 µs から 296 µs に増えました。560 B と 1,024 B では再試行で送れた追加フィールドはありませんでした。[測定条件](https://github.com/kibalab/TSMPCompression-ANDC/blob/v0.2.0/Validation~/Results.md#shared-payload-retry)

## 結果を確認する {#verify}

Network ID を合わせて **Apply Setup** を実行します。None で測り、同じ **Send Mode** と同じ動きでプロファイルを適用して比べます。[Debug Canvas](../components/debug-canvas.md) のペイロードサイズに加え受信側の値も確認してください。フレーム番号が進んでも、値が復元されたとは限りません。

測定例：Windows の Unity 2022.3.22f1 で動く位置32個、フラグ128個、キュー1個を Always で4,096フレーム送信しました。NetworkFrame 全体は **555 → 327 バイト**、CPU の平均構築時間は **7.01 → 15.59 μs** でした。サイズと CPU 負荷の比較で、配信帯域や全体の高速化を示す数値ではありません。[パフォーマンス調整](performance-tuning.md)も参照してください。
