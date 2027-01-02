# Scripting API overview

[필드 선언](transsync.md) · [이벤트 송신](network-behaviour.md#example-rpc) · [HLSL에서 값 읽기](shader-receive.md)

## Main namespaces {#main-namespaces}

| Namespace | 내용 |
| --- | --- |
| `K13A.TSMP` | Core runtime, protocol, setup, encoder, decoder, codec base classes. |
| `K13A.TSMP.Udon` | Network behaviour base class와 built-in sync components. |

## Common imports {#common-imports}

```csharp
using K13A.TSMP;
using K13A.TSMP.Udon;
using UnityEngine;
```

## API categories {#api-categories}

[필드 압축](field-compression.md): `[Compressable]`, `[TSMPCompression]`, 프로필 선택, 타입 16과 셰이더 접근.

| Page | 용도 |
| --- | --- |
| `TSMPBehaviour` | Base behaviour, Udon/Mono bridge methods, logging helpers. |
| `TSMPEncoder` | Frame encode lifecycle, output texture, codec selection, queued RPC, writer API. |
| `TSMPDecoder` | Source texture readback, header validation, codec dispatch, variable/RPC application. |
| [TSMP.cginc](./shader-receive.md) | 머티리얼에서 발행된 프레임 또는 TransSync 필드를 직접 읽습니다. |
| `TSMPSetup` | Scene binding, codec discovery, render texture setup, one-click configuration. |
| `TSMPNetworkBehaviour` | Network IDs, receive interpolation, lifecycle hooks, TSMP RPC. |
| `TransSync` | Field-level synchronization attribute와 supported value types. |
| `Built-in network components` | Transform, humanoid pose, avatar pose, animator, timeline, blendshape, toggle components. |
| `TSMPCodec` | Codec handler contract와 runtime/editor methods. |
| `TSMPCodecCatalog` | Setup에 표시되는 installed codec discovery와 package metadata. |
| `TSMPDecodeCommon.cginc` | Decode shader 공용 uniforms, vertex types, sampling helpers, YCoCg helpers. |
| `TSMPDecodeByteOutput.cginc` | Decoded bytes를 RGBA byte texture에 쓰는 shader include contract. |
| `Protocol API` | Frame headers, network frame helpers, binary helpers, hashes, CRC. |

## Search tips {#search-tips}

이벤트는 `SendTransRPC`, 필드 매칭은 `VariableHash`, 헤더 검사는 `TryValidate`로 검색하세요.

## UdonSharp note {#udonsharp-note}

일부 API는 같은 코드가 Unity C#과 UdonSharp에서 동작하도록 하기 위해 존재합니다. Bridge 또는 runtime path로 표시된 API를 사용할 때는 UdonSharp compiler 제약을 고려하세요.
