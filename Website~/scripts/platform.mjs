// Split only platform-dependent parts of the original Docusaurus pages. Use
// the actual source sections as the version boundary (beta tags differ).
const join = (...parts) => parts.filter(Boolean).join('\n\n');
const paragraphs = s => s.trim().split(/\n{2,}/);
const sentences = s => s.split(/(?<=\.)\s+|(?<=。)\s*/u);
const stripBullet = s => s.replace(/^- /, '');

function choice(unity, vrchat) {
  if (!unity?.trim() || !vrchat?.trim() || /^(?:#{1,6} |:::)/m.test(unity + '\n' + vrchat))
    throw new Error('Platform choices must contain two nonempty, flat bodies');
  return [':::choice platform required', '::case unity', unity.trim(), '::case vrchat', vrchat.trim(), ':::'].join('\n');
}

function sections(body) {
  const [intro, ...rest] = body.trim().split(/^(?=## )/m);
  return [{title: '', text: intro.trim()}, ...rest.map(s => {
    const [title, ...lines] = s.split('\n');
    return {title, text: lines.join('\n').trim()};
  })];
}

function installation(parts, t, version) {
  const [intro, requirements, vpm, upm, after, existing, player] = parts;
  const label = '## ' + t('Package installation', '패키지 설치', 'パッケージのインストール');
  const name = section => '**' + section.title.slice(3) + '**';
  if (player) {
    const [list, sdk] = paragraphs(requirements.text);
    const lines = list.split('\n');
    const sdkRequirement = lines.pop();
    requirements.text = lines.join('\n');
    // The final link after Player settings applies to either platform.
    const settings = paragraphs(player.text);
    const next = settings.pop();
    const native = join(sdk, name(upm), upm.text, name(player), ...settings);
    const world = join(stripBullet(sdkRequirement), name(vpm), vpm.text);
    parts.splice(2, 2, {title: label, text: choice(native, world)});
    parts.pop();
    existing.text = join(existing.text, next);
  } else {
    // Early Core package.json files require com.vrchat.worlds even for UPM.
    // Archive.ps1 embeds these Core/Luma4 tags with the SDK installed.
    const core = version.replace(/^v/, '');
    const luma = ['0.0.1', '0.0.2'].includes(core) ? '0.0.1' : '0.0.3-beta.1';
    const [h1, ...instructions] = paragraphs(intro.text);
    intro.text = h1;
    const [required, unity, , sdk] = paragraphs(requirements.text);
    requirements.text = join(required, unity + '\n' + t(
      '- VRChat Worlds SDK 3.9.0 or later, including UdonSharp. This release requires the SDK even with UPM.',
      '- UdonSharp가 포함된 VRChat Worlds SDK 3.9.0 이상. 이 버전은 UPM 설치에도 SDK가 필요합니다.',
      '- UdonSharp を含む VRChat Worlds SDK 3.9.0 以降。このバージョンでは UPM での導入にも SDK が必要です。'));
    const [ids, , , , caveat] = paragraphs(upm.text);
    // There is no corresponding bundle tag in the archive. Show its ID,
    // then identify the actual source pair instead of a registry dependency.
    const native = join(t(
      'SDK-free installation starts with Core `0.2.0-beta.1` and Luma4 `0.0.3-beta.3`.',
      'SDK 없이 설치할 수 있는 첫 조합은 Core `0.2.0-beta.1`과 Luma4 `0.0.3-beta.3`입니다.',
      'SDK なしで導入できる最初の組み合わせは Core `0.2.0-beta.1` と Luma4 `0.0.3-beta.3` です。'),
      name(upm), ids, '```text\ncom.kibalab.tsmp\n```', t(
        'For this release, embed the following source versions in `Packages/` with the SDK installed.',
        '이 릴리스에서는 SDK를 설치한 뒤 다음 버전의 패키지 소스를 `Packages/`에 넣습니다.',
        'このリリースでは SDK を導入した上で、次のバージョンのソースを `Packages/` に配置します。'),
      '```json\n"com.kibalab.tsmp.core": "' + core + '",\n"com.kibalab.tsmp.codec.luma4": "' + luma + '"\n```');
    const world = join(...instructions, sdk, name(vpm), vpm.text, caveat);
    parts.splice(2, 2, {title: label, text: choice(native, world)});
    const checks = paragraphs(after.text);
    const vcc = checks.pop();
    after.text = join(...checks, choice(t(
      'If assets are missing, check the package IDs in Unity Package Manager.',
      '에셋이 없으면 Unity Package Manager에서 패키지 ID를 확인하세요.',
      'アセットがない場合は Unity Package Manager でパッケージ ID を確認します。'), vcc));
  }
}

function encoder(parts, t) {
  // The translations place the GPU section ahead of the opening paragraphs.
  // Restore the source order so all three locales use the same heading IDs.
  if (parts[1]?.title.includes('Luma4 GPU')) {
    const [gpu] = parts.splice(1, 1);
    const content = paragraphs(gpu.text);
    parts[0].text = join(parts[0].text, ...content.splice(-2));
    parts[2].text = join('#' + gpu.title, ...content, '### ' + t('Frame counters', '프레임 카운터', 'フレームカウンター'), parts[2].text);
  }
  const diagnostics = parts[2];
  if (diagnostics.text.includes('SupportsGpuLuma4Encoding')) {
    diagnostics.text = diagnostics.text.replace(/^.*SupportsGpuLuma4Encoding.*$/m, line => {
      const [native, udon, ...rest] = sentences(line);
      return join(choice(native, udon), rest.join(' '));
    });
  }
  const rpc = parts.find(p => p.title.includes('QueueRpcHash'));
  if (rpc && /UdonSharp/.test(rpc.text)) {
    const send = t('Use `SendTransRPC` on the sending `TSMPNetworkBehaviour` for Udon events.',
      'Udon 이벤트는 송신 측 `TSMPNetworkBehaviour`의 `SendTransRPC`로 보냅니다.',
      'Udon のイベントは送信側の `TSMPNetworkBehaviour` で `SendTransRPC` を呼び出して送ります。');
    rpc.text = choice(rpc.text, send);
  }
}

function interaction(text, t) {
  // The VRChat entry point is an override. Ordinary MonoBehaviour provides
  // no Interact event, so expose the same method for a button or script.
  return text.replace(/^```(?:csharp|cs)\n[\s\S]*?^```$/gm, code => {
    if (!code.includes('public override void Interact()')) return code;
    const direct = code.replace('public override void Interact()', 'public void Interact()');
    return choice(join(t('Call `Interact()` from a button or script.', '버튼이나 스크립트에서 `Interact()`를 호출합니다.',
      'ボタンやスクリプトから `Interact()` を呼び出します。'), direct), code);
  });
}

// TSMPSetupEditor names the reference tab "Setup". Its diagnostics gained
// the Network IDs list in 0.0.3-beta.4. Bindings are generated, not a tab.
function setupTabs(parts, t, version) {
  const ids = !/^v?0\.0\.(?:[12]|3-beta\.[123])$/.test(version);
  const [, checks, workflow, tabs, , apply] = parts;
  checks.text = checks.text.replace(/the Bindings tab|Bindings 탭|Bindings タブ/g,
    t('the generated bindings', '생성된 바인딩', '生成されたバインディング'));
  workflow.text = workflow.text
    .replace(/^2\. (?:.*Reference |.*リファレンス).*$/m, '2. ' + t(
      'Assign the encoder, decoder and source texture in **Setup**, and the render textures in **Output**.',
      '**Setup**에서 인코더, 디코더와 입력 텍스처를 지정하고 **Output**에서 렌더 텍스처를 지정합니다.',
      '**Setup** でエンコーダー、デコーダー、入力テクスチャを、**Output** でレンダーテクスチャを指定します。'))
    .replace('[コーデック] タブ', '**Codec** タブ')
    .replace(/^5\. .*Bindings .*$/m, '5. ' + t(
      'Check the synchronized objects under **Debug → Network IDs**.',
      '**Debug → Network IDs**에서 동기화할 오브젝트를 확인합니다.',
      '**Debug → Network IDs** で同期するオブジェクトを確認します。'));
  const [header, rule, , codec] = tabs.text.split('\n');
  tabs.text = [
    header, rule,
    '| Setup | ' + t('Encoder, decoder and input texture references.', '인코더, 디코더와 입력 텍스처 참조.', 'エンコーダー、デコーダー、入力テクスチャの参照。') + ' |',
    codec.replace('| コーデック |', '| Codec |'),
    '| Frame | ' + t('Frame dimensions, block size, sample size and vertical flip.', '프레임 크기, 블록 크기, 샘플 크기와 상하 반전.', 'フレーム寸法、ブロックサイズ、サンプルサイズ、上下反転。') + ' |',
    '| Output | ' + t('Encoder output, payload byte texture and resizing.', '인코더 출력, 페이로드 바이트 텍스처와 크기 조절.', 'エンコーダー出力、ペイロードのバイトテクスチャ、サイズ調整。') + ' |',
    '| Auto | ' + t('Automatic setup, editor encoding and material configuration.', '자동 설정, 에디터 인코딩과 머티리얼 설정.', '自動設定、エディターでのエンコード、マテリアル設定。') + ' |',
    '| Debug | ' + (ids ? '**Network IDs**' + t(', ', ', ', '、') : '') +
      t('Capacity, layout and manual encoding.', '용량, 레이아웃과 수동 인코딩.', '容量、レイアウト、手動エンコード。') + ' |',
  ].join('\n');
  apply.text = apply.text.replace(/^(?:After applying, check the Bindings tab|적용 후 Bindings 탭|適用後、「バインド」タブ).*$/m, t(
    'After applying, verify the synchronized components, their network IDs and the generated bindings. The encoder skips components missing from its binding table.',
    '적용 후 동기화 컴포넌트와 네트워크 ID, 생성된 바인딩을 확인합니다. 인코더는 바인딩 표에 없는 컴포넌트의 데이터를 보내지 않습니다.',
    '適用後、同期コンポーネント、ネットワーク ID、生成されたバインディングを確認します。エンコーダーはバインド表にないコンポーネントのデータを送信しません。'));
}

export function platform(id, lang, body, version) {
  if (/^:::choice platform\b/m.test(body)) return body;
  const t = (en, ko, ja) => ({en, ko, ja})[lang] ?? en;
  const source = body.replace(/\r\n?/g, '\n').replace(/^＃＃ /gm, '## ');
  const parts = sections(source);
  const pick = (n, transform) => {
    const section = parts.at(n);
    if (section) section.text = transform(section.text);
  };
  const first = (n, transform) => pick(n, s => {
    const [start, ...rest] = paragraphs(s);
    return join(transform(start), ...rest);
  });
  const last = (n, transform) => pick(n, s => {
    const blocks = paragraphs(s);
    const end = blocks.pop();
    return join(...blocks, transform(end));
  });
  const play = t('Enter Play mode.', 'Play 모드에서 실행합니다.', 'Play モードで実行します。');
  const world = t('Test in a VRChat world.', 'VRChat 월드에서 실행합니다.', 'VRChat ワールドで実行します。');
  const script = t('Call `Interact()` from a button or script.', '버튼이나 스크립트에서 `Interact()`를 호출합니다.',
    'ボタンやスクリプトから `Interact()` を呼び出します。');
  const toggle = t('Use Interact on `TSMPNetworkGameObjectToggle`.', '`TSMPNetworkGameObjectToggle`에서 Interact를 실행합니다.',
    '`TSMPNetworkGameObjectToggle` で Interact を実行します。');

  switch (id) {
    case 'troubleshooting/index': {
      // Both runtime paths keep the original section URLs.
      const compiler = parts.at(-2), player = parts.at(-1);
      if (!compiler.text.includes('UdonSharp') || !player.text.includes('UdonSharp')) {
        throw new Error('Unexpected troubleshooting sections in ' + version + '/' + lang);
      }
      const legacy = /^0\.(0\.|1\.0$)/.test(version);
      compiler.title = '## ' + t('Script compilation fails', '스크립트 컴파일 실패', 'スクリプトのコンパイルエラー') + ' {#udonsharp-compile-fails}';
      compiler.text = choice(legacy ? t(
        'Core requires the Worlds SDK even with UPM in this release. Check that Unity has loaded the SDK and UdonSharp.',
        '이 버전의 Core는 UPM 설치에도 Worlds SDK가 필요합니다. Unity에서 SDK와 UdonSharp를 불러왔는지 확인하세요.',
        'このバージョンの Core は UPM でも Worlds SDK が必要です。Unity が SDK と UdonSharp を読み込んだか確認してください。') : t(
        'If you removed the SDK, check Scripting Define Symbols for leftover `UDONSHARP` or `COMPILER_UDONSHARP` entries.',
        'SDK를 제거했다면 Scripting Define Symbols에 `UDONSHARP`나 `COMPILER_UDONSHARP`가 남아 있는지 확인하세요.',
        'SDK を削除した場合は Scripting Define Symbols に `UDONSHARP` や `COMPILER_UDONSHARP` が残っていないか確認してください。'), compiler.text);
      player.title = '## ' + t('Values update only in the editor', '에디터에서만 값이 바뀌는 경우', 'エディターでしか値が更新されない場合') + ' {#a-value-updates-in-editor-but-not-in-vrchat}';
      player.text = choice(legacy ? t(
        'Check that the receiver is active in the scene and that the script does not call editor-only APIs.',
        '씬에서 수신 컴포넌트가 활성화되어 있는지, 스크립트가 에디터 전용 API를 호출하는지 확인하세요.',
        'シーン内の受信コンポーネントが有効か、スクリプトがエディター専用 API を呼んでいないか確認してください。') : t(
        'Check that the receiver is active in the built scene. If managed stripping is enabled, preserve the TransSync fields and RPC methods accessed through reflection.',
        '빌드에 포함된 씬에서 수신 컴포넌트가 활성화되어 있는지 확인하세요. Managed Stripping을 켰다면 리플렉션으로 접근하는 TransSync 필드와 RPC 메서드가 제거되지 않도록 설정하세요.',
        'ビルドしたシーンで受信コンポーネントが有効か確認してください。Managed Stripping が有効なら、リフレクションで使う TransSync フィールドと RPC メソッドを保持してください。'), player.text);
      break;
    }
    case 'getting-started/installation':
      installation(parts, t, version);
      break;
    case 'intro':
      last(0, p => choice(t(
        'A sender writes scene state to a RenderTexture. The receiver reads the texture and applies movement, poses, blend shapes, Animator and Timeline state, or TSMP RPC events.',
        '송신기는 씬 상태를 RenderTexture에 기록합니다. 수신기는 텍스처를 읽어 움직임, 포즈, 블렌드셰이프, Animator와 Timeline 상태 또는 TSMP RPC 이벤트를 적용합니다.',
        '送信側はシーンの状態を RenderTexture に書き込みます。受信側はテクスチャから動き、ポーズ、ブレンドシェイプ、Animator と Timeline の状態、TSMP RPC イベントを復元します。'), p));
      last(-1, list => {
        const rows = list.split('\n');
        const upm = [...rows];
        const link = rows[0].match(/\[[^\]]+\]\([^)]+\)/)?.[0];
        upm[0] = '1. ' + t(link + ' through Unity Package Manager.', 'Unity Package Manager에서 ' + link + '를 진행합니다.', 'Unity Package Manager で ' + link + ' をインストールします。');
        upm[2] = rows[2].replace('VRChat', 'Unity');
        return choice(upm.join('\n'), list);
      });
      break;
    case 'getting-started/package-layout':
      last(0, p => choice(t(
        'Install Core and Luma4 through Unity Package Manager.',
        'Unity Package Manager로 Core와 Luma4를 설치합니다.',
        'Unity Package Manager で Core と Luma4 をインストールします。'), p));
      break;
    case 'getting-started/quickstart':
      first(5, () => choice(play, world));
      pick(6, s => {
        const [start, ...rest] = paragraphs(s);
        const native = rest.length === 3 ? sentences(rest.shift()).slice(1).join(' ') : t(
          'Start with `TSMPNetworkTransformSync`. Move its target with an animation or script.',
          '`TSMPNetworkTransformSync`의 대상을 애니메이션이나 스크립트로 움직입니다.',
          '`TSMPNetworkTransformSync` の対象をアニメーションやスクリプトで動かします。');
        return choice(native, join(start, ...rest));
      });
      break;
    case 'components/debug-canvas':
      pick(0, s => {
        const [title, ...desc] = paragraphs(s);
        return join(title, choice(t(
          '`TSMPDebugCanvas` displays TSMP status in Play mode.',
          '`TSMPDebugCanvas`는 Play 모드에서 TSMP 상태를 표시합니다.',
          '`TSMPDebugCanvas` は Play モードで TSMP の状態を表示します。'), join(...desc)));
      });
      break;
    case 'components/setup':
      setupTabs(parts, t, version);
      for (const p of parts) p.text = p.text.replace(/^(?:\d+\. [^\n]+\n)+\d+\. [^\n]+$/gm, list =>
        list.includes('VRChat') ? choice(list.replace(/^6\. .*VRChat.*$/m, '6. ' + play), list) : list);
      break;
    case 'components/sync-components':
      first(3, p => choice(t(
        'A receiver can play pose packets on an avatar rig without the VRChat player APIs. Capturing live player poses requires the SDK.',
        '수신기는 VRChat 플레이어 API 없이도 아바타 리그에 포즈 패킷을 적용합니다. 실시간 플레이어 포즈를 캡처하려면 SDK가 필요합니다.',
        '受信側は VRChat のプレイヤー API がなくてもアバターリグにポーズを適用できます。プレイヤーの動きを取得するには SDK が必要です。'), p));
      pick(6, s => s.replace(/^([^\n]*Unity[^\n]*)\n\n([^\n]*VRChat[^\n]*)$/m, (_, a, b) => choice(a, b)));
      first(7, p => choice(join(p, script), p));
      break;
    case 'concepts/architecture':
      pick(2, s => s.replace(/^(?:- .*\n?)+/m, list => {
        const lines = list.trim().split('\n');
        const local = lines.pop();
        const camera = lines.shift();
        return join(choice(stripBullet(local), stripBullet(camera)), lines.join('\n')) + '\n';
      }));
      break;
    case 'guides/texture-transport': {
      const camera = parts[2];
      const ffmpeg = parts.find(p => p.title.includes('FFmpeg'));
      const native = ffmpeg ? join('**' + ffmpeg.title.slice(3) + '**', ffmpeg.text) : t(
        'Send the encoder output texture to OBS through Spout, or use a local RenderTexture for loopback.',
        '인코더 출력 텍스처를 Spout으로 OBS에 보내거나 로컬 RenderTexture로 루프백합니다.',
        'エンコーダーの出力を Spout 経由で OBS に送るか、ローカルの RenderTexture でループバックします。');
      camera.text = choice(native, join('**' + camera.title.slice(3) + '**', camera.text));
      camera.title = '## ' + t('Output path', '출력 경로', '出力経路');
      if (ffmpeg) parts.splice(parts.indexOf(ffmpeg), 1);
      break;
    }
    case 'guides/obs-spout-loopback':
      first(3, p => choice(join(p, script), join(p, toggle)));
      break;
    case 'guides/performance-tuning':
      first(2, table => {
        const rows = table.split('\n').filter(s => !s.includes('VRChat'));
        return rows.length < table.split('\n').length ? choice(rows.join('\n'), table) : table;
      });
      break;
    case 'developer/index':
      pick(3, s => {
        const [intro, runtimes, note] = paragraphs(s);
        const [local, udon] = runtimes.split('\n').map(stripBullet);
        return join(intro, choice(local, udon), note);
      });
      pick(-1, s => choice(s.split('\n').slice(0, 4).join('\n'), s));
      break;
    case 'developer/testing':
      pick(2, s => choice(s.split('\n').filter(row => !row.includes('UdonSharp')).join('\n'), s));
      pick(3, s => {
        const [steps, ...rest] = paragraphs(s);
        const local = steps.split('\n');
        local[3] = '4. ' + script;
        return join(choice(local.join('\n'), steps), ...rest);
      });
      last(-1, tests => choice(tests.split('\n').filter(row => !row.includes('VRChat')).join('\n'), tests));
      break;
    case 'developer/custom-network-behaviour':
    case 'developer/custom-network-rpc':
      // The original Japanese RPC section omitted the code printed in both
      // sibling locales. Reuse the same toggle event before splitting it.
      if (lang === 'ja' && id.endsWith('-behaviour') && !parts[5].text.includes('void Interact()')) {
        first(5, p => join(p, [
          '```csharp', 'public override void Interact()', '{',
          '    SendTransRPC(nameof(ToggleObject), RPCTarget.All);', '}', '',
          'public void ToggleObject()', '{', '    target.SetActive(!target.activeSelf);', '}', '```'
        ].join('\n')));
      }
      for (const p of parts) p.text = interaction(p.text, t);
      if (id.endsWith('-behaviour')) {
        parts.at(-1).title = '## ' + t('Runtime compatibility', '런타임 호환성', 'ランタイムの互換性');
        pick(-1, checks => choice(t(
          'In Play mode, check the generated bindings and the receive callback after changing field types.',
          '필드 형식을 바꾼 후 Play 모드에서 생성된 바인딩과 수신 콜백을 확인합니다.',
          'フィールド型の変更後は Play モードで生成したバインドと受信コールバックを確認します。'), checks));
      } else {
        pick(5, rules => choice(rules.split('\n').filter(row => !/Udon|うどん/.test(row)).join('\n'), rules));
      }
      break;
    case 'developer/codec-package-definition':
      last(1, p => {
        if (!p.includes('VPM')) return p;
        return choice(t(
          'For UPM installation, declare the Unity package dependencies in `dependencies`.',
          'UPM 설치용 의존성은 `dependencies`에 선언합니다.',
          'UPM のパッケージ依存は `dependencies` に記述します。'), t(
          'For VRChat Creator Companion, declare the VPM dependencies in `vpmDependencies`.',
          'VRChat Creator Companion 설치용 의존성은 `vpmDependencies`에 선언합니다.',
          'VRChat Creator Companion 用の依存は `vpmDependencies` に記述します。'));
      });
      break;
    case 'developer/codec-implementation':
      pick(3, s => s.replace(/^.*`vpmDependencies`.*$/m, line => {
        const list = sentences(line);
        const begin = list.findIndex(x => x.includes('UPM'));
        const end = list.findIndex((x, i) => i > begin && x.includes('VPM'));
        if (begin < 1 || end < 0) return line;
        const combine = lines => lines.join(lang === 'ja' ? '' : ' ');
        return choice(combine(list.slice(begin, end)), combine([...list.slice(0, begin), ...list.slice(end)]));
      }));
      break;
    case 'developer/custom-codec':
      last(2, note => note.includes('VPM') ? choice(t(
        'UPM resolves the Core version declared in `dependencies`.',
        'UPM은 `dependencies`에 명시한 Core 버전을 사용합니다.',
        'UPM は `dependencies` に指定した Core のバージョンを使います。'), note) : note);
      break;
    case 'developer/codec-validation':
      pick(4, s => {
        const [intro, paths, ...notes] = paragraphs(s);
        return join(intro, choice(paths.split('\n').filter(row => !row.includes('VRChat')).join('\n'), paths), ...notes);
      });
      parts[5].title = '## ' + t('Runtime test', '런타임 테스트', 'ランタイムのテスト');
      pick(5, s => choice(t(
        'Test the codec in Play mode. The decoded bytes must match the input after the full texture path.',
        'Play 모드에서 전송 경로를 거친 뒤 복원한 바이트와 입력이 일치해야 합니다.',
        'Play モードで伝送経路を通した後、復元したバイト列が入力と一致することを確認します。'), s));
      break;
    case 'developer/udonsharp-notes':
      pick(4, s => {
        const [intro, bridge, ...rest] = paragraphs(s);
        return join(intro, choice(t(
          'Without the SDK the bridge operates on MonoBehaviour targets.',
          'SDK가 없으면 브리지는 MonoBehaviour를 대상으로 동작합니다.',
          'SDK がない場合、ブリッジの対象は MonoBehaviour です。'), bridge), ...rest);
      });
      break;
    case 'scripting-api/behaviour':
      pick(0, s => s.replace(/^- .*UdonSharpBehaviour.*\n- .*MonoBehaviour.*$/m, rows => {
        const [udon] = rows.split('\n');
        return choice('`MonoBehaviour`', stripBullet(udon));
      }));
      break;
    case 'scripting-api/encoder':
      encoder(parts, t);
      break;
    case 'scripting-api/decoder':
      for (const p of parts) {
        p.text = p.text.replace(/^.*Udon.*$/gm, line => {
          if (!line.includes('RenderTexture') && !line.includes('overlapReadbacks')) return line;
          const list = sentences(line);
          const index = list.findIndex(s => s.includes('Udon'));
          if (index < 0) return line;
          if (line.includes('RenderTexture')) {
            const begin = lang === 'en' ? index - 1 : index;
            const local = lang === 'en' ? list[begin] : t('', 'Native Unity는 graphics format을 조회합니다.', 'Native Unity は graphics format を参照します。');
            const udon = list[index].slice(list[index].indexOf('Udon'));
            list.splice(begin, index - begin + 1, choice(local, udon));
          } else {
            list[index] = choice(t(
              'Native Unity uses separate callbacks for the two slots. Completion order does not identify the request.',
              '일반 Unity는 완료 순서와 관계없이 슬롯별 콜백으로 요청을 식별합니다.',
              '通常の Unity は完了順序にかかわらず、スロット別のコールバックで要求を識別します。'), t(
              'Udon identifies each callback by its request object, independently of completion order.',
              'Udon은 완료 순서와 관계없이 요청 객체로 콜백을 식별합니다.',
              'Udon は完了順序にかかわらず、要求オブジェクトでコールバックを識別します。'));
          }
          const idx = list.findIndex(s => s.startsWith(':::'));
          return join(list.slice(0, idx).join(' '), list[idx], list.slice(idx + 1).join(' '));
        });
      }
      break;
    case 'scripting-api/network-components':
      for (const p of parts) p.text = p.text.replace(/^.*`director\.state`.*$/m, line => {
        const [intro, local, ...udon] = sentences(line);
        return join(intro, choice(local, udon.join(lang === 'ja' ? '' : ' ')));
      });
      break;
    case 'scripting-api/codec':
      last(2, note => /UdonSharp/.test(note) ? choice(t(
        'The native encoder invokes the codec methods directly.',
        '일반 Unity 인코더는 코덱 메서드를 직접 호출합니다.',
        '通常の Unity ではエンコーダーがコーデックのメソッドを直接呼び出します。'), note) : note);
      for (const p of parts) {
        if (p.title.includes('native-encoder-capabilities')) {
          p.text = p.text.replace(/^.*encoderPixelsAreBlocks.*$/m, note =>
            /Udon/.test(note) ? choice(t(
              'The native encoder selects the raster and option paths independently for each codec.',
              '일반 Unity 인코더는 코덱별 래스터 처리와 옵션 처리 경로를 독립적으로 결정합니다.',
              '通常の Unity ではコーデックごとにラスター処理とオプション処理の経路を個別に決めます。'), note) : note);
        }
      }
      break;
    case 'scripting-api/transsync':
      first(4, note => {
        if (!note.includes('VRChat')) return note;
        const list = sentences(note);
        const udon = list.pop();
        return join(list.join(' '), choice(t(
          'In Unity the setup step discovers the synchronized fields through reflection.',
          'Unity에서는 설정 시 리플렉션으로 동기화 필드를 찾습니다.',
          'Unity ではセットアップ時にリフレクションで同期フィールドを検出します。'), udon));
      });
      break;
    default:
      return source;
  }
  return parts.map(p => join(p.title, p.text)).join('\n\n') + (source.endsWith('\n') ? '\n' : '');
}
