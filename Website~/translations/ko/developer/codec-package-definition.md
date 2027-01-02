# Codec package definition

Custom codec package는 독립적으로 install 가능해야 하며 import 후 `TSMPSetup`이 발견할 수 있어야 합니다. Core는 codec의 concrete C# class를 참조하면 안 됩니다.

## Package identity {#package-identity}

소유한 도메인과 실제 작성자 이름을 사용합니다. 예제의 대상은 Core 1.3.0입니다.

```json
{
  "name": "com.example.tsmp.codec.mycodec",
  "displayName": "TSMP Codec MyCodec",
  "version": "1.0.0",
  "unity": "2022.3",
  "author": { "name": "Example" },
  "description": "Encodes one grayscale byte per block.",
  "dependencies": { "com.kibalab.tsmp.core": "1.3.0" },
  "vpmDependencies": { "com.kibalab.tsmp.core": ">=1.3.0" }
}
```

:::choice platform required
::case unity
UPM: `dependencies`에 Core 버전을 고정합니다. 로컬 프로젝트에서도 Core와 그 의존 패키지를 찾을 수 있어야 합니다.
::case vrchat
VPM: `vpmDependencies`에 지원하는 Core 버전 범위를 지정합니다. 런타임 어셈블리에 UdonSharp 어셈블리 정의를 추가합니다.
:::

## Recommended package contents {#recommended-package-contents}

| Path | Contents |
| --- | --- |
| `Runtime` | Codec component, runtime helpers, shaders, materials, prefabs. |
| `Editor` | Optional codec editor 또는 setup helpers. |
| `Samples` | 사용자가 import할 example scene 또는 prefab. |
| `package.json` | Package metadata. |
| `README.md` | 짧은 user-facing usage summary. |
| `CHANGELOG.md` | Version changes. |
| `LICENSE.md` | License text. |

## Assembly rules {#assembly-rules}

- Runtime assembly는 `K13A.TSMP.Core`에 의존합니다.
- Editor assembly는 runtime assembly와 Unity editor assemblies에 의존합니다.
- UdonSharp-compatible scripts는 UdonSharp가 compile할 수 있는 assembly에 있어야 합니다.
- Core에서 optional codec assemblies를 참조하지 마세요.

## Catalog rule {#catalog-rule}

Codec prefabs를 나열하는 `TSMPCodecCatalog` asset 또는 prefab reference를 추가하세요. Setup은 이것으로 Codec tab을 채웁니다.

Codec prefab은 다음을 포함하는 것이 좋습니다.

- 하나의 `TSMPCodec` component.
- Encode/decode materials.
- 명확한 inspector 이름을 가진 codec-specific settings.

## Versioning rule {#versioning-rule}

Byte layout, shader symbol mapping, `codecId` compatibility 변경은 breaking codec change입니다. Semantic versioning을 사용하고 changelog에 migration을 설명하세요.
