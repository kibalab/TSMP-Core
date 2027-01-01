import { layer, place } from './popups.js';
import { vec } from './world.js';

const own = (tag, cls, text) => {
  const node=document.createElement(tag);
  node.className=cls;
  if(text!=null)node.textContent=text;
  return node;
};
const item=(label,action,props)=>({label,action,...props});
let current, onError=message=>console.error(message);
let clipboard;
export function copyObjectReference(id){
  clipboard={type:'object',value:id};
}

// GDI rasterizes at integer advances, whereas browser layout accumulates
// fractional character widths. Measure with the menu font at the current DPI.
const metrics=document.createElement('canvas').getContext('2d');
function alignText(node) {
  if(!node)return 0;
  const label=node.textContent;
  if(!/^[\x20-\x7e]+$/.test(label)||label.length>120)return Math.ceil(metrics.measureText(label).width);
  let total=0;
  const chars=document.createDocumentFragment();
  for(const c of label){
    const advance=Math.round(metrics.measureText(c).width);
    const glyph=own('span','wi-context-glyph',c);
    glyph.style.width=advance+'px';
    chars.append(glyph);
    total+=advance;
  }
  node.replaceChildren(chars);
  return total;
}

// Both EditorUtility.DisplayObjectContextMenu and GenericMenu.ShowAsContext
// use a Win32 menu on Windows. A nested menu is a separate top-layer element,
// anchored to the row in its parent (so the parent's scroll does not clip it).
export function openMenu(anchor,items,event){
  event?.preventDefault();
  if(!anchor?.isConnected)return;
  if(current){
    const toggle=current.anchor===anchor&&!event;
    current.close(false,false);
    if(toggle)return;
  }
  const origin=document.activeElement;
  const bounds=anchor.getBoundingClientRect();
  const keyboard=event?.type==='keydown'||event?.type==='contextmenu'&&!event.button;
  const atPointer=event&&!keyboard;
  function menu(target,commands,parent){
    const list=own('div','wi-context wi-dropdown');
    list.setAttribute('role','menu');
    list.dataset.style='system';
    list.setAttribute('aria-label',target.getAttribute('aria-label')||target.title||'Context menu');
    const owner=parent?.node||target.closest('.wi-color-window,.wi-inspector')||document.body;
    const rows=[];
    let child,timeout,active=-1,typed='',lastKey=0;
    for(const entry of commands){
      if(!entry){
        if(rows.length&&list.lastElementChild?.tagName!=='HR')list.append(own('hr','wi-rule'));
        continue;
      }
      const {label,shortcut,items,action,checked}=entry;
      const disabled=!!entry.disabled||!action&&!items?.length;
      const row=own('div','wi-context-item');
      row.setAttribute('role',checked==null?'menuitem':'menuitemcheckbox');
      row.setAttribute('aria-label',label);
      row.setAttribute('aria-disabled',String(disabled));
      if(checked!=null)row.setAttribute('aria-checked',String(checked));
      if(items?.length)row.setAttribute('aria-haspopup','menu');
      row.append(own('span','wi-context-title',label));
      if(shortcut)row.append(own('span','wi-context-key',shortcut));
      const index=rows.length;
      rows.push({row,disabled,entry});
      list.append(row);
      row.onpointermove=e=>{
        if(e.pointerType!=='touch'&&index!==active){
          mark(index);
          clearTimeout(timeout);
          timeout=setTimeout(()=>open(index,false),240);
        }
      };
      row.onclick=e=>{e.preventDefault();e.stopPropagation();activate(index,false);};
    }
    if(!rows.length)return;
    if(list.lastElementChild.tagName==='HR')list.lastElementChild.remove();
    const controls=layer(target,list,()=>{
      clearTimeout(timeout);
      if(parent){parent.closed();parent.node.focus({preventScroll:true});}
      else {
        current=null;
        if(origin?.isConnected&&origin.matches('input,select,textarea,button')&&document.activeElement===document.body)
          origin.focus({preventScroll:true});
      }
    },owner);
    const {close,listen}=controls;
    const style=getComputedStyle(list);
    metrics.font=style.fontSize+' '+style.fontFamily;
    const title=Math.max(...rows.map(({row})=>alignText(row.firstElementChild)));
    const key=Math.max(...rows.map(({row})=>alignText(row.children[1])));
    list.style.width=(title+key+98)+'px';
    const self={node:list,anchor:target,close,closed:()=>{child=null;},first:()=>move(1,-1)};
    rows.forEach(({row},i)=>row.id=list.id+'-'+i);
    const rect=target.getBoundingClientRect();
    if(parent){
      const p=parent.node.getBoundingClientRect();
      const left=p.right+list.offsetWidth<=innerWidth?p.right-3:p.left-list.offsetWidth+3;
      place(list,left,rect.top-3);
    }else {
      const left=atPointer?event.clientX:bounds.left;
      const top=atPointer?event.clientY:bounds.bottom;
      const x=left+list.offsetWidth>innerWidth?(atPointer?left:bounds.right)-list.offsetWidth:left;
      const above=(atPointer?top:bounds.top)-list.offsetHeight;
      place(list,x,top+list.offsetHeight>innerHeight&&above>=0?above:top);
    }
    function mark(i,reveal=false){
      rows[active]?.row.removeAttribute('data-active');
      active=i;
      const row=rows[i]?.row;
      if(!row){list.removeAttribute('aria-activedescendant');return;}
      row.dataset.active='true';
      list.setAttribute('aria-activedescendant',row.id);
      if(reveal){
        if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop-3;
        if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
          list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight+3;
      }
    }
    function open(i,keyboard){
      const record=rows[i];
      if(!record||!list.isConnected)return;
      if(child?.anchor!==record.row){
        child?.close(false,false);
        if(record.entry.items?.length&&!record.disabled)child=menu(record.row,record.entry.items,self);
        else list.focus({preventScroll:true});
      }
      if(keyboard)child?.first();
    }
    function activate(i,keyboard){
      const record=rows[i];
      if(!record||record.disabled)return;
      clearTimeout(timeout);
      mark(i,keyboard);
      if(record.entry.items?.length){open(i,keyboard);return;}
      current.close(false,false);
      try{Promise.resolve(record.entry.action()).catch(onError);}
      catch(error){onError(error);}
    }
    function move(direction,start,prefix=''){
      const n=rows.length;
      for(let i=1;i<=n;i++){
        const next=(start+direction*i+n)%n;
        const record=rows[next];
        if(!record.disabled&&record.entry.label.toLocaleLowerCase().startsWith(prefix)){
          child?.close(false,false);mark(next,true);return;
        }
      }
    }
    list.oncontextmenu=e=>{e.preventDefault();e.stopPropagation();};
    list.onpointerleave=()=>{if(!child){clearTimeout(timeout);mark(-1);}};
    list.onkeydown=e=>{
      e.stopPropagation();
      if(e.key==='Tab'){current.close();return;}
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      const key=e.key;
      e.preventDefault();
      clearTimeout(timeout);
      if(key==='ArrowLeft'&&parent){close(false,false);parent.node.focus({preventScroll:true});}
      else if(key==='ArrowRight'&&rows[active]?.entry.items?.length)open(active,true);
      else if(key==='ArrowDown')move(1,active);
      else if(key==='ArrowUp')move(-1,active<0?0:active);
      else if(key==='Home')move(1,-1);
      else if(key==='End')move(-1,0);
      else if(key==='Enter'||key===' ')activate(active,true);
      else if(key.length===1){
        const now=performance.now();
        typed=(now-lastKey<800?typed:'')+key.toLocaleLowerCase();
        lastKey=now;move(1,active,typed);
      }
    };
    listen(list,'scroll',()=>child?.close(false,false));
    listen(window,'blur',()=>close(false,false));
    return self;
  }
  current=menu(anchor,items);
  if(keyboard)current?.first();
  return current;
}

