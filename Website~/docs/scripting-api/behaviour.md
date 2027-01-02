# TSMPBehaviour

Namespace: `K13A.TSMP`

`TSMPBehaviour` is the base type for TSMP runtime components.

Depending on compile symbols, it inherits from:

:::choice platform required
::case unity
`MonoBehaviour`
::case vrchat
`UdonSharpBehaviour` when `UDONSHARP` is defined.
:::

This allows TSMP components to share one source shape while still compiling for UdonSharp runtime and Unity editor/native runtime.

## Static bridge methods {#static-bridge-methods}

The static helpers take a `Component` target without the SDK and a backing `UdonBehaviour` target in an UdonSharp build. Use direct access for fields on the same component.

```text
SetProgramVariable(target, fieldName, value)
GetProgramVariable(target, fieldName)
SendCustomEvent(target, methodName)
```

## Logging helpers {#logging-helpers}

`TSMPBehaviour` provides protected rate-limited logging helpers used by runtime components:

| Method | Purpose |
| --- | --- |
| `ResetTSMPLogBudget(int budget)` | Resets the number of allowed debug/error messages. |
| `LogTSMPError(string prefix, string error, bool enabled)` | Emits an error while budget remains. |
| `LogTSMPWarning(string prefix, string error, bool enabled, float intervalSeconds)` | Emits a warning with budget and interval control. |
| `LogTSMPRateLimitedWarning(string prefix, string error, float intervalSeconds)` | Emits a warning with interval control only. |

Use these when adding TSMP components that need runtime-visible diagnostics without flooding VRChat logs.

## When to derive directly {#when-to-derive-directly}

Derive directly from `TSMPBehaviour` for TSMP runtime components that are not synchronized by network ID, such as utility components, debug UI, or avatar rig helpers.

Derive from `TSMPNetworkBehaviour` when the component sends or receives TSMP network messages.
