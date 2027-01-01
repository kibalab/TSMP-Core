import {shell, language} from './shell.js';

export function el(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(cls, name, text) {
  const node = el('button', 'wi-btn ' + cls, text);
  node.type = 'button';
  node.setAttribute('aria-label', name);
  node.title = name;
  return node;
}

const icons = {
  box: '<path fill="#d2dfec" d="M3 5.4 10 2l7 3.4L10 9z"/><path fill="#9eb6cf" d="M2.5 6.5 9.4 10v8L2.5 14.4z"/><path fill="#6887a7" d="M17.5 6.5 10.6 10v8l6.9-3.6z"/>',
  transform: '<path fill="#71c369" d="M8 14V6H5l4-5 4 5h-3v8z"/><path fill="#e67578" d="M8 12h7V9l5 4-5 4v-3H8z"/><path fill="#6899da" d="m9 12 1.5 1.5-5.1 4.3 1.5 1.6-6-.1.3-5 1.6 1.6z"/>',
  script: '<path fill="#c6c6c6" d="M3 1h10l4 4v14H3z"/><path fill="#747474" d="M13 1v5h4z"/><path fill="none" stroke="#37714e" stroke-width="1.6" d="M11 6 9 15M14.4 6l-2 9M8 9h8m-9 3h8M8 8a3 3 0 1 0 0 5"/>',
  inspector: '<path fill="none" stroke="#b6b6b6" stroke-width="1.6" d="M3 2h14v16H3zM5 6h10M5 10h10M5 14h10M8 4v4m4 0v4m-4 0v4"/>',
  collider: '<path fill="none" stroke="#99da8e" stroke-width="1.5" d="M10 2 2 6v8l8 4 8-4V6zM2 6l8 4 8-4m-8 4v8"/>',
  mesh: '<path fill="#8aa3c0" stroke="#cdd8e5" d="M10 2 2 6v8l8 4 8-4V6zM2 6l8 4 8-4m-8 4v8m0-16v8L2 14m8-4 8 4"/>',
  renderer: '<path fill="#bccbdb" d="M1 17 9 2l10 15z"/><path fill="#6d8fba" d="M9 2 6 11l13 6z"/><path fill="#89a7c5" d="M6 11 1 17h18z"/>',
  body: '<path fill="#a1dba0" d="M4 7h12l3 11H1z"/><circle cx="10" cy="5" r="3" fill="none" stroke="#a1dba0" stroke-width="2"/>',
  material: '<circle cx="10" cy="10" r="8" fill="#aaa"/><path fill="#666" d="M2 10a8 8 0 0 0 16 0Q14 16 2 10Z"/><ellipse cx="8" cy="7" rx="3" ry="2" fill="#eee"/>'
};

export function symbol(name,key) {
  const node = el('span', 'wi-symbol');
  node.setAttribute('aria-hidden', 'true');
  node.dataset.symbol = key || name;
  node.innerHTML = '<svg viewBox="0 0 20 20">' + (Object.hasOwn(icons, name) ? icons[name] : icons.script) + '</svg>';
  return node;
}

export function check(name, value, change) {
  const box = el('input', 'wi-check');
  box.type = 'checkbox';
  box.checked = value;
  box.setAttribute('aria-label', name);
  box.addEventListener('change', () => change(box.checked));
  return box;
}

export function select(name, value, options, change) {
  const node = el('select', 'wi-select');
  node.setAttribute('aria-label', name);
  for (const text of options) node.add(new Option(text, text));
  node.value = value;
  node.addEventListener('change', () => change(node.value));
  return node;
}

// Dragging a label and entering a value commit to the same numeric editor.
const setters = new WeakMap();

export function number(name, value, change, step = .1) {
  const input = el('input', 'wi-text');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.autocomplete = 'off';
  input.setAttribute('aria-label', name);
  input.value = String(value);
  const apply = next => {
    if (Number.isFinite(next)) {
      const updated = change(Number.isInteger(next) ? next : Number(next.toPrecision(12)));
      value = updated ?? next;
    }
    input.value = String(value);
  };
  setters.set(input, apply);
  input.addEventListener('focus', () => {
    value = Number(input.value);
    input.select();
  });
  input.addEventListener('blur', () => {
    if (!input.isConnected || input.disabled || input.readOnly) return;
    if (input.value === String(value)) return;
    const raw = input.value.trim();
    apply(/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ? Number(raw) : NaN);
  });
  input.addEventListener('keydown', e => {
    if (e.isComposing || input.disabled || input.readOnly) return;
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      if (e.key === 'Escape') input.value = String(value);
      input.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      apply(value + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1));
      input.select();
    }
  });
  return input;
}