// Unity's Copy World Transform stores world position and orientation, but
// local scale. Invert each ancestor in reverse order when applying the paste.
function placement(scene,index,entity,input){
  const chain=[];
  let owner=index.get(entity.gameObject);
  const visited=new Set();
  while(owner&&owner.parent&&!visited.has(owner.id)){
    visited.add(owner.id);
    owner=index.get(owner.parent);
    const parent=owner?.components?.map(id=>index.get(id)).find(e=>e?.type?.endsWith('Transform'));
    if(parent)chain.push(parent);
  }
  const read=e=>({
    p:scene.get(e.id,'m_LocalPosition'),q:scene.get(e.id,'m_LocalRotation'),s:scene.get(e.id,'m_LocalScale')
  });
  const mul=([a,b,c,d],[x,y,z,w])=>[d*x+a*w+b*z-c*y,d*y+b*w+c*x-a*z,d*z+c*w+a*y-b*x,d*w-a*x-b*y-c*z];
  const inverse=([x,y,z,w])=>[-x,-y,-z,w];
  const rotate=(q,v)=>mul(mul(q,[...v,0]),inverse(q)).slice(0,3);
  let {p,q,s}=input||read(entity);
  for(const ancestor of input?chain.reverse():chain){
    const parent=read(ancestor);
    if(input){
      const inv=inverse(parent.q);
      p=rotate(inv,p.map((x,i)=>x-parent.p[i])).map((x,i)=>parent.s[i]?x/parent.s[i]:0);
      q=mul(inv,q);
    }else{
      p=rotate(parent.q,p.map((x,i)=>x*parent.s[i])).map((x,i)=>x+parent.p[i]);
      q=mul(parent.q,q);
    }
  }
  if(!input)return {p,q,s};
  const t=scene.entities.get(entity.id);
  t.m_LocalPosition=vec('UnityEngine.Vector3',p);
  t.m_LocalRotation=vec('UnityEngine.Quaternion',q);
  t.m_LocalScale=vec('UnityEngine.Vector3',s);
}

