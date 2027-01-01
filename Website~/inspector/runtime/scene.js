import { Machine, obj, Unsupported, get } from './machine.js';
import { reflect } from './reflection.js';
import { library, unknown } from './library.js';
import { world, vec, components, vectorType } from './world.js';
import { GUI } from './gui.js';
import { compressionHost } from './compression.js';
import { MaterialHost, materialAPI, restoreMaterial } from './materials.js';
import { toolkit, drawTree } from './toolkit.js';

function decode(r,p,refs) {
  const value=p.value;
  if(p.isArray) {
    const array=p.children.map(v=>decode(r,v,refs));
    if(p.type.includes('List`1'))return obj(p.type,{items:array});
    return array;
  }
  if(vectorType(p.type))return vec(p.type,String(value).split(',').map(Number));
  switch(p.kind) {
    case 'String':return value??'';
    case 'Boolean':return Number(value==='true'||value==='1');
    case 'Enum':return Number(p.rawValue??value);
    case 'Integer':case 'LayerMask':case 'Float':case 'Character':return Number(value);
    case 'ObjectReference':case 'ExposedReference':return r.entities.get(+value)??null;
    case 'ManagedReference':case 'Generic':{
      if(+p.managedReferenceId<0)return null;
      if(refs.has(p.managedReferenceId))return refs.get(p.managedReferenceId);
      const o=obj(p.type);
      if(p.managedReferenceId!=null)refs.set(p.managedReferenceId,o);
      for(const c of p.children)o[c.name]=decode(r,c,refs);
      return o;
    }
    default:return value;
  }
}

function makeEditor(r,target) {
  const e=target.$entity;
  const gui=new GUI(r,target);
  if(target.$material)gui.material=new MaterialHost(gui);
  const code=r.vm.instantiate(e.editor||'UnityEditor.Editor');
  code.$target=target;
  let started=false, tree=null;
  const report=(err,where)=>{
    const reason=where+' · '+(err.frames?.at(-1)??e.type)+' · '+err.message;
    r.warn(reason);
    gui.push('help',reason,{style:'warning',disabled:true});
  };
  function draw(event) {
    r.gui=gui;
    gui.begin(event);
    try {
      if(!started) {
        if(e.editorCtor>=0)r.vm.call(e.editorCtor,code);
        if(e.onEnable>=0)r.vm.call(e.onEnable,code);
        if(e.createGUI>=0)tree=r.vm.call(e.createGUI,code);
        started=true;
      }
      if(gui.material)gui.material.draw();
      else if(tree)drawTree(r,tree);
      else if(e.onGUI>=0)r.vm.call(e.onGUI,code);
      else gui.defaults();
    }catch(error){
      gui.disabled=false;gui.indent=0;
      report(error,'Inspector');
      if(gui.list.every(c=>['help','label','space'].includes(c.kind)))gui.defaults();
    }
    return gui.list;
  }
  function apply() {
    if(!gui.dirty)return;
    gui.dirty=false;
    gui.event=null;
    if(gui.material){
      try {gui.material.validate();}catch(error){report(error,'ValidateMaterial');}
    }
    if(e.onValidate>=0) {
      try {r.vm.call(e.onValidate,target);}
      catch(error){report(error,'OnValidate');}
    }
    r.flush(error=>report(error,'Editor callback'));
  }
  const editor={
    id:e.id,
    get commands(){return gui.list;},
    get material(){return gui.material?.state;},
    get materialLayout(){return gui.material?.defaultLayout?'default':'custom';},
    get values(){return Object.fromEntries(e.fields.map(p=>[p.name,r.get(e.id,p.name)]));},
    commitChanges() {
      r.vm.begin();r.gui=gui;gui.dirty=true;
      apply();r.onChange?.(e.id);return this.run();
    },
    invokeContext(item,validate=false) {
      const id=validate?item.validate:item.method;
      if(id==null||id<0)return validate;
      r.vm.begin();r.gui=gui;
      if(validate)return !!r.vm.call(id,target);
      r.vm.call(id,target);
      return this.commitChanges();
    },
    run() {
      r.vm.begin();
      draw();
      if(gui.dirty){apply();draw();}
      return gui.list;
    },
    edit(cmd,value,operation='set'){
      if(cmd!==gui.list[cmd.index]||cmd.disabled&&!['array','fold'].includes(cmd.kind))return gui.list;
      r.vm.begin();r.gui=gui;
      let issue=null;
      try {
        if(operation==='managed'){
          if(!cmd.disabled)cmd.assignType?.(value);
        }else if(operation==='resize') {
          if(!cmd.disabled)cmd.resize?.(value);
        }else if(cmd.set&&!cmd.defer) {
          cmd.set(value);
          if(!['fold','array','tabs'].includes(cmd.kind))gui.dirty=true;
        }
        draw({...cmd,input:value});
        apply();
      } catch(error){issue=error;}
      const warnings=gui.list.filter(c=>c.kind==='help'&&c.style==='warning');
      draw();
      if(issue)report(issue,'Input');
      for(const warning of warnings)if(!gui.list.some(c=>c.label===warning.label))gui.push('help',warning.label,{style:'warning'});
      r.onChange?.(e.id);
      return gui.list;
    },
    reset() {
      r.restore(target);
      if(target.$material)gui.material=new MaterialHost(gui);
      started=false;tree=null;
      gui.expanded.clear();gui.drawers.clear();
      for(const k of Object.keys(code))if(k!=='$target'&&k!=='$type')delete code[k];
      const list=this.run();r.onChange?.(e.id);return list;
    }
  };
  return editor;
}

