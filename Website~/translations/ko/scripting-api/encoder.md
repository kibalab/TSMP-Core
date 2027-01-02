# `TSMPEncoder`

`TSMPEncoder`는 synchronized behaviour, queued RPC, 선택된 codec으로 TSMP frame을 만들고 하나의 output `RenderTexture`에 기록합니다.

코드에서 encode를 직접 실행하거나, frame counter를 확인하거나, TSMP RPC를 보내야 할 때 이 페이지를 보세요.

## Component fields {#component-fields}

| Field | 용도 |
| --- | --- |
| `output` | Encoded frame이 기록되는 RenderTexture. Texture size가 최종 frame size가 됩니다. |
| `frameRate` | `autoEncode`가 켜져 있을 때 자동 encode 최대 rate. |
| `autoEncode` | Component update loop에서 encode합니다. 다른 script가 `EncodeNow()`를 호출한다면 끄세요. |
| `clearAfterEncode` | 현재 frame 작성 후 사용하지 않는 pixel을 clear합니다. Codec 또는 payload size를 자주 바꿀 때 켜는 것이 좋습니다. |
| `selectedCodec` | Payload bytes를 pixel로 변환하는 codec component. 기본 codec은 Luma4입니다. |
| `useBlockSymbolTexture` | 선택 codec이 지원하면 block texture path를 사용합니다. |
| `networkBehaviours` | `[TransSync]` data와 TSMP RPC message를 만들 수 있는 bound behaviours. |
| `transRpcRepeatFrames` | 대기 중인 TransRPC 하나를 담아 출력에 성공할 총 프레임 수입니다. 최초 전송을 포함한 1-16회이며, 인코딩 실패는 횟수를 소모하지 않습니다. |
| `transSyncRefreshInterval` | 변경 없는 자동 TransSync 필드를 재전송할 간격(초, 기본 1)입니다. 0이면 재전송을 끄며 필드별 최소 전송 간격은 계속 적용됩니다. |
| `streamId` | Frame header에 기록되는 logical stream ID. |
| `layoutId` | Frame header에 기록되는 logical layout ID. |

대부분의 경우 `TSMPSetup`이 binding과 codec field를 채웁니다.

## Diagnostics {#diagnostics}

일반 Unity에서는 **Diagnostics → Field Statistics**를 펼치세요. 코드에서는 0부터
`encoder.FieldStatisticsCount - 1`까지 `encoder.GetFieldStatistics(index)`로 조회합니다.
목록 번호 대신 `NetworkId`와 `VariableHash`로 구분하세요. 바인딩이 교체되거나 송신 상태가 초기화되면 통계도 초기화됩니다.

- `Sent`, `Compressed`, `StandardFallbacks`는 송신이 확정된 값만 셉니다. 더 작은 표준 표현을 선택한 경우도 대체 전송입니다. 미변경 및 주기 제한은 실패가 아닙니다.
- `LastBytes`, `MeanBytes`, `PeakBytes`, `TotalBytes`는 압축 접두사를 포함하고 변수 항목 및 메시지 헤더는 제외합니다.
- `Rejected`는 인코딩 시 값을 준비하지 못한 횟수입니다. 이 중 명시적 `ByteLimit`이 설정된 횟수가 `RejectedWithLimit`입니다. 입력이나 프로필 오류도 원인이 될 수 있습니다. `FrameDeferrals`는 값이 준비됐으나 프레임 잔여 공간이 부족했던 횟수입니다. 네트워크 손실 통계가 아닙니다.
- `SendDelay`는 전송 조건을 충족한 첫 시도부터 출력 확정까지 걸린 시간입니다. 값 준비 실패와 공간 부족을 포함하며 대기 중 최신 값으로 교체될 수 있습니다. `Pending`과 `PendingMs`는 마지막 시도 시점의 대기 상태와 시간입니다. 변경이 취소돼 송신을 생략하면 대기도 취소됩니다.
- `UpdateInterval`은 의도적인 새로 고침 간격을 포함한 출력 확정 간격입니다. 필드 비활성화 전후는 연결하지 않습니다. 둘 다 전송망이나 수신기 지연이 아닙니다.
- 두 항목의 `P95Ms`, `P99Ms`는 최근 완료된 최대 128건의 백분위수(순위를 올림한 표본값), `Count`는 현재 표본 수, `MaxMs`는 초기화 이후 최대값입니다. 표본 수가 0이면 아직 완료된 측정이 없습니다.

매 프레임이 아니라 필요할 때만 호출하세요. 통계 API와 재시도 옵션은 일반 Unity에서만 컴파일됩니다.

```csharp
#if !UDONSHARP && !COMPILER_UDONSHARP
static void ReportFields(K13A.TSMP.TSMPEncoder encoder)
{
    for (int i = 0; i < encoder.FieldStatisticsCount; i++)
    {
        var s = encoder.GetFieldStatistics(i);
        UnityEngine.Debug.Log($"{s.NetworkId}:{s.Key} sent={s.Sent} peak={s.PeakBytes} B " +
                              $"rejected={s.Rejected} deferred={s.FrameDeferrals} fitted={s.Fitted}");
    }
}
#endif
```