function resolveField(scene,entity,path){
  let owner=scene.entities.get(entity.id);
  let fields=entity.fields;
  let key,meta;
  const names=path.replace(/\.Array\.data\[(\d+)\]/g,'.$1').split('.');
  for(let i=0;i<names.length;i++){
    key=names[i];
    if(owner==null)return {};
    if(meta?.isArray){
      owner=Array.isArray(owner)?owner:owner.items;
      meta=fields?.[+key]??fields?.[0];
    }else meta=fields?.find(f=>f.name===key);
    if(owner==null||!Object.hasOwn(owner,key))return {};
    if(i===names.length-1)return {owner,key,meta,value:owner[key]};
    owner=owner[key];
    fields=scene.data.templates?.[owner?.$type]?.fields??meta?.children;
  }
  return {};
}

// Serialized references are copied by id. Value objects and arrays are cloned
// by value to keep edits to a pasted instance independent of the source.
function references(value,target,seen=new Set()){
  if(!value||typeof value!=='object'||seen.has(value))return false;
  if(value.$entity)return value.$entity.id===target;
  seen.add(value);
  return Object.values(value).some(child=>references(child,target,seen));
}

export function installContext({panel,scene,index,currentObject,getViews,show,pick,issue,focusComponent,selectAsset,revealAsset,reindexHierarchy}){
  onError=issue;
  const modern=document.documentElement.dataset.profile==='6';
  const disabled=c=>c.disabled||c.readOnly;
  const isAsset=e=>e.type!=='UnityEngine.GameObject'&&!e.gameObject;
  let component,atlas,nextId=-1;
  function allocate(){
    while(index.has(nextId))nextId--;
    return nextId--;
  }
  function refresh(){
    const scroll=panel.querySelector('.wi-scroll');
    const top=scroll?.scrollTop;
    show();
    const next=panel.querySelector('.wi-scroll');
    if(next)next.scrollTop=top??0;
  }
  function select(entity){
    if(entity.gameObject)pick(entity.gameObject);
    else if(isAsset(entity)){revealAsset?.(entity.id);selectAsset(entity.id);}
    else pick(entity.id);
  }
  function savedText(value,data={}){
    const text=String(value??'');
    clipboard={...data,text};
    // Keep typed data available inside the page even in an HTTP embed.
    if(text)navigator.clipboard?.writeText(text).catch(()=>{});
  }
  function search(anchor,label,match){
    const results=[];
    for(const e of index.values()){
      if(!match(e))continue;
      const owner=index.get(e.gameObject)??e;
      const name=owner.name+(owner!==e?' ('+e.type.split('.').at(-1)+')':'');
      results.push(item(name,()=>select(e)));
    }
    openMenu(anchor,[item(label+' ('+results.length+')'),null,...results]);
  }
  function custom(editor,commands){
    const list=[];
    for(const command of commands||[]){
      const path=command.label.split('/').filter(Boolean);
      const leaf=path.pop();
      let parent=list;
      for(const label of path){
        let group=parent.find(c=>c?.label===label&&c.items);
        if(!group){group={label,items:[]};parent.push(group);}
        parent=group.items;
      }
      let enabled=true;
      try{if(command.validate>=0)enabled=editor.invokeContext(command,true);}
      catch(error){issue(error);enabled=false;}
      parent.push(item(leaf,()=>{editor.invokeContext(command);refresh();},{disabled:!enabled}));
    }
    return list;
  }
  function textMenu(target){
    const editable=!target.disabled&&!target.readOnly;
    const from=target.selectionStart, to=target.selectionEnd;
    const selected=target.value.slice(from,to);
    function replace(value){
      target.focus({preventScroll:true});
      target.setRangeText(value,from,to,'end');
      target.dispatchEvent(new Event('input',{bubbles:true}));
      target.blur();
    }
    return [item('Cut',selected&&editable&&(()=>{savedText(selected);replace('');})),
      item('Copy',selected&&(()=>savedText(selected))),
      item('Paste',editable&&clipboard&&(()=>replace(clipboard.text)))];
  }
  function fieldMenu(row,editor,entity,cmd){
    const {kind,key:path}=cmd;
    const field=path?resolveField(scene,entity,path):{};
    const {meta,value}=field;
    const writable=!disabled(cmd)&&!meta?.readOnly;
    const numeric=kind==='number'||kind==='slider';
    const object=kind==='object'||kind==='texture';
    const rotation=path==='m_LocalRotation';
    const generic=['array','managed'].includes(kind);
    const type=numeric?'number':object?'object':kind==='vector'?'vector'+cmd.value.length:
      generic?meta?.type||kind:kind==='select'?'select:'+JSON.stringify(cmd.options):kind;
    const asset=object&&index.get(cmd.ids?.[cmd.value]??value?.$entity?.id);
    const hasPath=path&&field.owner;
    const list=custom(editor,meta?.contextMenu);
    if(path){
      list.push(item('Copy Property Path',()=>savedText(path)));
      if(!generic&&!object){
        list.push(item(modern?'Search Same Property Value':'Search for same Property',
          ()=>search(row,cmd.label||path,e=>{
            if(e.type!==entity.type)return false;
            const match=resolveField(scene,e,path);
            if(!hasPath||!match.owner)return e.id===entity.id;
            if(!value?.$type)return match.value===value;
            return Object.keys(value).every(k=>match.value?.[k]===value[k]);
          })));
      }
      list.push(null);
    }
    const copy=(quaternion=false)=>{
      const valueCopy=generic?value:object?asset?.id??0:cmd.value;
      const label=object?asset?.name:generic?meta?.type:Array.isArray(valueCopy)?
        (quaternion?'Quaternion':kind==='color'?'Color':'Vector'+valueCopy.length)+'('+
        (quaternion?['x','y','z','w'].map(k=>value?.[k]):valueCopy).join(', ')+')':valueCopy;
      savedText(label,{type:quaternion?'quaternion':type,value:scene.clone(valueCopy)});
    };
    const data=clipboard;
    let pasteValue=data?.value;
    let canPaste=writable&&!!data&&(data.type===type||rotation&&data.type==='quaternion');
    if(object&&canPaste){
      pasteValue=cmd.ids?.indexOf(data.value)??-1;
      if(pasteValue<0){
        const entity=index.get(data.value);
        const candidates=entity?.components||[];
        pasteValue=cmd.ids?.findIndex(id=>candidates.includes(id)||id&&id===entity?.gameObject)??-1;
      }
      canPaste=pasteValue>=0;
    }
    if(kind==='text'&&data?.text!=null&&writable){canPaste=true;pasteValue=data.text;}
    if(numeric&&canPaste){
      pasteValue=Math.max(cmd.min??-Infinity,Math.min(cmd.max??Infinity,pasteValue));
      if(cmd.type==='int')pasteValue=Math.trunc(pasteValue);
      canPaste=Number.isFinite(pasteValue);
    }
    if(rotation)list.push(item('Copy Euler Angles',()=>copy()),item('Copy Quaternion',()=>copy(true)));
    else list.push(item('Copy',()=>copy()));
    if(object)list.push(item('Copy Path',asset?.assetPath&&(()=>savedText(asset.assetPath))),
      item('Copy GUID',asset?.assetGuid&&(()=>savedText(asset.assetGuid))));
    list.push(item('Paste',canPaste&&(()=>{
      if(generic&&hasPath){
        field.owner[field.key]=scene.clone(pasteValue);
        editor.commitChanges();
      }else {
        // Re-enter the exact same GUI callback as a hand edit. This preserves
        // IMGUI change checks, UI Toolkit binding callbacks and range clamps.
        const latest=editor.commands[cmd.index];
        if(latest?.key===path&&latest.kind===kind)editor.edit(latest,scene.clone(pasteValue));
      }
      refresh();
    })));
    if(Array.isArray(field.owner)&&/\.Array\.data\[\d+\]$/.test(path)){
      const array=field.owner;
      const splice=duplicate=>{
        if(duplicate)array.splice(+field.key+1,0,scene.clone(value));
        else array.splice(+field.key,1);
        editor.commitChanges();refresh();
      };
      list.push(null,item('Duplicate Array Element',writable&&array.length<2048&&(()=>splice(true))),
        item('Delete Array Element',writable&&(()=>splice(false))));
    }
    return list;
  }
  function componentMenu(section,entity,editor){
    const {id,type,gameObject}=entity;
    const {reset}=section.inspectorActions;
    const target=scene.entities.get(id);
    const owner=index.get(gameObject);
    const attached=owner?.components;
    const pos=attached?.indexOf(id);
    const transform=type==='UnityEngine.Transform'||type==='UnityEngine.RectTransform';
    const material=type==='UnityEngine.Material';
    const script=entity.fields.some(f=>f.name==='m_Script');
    const extra=custom(editor,entity.contextMenu);
    function copy(){
      const fields=Object.fromEntries(entity.fields.map(f=>[f.name,target[f.name]]));
      component={source:entity,fields:scene.clone(fields),enabled:entity.enabled,material:scene.clone(target.$material)};
    }
    function paste(dest){
      const obj=scene.entities.get(dest.id);
      const fields=scene.clone(component.fields);
      for(const f of dest.fields)if(f.name!=='m_Script'&&Object.hasOwn(fields,f.name))obj[f.name]=fields[f.name];
      if(component.enabled!=null)scene.set(dest.id,'enabled',component.enabled);
      if(material)Object.assign(obj.$material,scene.clone(component.material));
      scene.editor(dest.id).commitChanges();
      refresh();
    }
    function pasteNew(){
      const dest={...structuredClone(component.source),id:allocate(),gameObject,name:owner.name};
      scene.add(dest);index.set(dest.id,dest);
      attached.push(dest.id);
      paste(dest);
    }
    const source=component?.source;
    const canPaste=source&&source.type===type&&source.shader===entity.shader;
    const duplicateForbidden=source&&(/^(UnityEngine\.(Transform|RectTransform|Rigidbody2?D?|MeshFilter|.*Renderer|Animator))$/.test(source.type)||source.disallowMultiple);
    const canAdd=attached&&source?.gameObject&&!source.type.endsWith('Transform')&&
      !(duplicateForbidden&&attached.some(id=>index.get(id)?.type===source.type));
    const addAsNew=canAdd&&pasteNew;
    const pasteValues=canPaste&&(()=>paste(entity));
    function move(delta){
      attached.splice(pos,1);
      attached.splice(pos+delta,0,id);
      refresh();
    }
    function remove(){
      attached.splice(pos,1);
      scene.remove(id);index.delete(id);refresh();
    }
    function find(){
      search(section,'Find References In Scene',e=>e.gameObject&&e.fields.some(f=>references(scene.entities.get(e.id)?.[f.name],id)));
    }
    const actions=[item('Find References In Scene',find),null,item('Properties...',()=>focusComponent(id))];
    if(material){
      const shader=[...index.values()].find(e=>e.type==='UnityEngine.Shader'&&e.name===entity.shader);
      return [item('Select Shader',shader&&(()=>select(shader))),item('Edit Shader...'),null,
        item('Select Material',()=>select(entity)),item('Flatten Material Variant'),null,
        ...(modern?[item('Remove Unused Properties...'),null]:[]),
        item('Copy Material Properties',copy),item('Paste Material Properties',pasteValues),null,
        item('Copy Atlas',()=>{atlas=scene.clone(target.$material.uv);}),
        item('Paste Atlas',atlas&&(()=>{Object.assign(target.$material.uv,scene.clone(atlas));editor.commitChanges();refresh();})),
        null,item('Reset',reset),null,...extra];
    }
    if(!owner){
      return [item('Reset',reset),null,item('Copy',copy),item('Paste',pasteValues),null,
        item('Find References In Scene',find),null,...extra];
    }
    const list=[item('Reset',reset),null];
    if(transform||/Collider(2D)?$/.test(type)||script){
      const siblings=attached.filter(i=>index.get(i)?.type===type);
      list.push(item('Move to Front',siblings[0]!==id&&(()=>move(attached.indexOf(siblings[0])-pos))),
        item('Move to Back',siblings.at(-1)!==id&&(()=>move(attached.indexOf(siblings.at(-1))-pos))));
    }
    if(transform){
      const groups=['Position','Rotation','Scale'].map(label=>{
        const cmd=editor.commands.find(c=>c.key==='m_Local'+label);
        const list=cmd?fieldMenu(section,editor,entity,cmd):[];
        const paste=list.find(c=>c?.label==='Paste');
        const copy=list.find(c=>c?.label?.startsWith('Copy')&&!c.label.includes('Path'));
        const reset=cmd&&(()=>{editor.edit(cmd,Array(3).fill(label==='Scale'?1:0));refresh();});
        return {label,copy:copy?.action,paste:paste?.action,reset};
      });
      const group=name=>groups.map(g=>item(g.label,g[name]));
      list.push(null,...actions,null,
        {label:'Copy',items:[...group('copy'),null,item('World Transform',()=>{
          clipboard={type:'placement',value:placement(scene,index,entity)};
        }),null,item('Component',copy)]},
        {label:'Paste',items:[...group('paste'),null,item('World Transform',clipboard?.type==='placement'&&(()=>{
          placement(scene,index,entity,clipboard.value);
          editor.commitChanges();refresh();
        })),null,item('Component As New',addAsNew),item('Component Values',pasteValues)]},
        {label:'Reset Property',items:group('reset')});
    }else {
      list.push(item('Remove Component',remove),item('Move Up',pos>1&&(()=>move(-1))),
        item('Move Down',pos<attached.length-1&&(()=>move(1))),
        item('Copy Component',copy),item('Paste Component As New',addAsNew),
        item('Paste Component Values',pasteValues),null,...actions);
    }
    if(script)list.push(null,item('Edit Script'),item('Select Script',target.m_Script?.$entity&&(()=>select(target.m_Script.$entity))));
    return [...list,null,...extra];
  }
  function inspectorMenu(root){
    const lock=root.querySelector('.wi-lock');
    const {all,jump}=root.inspectorActions;
    const sections=[...root.querySelectorAll('.wi-component')];
    return [item('Lock',()=>lock.click(),{checked:lock.getAttribute('aria-pressed')==='true'}),null,
      item('Expand All',()=>all(true)),item('Collapse All',()=>all(false)),null,
      ...sections.map((section,i)=>item(section.querySelector('.wi-component-name').textContent,()=>jump(i)))];
  }
  function objectMenu(entity){
    return [item('Reset',()=>{
      const {components,children}=entity;
      scene.restore(scene.entities.get(entity.id));
      Object.assign(entity,{components,children});
      refresh();
    }),null,item('Select Prefab')];
  }
  function hierarchyMenu(e,anchor){
    if(isAsset(e))return [item('Properties...',()=>select(e))];
    const isRoot=e.id===scene.data.root;
    const game=id=>{const o=index.get(id);if(o?.type==='UnityEngine.GameObject'&&!o.external)return o;};
    const transform=o=>o.components.map(id=>index.get(id)).find(c=>c?.type.endsWith('Transform'));
    const descendants=source=>{
      const nodes=new Set([source]);
      for(const node of nodes)for(const id of node.children??[]){
        const child=game(id);if(child)nodes.add(child);
      }
      return nodes;
    };
    function detach(node){
      const parent=game(node.parent);
      if(parent)parent.children=parent.children.filter(id=>id!==node.id);
    }
    function attach(node,parent){
      node.parent=parent?.id??0;
      if(parent)(parent.children??=[]).push(node.id);
      reindexHierarchy(node.id);
    }
    function rename(node){
      pick(node.id);
      const input=panel.querySelector('.wi-name');
      if(input){input.focus();input.select();return;}
      const text=document.querySelector('#tree [data-object="'+node.id+'"] .object-name');
      if(!text)return;
      const field=own('input','wi-text');
      field.value=node.name;field.style.width='100%';
      field.onkeydown=ev=>{
        ev.stopPropagation();
        if(ev.key==='Escape')field.value=node.name;
        if(ev.key==='Enter'||ev.key==='Escape')field.blur();
      };
      field.onblur=()=>{if(field.isConnected){scene.set(node.id,'name',field.value.trim()||node.name);refresh();}};
      text.replaceWith(field);field.focus();field.select();
    }
    function remove(){
      const parent=game(e.parent);
      detach(e);
      for(const node of descendants(e))for(const id of [...node.components,node.id]){
        scene.remove(id);index.delete(id);
      }
      reindexHierarchy(parent?.id??scene.data.root);
    }
    function unique(parent,name){
      const taken=new Set(scene.data.objects.filter(o=>o.type==='UnityEngine.GameObject'&&o.parent===(parent?.id??0)).map(o=>o.name));
      const base=name.replace(/ \(\d+\)$/,'');
      for(let n=1;taken.has(name);n++)name=base+' ('+n+')';
      return name;
    }
    function duplicate(source,parent,empty=false,world=false){
      const old=empty?[source,transform(source)]:[...descendants(source)].flatMap(o=>[o,...o.components.map(id=>index.get(id))]);
      const ids=new Map(old.map(o=>[o.id,allocate()]));
      const name=unique(parent,empty?'GameObject':source.name);
      const map=id=>ids.get(id)??id;
      // First allocate the whole branch, then reconnect all serialized
      // references, including cycles, without duplicating external assets.
      function remapMeta(fields){
        for(const field of fields||[]){
          if(field.kind==='ObjectReference'&&ids.has(+field.value))field.value=String(map(+field.value));
          if(field.children?.length)remapMeta(field.children);
        }
      }
      for(const original of old){
        const copy=structuredClone(original);
        copy.id=map(original.id);
        if(original===source||original.gameObject===source.id)copy.name=name;
        copy.gameObject=map(copy.gameObject);
        copy.parent=map(copy.parent);
        copy.components=copy.components.filter(id=>ids.has(id)).map(map);
        copy.children=copy.children.filter(id=>ids.has(id)).map(map);
        remapMeta(copy.fields);
        if(empty){
          copy.active=true;copy.layer=0;copy.tag='Untagged';copy.static=false;
          for(const field of copy.fields){
            if(field.name==='m_LocalRotation')field.value='0,0,0,1';
            else if(field.name==='m_LocalScale')field.value='1,1,1';
            else if(field.kind==='Vector3')field.value='0,0,0';
            else if(field.kind==='Boolean')field.value='false';
          }
        }
        scene.add(copy);index.set(copy.id,copy);
      }
      const seen=new Set();
      function remap(value){
        if(!value||typeof value!=='object')return value;
        if(value.$entity)return scene.entities.get(map(value.$entity.id))??null;
        if(seen.has(value))return value;
        seen.add(value);
        for(const k of Object.keys(value))value[k]=remap(value[k]);
        return value;
      }
      if(!empty)for(const original of old){
        const target=scene.entities.get(map(original.id));
        const values=scene.entities.get(original.id);
        const copied=new Map();
        for(const f of original.fields)target[f.name]=remap(scene.clone(values[f.name],copied));
      }
      const root=game(map(source.id));
      root.parent=parent?.id??0;
      if(world)placement(scene,index,transform(root),placement(scene,index,transform(source)));
      attach(root,parent);
      if(empty)rename(root);
    }
    const source=clipboard?.type==='object'&&game(clipboard.value);
    const cut=source&&clipboard.cut;
    function canPaste(parent){
      return source&&(!cut||source.id!==scene.data.root&&!descendants(source).has(parent));
    }
    function paste(parent,world){
      if(!canPaste(parent))return;
      if(!cut){duplicate(source,parent,false,world);return;}
      const target=transform(source);
      const previous=world&&placement(scene,index,target);
      detach(source);
      source.parent=parent?.id??0;
      if(previous)placement(scene,index,target,previous);
      clipboard=null;
      attach(source,parent);
    }
    const parent=game(e.parent);
    const children=e.children.map(game).filter(Boolean);
    return [
      item('Cut',!isRoot&&(()=>{copyObjectReference(e.id);clipboard.cut=true;}),{shortcut:'Ctrl+X'}),
      item('Copy',()=>copyObjectReference(e.id),{shortcut:'Ctrl+C'}),
      item('Paste',canPaste(parent)&&(()=>paste(parent,true)),{shortcut:'Ctrl+V'}),
      {label:'Paste Special',disabled:!canPaste(e),items:[
        item('Paste as Child (Keep Local Transform)',()=>paste(e,false)),
        item('Paste as Child (Keep World Transform)',()=>paste(e,true))
      ]},
      item('Rename',()=>rename(e),{shortcut:'F2'}),
      item('Duplicate',()=>duplicate(e,parent),{shortcut:'Ctrl+D'}),
      item('Delete',!isRoot&&remove,{shortcut:'Del'}),null,
      item('Select Children',children.length&&(()=>openMenu(anchor,children.map(c=>item(c.name,()=>pick(c.id)))))),null,
      item('Find References in Scene',()=>search(anchor,'Find References in Scene',o=>o.gameObject&&
        o.fields.some(f=>references(scene.entities.get(o.id)?.[f.name],e.id)))),null,
      item('Create Empty',transform(e)&&(()=>duplicate(e,e,true)),{shortcut:'Ctrl+Shift+N'}),
      null,item('Properties...',()=>pick(e.id))
    ];
  }
  function options(target){
    if(target.closest('.wi-context,.wi-color-window,.wi-dropdown'))return;
    const tree=target.closest('.tree-node');
    if(tree){
      const obj=index.get(+tree.querySelector('[data-object]').dataset.object);
      return obj?[tree,hierarchyMenu(obj,tree)]:undefined;
    }
    if(!panel.contains(target))return;
    const root=target.closest('.wi-inspector');
    if(!root)return;
    if(target.closest('.wi-tabbar'))return [root.querySelector('.wi-tabbar .wi-more'),inspectorMenu(root)];
    const text=target.closest('input.wi-text,textarea.wi-text');
    if(text&&!text.disabled&&document.activeElement===text)return [text,textMenu(text)];
    const object=target.closest('.wi-object');
    if(object)return [object,objectMenu(currentObject())];
    const section=target.closest('.wi-component');
    if(!section)return;
    const entity=index.get(+section.dataset.component);
    const view=getViews().find(v=>v.id===entity.id);
    if(!view?.editor)return;
    const editor=view.editor;
    const heading=target.closest('.wi-heading');
    if(heading)return [target.closest('.wi-shader-options')||heading.querySelector('.wi-more'),componentMenu(section,entity,editor)];
    const row=target.closest('.im-row');
    if(!row)return;
    const cmd=editor.commands[+row.dataset.index];
    if(cmd&&['array','number','slider','text','object','texture','check','color','select','popup','vector'].includes(cmd.kind)){
      return [row,fieldMenu(row,editor,entity,cmd)];
    }
  }
  function context(e){
    const menu=options(e.target);
    if(!menu)return;
    e.stopPropagation();
    openMenu(...menu,e);
  }
  function shortcuts(e){
    if(e.isComposing||current||e.target.closest('.wi-color-window,.wi-dropdown'))return;
    if(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey){context(e);return;}
    const tree=e.target.closest('.tree-node');
    if(tree){
      const keys={x:'Cut',c:'Copy',v:'Paste',d:'Duplicate'};
      const label=e.key==='F2'?'Rename':e.key==='Delete'?'Delete':(e.ctrlKey||e.metaKey)&&
        (e.shiftKey&&e.key.toLowerCase()==='n'?'Create Empty':keys[e.key.toLowerCase()]);
      if(label){
        const cmd=options(e.target)?.[1].find(item=>item?.label===label);
        if(cmd){e.preventDefault();if(cmd.action)cmd.action();}
      }
      return;
    }
    if(!(e.ctrlKey||e.metaKey)||e.shiftKey||e.altKey||e.target.matches('input.wi-text,textarea'))return;
    const key=e.key.toLowerCase();
    if(!['c','v'].includes(key))return;
    const list=options(e.target)?.[1];
    const names=key==='c'?['Copy','Copy Euler Angles','Copy Component','Copy Material Properties']:
      ['Paste','Paste Component Values','Paste Material Properties'];
    const cmd=list?.find(c=>names.includes(c?.label));
    if(cmd?.action){e.preventDefault();cmd.action();}
  }
  for(const host of [panel,document.getElementById('tree')]){
    host?.addEventListener('contextmenu',context);
    host?.addEventListener('keydown',shortcuts);
  }
  panel.addEventListener('click',e=>{
    const button=e.target.closest('.wi-more,.wi-shader-options');
    if(!button)return;
    const menu=options(button);
    if(menu)openMenu(...menu);
  });
  document.getElementById('reset')?.addEventListener('click',()=>{component=clipboard=atlas=null;});
}

