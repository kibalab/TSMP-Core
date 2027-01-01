// Run from Website~ with node tests/original-fidelity.mjs [--root .test-results/restored].
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {platform} from '../scripts/platform.mjs';
import {captureId} from '../scripts/site-settings.mjs';
import {readFileSync, readdirSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {parse} from 'yaml';
import {originals, site, originalDir, editionDir, localeDir, languages} from '../scripts/original.mjs';

const {values} = parseArgs({options: {root: {type: 'string', default: '.'}}});
const root = resolve(site, values.root);
const editions = originals();
assert.deepEqual([...languages].sort(), ['en', 'ja', 'ko']);
assert(editions.has('main') && editions.size === 16, 'Expected main and all 15 TSMP release tags');
// Two manuals may share an inspector only when all Core package files match.
const packageTree = commit => execFileSync('git', ['rev-parse', '--verify', commit + ':Packages/com.kibalab.tsmp.core'],
  {cwd: site, encoding: 'utf8', windowsHide: true}).trim();
for (const [id, source] of editions) {
  const key = captureId(id);
  if (key !== id) assert.equal(packageTree(source.commit), packageTree(editions.get(key).commit), id + ' needs its own export');
}
const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const pageId = path => path.replace(/\.mdx?$/, '');
const navIds = entries => entries.flatMap(entry => typeof entry === 'string' ? entry : navIds(entry.pages));
const front = /^---\n([\s\S]*?)\n---(?:\n|$)/;
const fences = /^[ \t]*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)^[ \t]*\1[ \t]*$/gm;
const rendererCopy = /^:::pose-preview\b|^`Unity Inspector · |웹 인스펙터|主要フィールド|주요 필드|web inspector/im;
const clean = text => text.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu, '');
const prose = body => body.replace(front, '')
  .replace(fences, '')
  .replace(/^(?:#{1,6}|＃{1,6})[ \t]+.*$/gm, '')
  .replace(/^[ \t]*::(?:case|:choice|:)[^\n]*$/gm, '')
  .replace(/\]\([^)]+\)/g, ']')
  .replace(/\{#[^}]+\}/g, '').toLowerCase()
  .split('\n').map(clean).filter(Boolean);

function checkInventory(actual, expected, label) {
  for (const item of expected) if (!actual.includes(item)) problems.push(label + ' missing ' + item);
  for (const [i, item] of actual.entries()) {
    if (!expected.includes(item)) problems.push(label + ' unexpected ' + item);
    if (actual.indexOf(item) !== i) problems.push(label + ' duplicate ' + item);
  }
}

// Small overlapping excerpts tolerate reorganized sections, changed punctuation
// and new choice branches without letting new material offset a missing section.
function coverage(before, after) {
  const text = after.join('');
  let hits = 0, total = 0;
  for (const line of before) {
    total += line.length;
    if (text.includes(line)) {
      hits += line.length;
      continue;
    }
    for (let i = 0; i < line.length; i += 8) {
      if (text.includes(line.slice(i, i + 12))) hits += Math.min(8, line.length - i);
    }
  }
  return total ? hits / total : 1;
}

// Compare the actual examples, independent of fence order and language tags.
// Consume each match so repeating the same example twice still requires two copies.
function compareCode(original, generated, label, corrections = new Map()) {
  const blocks = [...original.matchAll(fences)];
  const actual = [...generated.matchAll(fences)].map(match => match[2].trim());
  const unmatched = [];
  for (const block of blocks) {
    const source = block[2].trim();
    const expected = corrections.get(source) ?? source;
    const found = actual.indexOf(expected);
    if (expected !== source) {
      assert.notEqual(found, -1, label + ' corrected package sample');
      corrected++;
    }
    if (found < 0) unmatched.push(block);
    else actual.splice(found, 1);
  }
  exact += blocks.filter(b => !unmatched.includes(b) && !corrections.has(b[2].trim())).length;
  let remaining = actual.map(clean).join('');
  for (const block of unmatched) {
    const text = clean(block[2]);
    if (remaining.includes(text)) {
      remaining = remaining.replace(text, '|');
      continue;
    }
    // One upstream example can be split across separate choice cases.
    const lines = block[2].split('\n').map((line, i) => ({line, i, text: clean(line)}))
      .filter(item => item.text).sort((a,b) => b.text.length - a.text.length);
    for (const item of lines) {
      if (!remaining.includes(item.text)) {
        const line = original.slice(0, block.index).split('\n').length + 1 + item.i;
        problems.push(label + ':' + line + ' missing code: ' + item.line.trim().slice(0, 150));
        break;
      }
      remaining = remaining.replace(item.text, '|');
    }
  }
  return blocks.length;
}

// Only these historical installation pages documented the same pin for all
// three packages. Verify the replacement against the archived SDK probe.
const oldPackagePin = new Map([
  ['0.0.1', '1.0.0'], ['0.0.2', '1.0.0'], ['0.0.3-beta.1', '0.0.3-beta.1'],
  ['0.0.3-beta.2', '0.0.3-beta.2'], ['0.0.3-beta.3', '0.0.3-beta.3'],
  ['0.0.3-beta.4', '0.0.3-beta.3'], ['0.1.0', '0.0.3-beta.3']
]);
const lumaByCore = new Map([...read(join(site, 'scripts/UnityProbe/Archive.ps1'))
  .matchAll(/^ +'([^']+)'\s*=\s*'(\S+) /gm)].map(m => [m[1], m[2]]));
// Check Korean copy edits against the source's instructions and links. A
// character overlap score would penalize the translation of individual terms.
const edited = new Set(['intro.md','getting-started/installation.md','getting-started/quickstart.md',
  'components/setup.md','troubleshooting/index.md']);
function outline(s) {
  return s.replace(front,'').replace(/^:::unity-inspector\n[\s\S]*?^:::\s*$/gm,'')
    .replace(/^# [^\n]*$/gm,'').replace(/\s*\{#[^}]+\}/g,'')
    .split('\n').filter(line=>line.trim()).map(line=>[
      line.match(/^\s*(?:#{2,6} |[0-9]+\. |- |::.*|\|)/)?.[0]||'paragraph',
      ...[...line.matchAll(/\]\(([^)]+)\)/g)].map(m=>m[1])
    ]);
}
let reviewed=0;
let pages = 0, examples = 0, exact = 0, corrected = 0, worst = 1;
const problems = [];
const names = new Set();
for (const [id, upstream] of editions) {
  const oldName = /Texture Stream Messag(?:e|ing) Protocol/;
  const currentName = /Trans Sync Media Protocol/;
  const expected = oldName.test(upstream.read('src/pages/index.tsx')) ? oldName : currentName;
  names.add(expected.source);
  const reference = Object.keys(upstream.files).filter(p => p.startsWith('docs/') && /\.mdx?$/.test(p))
    .map(p => p.slice('docs/'.length)).sort();
  for (const lang of languages) {
    const dir = join(root, editionDir(id), localeDir(lang));
    const label = id + '/' + lang;
    const prefix = originalDir(lang) + '/';
    const paths = Object.keys(upstream.files).filter(p => p.startsWith(prefix) && /\.mdx?$/.test(p))
      .map(p => p.slice(prefix.length)).sort();
    assert.deepEqual(paths, reference, label + ' original page paths');
    // The home page was a React route in Docusaurus.
    const expectedFiles = ['index.md', ...paths].sort();
    const files = readdirSync(dir, {recursive: true}).filter(p => /\.mdx?$/.test(p))
      .map(p => p.replaceAll('\\', '/')).sort();
    checkInventory(files, expectedFiles, label);
    const nav = navIds(parse(read(join(dir, 'nav.yml'))));
    checkInventory(nav, expectedFiles.map(pageId), label + '/nav.yml');

    for (const file of files) {
      if (!expectedFiles.includes(file)) continue;
      const path = label + '/' + file;
      const generated = read(join(dir, file));
      const header = parse(generated.match(front)?.[1] || '') || {};
      if (header.id != null && header.id !== pageId(file)) problems.push(path + ' unexpected page ID ' + header.id);
      if (header.tutorial || rendererCopy.test(generated)) {
        problems.push(path + ' still includes renderer instructions or a tutorial');
      }
      pages++;
      if (file === 'index.md') {
        if (!expected.test(generated)) problems.push(path + ' missing original protocol name');
        continue;
      }
      const original = upstream.read(prefix + file);
      if (file === 'intro.md' && expected.test(original) && !expected.test(generated)) {
        problems.push(path + ' changed protocol name');
      }
      let reference=original;
      const corrections = new Map();
      if (file === 'getting-started/installation.md' && oldPackagePin.has(id)) {
        const native = generated.match(/^::case unity\n([\s\S]*?)\n::case vrchat$/m)?.[1] ?? '';
        assert.match(generated, /Worlds SDK 3\.9\.0.*UPM/, path);
        assert.match(native, /Core `0\.2\.0-beta\.1`.*Luma4 `0\.0\.3-beta\.3`/, path);
        const pin = oldPackagePin.get(id);
        const luma = lumaByCore.get(id);
        assert.ok(luma, path + ' archived Luma4 version');
        const pair = (core, codec) => '"com.kibalab.tsmp.core": "' + core +
          '",\n"com.kibalab.tsmp.codec.luma4": "' + codec + '"';
        const oldBundle = '"com.kibalab.tsmp": "' + pin + '"';
        assert.deepEqual([...original.matchAll(fences)].map(m => m[2].trim()).slice(-2),
          [oldBundle, pair(pin, pin)], path + ' historical sample');
        assert.deepEqual([...native.matchAll(fences)].map(m => m[2].trim()),
          ['com.kibalab.tsmp', pair(id, luma)], path + ' archived source pair');
        corrections.set(oldBundle, 'com.kibalab.tsmp');
        if (pair(pin, pin) !== pair(id, luma)) corrections.set(pair(pin, pin), pair(id, luma));
        const obsolete = /^(?:Optional, depending on how you use TSMP:|사용 방식에 따라 필요한 선택 요구사항:|TSMP の使用方法に応じてオプションです。|The VRChat SDK is optional because .*|VRChat SDK는 선택사항입니다\..*|TSMP パッケージ アセットは .*VRChat SDK はオプションです。.*)$/gm;
        assert.equal(original.match(obsolete)?.length, 2, path + ' obsolete SDK guidance');
        assert.doesNotMatch(generated, obsolete, path);
        reference = original.replace(obsolete, '');
      }
      if(file==='components/setup.md'){
        // The original table describes four obsolete tabs. Check its replacement
        // against the tagged editor instead of measuring overlap with stale text.
        const tabs=[...generated.matchAll(/^\| (Setup|Codec|Frame|Output|Auto|Debug) \|/gm)].map(m=>m[1]);
        assert.deepEqual(tabs.slice(0,6),['Setup','Codec','Frame','Output','Auto','Debug'],path);
        const hasList=!['0.0.1','0.0.2','0.0.3-beta.1','0.0.3-beta.2','0.0.3-beta.3'].includes(id);
        assert.equal(/^\| Debug \|.*Network IDs/m.test(generated),hasList,path);
        reference=original.replace(/^\|[^\n]+\n\|[ \-:|]+\n(?:\|[^\n]+\n){4}(?=\n)/m,'');
        assert.notEqual(reference,original,path+' original four-tab table');
      }
      if (id==='main' && lang==='ko' && edited.has(file)) {
        const before=platform(pageId(file),lang,original.replace(front,'').trim().replace(/^＃＃ /gm,'## '),id);
        assert.deepEqual(outline(generated),outline(before),path+' section, paragraph, instruction or link changed');
        examples+=compareCode(original,generated,path,corrections);
        reviewed++;
        continue;
      }
      const preserved = coverage(prose(reference), prose(generated));
      worst = Math.min(worst, preserved);
      if (preserved < 0.90) problems.push(path + ' retains ' + (100 * preserved).toFixed(1) + '% of the original prose');
      examples += compareCode(original, generated, path, corrections);
    }
  }
}

assert.equal(names.size, 2, 'Historical and current protocol names must both be covered');
console.log(editions.size + ' editions · ' + languages.length + ' locales · ' + pages + ' pages · ' +
  examples + ' original fences (' + exact + ' exact, ' + corrected + ' corrected package samples) · '+reviewed+' Korean structure checks · other pages minimum prose coverage ' + (100 * worst).toFixed(1) + '%');
if (problems.length) {
  console.error(problems.slice(0, 30).join('\n'));
  throw new Error(problems.length + ' differences from the original manual');
}
