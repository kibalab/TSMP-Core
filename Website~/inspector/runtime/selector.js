import {button,el} from './object.js';
import {layer,place} from './popups.js';
import {short,sceneItem,matches,sort} from './project-data.js';

// Commands contain instance IDs, not asset names. This matters for duplicate
// names, subassets, list elements and component references on dragged objects.
export function installSelector({panel,scene,index,getViews,refresh,model,create,icon,search,zoom,dragged,reveal,issue}){
  function field(target){
    const row=target.closest?.('.im-object,.im-texture');
    const pick=row?.querySelector('select');
    if(!pick||pick.disabled)return;
    const id=Number(row.closest('[data-editor]')?.dataset.editor);
    const editor=getViews().find(v=>v.id===id)?.editor;
    const cmd=editor?.commands[Number(row.dataset.index)];
    if(!cmd?.ids)return;
    function assign(objectId){
      const i=cmd.ids.indexOf(objectId);
      if(i>=0&&pick.isConnected){
        pick.value=String(i);
        pick.dispatchEvent(new Event('change',{bubbles:true}));
      }
    }
    return {editor,cmd,pick,assign};
  }
  function resolve(ids,id){
    if(id==null||!index.has(id))return;
    if(ids.includes(id))return id;
    const entity=index.get(id);
    const owner=entity.gameObject?index.get(entity.gameObject):entity;
    if(!owner)return;
    if(ids.includes(owner.id))return owner.id;
    return owner.components?.find(candidate=>ids.includes(candidate));
  }
  panel.addEventListener('dragover',e=>{
    const f=field(e.target);if(!f)return;
    const ok=resolve(f.cmd.ids,dragged())!=null;
    e.preventDefault();e.dataTransfer.dropEffect=ok?'copy':'none';
    f.pick.parentElement.classList.toggle('pj-over',ok);
  });
  panel.addEventListener('dragleave',e=>field(e.target)?.pick.parentElement.classList.remove('pj-over'));
  panel.addEventListener('drop',e=>{
    const f=field(e.target);if(!f)return;
    e.preventDefault();f.pick.parentElement.classList.remove('pj-over');
    const id=resolve(f.cmd.ids,dragged());if(id!=null)f.assign(id);
  });
  panel.addEventListener('keydown',e=>{
    if(!['Delete','Backspace'].includes(e.key))return;
    const f=field(e.target);
    if(f){e.preventDefault();f.assign(0);}
  });
  panel.addEventListener('dblclick',e=>{
    const f=field(e.target);
    if(f&&f.cmd.ids[f.cmd.value])reveal(f.cmd.ids[f.cmd.value]);
  });
  return function chooseObject(control){
    const obj=field(control);
    if(!obj)return;
    const {cmd,assign,editor}=obj;
    const original=cmd.ids[cmd.value]||0;
    const ids=cmd.ids.filter(id=>id&&index.has(id));
    const type=cmd.objectType,name=short(type);
    const title='Select '+name;
    const dialog=el('div','pj-selector'),header=el('div','pj-title'),close=button('pj-x','Close','×');
    control.setAttribute('aria-haspopup','dialog');
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-label',title);
    header.append(el('span','',title),close);
    const find=search('Search '+name);
    const group=el('div','pj-tabs'),list=el('div','pj-list'),footer=el('div','pj-foot');
    list.setAttribute('role','listbox');list.setAttribute('aria-label',title);
    const summary=el('div','pj-stat'),size=zoom('Icon size',type==='UnityEngine.Texture'||type==='UnityEngine.Texture2D'?64:16);
    footer.append(summary,size);
    const isScene=id=>sceneItem(index.get(id));
    const canScene=ids.some(isScene)||scene.vm.isa(type,'UnityEngine.Component')||type==='UnityEngine.GameObject';
    let tab=canScene&&(isScene(original)||!ids.some(id=>!isScene(id)))?'Scene':'Assets';
    const templates=model.templates.filter(t=>scene.vm.isa(t.type,type));
    let active=original,rows=[];
    function commit(id){
      popup.close();assign(id);
    }
    function mark(id){
      active=id;
      for(const n of list.children)n.setAttribute('aria-selected',String(Number(n.dataset.id)===id));
      const item=model.get(id);
      summary.textContent=item?item.name+' ('+short(item.type)+')'+(item.path?'\n'+item.path:''):'None';
    }
    function draw(){
      group.replaceChildren();list.replaceChildren();
      for(const label of canScene?['Assets','Scene']:['Assets']){
        const btn=button('pj-tab-btn',label,label);
        btn.setAttribute('aria-pressed',String(label===tab));
        btn.onclick=()=>{tab=label;find.value='';draw();find.focus();};
        group.append(btn);
      }
      const entries=ids.filter(id=>isScene(id)===(tab==='Scene')).map(model.get).filter(item=>matches(item,find.value)).sort(sort);
      if(!find.value)entries.unshift({id:0,name:'None'});
      for(const item of entries){
        const row=button('pj-entry',item.name);
        row.setAttribute('role','option');row.dataset.id=item.id;
        row.title=item.path||item.name;row.tabIndex=-1;
        row.append(item.id?icon(item):el('span','wi-symbol'),el('span','pj-name',item.name));
        row.onclick=()=>commit(item.id);row.onfocus=()=>mark(item.id);
        list.append(row);
      }
      rows=entries.map(i=>i.id);
      if(!entries.length)list.append(el('div','pj-empty','No results'));
      mark(rows.includes(active)?active:rows[0]);
    }
    const actions=el('div','pj-creates');
    for(const template of templates){
      const label='Create '+template.label.split('/').at(-1);
      const b=button('pj-create',label,label);
      b.onclick=()=>{
        popup.close();
        try{
          const id=create(template);
          const current=editor.run()[cmd.index];
          const i=current?.ids?.indexOf(id);
          if(i==null||i<0||current.key!==cmd.key)throw Error('Cannot assign '+template.type);
          editor.edit(current,i);refresh();
        }catch(error){issue(error);}
      };
      actions.append(b);
    }
    actions.hidden=!templates.length;
    dialog.append(header,find,group,list,actions,footer);
    const popup=layer(control,dialog);
    if(!popup)return;
    draw();
    size.oninput=()=>{
      list.classList.toggle('pj-lines',+size.value<24);
      list.style.setProperty('--asset-size',size.value+'px');
    };
    size.oninput();
    find.oninput=draw;close.onclick=()=>popup.close();
    const rect=control.getBoundingClientRect();
    place(dialog,rect.left+(rect.width-dialog.offsetWidth)/2,Math.min(rect.bottom,innerHeight-dialog.offsetHeight-15));
    header.onpointerdown=e=>{
      if(e.target===close||e.button!==0)return;
      header.setPointerCapture(e.pointerId);
      const x=dialog.offsetLeft-e.clientX,y=dialog.offsetTop-e.clientY;
      header.onpointermove=p=>place(dialog,x+p.clientX,y+p.clientY);
      header.onlostpointercapture=()=>header.onpointermove=null;
    };
    dialog.onkeydown=e=>{
      if(e.key==='Enter'&&active!=null&&(e.target===find||e.target.closest('.pj-entry'))){
        e.preventDefault();commit(active);
      }else if(rows.length&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)&&e.target!==size){
        if(e.target===find&&['ArrowLeft','ArrowRight'].includes(e.key))return;
        e.preventDefault();
        const count=[...list.children].filter(n=>n.offsetTop===list.firstChild.offsetTop).length;
        const n=Math.max(0,Math.min(rows.length-1,rows.indexOf(active)+({ArrowUp:-count,ArrowDown:count,ArrowLeft:-1,ArrowRight:1})[e.key]));
        mark(rows[n]);list.children[n].scrollIntoView({block:'nearest'});
      }
    };
    find.focus({preventScroll:true});
  };
}
