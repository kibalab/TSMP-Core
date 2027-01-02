# Network frame API

TSMP network payload는 frame payload 안의 compact message stream입니다. Variable state messages와 RPC messages를 포함합니다.

## Network frame structure {#network-frame-structure}

| Part | 용도 |
| --- | --- |
| Network frame header | Version, message count, payload-level metadata. |
| Variable state message | 하나의 `networkId`와 하나 이상의 variable values. |
| RPC message | 하나의 `networkId`, 하나의 method hash, optional arguments. |
| Value payload | Primitives, strings, arrays, packed `byte[]` data의 typed bytes. |

빈 variable message는 쓰지 않아야 합니다. Component에 enabled field가 없으면 builder가 message를 rollback합니다.

## Variable state messages {#variable-state-messages}

Network ID, 네임스페이스를 포함한 컴포넌트 타입, 키(생략하면 필드명), 값 타입을 맞춥니다. 송신과 수신 방향도 각각 허용해야 합니다. 고정 길이 정수도 바이트 길이를 기록합니다.

```text
Int32 × 1
  NetworkFrame 8 + message 8 + count 2
  + hash 4 + type 1 + length 2 + data 4 = 29 bytes
```

[FrameHeader: +56 B](frame-header.md)

## RPC messages {#rpc-messages}

RPC message는 `networkId`로 target behaviour를, hash로 method를 식별합니다. 일반 entry point는 `TSMPNetworkBehaviour.SendTransRPC()`입니다.

| Target | Behaviour |
| --- | --- |
| `RPCTarget.Local` | Local에서만 실행합니다. |
| `RPCTarget.Remote` | Receiver에만 queue합니다. |
| `RPCTarget.All` | Local에서 실행하고 receiver에도 queue합니다. |

## Value types {#value-types}

타입 16은 [압축 변수 형식](field-compression.md#wire)입니다. RPC 인자로는 사용할 수 없습니다.

Supported synchronized values에는 primitive numeric types, `bool`, `Vector2`, `Vector3`, `Quaternion`, `string`, `byte[]`, supported arrays가 포함됩니다. Dense high-frequency data에는 `byte[]`를 사용하세요.

## Binary helper use {#binary-helper-use}

Protocol helpers는 little-endian value를 read/write합니다. Custom packed payload는 offset zero에 version byte를 두어 future change를 안전하게 처리하세요.