### 프레임 예산 공유 {#shared-payload}

일반 Unity 송신기에서 **Network → Fit Remaining Payload**(`fitRemainingPayload`, 기본 꺼짐)를 켜면 RPC, 수동 쓰기, 앞선 필드와 헤더를 제외한 공간에 맞춰 처음으로 크기를 초과한 압축 후보를 프레임당 한 번 재시도합니다. 필드 압축기에는 줄어든 용량을 전달하고 휴머노이드 포즈는 캡처한 관절을 재사용합니다. 우선순위와 순환 순서, 필드별 상한과 오차 한도를 유지하며 앞서 쓴 값은 제거하지 않습니다. 실패한 필드는 보류됩니다. 재시도에는 CPU 비용이 들고 남은 공간이 너무 적으면 효과가 없습니다.

`Fitted`는 재시도 후 전송이 확정된 횟수입니다. 변경 감지는 원래 표현끼리 비교하므로 예산이 바뀌었다는 이유만으로 정지 포즈를 다시 보내지 않습니다.

### Luma4 GPU 인코딩 {#luma4-gpu-encoding}

Luma4는 헤더와 payload를 RGBA 바이트로 올린 뒤 GPU에서 작은 심볼 텍스처를 만들고 블록을 확장해 `output`에 기록합니다. 팔레트·니블 순서·CRC·패킷 구조는 바뀌지 않습니다. 심볼 이미지는 매번 다시 그려 payload가 줄어도 잔상이 남지 않습니다.

머티리얼은 Editor/빌드 준비에서 자동 지정하며 일반 Unity에서는 Resources에서 불러옵니다. 별도 설정 작업은 없습니다. 숨겨진 `useGpuLuma4`는 고급 비활성화 옵션이고 `lastFrameUsedGpuLuma4`는 마지막 출력의 경로를 나타냅니다. 리소스 누락, native 셰이더 미지원, 지원하지 않는 레이아웃에서는 CPU 경로를 유지합니다. 출력 크기는 블록 크기의 배수이고 가로 38블록 이상이며 헤더·payload·종료 마커 공간이 충분해야 합니다.

:::choice platform required
::case unity
Native 코덱은 기본값이 false인 `SupportsGpuLuma4Encoding`으로 명시적으로 참여합니다.
::case vrchat
Udon에서는 기본 Luma4 심볼 모드에만 적용하며 다른 코덱의 writer는 그대로입니다.
:::

GPU 리소스는 인코더가 소유하고 비활성화·제거 시 해제합니다. 최종 영상은 `output`을 사용하세요. 숨겨진 `outputTexture`는 CPU 작업용이며 GPU 인코딩 시 갱신되지 않습니다.

측정한 0·32·256바이트에서도 CPU 비용이 줄어 작은 payload를 제외하지 않습니다. GPU 패스가 늘어나는 CPU/GPU 절충이며 모든 장치에서 GPU 비용도 감소한다는 뜻은 아닙니다. 측정 환경은 데스크톱 D3D11이며 다른 배포 장치는 별도 측정이 필요합니다.

### 프레임 카운터 {#frame-counters}

| Member | 의미 |
| --- | --- |
| `EncodedObjectCount` / `encodedObjectCount` | Last frame에 encoded된 variable source behaviour 수. |
| `QueuedRpcCount` / `queuedRpcCount` | Encode 대기 중인 RPC message 수. |
| `PayloadBytes` / `payloadBytes` | Last payload에 기록된 byte 수. |
| `usablePayloadBytes` | Header와 codec layout을 고려한 payload capacity. |
| `deferredVariableCount` | 최근 인코딩 시도에서 용량 부족으로 미룬 전송 대상 필드 수입니다. 해당 필드는 이후 다시 시도합니다. |
| `messageCount` | Last network frame의 variable message와 RPC message 합계. |
| `variableMessageCount` | Variable state message 수. |
| `rpcMessageCount` | RPC message 수. |
| `FrameIndex` / `frameIndex` | Header에 기록되는 frame counter. |
| `lastEncodeStage` | 마지막 encode stage text. |
| `LastError` / `lastError` | 마지막 encoder error. 중요한 runtime failure는 log로도 표시됩니다. |

## `EncodeNow()` {#encodenow}

```csharp
public void EncodeNow()
```

즉시 한 frame을 encode합니다. `autoEncode`가 꺼져 있어도 호출할 수 있습니다.

사용 예:

- Debug button에서 frame 강제 생성.
- 별도 timing을 가진 capture pipeline.
- Editor-time preview tool.

Variable data와 queued RPC가 모두 없으면 frame을 쓰지 않고 반환합니다.

필드가 변경되지 않았거나 최소 전송 간격을 기다리는 동안에는 프레임을 생성하지 않을 수 있습니다. 오류가 아니며 프레임 번호도 증가하지 않습니다. `ResetFrameIndex()`는 송신 기준값도 초기화하여 다음 시도에서 최초 상태를 다시 보냅니다.

