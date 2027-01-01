// Tora Reader can render public serialized scalar values. The web and help
// targets instead mount the Unity editor for the same tagged scene.
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {site,sources} from './original.mjs';
import {captureId,capturePath,unity} from './site-settings.mjs';

export const targets=JSON.parse(readFileSync(join(site,'inspector/targets.json'),'utf8'));
export const archives=[...new Set(Object.keys(sources).map(captureId))];
export function available(version,key){
  if(key==='stage-lights'||key==='transform-array')return version==='main';
  return key!=='transsync'||!['0.0.1','0.0.2','0.0.3-beta.1'].includes(version);
}
const hidden=/secret|password|token|path|streamKey|url|credential/i;
export function resolveTarget(data,key){
  const [owner,component]=targets[key];
  const go=data.objects.find(o=>o.type==='UnityEngine.GameObject' && !o.external && o.name===owner);
  if(!go)return;
  const type=component || (key==='controller'?'TSMPSetup':'TSMPNetworkTransformSync');
  return data.objects.find(o=>o.gameObject===go.id&&!o.external&&o.type.endsWith('.'+type));
}
// A disconnected custom editor silently falls back to the default serialized
// form. Check each tagged binding, including the inherited toggle inspector.
export function verifyEditors(data,version){
  for(const key of ['setup','encoder','decoder','transform','transform-array','stage-lights','animator','blendshapes','toggle','timeline','humanoid','avatar','avatar-rig']){
    if(!available(version,key))continue;
    const component=resolveTarget(data,key);
    const editor=(key==='toggle'||key==='stage-lights'?'TSMPNetworkBehaviour':targets[key][1])+'Editor';
    const entry=data.il.methods[component?.onGUI];
    assert.equal(component?.editor?.split('.').at(-1),editor,version+' '+key+' custom editor');
    assert.equal(entry?.owner,component.editor,version+' '+key+' method owner');
    assert(entry.name==='OnInspectorGUI'&&entry.code?.length,version+' '+key+' missing inspector code');
  }
}
export function projectFields(data,version){
  verifyEditors(data,version);
  assert.equal(data.version,unity);
  const components={};
  for(const [key,route] of Object.entries(targets)){
    const component=resolveTarget(data,key);
    if(!available(version,key))continue;
    assert(component,version+' missing '+key);
    const fields={};
    const menu=component.compressionMenu;
    if(menu){
      const names=ids=>ids.map(id=>data.compressionProfiles.find(p=>p.id===id).name);
      const choice=(label,options)=>({label,type:'select',options,value:options[0]});
      if(menu.packet.length)fields.compression=choice('Compression',['None',...names(menu.packet)]);
      if(menu.fields.length){
        const ids=[...new Set(menu.fields.flatMap(f=>f.profiles))];
        fields.fieldCompression=choice('Compression',[menu.preferred?'Default ('+menu.preferred+')':'Default','None',...names(ids)]);
        for(const [i,f] of menu.fields.entries()){
          fields['override'+i]=choice(f.label,['Inherit','None',...names(f.profiles)]);
        }
      }
    }
    for(const f of component.fields){
      if(f.readOnly||f.hidden||f.isArray||hidden.test(f.name)||!/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(f.name))continue;
      const label=f.label || f.name;
      if(f.kind==='Boolean'){
        fields[f.name]={label,type:'toggle',value:String(f.value).toLowerCase()==='true'};
      }else if(f.kind==='Enum' && f.options?.[Number(f.value)] && new Set(f.options).size===f.options.length){
        fields[f.name]={label,type:'select',options:f.options,value:f.options[Number(f.value)]};
      }else if(['Integer','Float'].includes(f.kind)&&Number.isFinite(+f.value)&&Math.abs(+f.value)<=2147483647){
        const field={label,type:f.kind==='Integer'?'integer':'number',value:Number(f.value)};
        if(f.kind==='Float')field.step=0.01;
        if(f.min!=='' && f.min!=null && Number(f.min)<=field.value)field.min=Number(f.min);
        if(f.max!=='' && f.max!=null && Number(f.max)>=field.value)field.max=Number(f.max);
        if(f.name==='sampleSize')Object.assign(field,{min:0,max:8});
        fields[f.name]=field;
      }
    }
    if(!Object.keys(fields).length)fields.enabled={label:'Enabled',type:'toggle',value:component.enabled!==false};
    components[route.at(-1)]={fields};
  }
  return {components};
}
export function verifyFields(root,write=false,partial=false){
  for(const id of archives){
    const input=join(site,capturePath(id));
    if(partial&&!existsSync(input))continue;
    if(id!=='main'){
      const pins=JSON.parse(readFileSync(join(dirname(input),'source.json'),'utf8'));
      assert.equal(pins['com.kibalab.tsmp.core'].tag,'refs/tags/v'+id);
      assert.equal(pins['com.kibalab.tsmp.core'].commit,sources[id],id+' scene revision');
    }
    const data=JSON.parse(readFileSync(input,'utf8'));
    const path=join(root,'shared/inspector/'+id+'.json');
    const model=projectFields(data,id);
    if(write){
      mkdirSync(dirname(path),{recursive:true});
      writeFileSync(path,JSON.stringify(model,null,2)+'\n');
    }else assert.deepEqual(JSON.parse(readFileSync(path,'utf8')),model,'Run npm run inspector:sync for '+id);
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url))verifyFields(site,true);
