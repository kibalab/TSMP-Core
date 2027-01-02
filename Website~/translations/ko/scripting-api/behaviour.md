# TSMPBehaviour

Namespace: `K13A.TSMP`

`TSMPBehaviour`는 TSMP runtime component의 base type입니다.

Compile symbol에 따라 다음을 상속합니다.

:::choice platform required
::case unity
`MonoBehaviour`
::case vrchat
`UDONSHARP`가 정의되면 `UdonSharpBehaviour`.
:::

이를 통해 TSMP component가 UdonSharp runtime과 Unity editor/native runtime에서 같은 source shape를 공유할 수 있습니다.

## Static bridge methods {#static-bridge-methods}

정적 메서드의 대상은 SDK가 없는 환경에서는 `Component`, UdonSharp에서는 백킹 `UdonBehaviour`입니다. 같은 컴포넌트 안의 필드는 직접 접근합니다.

```text
SetProgramVariable(target, fieldName, value)
GetProgramVariable(target, fieldName)
SendCustomEvent(target, methodName)
```

## Logging helpers {#logging-helpers}

`TSMPBehaviour`는 runtime component가 사용하는 protected rate-limited logging helper를 제공합니다.

| Method | 목적 |
| --- | --- |
| `ResetTSMPLogBudget(int budget)` | 허용할 debug/error message 수를 reset합니다. |
| `LogTSMPError(string prefix, string error, bool enabled)` | Budget이 남아 있을 때 error를 출력합니다. |
| `LogTSMPWarning(string prefix, string error, bool enabled, float intervalSeconds)` | Budget과 interval을 적용해 warning을 출력합니다. |
| `LogTSMPRateLimitedWarning(string prefix, string error, float intervalSeconds)` | Interval만 적용해 warning을 출력합니다. |

VRChat log를 flood하지 않으면서 runtime-visible diagnostics가 필요한 TSMP component에 사용하세요.

## 직접 상속할 때 {#when-to-derive-directly}

Network ID로 동기화되지 않는 TSMP runtime component라면 `TSMPBehaviour`를 직접 상속합니다. 예: utility component, debug UI, avatar rig helper.

TSMP network message를 보내거나 받는 component는 `TSMPNetworkBehaviour`를 상속하세요.
