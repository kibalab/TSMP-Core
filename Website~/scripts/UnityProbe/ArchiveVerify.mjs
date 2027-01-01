// Validate the original Unity export before allowing it into the web bundle.
// Do not force a modern inspector layout on historical releases.
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {available} from '../inspector-fields.mjs';

const [result, version, coreRoot, ...flags] = process.argv.slice(2);
assert.match(version, /^\d+\.\d+\.\d+(?:-beta\.\d+)?$/);
const folder = join(coreRoot, 'Website~', 'inspector');
const source = JSON.parse(readFileSync(join(result, 'source.json')));
assert.equal(source['com.kibalab.tsmp.core'].tag, 'refs/tags/v' + version);
for (const [pkg, info] of Object.entries(source)) {
    assert.match(pkg, /^com\.kibalab\.tsmp\.(?:core|codec\.\w+)$/);
    const pinned = version === '1.2.0-beta.1' && pkg.includes('.codec.');
    if (!pinned) assert.match(info.tag, /^refs\/tags\/v\d+\.\d+\.\d+(?:-beta\.\d+)?$/);
    assert.match(info.commit, /^[a-f0-9]{40}$/);
    assert.deepEqual(Object.keys(info).sort(),pinned ? ['commit'] : ['commit','tag']);
}
// git archive checks out platform line endings on Windows. Compare normalized
// source and the controller prefab to Git blobs after Unity has imported them.
function verifySources() {
    const internal = 'Packages/com.kibalab.tsmp.core';
    const project = join(result,'..','..');
    const commit = source['com.kibalab.tsmp.core'].commit;
    const git = (...args) => execFileSync('git',args,{cwd:coreRoot,encoding:'utf8'}).trim();
    assert.equal(git('rev-parse','--verify','refs/tags/v'+version+'^{commit}'),commit);
    const entries = git('ls-tree','-r',commit,'--',internal).split('\n');
    let checked = 0;
    for (const line of entries) {
        const [header, path] = line.split('\t');
        if (!/\/(?:Editor|Runtime)\/.+\.cs$|\/Samples\/TSMPController\.prefab$/.test(path)) continue;
        const file = readFileSync(join(project,path));
        const gitBlob = bytes => createHash('sha1').update('blob ' + bytes.length + '\x00').update(bytes).digest('hex');
        const expected = header.split(' ')[2];
        assert.ok(gitBlob(file) === expected || gitBlob(Buffer.from(file.toString('utf8').replaceAll('\r\n','\n'))) === expected, 'Changed source: ' + path);
        checked++;
    }
    assert(checked > 0);
    console.log('Tagged TSMP Core files verified',checked);
}

if (flags.includes('--verify-sources')) verifySources();
const targets = JSON.parse(readFileSync(join(folder, 'targets.json')));
let raw = readFileSync(join(result, 'inspector.json'), 'utf8');
const data = JSON.parse(raw);
assert.equal(data.version, '2022.3.22f1');
if (flags.includes('--headless')) {
    // Batch mode without a GPU cannot read the engine's non-readable textures.
    // Use the verified Direct3D skin from this exact Unity build and theme.
    // Scene data, controls, bindings and editor methods stay specific to the tag.
    const ui = JSON.parse(readFileSync(join(folder,data.version,'inspector.json')));
    for (const key of ['version','theme','pixelsPerPoint']) assert.equal(data[key],ui[key]);
    data.skin = ui.skin;
    raw = JSON.stringify(data);
}
const types = data.objects.filter(o => !o.external && o.gameObject && o.type.startsWith('K13A.TSMP.'));
console.log(version, types.map(t => t.type.split('.').at(-1)).join(' '));
console.log('Warnings', data.warnings, 'IL diagnostics', data.il.diagnostics);
assert.deepEqual(data.warnings, []);
assert.deepEqual(data.il.diagnostics, []);
assert(!/[a-z]:[\\\/](?:Users|Unity|Documents|Program Files)|file:\/\/\/|\\\\Users\\\\/i.test(raw), 'Export includes a local absolute path');
for (const m of data.il.methods) {
    if (m.code?.length) assert.match(m.owner, /^K13A\.TSMP\./);
}
for (const o of data.objects) {
    if (o.assetPath) assert.match(o.assetPath, /^(?:Packages\/com\.kibalab\.tsmp\.(?:core|codec\.\w+)|Assets\/TSMPGenerated)\//);
    assert.match(o.type, /^(?:UnityEngine\.|UnityEditor\.MonoScript$|K13A\.TSMP\.)/);
}
const reference = JSON.parse(readFileSync(join(folder,data.version,'inspector.json')));
assert.deepEqual(data.skin, reference.skin, 'Unity 2022.3.22f1 inspector skin mismatch');
for (const component of reference.objects.filter(o => !o.external && o.editor && o.type.startsWith('K13A.TSMP.'))) {
    const key = Object.keys(targets).find(k => targets[k][1] === component.type.split('.').at(-1));
    if (key && !available(version, key)) continue;
    const found = types.find(o => o.type.split('.').at(-1) === component.type.split('.').at(-1));
    assert(found?.editor?.startsWith('K13A.TSMP.') && found.onGUI >= 0, 'Missing tagged custom editor for ' + component.type);
}
const noCanvas = ['0.0.1','0.0.2','0.0.3-beta.1'].includes(version);
assert.equal(types.length, noCanvas ? 19 : 20);
for (const [key, [owner, type]] of Object.entries(targets)) {
    if (!available(version, key)) continue;
    const go = data.objects.find(o => !o.external && o.type === 'UnityEngine.GameObject' && o.name === owner);
    assert.ok(go, 'Missing object ' + owner);
    if (!type) continue;
    const component = types.find(o => o.gameObject === go.id && o.type.endsWith('.' + type));
    assert.ok(component, 'Missing component ' + type);
    if (key === 'ffmpeg' || key === 'spout') assert.equal(go.active, false);
    if (key === 'ffmpeg') {
        const defaults = {streamKey:'tsmp',ffmpegPath:'ffmpeg',rtmpUrl:'rtmp://127.0.0.1:1935/tsmp',rtmpServerUrl:'rtmp://127.0.0.1:1935/live',preset:'veryfast'};
        for (const f of component.fields.filter(f => f.type === 'System.String')) {
            assert.equal(f.value, defaults[f.name] ?? '', f.name);
        }
    }
}
console.log('SHA256', createHash('sha256').update(raw).digest('hex'));
if (flags.includes('--stage')) {
    const dest = join(folder, 'archives', version);
    mkdirSync(dest, {recursive:true});
    writeFileSync(join(dest,'source.json'), JSON.stringify(source,null,2) + '\n');
    writeFileSync(join(dest,'inspector.json'),raw);
}
