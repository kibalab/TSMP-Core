// Exercise every release's serialized editors without starting Play mode.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createScene} from '../inspector/runtime/scene.js';
import {archives,resolveTarget,targets,verifyEditors} from '../scripts/inspector-fields.mjs';
import {sources} from '../scripts/original.mjs';
import {capturePath,unity} from '../scripts/site-settings.mjs';

const selection=process.argv.slice(2);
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
  let count=0;
  for(const [key,[,type]] of Object.entries(targets)){
    if(!type)continue;
    if(key==='transsync' && ['0.0.1','0.0.2','0.0.3-beta.1'].includes(edition))continue;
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
