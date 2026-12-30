// Shared top layer for the portable inspector. The controls remain native form
// elements for accessibility, reset and automation. The popup owns presentation.
const layers=[];
let nextId=0;
export const limit=(value,lo=0,hi=1)=>Math.min(hi,Math.max(lo,value));
export function place(node,x,y){
  node.style.left=Math.round(limit(x,0,Math.max(0,innerWidth-node.offsetWidth)))+'px';
  node.style.top=Math.round(limit(y,0,Math.max(0,innerHeight-node.offsetHeight)))+'px';
}
export function layer(anchor,node,onClose,owner=anchor.closest('.wi-color-window,.wi-inspector')){
  if(!owner||!anchor.isConnected)return;
  while(layers.length&&!layers.at(-1).node.contains(anchor))layers.at(-1).close(false,false);
  const controller=new AbortController();
  const listen=(target,type,handler,capture=false)=>target.addEventListener(type,handler,{signal:controller.signal,capture});
  const current={node,anchor,close};
  layers.push(current);
  function close(cancel=false,restoreFocus=true){
    if(controller.signal.aborted)return;
    while(layers.at(-1)!==current)layers.at(-1).close(false,false);
    controller.abort();
    observer.disconnect();
    layers.pop();
    node.remove();
    anchor.removeAttribute('aria-controls');
    anchor.setAttribute('aria-expanded','false');
    onClose?.(cancel);
    if(restoreFocus&&anchor.isConnected)anchor.focus({preventScroll:true});
  }
  node.id='wi-popup-'+(++nextId);
  node.tabIndex=-1;
  node.popover='manual';
  owner.append(node);
  node.showPopover?.();
  anchor.setAttribute('aria-controls',node.id);
  anchor.setAttribute('aria-expanded','true');
  const observer=new MutationObserver(()=>{
    if(!node.isConnected||!anchor.isConnected||anchor.disabled||!anchor.getClientRects().length)close(false,false);
  });
  const panel=document.getElementById('panel');
  observer.observe(panel?.contains(anchor)?panel:document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled']});
  listen(document,'pointerdown',e=>{
    if(!anchor.contains(e.target)&&!node.contains(e.target)){
      close(false,false);
    }
  },true);
  listen(document,'keydown',e=>{
    if(layers.at(-1)!==current)return;
    if(e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();close(true);
    }
  },true);
  listen(window,'resize',()=>place(node,node.offsetLeft,node.offsetTop));
  node.focus({preventScroll:true});
  return {close,listen};
}

function dropdown(anchor,keyboard){
  if(!anchor.options.length||anchor.disabled)return;
  const list=document.createElement('div');
  list.className='wi-dropdown';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label',anchor.getAttribute('aria-label')||'Options');
  const system=anchor.closest('[data-menu-style="system"],.wi-color-window')!=null&&
    !anchor.closest('.im-object')&&!anchor.matches('.im-tex-select');
  list.dataset.style=system?'system':'toolkit';
  const rect=anchor.getBoundingClientRect();
  let active=-1,search='',lastKey=0;
  const entries=Array.from(anchor.options,(o,i)=>{
    const row=document.createElement('div');
    row.setAttribute('role','option');
    row.setAttribute('aria-selected',String(o.selected));
    row.setAttribute('aria-disabled',String(o.disabled));
    row.id='wi-option-'+(nextId+1)+'-'+i;
    row.textContent=o.text;
    row.onpointermove=()=>{if(!o.disabled&&active!==i)mark(i,false);};
    row.onclick=()=>commit(i);
    list.append(row);
    return row;
  });
  if(!system)list.style.minWidth=Math.max(116,rect.width)+'px';
  const handle=layer(anchor,list);
  if(!handle)return;
  const {close,listen}=handle;
  const selected=anchor.selectedIndex;
  const height=list.offsetHeight;
  const above=rect.bottom+height>innerHeight && rect.top>innerHeight-rect.bottom;
  const maxSpace=(above?rect.top:innerHeight-rect.bottom);
  if(maxSpace>=96&&height>maxSpace)list.style.maxHeight=Math.floor(maxSpace)+'px';
  place(list,rect.left,above?rect.top-list.offsetHeight:rect.bottom);
  function mark(i,reveal=true){
    entries[active]?.removeAttribute('data-active');
    active=i;
    if(i<0){list.removeAttribute('aria-activedescendant');return;}
    const row=entries[i];
    row.dataset.active='true';
    list.setAttribute('aria-activedescendant',row.id);
    if(reveal)scrollToRow(row);
  }
  function scrollToRow(row){
    if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop-4;
    else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)
      list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight+4;
  }
  function commit(i){
    const choice=anchor.options[i];
    if(!choice||choice.disabled)return;
    close();
    if(i===anchor.selectedIndex)return;
    anchor.selectedIndex=i;
    anchor.dispatchEvent(new Event('input',{bubbles:true}));
    anchor.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(selected>=0){
    if(keyboard)mark(selected);
    else scrollToRow(entries[selected]);
  }
  list.onpointerleave=()=>mark(-1);
  list.onkeydown=e=>{
    if(e.key==='Tab'){close();return;}
    const key=e.key, total=entries.length;
    let i=active<0?selected:active;
    if(key===' '||key==='Enter'){e.preventDefault();commit(i);return;}
    if(e.ctrlKey||e.metaKey)return;
    const dir=key==='ArrowUp'||key==='End'||key==='PageUp'?-1:1;
    const step=Math.max(1,Math.floor(list.clientHeight/22)-1);
    let prefix='';
    if(key==='Home')i=-1;
    else if(key==='End')i=0;
    else if(key==='PageDown'||key==='PageUp')i=limit(i+dir*(step-1),0,total-1)-dir;
    else if(key.length===1){
      const now=performance.now();
      search=(now-lastKey<800?search:'')+key.toLocaleLowerCase();
      lastKey=now;
      prefix=search;
    }else if(key!=='ArrowDown'&&key!=='ArrowUp')return;
    e.preventDefault();e.stopPropagation();
    for(let n=0;n<total;n++){
      i=(i+dir+total)%total;
      if(!anchor.options[i].disabled&&entries[i].textContent.toLocaleLowerCase().startsWith(prefix)){mark(i);break;}
    }
  };
  listen(document,'scroll',e=>{
    if(!list.contains(e.target)&&e.target.contains?.(anchor))close(false,false);
  },true);
  listen(window,'blur',()=>close(false,false));
  listen(anchor,'change',()=>close(false,false));
}

// Restrict custom dropdowns to the inspector, leaving the site navigation alone.
export function installPopups(panel,chooseObject){
  const pick=target=>target.closest?.('select.wi-select,select.im-tex-select,select.wi-color-mode');
  function toggle(control,keyboard=false){
    if(chooseObject&&(control.closest('.im-object')||control.matches('.im-tex-select')))return chooseObject(control);
    const open=layers.find(item=>item.anchor===control);
    if(open)open.close();else dropdown(control,keyboard);
  }
  panel.addEventListener('mousedown',e=>{
    if(e.button===0&&pick(e.target))e.preventDefault();
  },true);
  panel.addEventListener('click',e=>{
    const control=pick(e.target);
    if(!control||control.disabled)return;
    e.preventDefault();e.stopPropagation();
    toggle(control);
  },true);
  panel.addEventListener('keydown',e=>{
    const control=pick(e.target);
    if(!control||control.disabled)return;
    if(['Enter',' ','F4','ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();e.stopPropagation();toggle(control,true);
    }
  },true);
}
