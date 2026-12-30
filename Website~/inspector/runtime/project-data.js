// All changes are local to this exported scene. Asset IDs remain stable across
// rename and move so SerializedObject, custom editors and the picker agree.
export const basename=path=>path.split('/').at(-1);
export const parent=path=>path.slice(0,Math.max(0,path.lastIndexOf('/')));
export const short=type=>type?.split(/[.+]/).at(-1)||'Object';
export const stem=path=>basename(path).replace(/\.[^.]+$/,'');
export const sceneItem=e=>!!e&&!e.external&&(!!e.gameObject||e.type==='UnityEngine.GameObject');
export const sort=(a,b)=>Number(!!b.folder)-Number(!!a.folder)||a.name.localeCompare(b.name,undefined,{numeric:true});
export const matches=(item,query)=>query.toLowerCase().trim().split(/\s+/).every(token=>{
  const type=short(item.type).toLowerCase();
  if(token.startsWith('t:')){
    const k=token.slice(2);
    return type.includes(k)||k==='script'&&type==='monoscript'||k==='scriptableobject'&&item.scriptable||
      k==='model'&&/\.(fbx|obj|dae|blend|3ds)$/i.test(item.path)||
      k==='prefab'&&item.path?.endsWith('.prefab');
  }
  if(token.startsWith('l:'))return item.labels?.some(x=>x.toLowerCase()===token.slice(2));
  return item.name.toLowerCase().includes(token);
});
const extension=e=>e.type==='UnityEngine.Material'?'.mat':e.type==='UnityEngine.GameObject'?'.prefab':'.asset';
const valid=name=>name&&!/[\\/:*?"<>|\x00-\x1f]/.test(name)&&!/^\.+$/.test(name);
export function projectData(scene,index){
  const {data}=scene,dirs=new Set(),paths=new Map();
  const templates=Object.values(data.templates||{}).filter(t=>t.asset);
  const isAsset=o=>o&&!o.gameObject&&!sceneItem(o)&&o.type!=='UnityEngine.Transform';
  const dir=path=>({folder:true,name:basename(path),path,type:'Folder'});
  function include(path){
    for(let d=path;d;d=parent(d))dirs.add(d);
  }
  function reset(){
    paths.clear();dirs.clear();include('Assets');
    for(const folder of data.folders??[])include(folder);
    for(const e of data.objects.filter(isAsset)){
      const path=e.assetPath||(e.id===data.root||e.type==='UnityEngine.Material'||e.scriptable?'Assets/':'Built-in/')+
        e.name.replaceAll('/','_')+extension(e);
      paths.set(e.id,path);
      include(parent(path));
    }
  }
  reset();
  const get=id=>{
    if(typeof id==='string')return dirs.has(id)?dir(id):null;
    const e=index.get(id);
    return e&&{name:e.name,id:e.id,type:e.type,icon:e.icon,path:paths.get(id),scriptable:e.scriptable,labels:e.labels};
  };
  const items=()=>[...dirs].map(dir).concat([...paths.keys()].map(get).filter(Boolean)).sort(sort);
  function free(path,except){
    const taken=items().filter(f=>f.folder?f.path!==except:f.id!==except).map(f=>f.path.toLowerCase());
    return !taken.includes(path.toLowerCase());
  }
  function unique(folder,name,ext=''){
    name=valid(name)?name:'New Asset';
    let path=folder+'/'+name+ext;
    for(let i=1;!free(path);i++)path=folder+'/'+name+' '+i+ext;
    return path;
  }
  let serial=-1;
  function add(info,path,preview){
    while(index.has(serial))serial--;
    const id=serial--;
    const entity={fields:[],editor:'',onEnable:-1,onGUI:-1,createGUI:-1,editorCtor:-1,onValidate:-1,
      children:[],components:[],...info,id,name:stem(path),external:true,assetPath:path,assetGuid:'',gameObject:0};
    scene.add(entity);index.set(id,entity);paths.set(id,path);
    if(preview)(data.textureIcons??={})[id]=preview;
    return get(id);
  }
  function create(folder,template){
    if(!template){
      const path=unique(folder,'New Folder');
      include(path);return dir(path);
    }
    const name=template.fileName.replace(/\.asset$/i,'');
    const example=data.objects.find(e=>e.type===template.type);
    const entity={...structuredClone(template),fresh:true,scriptable:true,icon:example?.icon||'ScriptableObject Icon'};
    const script=example?.fields.find(f=>f.name==='m_Script');
    if(script)entity.fields.unshift(structuredClone(script));
    return add(entity,unique(folder,name,'.asset'));
  }
  function duplicate(item,folder=parent(item.path),name=item.name){
    const source=index.get(item.id),v=scene.entities.get(item.id);
    if(!source)return;
    const path=unique(folder,name,basename(item.path).slice(stem(item.path).length));
    const copy=add(structuredClone(source),path,data.textureIcons?.[item.id]);
    const target=scene.entities.get(copy.id);
    const seen=new Map();
    for(const f of source.fields)target[f.name]=scene.clone(v[f.name],seen);
    if(v.$material)target.$material=scene.clone(v.$material);
    return copy;
  }
  function texture(folder,name,width,height,preview){
    return add({type:'UnityEngine.Texture2D',icon:'Texture2D Icon',width,height},
      unique(folder,stem(name),'.png'),preview);
  }
  function relocate(item,folder,name){
    name=name.trim();
    if(!valid(name)||!dirs.has(folder)||folder.startsWith(item.path+'/')||folder===item.path)return;
    const ext=item.folder?'':basename(item.path).slice(stem(item.path).length);
    const path=folder+'/'+name+ext;
    if(!free(path,item.folder?item.path:item.id))return;
    function move(id,next){
      paths.set(id,next);
      const e=index.get(id);e.assetPath=next;
      if(!item.folder)e.name=name;
    }
    if(!item.folder){move(item.id,path);return get(item.id);}
    const rename=p=>path+p.slice(item.path.length);
    for(const d of [...dirs])if(d===item.path||d.startsWith(item.path+'/')){
      dirs.delete(d);dirs.add(rename(d));
    }
    for(const [id,p] of paths)if(p.startsWith(item.path+'/'))move(id,rename(p));
    return dir(path);
  }
  const writable=item=>!!item&&item.path?.startsWith('Assets/')&&item.id!==data.root&&
    (!item.folder||!paths.get(data.root)?.startsWith(item.path+'/'));
  function remove(item){
    if(!writable(item))return;
    if(item.folder)for(const d of [...dirs])if(d===item.path||d.startsWith(item.path+'/'))dirs.delete(d);
    for(const [id,path] of [...paths])if(item.folder?path.startsWith(item.path+'/'):id===item.id){
      const e=index.get(id);
      for(const child of e.components??[]){scene.remove(child);index.delete(child);}
      scene.remove(id);index.delete(id);paths.delete(id);
    }
  }
  return {templates,dirs,get,items,reset,create,duplicate,texture,relocate,writable,remove};
}
