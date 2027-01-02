# `TSMPCodecCatalog`

`TSMPCodecCatalog` により、コーデック パッケージはコーデック プレハブとパッケージ メタデータを `TSMPSetup` にアドバタイズできます。

ユーザーは、パッケージ フォルダーを手動で検索しなくても、インポートされたコーデックが [セットアップ コーデック] タブに表示されるはずです。

## カタログフィールド {#catalog-fields}

`Assets → Create → TSMP → Codec Catalog` で作成します。フィールドは 3 つです。作者と説明はパッケージのメタデータから読み取ります。

- `packageName`: `com.example.tsmp.codec.mycodec`
- `packageJson`: `package.json` (`TextAsset`)
- `codecPrefabs`: `TSMPCodecMyCodec.prefab` → `TSMPCodecMyCodec` (`TSMPCodec[]`)

## 検出フローのセットアップ {#setup-discovery-flow}

1. `TSMPSetup.RefreshInstalledCodecs()` は、インストールされているカタログをスキャンします。
2. カタログは、コーデック プレハブのリファレンスを提供します。
3. セットアップは、コーデック ルートの下でコーデック ハンドラーをインスタンス化または再利用します。
4. 選択したコーデックは、`codecId` をエンコーダとデコーダに公開します。
5. セットアップにより、選択したコーデックのパッケージ メタデータが表示されます。

## パッケージのオーサリング ルール {#package-authoring-rules}

- 各コーデック プレハブには 1 つのプライマリ `TSMPCodec` が含まれている必要があります。
- コーデック コンポーネントは安定した `codecId` を公開する必要があります。
- パッケージのメタデータはユーザー向けで簡潔である必要があります。
- オプションのコーデックでは、コアまたはエンコーダーが具体的な C# 型を参照する必要はありません。

## トラブルシューティング {#troubleshooting}

| 問題 | チェック |
| --- | --- |
| コーデックが表示されない | パッケージにはカタログ アセットが含まれており、プレハブ参照が割り当てられています。 |
| メタデータが空です | パッケージには読み取り可能なパッケージ データがあり、カタログ `packageName` がそれと一致します。 |
| 間違ったコーデックが選択されました | `TSMPSetup → Codec → Refresh Codecs` |