## `ResetFrameIndex()` {#resetframeindex}

```csharp
public void ResetFrameIndex()
```

Header와 diagnostics에 쓰는 frame counter를 reset합니다. 깨끗한 capture나 반복 가능한 test에 유용합니다.

## `QueueRpc()` and `QueueRpcHash()` {#queuerpc-and-queuerpchash}

:::choice platform required
::case unity
```csharp
public bool QueueRpc(ushort networkId, string rpcName, params object[] arguments)
public bool QueueRpcHash(ushort networkId, uint rpcHash, params object[] arguments)
```

Lower-level RPC message를 queue합니다. 일반 component에서는 behaviour network ID를 알고 있는 `TSMPNetworkBehaviour.SendTransRPC()`를 우선 사용하세요.

고빈도 또는 복잡한 data는 RPC argument를 많이 보내기보다 `[TransSync] byte[]`로 pack하는 편이 좋습니다.

이 저수준 API는 UdonSharp가 없는 일반 Unity 환경에서 사용할 수 있습니다. 반환값 `true`는 큐 등록 성공이며 전달 성공이 아닙니다. 미지원 타입이나 null 인자, 255개를 초과하는 인자, 프로토콜 한도 또는 설정된 프레임 용량을 초과하는 메시지는 `false`를 반환합니다. 이유는 `lastError`에서 확인할 수 있습니다.

등록 후 인자가 변경되거나 코덱·출력 용량이 줄어 RPC를 보낼 수 없게 되면, 해당 이벤트만 제거하고 진단을 남긴 뒤 후속 RPC와 변수를 계속 송신합니다. 경고 로그는 Encoder의 디버그 설정을 따릅니다. 출력이나 코덱 미지정, 프레임 자체를 구성할 수 없는 용량, 코덱 쓰기 실패에서는 유효한 이벤트의 송신 횟수를 소모하지 않습니다.
::case vrchat
Udon 이벤트는 송신 측 `TSMPNetworkBehaviour`의 `SendTransRPC`로 보냅니다.
:::

## `QueueTransRpc()` {#queuetransrpc}

```csharp
public bool QueueTransRpc(int networkId, uint rpcHash, string methodName)
```

Network ID와 method hash로 TSMP RPC를 queue합니다. `TSMPNetworkBehaviour.SendTransRPC()`가 내부적으로 사용하는 encoder-side entry point입니다.

Queue된 RPC는 `transRpcRepeatFrames`에 따라 다음 frame들에도 기록되어 짧은 frame drop을 견딜 수 있습니다.

남은 횟수는 해당 이벤트를 담은 프레임의 로컬 출력에 성공했을 때만 차감합니다. `TSMPBeforeEncode()` 중 등록된 RPC는 횟수를 그대로 유지한 채 다음 프레임까지 대기합니다. 설정된 횟수를 소진하면 수신 측에 한 번도 도착하지 않았더라도 송신을 종료합니다. 일반 Unity의 `QueueTransRpc()`에도 위의 등록 시 검증과 송신 불가능 이벤트 처리 규칙이 적용됩니다.

이는 반복 전송이며 수신 확인을 통한 전달 보장은 아닙니다. 해당 이벤트를 담은 프레임이 모두 유실되면 RPC도 유실됩니다. Decoder는 Stream ID, Network ID, 메서드 해시, 이벤트 ID를 기준으로 최근 32개의 서로 다른 이벤트를 기억해 중복 실행을 막습니다. 하나의 Decoder에서 여러 송신자를 받는다면 각각 다른 `streamId`를 사용하세요. 송신자를 재시작한 뒤 같은 Stream ID와 이벤트 ID를 재사용하면 이전 캐시와 충돌할 수 있습니다.

## Raw variable writer API {#raw-variable-writer-api}

Advanced tool이나 generated code용 API입니다.

```csharp
public bool BeginFrame()
public void ClearFrame()
public bool BeginVariableState(int networkId)
public bool WriteRawBytesVariable(uint variableHash, byte[] value)
public bool EndVariableState()
public bool BeginRpcCall(int networkId, uint rpcHash)
public bool WriteStringRpcArgument(string value)
public bool WriteInt32RpcArgument(int value)
public bool EndRpcCall()
public void CancelCurrentMessage()
```

Custom variable message flow:

```csharp
if (encoder.BeginFrame() &&
    encoder.BeginVariableState(networkId) &&
    encoder.WriteRawBytesVariable(variableHash, payload))
{
    encoder.EndVariableState();
}
else
{
    encoder.CancelCurrentMessage();
}
```

일반 component에서는 `[TransSync]`가 더 단순하고 안전합니다.

## Runtime rules {#runtime-rules}

- Encoder는 optional codec package의 concrete type을 몰라야 합니다. 선택된 `TSMPCodec`과만 통신합니다.
- Output texture는 선택 codec과 payload size를 담을 만큼 충분히 커야 합니다.
- Payload overflow는 warning을 남기고 초과 message를 drop합니다.
- RPC-only frame은 유효합니다. Variable message 없이 queued RPC만 담을 수 있습니다.
