<p align="center">
  <img src=".github/assets/tsmp-banner.png" alt="TSMP Core — Trans Sync Media Protocol" width="100%">
</p>

<p align="center"><strong>VRChat の状態と動きを、テクスチャストリームで伝送。</strong></p>

<p align="center">
  <a href="https://github.com/kibalab/TSMP-Core/blob/main/LICENSE.md"><img src="https://img.shields.io/github/license/kibalab/TSMP-Core?style=flat-square&amp;label=license&amp;color=555&amp;labelColor=171717" alt="License"></a>
  <a href="https://github.com/kibalab/TSMP-Core/actions/workflows/release.yml"><img src="https://img.shields.io/github/actions/workflow/status/kibalab/TSMP-Core/release.yml?event=push&amp;label=release%20build&amp;style=flat-square&amp;labelColor=171717" alt="Release build"></a>
  <a href="https://github.com/kibalab/TSMP-Core/releases/latest"><img src="https://img.shields.io/github/v/release/kibalab/TSMP-Core?label=release&amp;style=flat-square&amp;color=555&amp;labelColor=171717" alt="Latest stable release"></a>
  <a href="https://github.com/kibalab/TSMP-Core/releases"><img src="https://img.shields.io/github/downloads/kibalab/TSMP-Core/total?label=asset%20downloads&amp;style=flat-square&amp;color=555&amp;labelColor=171717" alt="Release asset downloads"></a>
</p>

<p align="center">
  <a href="https://github.com/kibalab/TSMP-Core/blob/main/Packages/com.kibalab.tsmp.core/package.json"><img src="https://img.shields.io/badge/Unity-2022.3-555?style=flat-square&amp;logo=unity&amp;logoColor=white&amp;labelColor=171717" alt="Unity 2022.3"></a>
  <a href="https://github.com/kibalab/TSMP-Core/blob/main/Packages/com.kibalab.tsmp.core/package.json"><img src="https://img.shields.io/badge/VRChat%20Worlds-%3E%3D3.9.0-555?style=flat-square&amp;labelColor=171717" alt="VRChat Worlds SDK 3.9.0 or newer"></a>
  <a href="https://vpm.kiba.red/"><img src="https://img.shields.io/badge/VPM-install-555?style=flat-square&amp;labelColor=171717" alt="Install with VPM"></a>
  <a href="https://kibalab.github.io/TSMP-Core/"><img src="https://img.shields.io/badge/docs-read-555?style=flat-square&amp;labelColor=171717" alt="Documentation"></a>
</p>

<p align="center">
  <a href="#インストール">はじめる</a> &nbsp;·&nbsp;
  <a href="https://kibalab.github.io/TSMP-Core/ja/">ドキュメント</a> &nbsp;·&nbsp;
  <a href="https://github.com/kibalab/TSMP-Core/releases">リリース</a> &nbsp;·&nbsp;
  <a href="https://github.com/kibalab/TSMP-Core/issues">問題を報告</a>
</p>

<p align="center">
  <a href="README.ko.md">한국어</a> &nbsp;·&nbsp; <a href="README.en.md">English</a> &nbsp;·&nbsp; <strong>日本語</strong>
</p>

---

## TSMP とは？

TSMP（Trans Sync Media Protocol）は、ランタイムデータをテクスチャストリームで送る通信プロトコルです。TSMP Core は、このプロトコルを VRChat ワールドで利用するためのランタイム・同期コンポーネント・設定ツールを提供するオープンソースのネットワークフレームワークです。

Encoder がシーンのデータをピクセルに変換し、キャプチャ・配信経路を経由した映像を Decoder が読み取り、対応する受信オブジェクトに適用します。

| 機能 | 内容 |
| --- | --- |
| **テクスチャ転送** | TSMP Encoder / Decoder によるランタイムデータのエンコード・デコード |
| **マルチインスタンス通信** | 外部のキャプチャ・配信経路と組み合わせ、異なる VRChat インスタンス間の同期ソリューションを構築 |
| **状態とイベント** | `[TransSync]` フィールド同期、`SendTransRPC(methodName, target)` による RPC |
| **動きと再生** | Transform、Rigidbody、Humanoid・VRChat Avatar Pose、BlendShape、Animator、Timeline |
| **シーン設定** | `TSMPSetup` の自動設定、コーデック検出・選択、コンポーネントとバインディングの自動更新 |
| **コーデック拡張** | カスタムコーデック用の共通ランタイム、shader include、catalog asset |

## インストール

