import {el,button,symbol} from './object.js';
import {openMenu,copyObjectReference} from './context.js';
import {materialIcon} from './material-icon.js';
import {projectData,parent,basename,sceneItem,matches,short} from './project-data.js';
import {installSelector} from './selector.js';
import {shell} from './shell.js';

const idOf=f=>f?.folder?f.path:f?.id;
const unity='UnityEngine.';
function search(label){
  const input=el('input','pj-search');
  input.type='search';input.autocomplete='off';input.setAttribute('aria-label',label);
  return input;
}
function zoom(label,value){
  const size=el('input','pj-zoom');
  size.type='range';size.min=16;size.max=96;size.value=value;
  size.setAttribute('aria-label',label);return size;
}
function menuPath(rows,path,action){
  const parts=path.split('/');
  for(const label of parts.slice(0,-1)){
    let group=rows.find(x=>x?.label===label);
    if(!group){group={label,items:[]};rows.push(group);}
    rows=group.items;
  }
  rows.push({label:parts.at(-1),action});
}
function loadImage(file,done,error){
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type))return error(Error(shell.format));
  const url=URL.createObjectURL(file);
  const img=new Image();
  img.onload=()=>{
    URL.revokeObjectURL(url);
    const c=document.createElement('canvas'),s=Math.min(1,128/Math.max(img.width,img.height));
    c.width=Math.max(1,Math.round(img.width*s));c.height=Math.max(1,Math.round(img.height*s));
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);
    done(file.name,img.width,img.height,c.toDataURL());
  };
  img.onerror=()=>{URL.revokeObjectURL(url);error(Error(shell.image));};
  img.src=url;
}
export function createProject(hooks){
  const {scene,index,refresh,selectAsset,issue,container,toggle}=hooks;
  const model=projectData(scene,index);
  const head=el('div','pj-head'),tab=el('span','pj-tab'),bar=el('div','pj-bar');
  const add=button('pj-plus','Create','+'),find=search('Search Project'),filter=button('pj-type','Search by Type');
  const options=button('pj-options','Project menu','⋮');
  const tags=button('pj-type pj-tag','Search by Label'),favorite=button('pj-type','Save Search');
  const visibility=button('pj-type pj-visibility','Show Built-in Resources');
  tags.append(symbol('box','FilterByLabel'));favorite.append(symbol('box','Favorite'));
  visibility.append(symbol('box','VisibilityOn'));
  const favoritesList=new Set();
  let builtins=true;
  tab.append(symbol('box','Project'),'Project');
  head.append(tab,options);
  const file=el('input','');file.type='file';file.multiple=true;file.hidden=true;file.accept='image/png,image/jpeg,image/webp';
  filter.append(symbol('box','FilterByType'));
  bar.append(add,find,filter,tags,favorite,visibility,file);
  const body=el('div','pj-body'),tree=el('div','pj-tree'),right=el('div','pj-right');
  const path=el('div','pj-path'),list=el('div','pj-list');
  const foot=el('div','pj-foot'),status=el('span','pj-stat'),scale=zoom('Project icon size',56);
  foot.append(status,scale);
  list.setAttribute('role','listbox');list.setAttribute('aria-label','Project assets');list.tabIndex=0;
  right.append(path,list);body.append(tree,right);container.append(head,bar,body,foot);
  let folder='Assets',selected=null,drag,showFavorites=true;
  const open=new Set(['Assets']);
  const folders=new Map();
  const root=document.documentElement;
  function visible(value){
    root.classList.toggle('with-project',value);
    container.hidden=!value;toggle.setAttribute('aria-pressed',String(value));
  }
  visible(!root.classList.contains('inspector-only')&&new URLSearchParams(location.search).get('project')!=='0');
  toggle.onclick=()=>visible(container.hidden);
  function icon(item){
    const e=index.get(item.id);
    const node=symbol(item.folder?'box':'script',item.folder?(open.has(item.path)?'FolderOpened Icon':'Folder Icon'):item.icon);
    const url=scene.data.textureIcons?.[item.id];
    if(/^data:image\/png;base64,[\w+/]+=*$/.test(url||'')){
      node.style.backgroundImage='url("'+url+'")';
      node.replaceChildren();
    }else if(e?.type===unity+'Material'){
      const values=Object.fromEntries(e.fields.map(p=>[p.name,scene.get(e.id,p.name)]));
      materialIcon(node,{values,state:scene.entities.get(e.id)?.$material,shader:e.shader,fields:e.fields});
    }
    return node;
  }
  const itemNode=id=>[...list.children].find(n=>n._entry!=null&&idOf(n._entry)===id);
  function highlight(){
    for(const n of list.children)if(n._entry)n.setAttribute('aria-selected',String(idOf(n._entry)===selected));
    const asset=model.get(selected);
    status.replaceChildren();
    if(asset)status.append(icon(asset),document.createTextNode(asset.path||asset.name));
    else status.textContent=folder;
    status.title=status.textContent;
  }
  function draggable(node,id){
    node.draggable=true;
    node.ondragstart=e=>{
      drag=id;
      e.dataTransfer.effectAllowed='copyMove';
      e.dataTransfer.setData('application/x-unity-object',JSON.stringify(id));
      e.dataTransfer.setData('text/plain',model.get(id)?.path||index.get(id)?.name||'');
    };
    node.ondragend=()=>{drag=null;document.querySelectorAll('.pj-over').forEach(n=>n.classList.remove('pj-over'));};
  }
  function setFolder(next){
    if(!model.dirs.has(next))next='Assets';
    folder=next;selected=null;find.value='';
    for(let dir=next;dir;dir=parent(dir))open.add(dir);
    list.scrollTop=0;render();
  }
  function reveal(id){
    const item=model.get(id);
    if(!item?.path)return;
    if(!root.classList.contains('inspector-only'))visible(true);
    setFolder(parent(item.path));
    selected=id;highlight();
    const n=itemNode(id);
    n?.scrollIntoView({block:'nearest'});n?.animate([{outline:'2px solid #ffc258'},{outline:'2px solid transparent'}],900);
  }
  function update(item,edit=false){
    refresh();
    reveal(idOf(item));
    if(edit)rename(item);
  }
  function rename(item){
    if(!model.writable(item))return;
    const node=itemNode(idOf(item));
    if(!node){reveal(idOf(item));return rename(item);}
    const input=el('input','pj-rename');input.type='text';input.value=item.name;
    input.setAttribute('aria-label','Rename '+item.name);
    node.lastElementChild.replaceWith(input);node.draggable=false;
    input.onclick=e=>e.stopPropagation();input.ondblclick=e=>e.stopPropagation();
    let cancel=false;
    input.onkeydown=e=>{
      e.stopPropagation();
      if(e.key==='Escape'||e.key==='Enter'){cancel=e.key==='Escape';input.blur();}
    };
    input.onblur=()=>{
      if(cancel||input.value===item.name||!input.isConnected){render();return;}
      const result=model.relocate(item,parent(item.path),input.value);
      if(result)update(result);
      else{render();status.textContent='Invalid or duplicate asset name';}
    };
    input.focus();input.select();
  }
  function duplicate(item){
    if(item?.folder||!model.writable(item)||item.type===unity+'GameObject')return;
    update(model.duplicate(item),true);
  }
  function remove(item){
    if(!model.writable(item))return;
    const d=el('dialog','pj-confirm');
    const yes=button('',shell.remove,shell.remove),cancel=button('',shell.cancel,shell.cancel);
    const message=el('div','',shell.deleteFile(item.path));
    d.append(message,el('p','',shell.deletion),yes,cancel);
    d.onclose=()=>d.remove();
    cancel.onclick=()=>d.close();
    yes.onclick=()=>{
      d.close();model.remove(item);selected=null;
      if(!model.dirs.has(folder))folder='Assets';
      render();refresh();
    };
    container.append(d);d.showModal();cancel.focus();
  }
  function importImages(files,where=folder){
    for(const image of files)loadImage(image,(...args)=>update(model.texture(where,...args)),issue);
  }
  file.onchange=()=>{importImages([...file.files]);file.value='';};
  function creation(where){
    const items=[{label:'Folder',action:()=>update(model.create(where),true)},null];
    const mat=model.items().find(x=>x.type===unity+'Material'&&index.get(x.id)?.shader==='Standard');
    if(mat)items.push({label:'Material',action:()=>update(model.duplicate(mat,where,'New Material'),true)});
    for(const t of model.templates)menuPath(items,t.label,()=>update(model.create(where,t),true));
    return items;
  }
  function menu(anchor,item,e){
    e.stopPropagation();
    const where=item?.folder?item.path:folder,writable=where==='Assets'||where.startsWith('Assets/');
    if(item){selected=idOf(item);highlight();}
    const entries=[{label:'Create',items:creation(where),disabled:!writable},null];
    if(item){
      const disabled=!model.writable(item);
      entries.push({label:'Open',action:()=>item.folder?setFolder(item.path):selectAsset(item.id)},
        {label:'Rename',shortcut:'F2',disabled,action:()=>rename(item)},
        {label:'Duplicate',shortcut:'Ctrl+D',disabled:disabled||item.folder||item.type===unity+'GameObject',action:()=>duplicate(item)},
        {label:'Delete',shortcut:'Del',disabled,action:()=>remove(item)},null,
        {label:'Copy Path',shortcut:'Ctrl+Alt+C',action:()=>navigator.clipboard.writeText(item.path)});
      const guid=index.get(item.id)?.assetGuid;
      if(item.id)entries.push({label:'Copy',shortcut:'Ctrl+C',action:()=>copyObjectReference(item.id)});
      if(guid)entries.push({label:'Copy GUID',action:()=>navigator.clipboard.writeText(guid)});
      entries.push(null);
    }
    entries.push({label:'Import New Asset...',disabled:!writable,action:()=>{setFolder(where);file.click();}},
      {label:'Refresh',shortcut:'Ctrl+R',action:render});
    openMenu(anchor,entries,e);
  }
  function dropZone(node,getFolder){
    node.ondragover=e=>{
      if(!getFolder().startsWith('Assets')||(!model.writable(model.get(drag))&&!e.dataTransfer.types.includes('Files')))return;
      e.preventDefault();e.stopPropagation();node.classList.add('pj-over');
    };
    node.ondragleave=()=>node.classList.remove('pj-over');
    node.ondrop=e=>{
      e.preventDefault();e.stopPropagation();node.classList.remove('pj-over');
      const where=getFolder();
      if(!where.startsWith('Assets'))return;
      if(e.dataTransfer.files.length)return importImages(e.dataTransfer.files,where);
      const item=model.get(drag);
      if(!model.writable(item)||parent(item.path)===where)return;
      const moved=model.relocate(item,where,item.name);
      if(moved)update(moved);
    };
  }
  function render(){
    const items=model.items().filter(i=>builtins||!i.path.startsWith('Built-in')),query=find.value.trim();
    tags.disabled=!items.some(i=>i.labels?.length);
    favorite.disabled=!query;
    favorite.setAttribute('aria-pressed',String(favoritesList.has(query)));
    visibility.setAttribute('aria-pressed',String(builtins));
    const was=tree.scrollTop;
    tree.replaceChildren();
    const branch=(text,depth,ic,click,expanded,expand)=>{
      const row=el('div','pj-branch');row.style.paddingLeft=(depth*14)+'px';
      const arrow=button('pj-arrow','Toggle '+text,expanded==null?'':expanded?'▾':'▸');
      arrow.onclick=expand;
      const btn=button('pj-dir',text);btn.append(symbol('box',ic),el('span','',text));btn.onclick=click;
      row.append(arrow,btn);tree.append(row);return row;
    };
    const favorites=()=>{showFavorites=!showFavorites;render();};
    branch('Favorites',0,'Favorite',favorites,showFavorites,favorites);
    if(showFavorites)for(const text of favoritesList){
      const row=branch(text,1,'Favorite On Icon',()=>{find.value=text;render();});
      row.oncontextmenu=e=>openMenu(row,[{label:'Remove from Favorites',action:()=>{favoritesList.delete(text);render();}}],e);
    }
    if(showFavorites)for(const [title,t] of [['All Materials','Material'],['All Models','Model'],['All Prefabs','Prefab'],['All Scripts','Script']]){
      branch(title,1,'Search Icon',()=>{find.value='t:'+t;render();});
    }
    folders.clear();
    for(const item of items)if(item.folder){
      const dir=parent(item.path);
      if(!folders.has(dir))folders.set(dir,[]);
      folders.get(dir).push(item);
    }
    function treeItem(item,depth){
      const dirs=folders.get(item.path)||[];
      const expanded=open.has(item.path);
      const row=branch(item.name,depth,expanded?'FolderOpened Icon':'Folder Icon',()=>setFolder(item.path),dirs.length?expanded:null,()=>{
        if(expanded)open.delete(item.path);else open.add(item.path);render();
      });
      row.dataset.path=item.path;row.classList.toggle('current',item.path===folder&&!query);
      row.oncontextmenu=e=>menu(row,item,e);
      dropZone(row,()=>item.path);
      if(expanded)for(const dir of dirs)treeItem(dir,depth+1);
    }
    for(const item of folders.get('')||[])treeItem(item,0);
    tree.scrollTop=was;
    path.replaceChildren();
    if(query){
      path.append(el('span','','Search'),button('pj-scope','All','All'),button('pj-clear','Clear search','×'));
      path.lastChild.onclick=()=>{find.value='';render();};
      path.children[1].onclick=()=>find.focus();
    }else{
      let current='';
      for(const segment of folder.split('/')){
        current+=current?'/'+segment:segment;
        const dest=current,b=button('pj-crumb',dest,segment);
        b.onclick=()=>setFolder(dest);dropZone(b,()=>dest);
        if(path.childElementCount)path.append('›');
        path.append(b);
      }
    }
    list.replaceChildren();
    for(const item of items.filter(i=>query?matches(i,query):parent(i.path)===folder)){
      const row=button('pj-entry',item.name);
      row.setAttribute('role','option');row.title=item.path;row.dataset.path=item.path;row._entry=item;
      if(!item.folder)row.dataset.asset=String(item.id);
      row.append(icon(item),el('span','pj-name',item.name));
      row.onclick=()=>{
        if(row.querySelector('input'))return;
        selected=idOf(item);highlight();
        if(!item.folder)selectAsset(item.id);
      };
      row.ondblclick=()=>item.folder?setFolder(item.path):selectAsset(item.id);
      row.oncontextmenu=e=>menu(row,item,e);
      draggable(row,idOf(item));
      if(item.folder)dropZone(row,()=>item.path);
      list.append(row);
    }
    if(!list.childElementCount)list.append(el('div','pj-empty',query?'No results':'This folder is empty'));
    add.disabled=!(folder==='Assets'||folder.startsWith('Assets/'));
    highlight();
  }
  scale.oninput=()=>{
    list.classList.toggle('pj-lines',+scale.value<24);
    list.style.setProperty('--asset-size',scale.value+'px');
  };
  find.oninput=()=>{selected=null;render();};
  add.onclick=()=>openMenu(add,creation(folder));
  favorite.onclick=()=>{
    const text=find.value.trim();
    if(favoritesList.has(text))favoritesList.delete(text);else if(text)favoritesList.add(text);
    render();
  };
  visibility.onclick=()=>{
    builtins=!builtins;
    if(!builtins&&folder.startsWith('Built-in'))setFolder('Assets');else render();
  };
  tags.onclick=()=>openMenu(tags,[...new Set(model.items().flatMap(i=>i.labels||[]))].sort().map(label=>({
    label,action:()=>{find.value='l:'+label;find.oninput();find.focus();}
  })));
  filter.onclick=()=>openMenu(filter,['Material','Texture','Prefab','Script','ScriptableObject','Shader','Mesh','Folder'].map(label=>({
    label,action:()=>{find.value='t:'+label;find.oninput();find.focus();}
  })));
  options.onclick=()=>openMenu(options,[{label:'One Column Layout',checked:container.classList.contains('pj-one'),action:()=>container.classList.add('pj-one')},
    {label:'Two Column Layout',checked:!container.classList.contains('pj-one'),action:()=>container.classList.remove('pj-one')},
    null,{label:'Close Tab',action:()=>visible(false)}]);
  list.oncontextmenu=e=>menu(list,null,e);
  list.onkeydown=e=>{
    const item=model.get(selected);
    if(e.key==='F2'&&item)rename(item);
    else if(e.ctrlKey&&e.key==='c'&&item?.id)copyObjectReference(item.id);
    else if(e.key==='Delete'&&item)remove(item);
    else if(e.ctrlKey&&e.key==='d'&&item)duplicate(item);
    else if(e.key==='Enter'&&item?.folder)setFolder(item.path);
    else if(e.key==='Backspace'&&parent(folder))setFolder(parent(folder));
    else if(['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)){
      const rows=[...list.children].filter(n=>n._entry);
      if(!rows.length)return;
      const cols=rows.filter(n=>n.offsetTop===rows[0].offsetTop).length;
      const step={ArrowLeft:-1,ArrowRight:1,ArrowDown:cols,ArrowUp:-cols}[e.key];
      const n=rows[Math.max(0,Math.min(rows.length-1,rows.indexOf(itemNode(selected))+step))];
      n.focus();n.click();
    }else return;
    e.preventDefault();
  };
  dropZone(list,()=>folder);scale.oninput();render();
  const chooseObject=installSelector({...hooks,model,icon,search,zoom,reveal,dragged:()=>drag,
    create:t=>{const item=model.create(folder.startsWith('Assets')?folder:'Assets',t);render();return item.id;}});
  return {chooseObject,draggable,reveal,clearSelection(){selected=null;highlight();},
    reset(){model.reset();favoritesList.clear();builtins=true;setFolder('Assets');},redraw:render};
}
