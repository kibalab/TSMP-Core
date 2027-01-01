import { installText } from './glyphs.js';
import { installSkin } from './skin.js';
import { createScene } from './scene.js';
import { el, button, symbol, createInspector } from './object.js';
import { mountEditor } from './view.js';
import { installPopups } from './popups.js';
import { configureColors } from './color-picker.js';
import { materialIcon } from './material-icon.js';
import { installContext } from './context.js';
import { createProject } from './project.js';
import { shell, translateShell } from './shell.js';

translateShell();

const get = id => document.getElementById(id);
const root = document.documentElement;
const params = new URLSearchParams(location.search);
const names = name => String(name ?? '').split(/[.+]/).at(-1);
const nice = name => names(name).replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/([A-Z])([A-Z][a-z])/g,'$1 $2');
function dimension(name, v, fallback, min, max) {
  const n = Number(v) || fallback;
  root.style.setProperty(name, Math.max(min,Math.min(max,n)) + 'px');
}

function start(data) {
  const scene = createScene(data, params.get('platform'));
  configureColors(data.skin?.colorPicker);
  const applySkin = installSkin(data.skin);
  const paintText=installText(data.skin,get('panel'));
  root.classList.toggle('inspector-only',['1','content'].includes(params.get('panel')));
  root.classList.toggle('content-only',params.get('panel')==='content');
  const index = new Map(data.objects.map(item => [item.id,item]));
  const objects = data.objects.filter(o => o.type === 'UnityEngine.GameObject' && !o.external);
  const assetRoot = index.get(data.root)?.type !== 'UnityEngine.GameObject' ? index.get(data.root) : null;
  if (assetRoot) {
    objects.push({...assetRoot,asset:true,components:[assetRoot.id],children:[],parent:0});
    get('full').hidden = true;
    get('single').textContent = assetRoot.type==='UnityEngine.Material'?shell.material:shell.asset;
  }
  const hierarchy = new Map(objects.map(o => [o.id,o]));
  const sceneRoot = hierarchy.get(data.root) || objects[0];
  if (!sceneRoot) throw Error(shell.noObjects);
  const ordered = [];
  const children = new Map();
  const expanded = new Set();
  function reindexHierarchy() {
    const previous = new Set(children.keys());
    ordered.length=0;children.clear();hierarchy.clear();
    objects.length=0;
    for(const o of data.objects)if(o.type==='UnityEngine.GameObject'&&!o.external)objects.push(o);
    if(assetRoot)objects.push(sceneRoot);
    const grouped = new Map();
    for (const o of objects) {
      hierarchy.set(o.id,o);
      if (!previous.has(o.id))expanded.add(o.id);
      if (!grouped.has(o.parent)) grouped.set(o.parent,[]);
      grouped.get(o.parent).push(o.id);
    }
    for (const o of objects) {
      const ids = [...new Set([...(o.children ?? []),...(grouped.get(o.id) ?? [])])];
      children.set(o.id,ids.map(id => hierarchy.get(id)).filter(Boolean));
    }
    const visited = new Set();
    function visit(o, level) {
      if (visited.has(o.id)) return;
      visited.add(o.id);
      ordered.push([o,level]);
      for (const child of children.get(o.id)) visit(child,level+1);
    }
    visit(sceneRoot,0);
    for (const o of objects) if (!hierarchy.has(o.parent)) visit(o,0);
  }
  reindexHierarchy();
  const folds = new Map();
  const selectedComponents = new Map();
  const errors = new Set();
  const tagList = [...new Set([...(data.tags || []), ...objects.map(o => o.tag)].filter(Boolean))];
  const objectName = o => String(scene.get(o.id,'name') ?? o.name ?? 'GameObject');
  const material = c => c.type === 'UnityEngine.Material';
  const componentName = c => {
    if (material(c)) return c.name + ' (Material)';
    if (!c.gameObject&&c.type!=='UnityEngine.GameObject')return c.name+' ('+nice(c.type)+')';
    if (c.title || c.displayName) return c.title || c.displayName;
    const script = c.fields?.some(f => f.name === 'm_Script');
    return (nice(c.type) || c.name || 'Missing Script') + (script ? ' (Script)' : '');
  };
  function getComponents(o) {
    const result = (o.components ?? []).map(id => index.get(id)).filter(Boolean);
    const included = new Set();
    const filter=params.get('material');
    const materials=[];
    for (const renderer of result.filter(c => names(c.type).endsWith('Renderer'))) {
      const slots = renderer.fields?.find(f => f.name === 'm_Materials');
      const current = scene.get(renderer.id,'m_Materials');
      const ids = Array.isArray(current) ? current.map(slot => slot?.$entity?.id ?? slot) :
        (slots?.children ?? []).map(slot => slot.value);
      for (const id of ids) {
        const asset = index.get(Number(id));
        if (!asset || !material(asset) || included.has(asset.id)) continue;
        if(!filter||asset.name===filter||String(asset.id)===filter)materials.push(asset);
        included.add(asset.id);
      }
    }
    return result.concat(materials.reverse());
  }

  // Prefer stable, unambiguous names for links. Unity instance IDs still
  // disambiguate objects and components that share a name within an export.
  const sourceName = new Map(objects.map(o => [o.id,o.name]));
  const unique = list => list.length === 1 ? list[0] : undefined;
  function findComponent(items, key) {
    if (!key) return;
    return items.find(c => String(c.id) === key)
      ?? unique(items.filter(c => (material(c)&&c.name===key) || c.type === key || names(c.type) === key || componentName(c) === key));
  }
  const requested = params.get('object');
  const type = params.get('component');
  let target = objects.find(o => String(o.id) === requested) ?? unique(objects.filter(o => o.name === requested));
  if (!requested && type) {
    target = unique(objects.filter(o => findComponent(getComponents(o),type)));
  }
  const version = String(data.version ?? '');
  let selected = target?.id ?? sceneRoot.id;
  const currentObject = () => hierarchy.get(selected) || (index.has(selected)?
    {...index.get(selected),asset:true,components:[selected],children:[]}:sceneRoot);
  let standalone = !!assetRoot || params.get('view') === 'component' || !!type;
  const match = findComponent(getComponents(currentObject()),type);
  if (match) selectedComponents.set(selected,match.id);
  let views = [];
  let beforeAsset=standalone;
  let locked=false;
  root.dataset.profile = /^(6000|6)\./.test(version) ? '6' : '2022';
  root.dataset.version = version;
  get('panel').dataset.version = version;
  dimension('--panel-width',data.width,552,300,1600);
  dimension('--label-size',data.labelWidth,200,40,800);
  dimension('--wi-line',data.lineHeight,18,14,40);
  dimension('--wi-gap',data.spacing,2,1,12);
  const styles = Object.fromEntries(Object.entries(data.styles || {}).map(([k,v]) => [k.toLowerCase(),v]));
  dimension('--wi-font',styles.controllabel?.fontSize,12,10,22);
  dimension('--wi-tab-height',styles.toolbarbutton?.fixedHeight,20,15,40);
  dimension('--wi-number-pad',styles.textfield?.padding?.[0],3,1,12);
  get('version').textContent = 'Unity ' + version;
  function theme(value) {
    root.dataset.theme = value === 'light' ? 'light' : 'dark';
    for (const [variable,style] of [['--wi-ink','controllabel'],['--wi-value','textfield']]) {
      const color = styles[style]?.textColor;
      // GetBuiltinSkin can report a light skin during a dark editor export.
      // Keep the fallback palette whenever the recorded ink loses contrast.
      const rgb = /^#[0-9a-f]{6}(ff)?$/i.test(color) && color.slice(1,7).match(/../g).map(x => parseInt(x,16));
      const intensity = rgb && (rgb[0]*.213 + rgb[1]*.715 + rgb[2]*.072);
      if (rgb && data.theme === root.dataset.theme && (data.theme === 'dark' ? intensity > 160 : intensity < 72))
        root.style.setProperty(variable,color);
      else root.style.removeProperty(variable);
    }
    applySkin(root.dataset.theme);
    paintText();
    get('theme').value = root.dataset.theme;
  }
  theme(params.get('theme') || data.theme);

  function syncLink() {
    const q = new URLSearchParams(location.search);
    const name = sourceName.get(selected);
    const uniqueName = name && !/^-?\d+$/.test(name) && unique(objects.filter(o => sourceName.get(o.id) === name));
    if(currentObject().asset&&selected!==sceneRoot.id){
      q.set('asset',index.get(selected).assetPath||String(selected));
      q.delete('object');
    } else q.delete('asset');
    if (selected === sceneRoot.id && !standalone||q.has('asset')) q.delete('object');
    else q.set('object',uniqueName ? name : String(selected));
    const current = index.get(selectedComponents.get(selected));
    if (standalone&&current&&!q.has('asset')) {
      q.set('view','component');
      const simple = names(current.type);
      const items = getComponents(currentObject());
      const key = [simple,current.type].find(value => findComponent(items,value) === current);
      q.set('component',key || String(current.id));
    } else {
      q.delete('view'); q.delete('component');
    }
    if (root.dataset.theme !== data.theme) q.set('theme',root.dataset.theme); else q.delete('theme');
    history.replaceState(null,'',location.pathname + (q.size ? '?' + q : '') + location.hash);
  }
  function diagnostics() {
    const messages = [...new Set([...(data.warnings || []),...(data.diagnostics || []),...(scene.diagnostics || []), ...errors])];
    get('issues').hidden = !messages.length;
    get('issue-title').textContent = shell.issues+' (' + messages.length + ')';
    get('messages').replaceChildren(...messages.map(message => el('li','',String(message))));
  }
  function issue(error) {
    errors.add(String(error.message ?? error));
    diagnostics();
  }
  function navigation() {
    const tree = get('tree'), mobile = get('mobile');
    const query = get('filter').value.trim().toLowerCase();
    const title = objectName(sceneRoot);
    document.title = title + ' · '+shell.title;
    get('title').textContent = get('title').title = title;
    const rows = document.createDocumentFragment();
    const options = document.createDocumentFragment();
    if(!hierarchy.has(selected)){
      const placeholder=new Option(objectName(currentObject()),String(selected));
      placeholder.disabled=true;
      options.append(placeholder);
    }
    let skip = Infinity;
    for (const [o,depth] of ordered) {
      const text = objectName(o);
      const prefix = depth ? '  '.repeat(Math.min(12,depth)) + '↳ ' : '';
      options.append(new Option(prefix + text,String(o.id)));
      if (query) {
        if (!text.toLowerCase().includes(query)) continue;
      } else if (depth >= skip) continue;
      const open = expanded.has(o.id);
      skip = open ? Infinity : depth+1;
      const row = el('div','tree-node');
      row.style.setProperty('--depth',String(query ? 0 : depth));
      row.classList.toggle('inactive',scene.get(o.id,'active') === false);
      const branch = !query && children.get(o.id).length > 0;
      if (branch) {
        const toggle = button('branch', open?shell.collapse(text):shell.expand(text));
        toggle.setAttribute('aria-expanded',String(open));
        toggle.onclick = () => {
          if (open) expanded.delete(o.id); else expanded.add(o.id);
          navigation();
          tree.querySelector('[data-object="' + o.id + '"]')?.previousElementSibling?.focus();
        };
        row.append(toggle);
      }
      const choose = button('choose', text);
      choose.dataset.object = o.id;
      choose.setAttribute('aria-pressed',String(o.id === selected));
      choose.append(symbol('box',o.icon),el('span','object-name',text));
      choose.onclick = () => {
        pick(o.id);
        tree.querySelector('[data-object="' + o.id + '"]')?.focus({preventScroll:true});
      };
      project.draggable(choose,o.id);
      row.append(choose);
      rows.append(row);
    }
    if (!rows.childElementCount) rows.append(el('p','no-hits',shell.empty));
    tree.replaceChildren(rows);
    mobile.replaceChildren(options);
    mobile.value = String(selected);
  }
  function updateIcons(){
    for(const {editor,view,id} of views){
      const c=index.get(id);
      if(!view || !material(c))continue;
      const icon=view.body.closest('.wi-component')?.querySelector('.wi-fold .wi-symbol');
      materialIcon(icon,{shader:c.shader,fields:c.fields,state:editor.material,values:editor.values});
    }
  }
  function redrawOthers(origin) {
    paintText();
    if (!standalone) {
      const attached = getComponents(currentObject());
      if (attached.length !== views.length || attached.some((c,i) => c.id !== views[i].id)) {
        const scroll = get('panel').querySelector('.wi-scroll');
        const top = scroll?.scrollTop;
        show();
        get('panel').querySelector('.wi-scroll').scrollTop = top ?? 0;
        return;
      }
    }
    for (const item of views) if (item.editor !== origin) item.view?.redraw();
    updateIcons();
    diagnostics();
  }
  function makeComponent(entity) {
    const id = entity.id;
    const name = componentName(entity);
    try {
      const editor = scene.editor(id);
      const view = mountEditor(editor,redrawOthers,issue);
      if(currentObject().asset&&!material(entity)&&!entity.fields.length){
        const details=el('div','pj-details');
        const preview=data.textureIcons?.[id];
        if(/^data:image\/png;base64,[\w+/]+=*$/.test(preview||'')){
          const img=el('img','pj-preview');img.alt=entity.name;img.src=preview;
          details.append(img);
        }else details.append(symbol('script',entity.icon));
        if(entity.width)details.append(el('div','',entity.width+' × '+entity.height));
        details.append(el('div','',entity.assetPath||entity.name));
        view.body.append(details);
      }
      view.body.dataset.editor = String(id);
      view.body.dataset.menuStyle = material(entity) || (entity.onGUI>=0&&!(entity.createGUI>=0)) ? 'system' : 'toolkit';
      views.push({editor,view,id});
      // Unity 6 exposes a serialized enable switch on script headers
      // even when the legacy EditorUtility query reports no toggle.
      const serializedSwitch=root.dataset.profile==='6' &&
        entity.fields?.some(field=>field.name==='m_Enabled');
      const hideSwitch=entity.hasEnableToggle===false && !serializedSwitch;
      return {id,name,body:view.body,type:entity.type,icon:entity.icon,shader:entity.shader,
        // Inline material inspectors in a renderer start folded unless the
        // export specifies an explicit state. Standalone views always open.
        expanded:material(entity) ? (!!params.get('material') || (entity.expanded??false)) : entity.expanded??true,enabled:material(entity) || hideSwitch ? null : scene.get(id,'enabled'),
        onEnabled:value => { scene.set(id,'enabled',value); redrawOthers(); },
        reset:() => {
          const top = get('panel').querySelector('.wi-scroll').scrollTop;
          editor.reset();
          show();
          get('panel').querySelector('.wi-scroll').scrollTop = top;
        }};
    } catch (error) {
      if (!views.some(v => v.id === id)) views.push({id});
      issue(error);
      return {id,name,type:entity.type,body:el('div','im-row im-error',String(error.message ?? error))};
    }
  }
  function show() {
    const o = currentObject();
    get('full').hidden=!!o.asset;
    get('single').textContent=o.asset?(material(o)?shell.material:shell.asset):shell.single;
    if(o.asset)standalone=true;
    const all = getComponents(o);
    const current = all.find(c => c.id === selectedComponents.get(selected)) ??
      all.find(c => c.editor) ?? all.find(c => !names(c.type).endsWith('Transform')) ?? all[0];
    if (current) selectedComponents.set(selected,current.id); else standalone = false;
    get('full').setAttribute('aria-pressed',String(!standalone));
    get('single').setAttribute('aria-pressed',String(standalone));
    get('single').disabled = !all.length;
    const dropdown = get('component');
    dropdown.hidden = !standalone || all.length < 2;
    const counts = new Map();
    dropdown.replaceChildren(...all.map(c => {
      const text = componentName(c);
      const number = (counts.get(text) ?? 0) + 1;
      counts.set(text,number);
      return new Option(text + (number > 1 ? ' (' + number + ')' : ''),String(c.id));
    }));
    if (current) dropdown.value = String(current.id);

    views = [];
    const components = (standalone ? [current] : all).map(makeComponent);
    const object = {
      icon:o.icon, name:objectName(o), active:scene.get(o.id,'active') ?? true, tag:scene.get(o.id,'tag') || 'Untagged',
      layer:scene.get(o.id,'layer') ?? 0, tags:tagList, layers:data.layers, static:o.static ?? !!o.staticFlags
    };
    const inspector = createInspector({object, components, standalone, folds, onObject:(key,value) => {
      if (key === 'static') o.static = value; else scene.set(o.id,key,value);
      navigation();
      redrawOthers();
    }});
    get('panel').firstElementChild?.dispose?.();
    get('panel').replaceChildren(inspector);
    const lock=inspector.querySelector('.wi-lock');
    if(lock&&locked){
      lock.setAttribute('aria-pressed','true');
      lock.dataset.symbol='LockIcon-On';
    }
    updateIcons();
    navigation();
    diagnostics();
    syncLink();
  }

  function pick(id) {
    if(locked||!hierarchy.has(id))return;
    if(currentObject().asset&&!hierarchy.get(id)?.asset)standalone=beforeAsset;
    selected = id;
    project.clearSelection();
    show();
  }
  function selectAsset(id) {
    if(!index.has(id))return;
    if(hierarchy.has(id))return pick(id);
    if(locked)return;
    if(!currentObject().asset)beforeAsset=standalone;
    selected=id; standalone=true;
    show();
  }
  get('panel').addEventListener('inspectorlock',event=>{
    locked=event.detail;
    document.querySelector('.hierarchy').inert=locked;
    for (const id of ['single','full','component']) get(id).disabled=locked;
  });
  get('theme').onchange = e => { theme(e.target.value); syncLink(); };
  get('mobile').onchange = e => pick(Number(e.target.value));
  get('filter').oninput = navigation;
  get('component').onchange = e => { selectedComponents.set(selected,Number(e.target.value)); show(); };
  get('full').onclick = () => { standalone = false; show(); };
  get('single').onclick = () => { standalone = true; show(); };
  get('reset').onclick = () => {
    locked=false;
    document.querySelector('.hierarchy').inert=false;
    get('component').disabled=false;
    get('full').disabled=false;
    scene.reset();
    index.clear();
    for(const item of data.objects)index.set(item.id,item);
    reindexHierarchy();
    if(!index.has(selected)){
      selected=sceneRoot.id;
      standalone=!!assetRoot||beforeAsset;
    }
    project.reset();
    folds.clear();
    errors.clear();
    get('filter').value = '';
    show();
  };
  get('status').textContent = shell.status;
  const hooks={panel:get('panel'),scene,index,currentObject,getViews:()=>views,show,pick,issue,selectAsset,
    focusComponent:id=>{selectedComponents.set(selected,id);standalone=true;show();}};
  const project=createProject({...hooks,container:get('project'),toggle:get('toggle-project'),
    refresh:()=>{
      if(!index.has(selected)){selected=sceneRoot.id;standalone=!!assetRoot||beforeAsset;}
      const top=get('panel').querySelector('.wi-scroll')?.scrollTop||0;
      show();get('panel').querySelector('.wi-scroll').scrollTop=top;
    }});
  installPopups(get('panel'),project.chooseObject);
  installContext({...hooks,revealAsset:id=>project.reveal(id),reindexHierarchy:id=>{
    reindexHierarchy();
    expanded.add(index.get(id)?.parent);
    get('filter').value='';
    pick(id);
    get('tree').querySelector('[data-object="'+id+'"]')?.focus();
  }});
  const path=params.get('asset');
  const asset=path&&data.objects.find(o=>!o.gameObject&&(o.assetPath===path||String(o.id)===path));
  if(asset){selected=asset.id;standalone=true;project.reveal(asset.id);}
  show();
  root.dataset.ready = 'true';
  if (window.parent !== window) {
    addEventListener('message', event => {
      if (event.source === parent && event.origin === (location.protocol==='file:'?'null':location.origin) && event.data?.kind === 'tsmp:theme') {
        theme(event.data.value);
      }
    });
    let lastHeight, pending;
    const report = () => {
      pending = false;
      const body = get('panel').querySelector('.wi-scroll');
      const last = body?.lastElementChild;
      if (last && body.offsetWidth) {
        const height = Math.ceil(last.getBoundingClientRect().bottom + body.scrollTop) + 14;
        if (height !== lastHeight) {
          parent.postMessage({kind:'tsmp:height',height},location.protocol==='file:'?'*':location.origin);
          lastHeight = height;
        }
      }
    };
    const schedule = () => {
      if (!pending) requestAnimationFrame(report);
      pending = true;
    };
    new MutationObserver(schedule).observe(get('panel'),{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open']});
    document.addEventListener('change', schedule);
    addEventListener('resize', schedule);
    schedule();
  }
}

async function boot() {
  if (window.tsmpExport) return start(window.tsmpExport);
  const response = await fetch('./inspector.json');
  if (!response.ok) throw Error('inspector.json · HTTP ' + response.status);
  start(await response.json());
}
boot().catch(error => {
  const status = get('status');
  status.setAttribute('role','alert');
  status.textContent = shell.failed+' '+error.message;
  if (location.protocol === 'file:') status.textContent += ' '+shell.local;
  get('panel').replaceChildren(status);
  console.error(error);
});