export function dragLabel(node, input, step = .03) {
  node.classList.add('wi-drag');
  node.addEventListener('pointerdown', e => {
    if (e.button !== 0 || input.disabled || input.readOnly) return;
    e.preventDefault();
    document.activeElement?.blur();
    if (!node.isConnected) return;
    const start = Number(input.value);
    const x = e.clientX;
    let moved = false;
    node.setPointerCapture(e.pointerId);
    node.onpointermove = event => {
      const dx = event.clientX - x;
      if (!moved && Math.abs(dx) < 2) return;
      moved = true;
      setters.get(input)(start + dx * step * (event.shiftKey ? 10 : event.altKey ? .1 : 1));
    };
    node.onlostpointercapture = () => {
      node.onpointermove = node.onlostpointercapture = null;
      if (!moved) input.focus();
    };
  });
}

function objectHeader(state, change) {
  const root = el('div', 'wi-object');
  const name = el('input', 'wi-text wi-name');
  name.type = 'text';
  name.setAttribute('aria-label', 'GameObject name');
  name.value = state.name;
  name.onfocus = () => name.select();
  name.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') name.value = state.name;
    if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); name.blur(); }
  };
  name.onblur = () => {
    name.value = name.value.trim() || state.name;
    if (name.isConnected && name.value !== state.name) change('name', name.value);
  };
  const active = check('Active', state.active, v => change('active', v));
  const fixed = el('label', 'wi-static');
  const toggle = check('Static', state.static, v => change('static', v));
  toggle.disabled = state.static == null;
  fixed.append(toggle, el('span', 'wi-static-label', 'Static'));
  const row = el('div', 'wi-tags');
  const tags = [...new Set(['Untagged','Respawn','Finish','EditorOnly','MainCamera','Player','GameController',...state.tags,state.tag])];
  const tag = select('Tag', state.tag, tags, v => change('tag', v));
  const layers = ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI'];
  const layer = el('select', 'wi-select');
  layer.setAttribute('aria-label', 'Layer');
  for (let i = 0; i < 32; i++) {
    const text = state.layers?.[i] || layers[i] || (state.layer === i ? 'Layer ' + i : '');
    if (text) layer.add(new Option(text,String(i)));
  }
  layer.value = String(state.layer);
  layer.onchange = () => change('layer', Number(layer.value));
  row.append(el('span', 'wi-tag-label', 'Tag'), tag, el('span', 'wi-layer-label', 'Layer'), layer);
  root.append(symbol('box',state.icon), active, name, fixed, row);
  return root;
}

function iconFor(type) {
  if (/Transform$/.test(type)) return 'transform';
  if (/Collider(2D)?$/.test(type)) return 'collider';
  if (/Renderer$/.test(type)) return 'renderer';
  if (/MeshFilter$/.test(type)) return 'mesh';
  if (/Rigidbody(2D)?$/.test(type)) return 'body';
  if (/Material$/.test(type)) return 'material';
  return 'script';
}

