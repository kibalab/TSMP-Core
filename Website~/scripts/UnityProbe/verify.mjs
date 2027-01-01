import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const [inspectorRoot,coreRoot,version,...flags]=process.argv.slice(2);
assert.equal(version,'2022.3.22f1');
const folder=resolve(coreRoot,'Website~','inspector');
const {createScene}=await import(pathToFileURL(join(folder,'runtime','scene.js')));
const data=JSON.parse(await readFile(join(inspectorRoot,'.validation','tora-probe-'+version,'Results','inspector.json'),'utf8'));
for(const method of data.il.methods){
  if(/^K13A\.(ANDC\.|TSMP\.Compression\.ANDC)/.test(method.owner)) {
    method.code=null;
    method.handlers=[];
    method.locals=[];
  }
}
assert.deepEqual(data.compressionProfiles.map(p=>p.name),['ANDC Pose','ANDC Arrays','ANDC Fields']);
for(const p of data.compressionProfiles){
  for(const f of p.fields)assert(f.drawer<0 && !f.hidden && (f.kind!=='ObjectReference'||Number(f.value)===0));
}
const raw=JSON.stringify(data);
assert.equal(data.version,version);
assert.deepEqual(data.warnings,[]);
assert.deepEqual(data.il.diagnostics,[]);
assert.doesNotMatch(raw,/[a-z]:[\\\/](?:Users|Unity|Documents|Program Files)|file:\/\/\/|\\\\Users\\\\/i);
for(const m of data.il.methods) {
  if (m.code?.length) assert.match(m.owner,/^K13A\.TSMP\./);
}
for(const entity of data.objects) {
  if(entity.assetPath && entity.assetPath!=='Assets/StageLightSync.cs') assert.match(entity.assetPath,/^(?:Packages\/com\.kibalab\.tsmp\.(?:core|codec\.\w+)|Assets\/TSMPGenerated)\//);
  assert.match(entity.type,/^(?:UnityEngine\.|UnityEditor\.MonoScript$|K13A\.TSMP\.)/);
}
const components=data.objects.filter(e=>!e.external&&e.gameObject&&e.type.startsWith('K13A.TSMP.'));
const types=components.map(e=>e.type.split('.').at(-1));
assert.equal(components.length,22);
assert.equal(new Set(types).size,22);
const record=type=>components[types.indexOf(type)];
const publisher=record('TSMPFfmpegRtmpPublisher');
for(const field of publisher.fields.filter(f=>f.type==='System.String')) {
  const defaults={streamKey:'tsmp',ffmpegPath:'ffmpeg',rtmpUrl:'rtmp://127.0.0.1:1935/tsmp',rtmpServerUrl:'rtmp://127.0.0.1:1935/live',preset:'veryfast'};
  assert.equal(field.value,defaults[field.name]??'');
}
for(const output of [publisher,record('TSMPSpoutOutput')]) {
  assert.equal(data.objects.find(o=>o.id===output.gameObject).active,false);
}
const scene=createScene(data);
const editor=type=>scene.editor(record(type).id);
for(const type of types){
  const ed=editor(type);
  ed.run();
  assert.ok(ed.commands.length,type+' has no controls');
  for(const fold of ed.commands.filter(c=>c.kind==='fold'&&!c.value)){
    const current=ed.commands.find(c=>c.kind==='fold'&&c.label===fold.label);
    if(current)ed.edit(current,true);
  }
}
const get=(ed,label)=>{
  const command=ed.commands.find(c=>c.label===label);
  assert.ok(command,'Missing '+label);
  return command;
};
const setup=editor('TSMPSetup');
setup.run();
const tab=i=>setup.edit(setup.commands.find(c=>c.kind==='tabs'),i);
assert.deepEqual(setup.commands.find(c=>c.kind==='tabs').options,['Setup','Codec','Frame','Output','Auto','Debug']);
for(let i=1;i<=5;i++) tab(i);
for(const [index,id,bytes] of [[0,0,1560],[1,3,2800],[2,4,7000],[3,5,4560]]) {
  tab(1);
  setup.edit(get(setup,'Active Codec'),index);
  assert.equal(get(setup,'Codec ID').value,id);
  tab(5);
  assert.equal(get(setup,'Codec Payload Capacity').value,bytes);
}
tab(2);
setup.edit(get(setup,'Sample Size'),99);
assert.equal(get(setup,'Sample Size').value,8);
const toggle=editor('TSMPNetworkGameObjectToggle');
assert.match(get(toggle,'Target Object').display,/Sync Cube/);
const mode=get(toggle,'Receive Interpolation');
toggle.edit(mode,mode.options.indexOf('Continuous'));
assert.ok(get(toggle,'Continuous Interpolation Rate'));
const pose=editor('TSMPNetworkHumanoidPoseSync');
const map=pose.commands.find(c=>c.kind==='paint');
assert.equal(map.shapes.filter(s=>s.kind==='polyline').length,21);
assert.equal(map.shapes.filter(s=>s.kind==='circle').length,44);
for(const [label,count] of [['Clear',0],['Hips',1],['All',22]]){
  pose.edit(get(pose,label),true);
  assert.equal(pose.values.boneIds.length,count);
}
assert.deepEqual(scene.diagnostics,[]);
console.log(version,types.length,'components, 6 tabs, 4 codec capacities, sample clamp, sha256',createHash('sha256').update(raw).digest('hex'));
if(flags.includes('--stage')) {
  const path=join(folder,version);
  await mkdir(path,{recursive:true});
  await writeFile(join(path,'inspector.json'),raw);
}
