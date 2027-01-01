# TSMP manual

The English manual lives in `docs/`. Korean and Japanese use `translations/ko/` and `translations/ja/`. The same layout under `editions/<version>/` contains the manuals shipped with the Core releases. The `~` in `Website~/` keeps Unity from importing the site.

## Local preview

Use Node 22, Chrome and Tora CLI 0.15.0. Set `TORA_BIN` to select an executable. Otherwise the build looks for the [official release](https://tora.kiba.red/downloads/Tora-Server-0.15.0-x64.zip) under `.tools/tora-0.15.0/`, then `~/Projects/Toramaki/native/target/release/`, then PATH. The project-local executable is checked against the Windows or Linux release digest.

```sh
npm ci
npm run check
npm run build
npm run help
npm test
npm run serve
```

Open [한국어](http://127.0.0.1:4383/ko/), [English](http://127.0.0.1:4383/) or [日本語](http://127.0.0.1:4383/ja/). The server binds to loopback and accepts both `/` and `/TSMP-Core/`. Set `PORT` to change the port. For offline use, copy the entire `help/` directory and open its `index.html` in Chrome.

The version and language menu follows the current page when available. One site-wide `platform` choice selects Native Unity (`?platform=unity`) or VRChat Udon (`?platform=vrchat`). Keep the shared headings, links, choice cases, inspector targets and help anchors aligned across languages. Each edition has its own navigation. Edit the current manual independently of older releases.

## Logo and typography

The logo follows the Core README banner in `.github/assets/tsmp-banner.png`. The symbol in `logo.svg`, the compact wordmark and the full logo in `brand/` are vector paths. They require no fonts. Tora uses the symbol as the project icon. The web and offline builds use the compact logo in navigation and the full name on matching home pages. Earlier protocol names remain as text. The small set of type and spacing adjustments lives in `brand/manual.css`.

## Source history

`scripts/original-refs.json` pins the original Docusaurus commits, not the current inspector revision. For a fresh import, use a Core checkout containing the pinned Git objects.

```sh
npm run import:original
npm run test:original -- --root .test-results/restored
npm run test:original
```

Import writes a review copy under `.test-results/restored/` and leaves the working manual alone. Compare it before copying changes. The import reads the original Markdown, navigation, homepage and locale catalogs. It restructures environment-specific instructions, assigns stable section IDs, and inserts inspectors at the component descriptions. The fidelity test compares content and examples against Git, with explicit checks for corrections such as the Setup tab names. The current home pages and edits to Korean prose are maintained in the manual itself. For the five revised Korean articles, the test compares section and paragraph order, list steps, links and code with the imported source.

## Unity exports

The web and offline builds load the custom editor code and scene data exported from Unity 2022.3.22f1. The examples do not run a live Unity or VRChat player. `inspector/targets.json` maps document blocks to GameObjects and components. `inspector/2022.3.22f1/` holds the current scene. Earlier scenes and the Git revisions of Core and each codec live in `inspector/archives/`. The pre-compression beta has its own snapshot. For Tora Reader, `npm run inspector:sync` derives a subset of serialized fields and profile choices.

The current capture uses `StageLightSync.cs` and three sample profiles. Pass `-AndcRoot` and `-AdapterRoot` to `Run.ps1` for the local ANDC and TSMPCompression-ANDC checkouts. Profile fields, compatibility and field keys come from Unity. `inspector/runtime/compression.js` models the selection UI in place of Unity's asset database and save dialog, including the read-only Udon state. It does not run the compressor. Keep the example and provider listing in all three developer guides aligned with the probe and `Validation~/TransSync/Runtime/RepeatByteCompression.cs`.

Existing exports are enough for a normal build. To refresh them, use PowerShell 7 on Windows, Unity 2022.3.22f1, the Unity Web Inspector checkout, the four sibling codec repositories with their release tags and a local Worlds SDK project for the early releases.

```powershell
$uwi = (Resolve-Path '../../../UnityWebInspector').Path
./scripts/UnityProbe/Run.ps1 -InspectorRoot $uwi -Stage
./scripts/UnityProbe/Archive.ps1 -InspectorRoot $uwi -Headless -Stage
./scripts/UnityProbe/Archive.ps1 -InspectorRoot $uwi -Headless -WithSdk -SdkRoot '..\..\Validation-VRC' -Stage
npm run inspector:sync
node tests/scene.mjs
```

Pass `-Versions '1.1.0','1.0.0'` to regenerate selected archives. Rebuild both outputs after updating the exports. `npm test` checks the editors, every generated page, help targets, internal links and Chrome interactions. Set `SNAPSHOTS=1` for local screenshots.

## Packaging

`TORA_URL` overrides the canonical web URL. The generated site keeps the localized `docs/` links used by the package READMEs. From the Core repository root, run `node .github/scripts/pack-packages.mjs` after the web build to populate `dist/packages/` and `Website~/build/packages/`. Local builds do not publish.

## Production

The [Pages workflow](../.github/workflows/deploy-docs.yml) runs on pushes to `main` affecting the manual, the Core package, the packaging script or the workflow itself. It installs the verified Linux CLI, checks both builds and runs the Chrome tests before deploying. The job compares the three live home pages, the Korean Setup page, the logo, the Tora license file and the package index against the uploaded build. The offline manual is available as the `TSMP-offline` workflow artifact.

To redeploy the current site, run **Deploy TSMP documentation** from Actions on `main`. To roll back a documentation change, revert it on `main` and let the workflow deploy the revert. Publishing the manual does not create a release tag or publish to VPM.
