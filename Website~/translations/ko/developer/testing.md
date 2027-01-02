# Developer testing

TSMP runtime code, network behaviour, codec을 변경할 때 이 체크리스트를 사용하세요.

테스트는 두 가지를 분리해서 봐야 합니다.

- Unity import와 UdonSharp compile 상태.
- 실제 texture path를 통한 runtime frame behaviour.

## Static checks {#static-checks}

Project file이 있는 경우 Unity C# build도 실행합니다.

```powershell
dotnet build .\K13A.TSMP.Core.csproj --no-restore
dotnet build .\K13A.TSMP.Core.Editor.csproj --no-restore
```

이 검사는 Unity import나 UdonSharp compile을 대체하지 않지만, C# reference 문제를 빠르게 잡습니다.

## Unity checks {#unity-checks}

:::choice platform required
::case unity
- Unity가 missing script 없이 import됩니다.
- `TSMPSetup`이 codecs를 refresh할 수 있습니다.
- Setup이 재생과 빌드 전에 바인딩을 갱신합니다. `TSMPSetup → Debug`에서 ID를 확인하세요.
- Sample prefab references가 유지됩니다.
- Encoder와 decoder inspector가 예상 diagnostics를 표시합니다.
- Codec 탭에 Luma4가 표시됩니다.
::case vrchat
- Unity가 missing script 없이 import됩니다.
- UdonSharp compile이 성공합니다.
- `TSMPSetup`이 codecs를 refresh할 수 있습니다.
- Setup이 재생과 빌드 전에 바인딩을 갱신합니다. `TSMPSetup → Debug`에서 ID를 확인하세요.
- Sample prefab references가 유지됩니다.
- Encoder와 decoder inspector가 예상 diagnostics를 표시합니다.
- Codec 탭에 Luma4가 표시됩니다.
:::

## Runtime smoke test {#runtime-smoke-test}

:::choice platform required
::case unity
UI Button으로 [Cube 테스트](../getting-started/quickstart.md)를 실행합니다. [ChatChannel](../scripting-api/transsync.md#key)에 여러 언어가 섞인 문자열을 넣고 입력 필드가 아니라 수신 필드를 확인합니다.
::case vrchat
UdonSharp 전체 컴파일 후 로컬 월드 빌드에서 Interact로 [Cube 테스트](../getting-started/quickstart.md)를 진행합니다. Unity C# 컴파일만으로 Udon API 사용 가능 여부를 검증할 수 없습니다.
:::

## Protocol tests {#protocol-tests}

같은 해시로 [압축 필드](compression.md#contract)와 일반 대체 값을 순서대로 보냅니다. 콜백에서 선언한 타입인지 확인하고 잘못된 포맷이 마지막 정상 값을 덮어쓰지 않는지 확인하세요. Player에서 반복해 압축기가 빌드에서 제거되지 않았는지도 확인합니다.

- Valid frame header가 CRC validation을 통과합니다.
- 변조된 header byte가 CRC validation에 실패합니다.
- Empty `VariableState` message가 count되지 않습니다.
- RPC-only frame이 encode됩니다.
- Payload copy/FEC reference가 다시 들어오지 않습니다.
- Payload capacity boundary에서 oversized frame을 거부합니다.

## Codec tests {#codec-tests}

- Header region이 올바르게 decode됩니다.
- Payload capacity가 실제 writable data와 일치합니다.
- Payload start row가 decoder shader expectation과 일치합니다.
- Codec option bytes가 header를 통과합니다.
- Unused output area가 clear되거나 ignore됩니다.
- Target capture path를 통과한 뒤에도 decode가 동작합니다.

## Regression checklist {#regression-checklist}

Release 전 확인:

:::choice platform required
::case unity
- Core plus Luma4 default install.
- Editor-time encoding.
- Unity Play mode encoding/decoding.
- Transport, codec, shader behaviour를 바꾼 release라면 OBS/Spout loopback.
::case vrchat
- Core plus Luma4 default install.
- Editor-time encoding.
- Unity Play mode encoding/decoding.
- Uploaded VRChat runtime.
- Transport, codec, shader behaviour를 바꾼 release라면 OBS/Spout loopback.
:::