**VRChat 環境:** Unity 2022.3 LTS · VRChat Worlds SDK 3.9.0 以降

1. VRChat Creator Companion に以下の VPM リポジトリを追加します。

   ```text
   https://vpm.kiba.red/
   ```

2. **TSMP Core** と **TSMP Codec Luma4** を一緒にインストールし、インポートが完了するまで待ちます。

Core をインストールすると、TSMP Compression ANDC（`com.kibalab.tsmp.compression.andc`）と、その依存先の ANDC 本体（`com.kibalab.andc`）も自動でインストールされます。登録先に両方のパッケージが必要です。圧縮を使うかどうかはコンポーネントやフィールドごとに選べます。

Core はシーンランタイムとセットアップを、別のコーデックパッケージはピクセルエンコードを担当します。

<details>
<summary><strong>VRCSDK のない通常の Unity で使う場合</strong></summary>

- 通常の Unity 対応を含む Core と Luma4 のリビジョンを使用します。
- Unity Package Manager の **Add package from disk** で Core と Luma4 の `package.json` を選択します。レジストリに依存パッケージがない場合は、`Packages/manifest.json` にアダプターと ANDC 本体を含む 4 パッケージのローカルパスをまとめて指定します。
- 下記と同じ Controller プレハブを使用します。コンポーネントとバインディングは自動準備されます。
- 検証済みの構成は Windows x64、Mono、managed stripping 無効です。リフレクション・stripping の制限と IL2CPP の検証範囲は[インストールガイド](https://kibalab.github.io/TSMP-Core/ja/docs/getting-started/installation)を参照してください。

</details>

## クイックスタート

1. [`TSMPController.prefab`](Packages/com.kibalab.tsmp.core/Samples/TSMPController.prefab) をシーンに配置します。
2. 同期したいオブジェクトに必要な `TSMPNetwork*` コンポーネントを追加します。
3. `TSMPSetup` で `Refresh Codecs` を押し、コーデックと入出力設定を確認します。コンポーネントとバインディングは自動更新されます。
4. Play Mode に入るか VRChat でテストし、共通 Controller の初期設定のローカルループバックでエンコード・デコードを確認します。
5. 外部転送では Encoder の出力 RenderTexture を配信し、受信した TSMP 映像を Decoder の入力テクスチャに接続します。

**生成リソース:** `Assets/TSMPGenerated` をシーンと一緒にバージョン管理してください。

[クイックスタートの詳細](https://kibalab.github.io/TSMP-Core/ja/docs/getting-started/quickstart) · [テクスチャ転送の設定](https://kibalab.github.io/TSMP-Core/ja/docs/guides/texture-transport)

## ガイド

| やりたいこと | ドキュメント |
| --- | --- |
| 最初のシーンをインストール・設定 | [インストール](https://kibalab.github.io/TSMP-Core/ja/docs/getting-started/installation) · [クイックスタート](https://kibalab.github.io/TSMP-Core/ja/docs/getting-started/quickstart) |
| 同期コンポーネントを使う | [Network components](https://kibalab.github.io/TSMP-Core/ja/docs/scripting-api/network-components) |
| カスタムコーデックを作る | [Custom codec](https://kibalab.github.io/TSMP-Core/ja/docs/developer/custom-codec) |
| 受信・デコードの問題を調べる | [Troubleshooting](https://kibalab.github.io/TSMP-Core/ja/docs/troubleshooting) |

## リリースと参加

[最新の正式リリース](https://github.com/kibalab/TSMP-Core/releases/latest) · [すべてのリリース](https://github.com/kibalab/TSMP-Core/releases)

TSMP Core 1.1.0 では、受信した値をシェーダーから直接読み取れるようになりました。ヒューマノイドのポーズと表情には GPU スキニングも選べます。通信フォーマットに変更はありません。[リリースノート](https://github.com/kibalab/TSMP-Core/releases/tag/v1.1.0)。

ベータ版 1.2.0-beta.1 では、通常の Unity でカラー映像を送る際のテクスチャ転送量を削減し、UdonSharp がコーデックの設定を保存するときに発生していたエラーを修正しました。[ベータ版の変更点と検証結果](https://github.com/kibalab/TSMP-Core/releases/tag/v1.2.0-beta.1)

不具合や改善案は [Issues](https://github.com/kibalab/TSMP-Core/issues) にお寄せください。コード・ドキュメントへの貢献は[貢献ガイド](CONTRIBUTING.md)を参照してください。

---

[MIT License](LICENSE.md) · Copyright (c) 2026 KIBA_Labs.