export function createScene(data, platform='unity') {
  if(!data.il?.methods||!data.objects?.length)throw Error('Invalid portable inspector export');
  const editors=new Map(),saved=new Map();
  const original=data.objects.slice();
  const cloneState=e=>({name:e.name,assetPath:e.assetPath,tag:e.tag,layer:e.layer,enabled:e.enabled,
    active:e.active,static:e.static,parent:e.parent,components:[...(e.components||[])],children:[...(e.children||[])]});
  const originalIcons={...data.textureIcons};
  const r={data,entities:new Map(),pending:[],logs:[],diagnostics:[],onChange:null};
  r.warn=s=>{if(!r.diagnostics.includes(s)&&r.diagnostics.length<100)r.diagnostics.push(s);};
  let compression;
  const native=(m,self,args,raw,create)=>{
    if(compression?.handles(m))return compression.draw(r.gui);
    if(r.gui?.material){
      const result=r.gui.material.external(m,self,args);
      if(result!==unknown)return result;
    }
    if(m.owner==='UnityEngine.Material'||m.owner==='UnityEngine.Shader'){
      const result=materialAPI(m,self,args);
      if(result!==unknown)return result;
    }
    if(m.name==='.ctor'&&args[1]?.method!=null)return library(r.vm,m,self,args,raw,create);
    if(m.name==='Dispose'&&self?.scope) {r.gui.dispose(self);return;}
    if(m.owner.startsWith('System.')){
      const result=reflect(r.vm,m,self,args);
      if(result!==unknown)return result;
    }
    const host=m.owner.startsWith('System.')?library(r.vm,m,self,args,raw,create):world(r,m,self,args,raw,create);
    if(host!==unknown)return host;
    if(r.gui) {
      const ui=r.gui.external(m,self,args,raw,create);
      if(ui!==unknown)return ui;
      const retained=toolkit(r,m,self,args,raw,create);
      if(retained!==unknown)return retained;
    }
    throw new Unsupported('Unsupported API '+m.owner+'.'+m.name);
  };
  function initialize(){
    compression=compressionHost(data,platform,field=>decode(r,field,new Map()));
    r.vm=new Machine(compression?.il??data.il,native);
    r.vm.onWrite=(target,field)=>{
      if(r.gui?.event && r.gui.target===target && target.$entity.fields.some(p=>p.name===field.name))r.gui.dirty=true;
    };
    r.entities.clear();editors.clear();r.pending=[];r.logs=[];r.diagnostics.length=0;
    for(const message of [...(data.warnings??[]),...(data.il.diagnostics??[])]) r.warn(message);
    for(const e of data.objects) {
      if(!saved.has(e.id))saved.set(e.id,cloneState(e));
      r.entities.set(e.id,obj(e.type,{$entity:e}));
    }
    for(const v of r.entities.values()) r.restore(v);
  }
  r.restore=v=>{
    const e=v.$entity;
    for(const k of Object.keys(v))if(k!=='$entity'&&k!=='$type')delete v[k];
    if(saved.has(e.id))Object.assign(e,cloneState(saved.get(e.id)));
    if(e.width!=null){v.width=e.width;v.height=e.height;}
    const refs=new Map();
    for(const p of e.fields) v[p.name]=decode(r,p,refs);
    if(e.fresh)Object.assign(v,r.construct(e.type));
    if(e.enabled!=null)v.m_Enabled=+e.enabled;
    restoreMaterial(v);
  };
  r.flush=report=>{
    for(let pass=0;pass<8;pass++){
      const delay=r.delay;
      if(delay!=null&&r.vm.statics.get(delay)?.value) {
        r.pending.push(r.vm.statics.get(delay).value);
        r.vm.statics.get(delay).value=null;
      }
      if(!r.pending.length)break;
      for(const action of r.pending.splice(0))try{r.vm.invoke(action);}catch(error){report(error);}
    }
  };
  r.delay=data.il.fields.findIndex(f=>f.owner==='UnityEditor.EditorApplication'&&f.name==='delayCall');
  r.editor=id=>{
    const e=r.entities.get(+id);
    if(!e)throw Error('Missing object '+id);
    if(!editors.has(e))editors.set(e,makeEditor(r,e));
    return editors.get(e);
  };
  r.get=(id,key)=>{
    const v=r.entities.get(+id);
    if(!v)return null;
    if(!Object.hasOwn(v,key)&&['enabled','active','name','tag','layer'].includes(key))return v.$entity[key];
    const value=v[key];
    if(value?.$entity)return value.$entity.id;
    if(value?.$type&&vectorType(value.$type))return components(value);
    if(v.$entity.fields.find(p=>p.name===key)?.kind==='Boolean')return !!value;
    return value;
  };
  r.set=(id,key,value)=>{
    const v=r.entities.get(+id);
    if(!v)return;
    if(['enabled','active','name','tag','layer'].includes(key)) {
      v.$entity[key]=value;
      if(key==='enabled')v.m_Enabled=Number(value);
    }else if(Object.hasOwn(v,key)&&!key.startsWith('$'))v[key]=value;
    r.onChange?.(id);
  };
  r.construct=(type,chain=[])=>{
    const template=data.templates?.[type];
    if(!template||chain.includes(type)||chain.length>=16)return null;
    const value=obj(type);
    for(const meta of template.fields)value[meta.name]=r.defaultValue(meta,[...chain,type]);
    if(template.ctor>=0){
      try {r.vm.call(template.ctor,value);}
      catch(err){r.warn('Constructor · '+type+' · '+err.message);}
    }
    return value;
  };
  r.defaultValue=(meta,chain=[])=>{
    if(meta.isArray)return meta.type.endsWith('[]')?[]:obj(meta.type,{items:[]});
    if(meta.kind==='ManagedReference')return null;
    if(meta.kind==='Generic')return r.construct(meta.type,chain);
    if(vectorType(meta.type))return vec(meta.type,[]);
    if(meta.kind==='String')return '';
    return r.vm.zero(meta.type);
  };
  // Preserve shared Unity references while copying editable serialized values.
  r.clone=(source,seen=new Map())=>{
    if(!source||typeof source!=='object'||source.$entity)return source;
    if(seen.has(source))return seen.get(source);
    const dest=Array.isArray(source)?[]:Object.create(null);
    seen.set(source,dest);
    for(const [k,v] of Object.entries(source))dest[k]=r.clone(v,seen);
    return dest;
  };
  r.add=e=>{
    if(!e.id||r.entities.has(e.id))throw Error('Duplicate instance ID');
    r.vm.begin();
    const target=obj(e.type,{$entity:e});
    data.objects.push(e);r.entities.set(e.id,target);
    r.restore(target);
    return target;
  };
  r.remove=id=>{
    const entity=r.entities.get(id);
    if(!entity)return;
    editors.clear();
    r.entities.delete(id);
    data.objects.splice(data.objects.indexOf(entity.$entity),1);
    if(data.textureIcons)delete data.textureIcons[id];
    // A deleted asset must also disappear from serialized lists and inline materials.
    const visited=new Set();
    function clear(o){
      if(!o||typeof o!=='object'||visited.has(o))return;
      visited.add(o);
      for(const [key,v] of Object.entries(o)){
        if(key==='$entity'||key==='$material')continue;
        if(v===entity)o[key]=null;
        else if(!v?.$entity)clear(v);
      }
    }
    for(const v of r.entities.values())clear(v);
  };
  r.reset=()=>{
    data.objects=original.slice();data.textureIcons={...originalIcons};
    initialize();r.onChange?.();
  };
  initialize();
  return r;
}
