// Exercise every release's serialized editors without starting Play mode.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createScene} from '../inspector/runtime/scene.js';
import {archives,available,resolveTarget,targets,verifyEditors} from '../scripts/inspector-fields.mjs';
import {sources} from '../scripts/original.mjs';
import {capturePath,unity} from '../scripts/site-settings.mjs';

const selection=process.argv.slice(2);
const source=path=>readFileSync(path,'utf8').replaceAll('\r','').trim();
for(const folder of ['docs','translations/ko','translations/ja']){
  const article=source(folder+'/developer/compression.md');
  for(const file of ['scripts/UnityProbe/StageLightSync.cs','../Validation~/TransSync/Runtime/RepeatByteCompression.cs']){
    assert(article.includes(source(file)),folder+' differs from '+file);
  }
}
for(const edition of selection.length?selection:archives){
  const data=JSON.parse(readFileSync(capturePath(edition),'utf8'));
  assert.equal(data.version,unity);
  assert.deepEqual(data.il.diagnostics,[]);
  assert.deepEqual(data.warnings,[]);
  if(edition!=='main'){
    const source=JSON.parse(readFileSync('inspector/archives/'+edition+'/source.json','utf8'));
    assert.equal(source['com.kibalab.tsmp.core'].commit,sources[edition]);
  }
  verifyEditors(data,edition);
  const scene=createScene(data);
  if(edition==='main'){
    const udon=createScene(data,'vrchat');
    const panel=(key,host=scene)=>{
      const editor=host.editor(resolveTarget(data,key).id);
      editor.run();
      const find=label=>editor.commands.find(c=>c.label===label);
      return {editor,find,edit:(label,value)=>editor.edit(find(label),value)};
    };
    const sample=panel('stage-lights');
    assert.deepEqual(sample.find('Compression').options,['Default (ANDC)','None','ANDC Fields']);
    sample.edit('Field Compression (2)',true);
    assert.deepEqual(sample.find('Positions').options,['Inherit','None','ANDC Fields']);
    assert.equal(sample.find('Cue').kind,'number');
    sample.edit('Byte Limit',70000);
    assert.equal(sample.find('Byte Limit').value,65535);
    sample.edit('Compression',1);
    assert(!sample.find('Byte Limit'));
    sample.edit('Flags',2);
    assert.equal(sample.find('Byte Limit').value,0);
    sample.edit('Fallback to Standard',false);
    assert.equal(sample.find('Fallback to Standard').value,false);
    sample.editor.reset();
    assert.equal(sample.find('Compression').value,0);
    for(const key of ['humanoid','blendshapes','transform-array']){
      const {find,edit}=panel(key);
      assert.equal(find('Compression').value,0);
      edit('Compression',1);
      assert(find(key==='humanoid'?'Model':'Scalar Range'));
      edit('Automatic Budget',false);
      assert.equal(find('Packet Byte Limit').value,256);
      edit('Automatic Budget',true);
      assert(!find('Packet Byte Limit'));
      edit('Compression',0);
      assert(!find('Profile'));
    }
    for(const key of ['stage-lights','humanoid','blendshapes']){
      const {find}=panel(key,udon);
      assert.equal(find('Compression').value,'Standard (Udon CPU)');
      assert(find('Compression').disabled);
      assert(!find('Field Compression (2)'));
    }
    assert.deepEqual(udon.diagnostics,[]);
    for(const key of ['toggle','timeline','avatar','animator','transform']){
      assert(!resolveTarget(data,key).compressionMenu);
    }
  }else assert(!data.compressionProfiles);
  let count=0;
  for(const [key,[,type]] of Object.entries(targets)){
    if(!type)continue;
    if(!available(edition,key))continue;
    const item=resolveTarget(data,key);
    assert(item,edition+' '+type);
    const editor=scene.editor(item.id);
    editor.run();
    assert(editor.commands.length,edition+' '+type+' is empty');
    const initial=name=>Number(item.fields.find(f=>f.name===name).value);
    if(key==='encoder')assert.equal(editor.commands.find(c=>c.label==='Frame Rate').value,initial('frameRate'),edition+' frame rate');
    if(key==='setup'){
      const get=label=>editor.commands.find(c=>c.label===label);
      const tabs=()=>editor.commands.find(c=>c.kind==='tabs');
      assert.deepEqual(tabs()?.options,['Setup','Codec','Frame','Output','Auto','Debug'],edition);
      editor.edit(tabs(),1);
      assert.equal(get('Active Codec').value,initial('selectedCodecIndex'),edition+' active codec');
      for(let i=0;i<6;i++)editor.edit(tabs(),i);
      editor.edit(tabs(),2);
      const sample=get('Sample Size');
      assert(sample,edition+' Sample Size');
      editor.edit(sample,99);
      const result=get('Sample Size').value;
      assert(Number.isInteger(result)&&result<=8,edition+' sample clamp: '+result);
    }
    for(const f of editor.commands.filter(c=>c.kind==='fold'&&!c.value)){
      const control=editor.commands.find(c=>c.kind==='fold'&&c.label===f.label);
      if(control)editor.edit(control,true);
    }
    count++;
    assert.deepEqual(scene.diagnostics,[],edition+' '+key+' '+scene.diagnostics.join(', '));
  }
  console.log(edition,count,'component editors');
}