// Panel settings are keyed by instance ID because a GameObject may have
// several components with identical names and types.
export function createInspector({ object, components, standalone, onObject, folds }) {
  const root = el('div', 'wi-inspector');
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', object.name + ' Inspector');
  const scroll = el('div', 'wi-scroll');
  scroll.tabIndex = 0;
  const items = [];
  const jump = i => {
    const { section, fold, expand } = items[i];
    expand(true);
    scroll.scrollTop += section.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
    fold.focus({ preventScroll:true });
  };
  const all = open => items.forEach(item => item.expand(open));
  root.inspectorActions = {all, jump};
  if (!standalone) {
    const tab = el('div', 'wi-tabbar');
    const title = el('span', 'wi-tab');
    title.append(symbol('inspector','UnityEditor.InspectorWindow'), 'Inspector');
    const nav = button('wi-more', 'Inspector menu');
    nav.setAttribute('aria-haspopup', 'menu');
    tab.append(title, nav);
    const lock=button('wi-lock','Lock Inspector');
    lock.dataset.symbol='LockIcon';
    lock.setAttribute('aria-pressed','false');
    lock.onclick=()=>{
      const locked=lock.getAttribute('aria-pressed')!=='true';
      lock.setAttribute('aria-pressed',String(locked));
      lock.dataset.symbol=locked?'LockIcon-On':'LockIcon';
      root.dispatchEvent(new CustomEvent('inspectorlock',{detail:locked,bubbles:true}));
    };
    nav.dataset.symbol='_Menu';
    tab.insertBefore(lock,nav);
    root.append(tab);
    scroll.append(objectHeader(object, (key, next) => {
      object[key] = next;
      if (key === 'name') root.setAttribute('aria-label', next + ' Inspector');
      onObject(key, next);
    }));
  }
  components.forEach(({id,name,body,type,enabled,onEnabled,reset,icon,shader,expanded}, index) => {
    const section = el('div', 'wi-component');
    section.dataset.component = id;
    section.dataset.type = type;
    const header = el('div', 'wi-heading');
    const fold = button('wi-fold', name);
    const title = el('span', 'wi-component-name', name);
    title.title = name;
    const actions = button('wi-more', name + ' menu');
    actions.setAttribute('aria-haspopup', 'menu');
    const contents = el('div', 'wi-contents');
    contents.append(body);
    function expand(open) {
      folds.set(id, open);
      contents.hidden = !open;
      fold.setAttribute('aria-expanded', String(open));
    }
    expand(standalone || (folds.get(id) ?? expanded ?? true));
    items.push({name, section, fold, expand});
    fold.append(symbol(iconFor(type),icon));
    fold.onclick = title.onclick = e => e.altKey ? all(contents.hidden) : expand(contents.hidden);
    header.onkeydown = e => {
      if (e.target !== fold) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        expand(e.key === 'ArrowRight');
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        items[index + (e.key === 'ArrowDown' ? 1 : -1)]?.fold.focus();
      }
    };
    header.append(fold);
    if (enabled != null) header.append(check(name + ' enabled', enabled, onEnabled));
    section.inspectorActions = {expand, reset:reset && (() => { expand(true); reset(); })};
    const shortName = type?.split('.').at(-1);
    const reference = window.tsmpTopics?.[language]?.[shortName];
    const iconHelp = symbol('help','_Help');
    let help = iconHelp;
    if (reference) {
      help = el('a','wi-symbol wi-reference');
      help.href = reference;
      help.target = '_blank';
      help.rel = 'noopener';
      help.title = shortName + ' · ' + ({ko:'문서 열기',en:'Open documentation',ja:'ドキュメントを開く'})[language];
      help.setAttribute('aria-label',help.title);
      help.onclick = e => e.stopPropagation();
      help.append(iconHelp);
    } else iconHelp.title='Open Reference · Unity Editor';
    const presets = symbol('presets','Preset.Context');
    presets.title='Presets · Unity Editor';
    actions.dataset.symbol='_Menu';
    header.append(title,help,presets,actions);
    if (type==='UnityEngine.Material' && shader) {
      header.classList.add('wi-material');
      const row = el('div','wi-shader');
      const field = el('select','wi-select');
      field.setAttribute('aria-label','Shader');
      field.add(new Option(shader,shader));
      field.disabled = true;
      const edit = button('wi-shader-edit','Edit Shader','Edit...');
      edit.disabled = true;
      edit.title = field.title = shell.shader;
      const options=button('wi-shader-options','Material options');
      options.setAttribute('aria-haspopup','menu');
      row.append(el('span','wi-shader-label','Shader'),field,edit,options);
      header.append(row);
    }
    section.append(header, contents);
    scroll.append(section);
  });
  if (!components.length) scroll.append(el('p', 'wi-empty', shell.noComponents));
  if (!standalone) {
    const footer = el('div', 'wi-footer');
    const add = button('wi-add', 'Add Component', 'Add Component');
    add.title = shell.add;
    add.disabled = true;
    footer.append(add);
    scroll.append(footer);
  }
  root.append(scroll);
  // 2022's label column follows the inner scroll viewport. Unity 6
  // measures from the full inspector, even when the scrollbar is visible.
  const classic=document.documentElement.dataset.profile==='2022';
  const sizes=new ResizeObserver(([entry])=>{
    const width=entry.contentRect.width;
    if(width>0){
      root.style.setProperty('--panel-split',(Math.round(width*.415)-(classic?1:0))+'px');
      root.style.setProperty('--panel-width-split',Math.round(root.clientWidth*.415)+'px');
    }
  });
  sizes.observe(classic?scroll:root);
  root.dispose=()=>sizes.disconnect();
  return root;
}
