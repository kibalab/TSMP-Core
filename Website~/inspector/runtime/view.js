import { el, button, check, number, dragLabel, symbol } from './object.js';

import { openColor } from './color-picker.js';
import {shell} from './shell.js';

const axisNames = ['X','Y','Z','W'];
const unit = n => Math.max(0, Math.min(1, Number(n) || 0));
const integer = type => /^(?:u?int\d*|byte|sbyte|u?short|u?long)$/i.test(type);
function normalize(command, value) {
  const min = command.min ?? (integer(command.type) ? -2147483648 : -Infinity);
  const max = command.max ?? (integer(command.type) ? 2147483647 : Infinity);
  return Math.max(min, Math.min(max, integer(command.type) ? Math.trunc(value) : value));
}

function editing(input, value) {
  // Keep incomplete keyboard input during unrelated edits in other components.
  if(typeof value==='number'&&Number.isFinite(value)&&!Number.isInteger(value)&&Math.fround(value)===value){
    // Shortest decimal that round-trips to the serialized Single.
    for(let digits=1;digits<=9;digits++){
      const n=Number(value.toPrecision(digits));
      if(Math.fround(n)===value){value=n;break;}
    }
  }
  if (input !== document.activeElement) input.value = value == null ? '' : String(value);
}

// IMGUI draws 2D handles inside a painted Rect. Keep the actual GUI.Button
// and GUI.Toggle hit areas focusable while scaling their shared drawing.
function makeSurface(initial, edit) {
  const box=el('div','im-row im-surface');
  const layer=el('div','im-handles');
  const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
  const picture=svg('svg');
  const color=([r,g,b,a])=>'rgba('+[r*255,g*255,b*255,a].join(',')+')';
  picture.setAttribute('aria-hidden','true');
  layer.append(picture);
  box.append(layer);
  let current=initial;
  const controls=initial.controls.map((c,i)=>{
    let item,input;
    if(c.kind==='check'){
      item=el('label','im-handle-toggle');
      input=check(c.label,c.value,value=>edit(current.controls[i],value));
      item.append(input,el('span','im-caption',c.label));
    }else{
      const plain=c.style==='none';
      input=item=button(plain?'im-handle-hit':'im-button',c.label,plain?'':c.label);
      item.onclick=()=>edit(current.controls[i],true);
    }
    item.title=c.tip||c.label;
    layer.append(item);
    return {item,input};
  });
  return {box,update(command){
    current=command;
    const [x,y,w,h]=command.rect;
    layer.style.aspectRatio=w+' / '+h;
    layer.style.maxWidth=w+'px';
    box.style.background=color(command.color);
    picture.setAttribute('viewBox',command.rect.join(' '));
    picture.replaceChildren(...command.shapes.map(s=>{
      const node=svg(s.kind);
      if(s.kind==='circle'){
        node.setAttribute('cx',s.x);
        node.setAttribute('cy',s.y);
        node.setAttribute('r',s.r);
      }else{
        node.setAttribute('points',s.points.join(' '));
        node.setAttribute('stroke-width',s.width);
      }
      node.setAttribute('fill',s.fill?color(s.color):'none');
      if(!s.fill)node.setAttribute('stroke',color(s.color));
      return node;
    }));
    controls.forEach(({item,input},i)=>{
      const c=command.controls[i], [cx,cy,cw,ch]=c.rect;
      input.disabled=!!c.disabled;
      if(c.kind==='check')input.checked=!!c.value;
      const pos=item.style;
      // Keep labelled controls readable along the outer edges. Transparent
      // handles use the exact same coordinate transformation as the SVG.
      if(c.style==='none'){
        pos.left=(cx-x)/w*100+'%';pos.top=(cy-y)/h*100+'%';
        pos.width=cw/w*100+'%';pos.height=ch/h*100+'%';
      }else{
        pos.width=cw+'px';pos.height=ch+'px';
        pos.left=cx-x<w/2?cx-x+'px':'auto';pos.right=cx-x<w/2?'auto':w-cx+x-cw+'px';
        pos.top=cy-y<h/2?cy-y+'px':'auto';pos.bottom=cy-y<h/2?'auto':h-cy+y-ch+'px';
      }
    });
  }};
}

function makeRow(initial, edit) {
  if(initial.kind==='surface')return makeSurface(initial,edit);
  const {kind, label = ''} = initial;
  const box = el('div', 'im-row im-' + kind);
  const name = label || initial.key || kind;
  let current = initial;
  const change = (value, op) => edit(current, value, op);
  const sync = [];
  const disabled = () => current.disabled || current.readOnly;
  const connect = (input, update) => {
    sync.push(c => {
      input.disabled = !!disabled();
      update?.(c);
    });
    return input;
  };
  const normal = (value, commit) => number(name, value, n => commit(normalize(current,n)), integer(initial.type) ? 1 : .1);
  const action = (label, handler, cls = '') => {
    const item = button('im-button ' + cls, label || name, label);
    item.onclick = handler;
    return connect(item);
  };
  const caption = () => {
    const node = el('span', 'im-caption', initial.caption ?? label);
    box.append(node);
    return node;
  };
  const field = () => {
    box.classList.add('im-field');
    const title = caption();
    const slot = el('div', 'im-slot');
    box.append(slot);
    return {slot, title};
  };

  if(kind==='array-footer'){
    box.className='im-line im-array-footer';
    for(const [key,delta,text,hint] of [['add',1,'+','Add element'],['remove',-1,'−','Remove last element']]){
      const slot=el('div','im-action');
      slot.dataset.key=initial.key+'.'+key;
      const btn=button('im-button',hint,text);
      btn.style.width='28px';
      btn.onclick=()=>edit(current.array,current.array.count+delta,'resize');
      sync.push(c=>btn.disabled=c.array.disabled||(delta>0?c.array.count>=2048:!c.array.count));
      slot.append(btn);box.append(slot);
    }
  }else if (kind === 'tabs') {
    box.setAttribute('role', 'tablist');
    box.setAttribute('aria-label', name);
    (initial.options || []).forEach((text,i,list) => {
      const item = action(text, () => change(i), 'im-tab');
      item.setAttribute('role', 'tab');
      item.onkeydown = e => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
        e.preventDefault();
        const index = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 :
          (i + (e.key === 'ArrowLeft' ? -1 : 1) + list.length) % list.length;
        change(index);
        box.children[index]?.focus();
      };
      sync.push(c => {
        item.tabIndex = c.value === i ? 0 : -1;
        item.setAttribute('aria-selected', String(c.value === i));
      });
      box.append(item);
    });
  } else if (kind === 'button') {
    box.className = 'im-row im-action';
    const item = action(label, () => change(true));
    if(initial.requires){item.dataset.requires=initial.requires;item.title=initial.tip;}
    if (initial.icon) {
      item.setAttribute('aria-label',initial.tip || initial.icon);
      item.title = initial.tip || initial.icon;
      item.dataset.icon = initial.icon;
      item.dataset.symbol = initial.icon;
    }
    if (initial.width > 0) item.style.width = initial.width + 'px';
    if (initial.height > 0) item.style.height = initial.height + 'px';
    box.append(item);
  } else if (kind === 'paint') {
    sync.push(c=>{
      const [r,g,b,a]=c.color;
      box.style.backgroundColor='rgba('+[r*255,g*255,b*255,a].join(',')+')';
      box.style.height=Math.max(0,c.height)+'px';
      if(c.padding)box.style.margin=(c.padding/2)+'px -4px '+(c.padding/2)+'px -2px';
    });
  } else if (kind === 'space') {
    box.style.height = Math.max(0, initial.height ?? 6) + 'px';
  } else if (['header','help','label','error'].includes(kind)) {
    box.classList.add('im-' + String(initial.style || 'plain').replace(/\W/g, ''));
    const text = el('span','im-message');
    box.append(text);
    sync.push(c => {
      const value = c.display ?? c.value;
      text.textContent = c.label || '';
      if (value != null && String(value) !== c.label) {
        if (c.label) text.append('  ');
        text.append(String(value));
      }
    });
  } else if (kind === 'array' || kind === 'fold') {
    const item = action(label, () => change(!current.value), 'im-fold-toggle');
    sync.push(c => {
      // Read-only sections may still be opened for inspection.
      item.disabled = false;
      item.setAttribute('aria-expanded', String(!!c.value));
    });
    box.append(item);
    if(initial.help)box.append(symbol('help','_Help'));
    if(initial.types?.length){
      const select=el('select','wi-select im-managed');
      select.setAttribute('aria-label',name+' Type');
      select.add(new Option('None',''));
      for(const type of initial.types)select.add(new Option(type.split(/[.+]/).at(-1),type));
      select.onchange=()=>change(select.value,'managed');
      box.append(connect(select,c=>select.value=c.managedType||''));
    }
    if (kind === 'array' && initial.count != null) {
      const size = number(name + ' Size', initial.count, value => {
        const count = Math.max(0, Math.min(current.max ?? 10000, Math.trunc(value)));
        return change(count, 'resize')?.count ?? count;
      }, 1);
      size.classList.add('im-length');
      box.append(connect(size, c => editing(size, c.count)));
    }
  } else if (kind === 'vector') {
    const {slot,title} = field();
    if (initial.linked != null) {
      const lock = button('im-proportions', 'Constrain Proportions');
      lock.onclick = () => change({ linked:!current.linked });
      title.classList.add('im-linked');
      title.append(connect(lock,c => lock.setAttribute('aria-pressed',String(c.linked))));
    }
    const values = initial.value ?? [];
    for (let i=0; i < values.length; i++) {
      const axis = initial.axes?.[i] || axisNames[i] || String(i);
      const tag = el('span', 'im-axis', axis);
      const input = number(name + ' ' + axis, values[i], n => {
        const next = current.value.slice();
        next[i] = normalize(current,n);
        return change(next)?.value?.[i] ?? next[i];
      }, integer(initial.type) ? 1 : .1);
      dragLabel(tag, input, integer(initial.type) ? 1 : .03);
      slot.append(tag, connect(input, c => editing(input,c.value[i])));
    }
    slot.style.setProperty('--axes', values.length);
  } else if (kind === 'texture') {
    const pick=el('select','im-tex-select');
    pick.setAttribute('aria-label',name+' Texture');
    for(const [i,text] of initial.options.entries())pick.add(new Option(text,String(i)));
    pick.onchange=()=>change(Number(pick.value));
    const select=el('span','im-tex-pick');
    const text=el('span','im-tex-name');
    select.append(text,connect(pick,c=>{
      pick.value=String(c.value);
      text.replaceChildren(...(c.value?[c.options[c.value]]:['None','(Texture)']).map(line=>el('span','im-tex-line',line)));
      const preview=/^data:image\/png;base64,[\w+/]+=*$/.test(c.preview||'');
      select.style.backgroundImage=preview?'url("'+c.preview+'")':'';
      text.hidden=preview;
      box.classList.toggle('im-assigned',!!c.value);
      select.title=c.options[c.value];
    }));
    if(initial.style==='large')select.append(el('span','im-tex-button','Select'));
    box.append(select,el('span','im-caption',label));
  } else if (kind === 'color') {
    const {slot} = field();
    const picker = el('input', 'im-color-picker');
    picker.type = 'color';
    picker.setAttribute('aria-haspopup','dialog');
    picker.onclick=e=>{
      e.preventDefault();
      if(!disabled())openColor(picker,current,rgba=>change(rgba)?.value);
    };
    picker.setAttribute('aria-label',name);
    picker.oninput = () => {
      const rgb = picker.value.match(/[\da-f]{2}/gi).map(x => parseInt(x,16) / 255);
      if (current.value.length >= 4) rgb.push(current.value[3]);
      change(rgb);
    };
    slot.append(connect(picker, c => {
      const hex = c.value.slice(0,3).map(v => Math.round(unit(v)*255).toString(16).padStart(2,'0')).join('');
      if (picker.value !== '#' + hex) picker.value = '#' + hex;
      picker.style.setProperty('--alpha', (unit(c.value[3] ?? 1) * 100) + '%');
    }));
    if (initial.value.length >= 4 && initial.showAlpha!==false) {
      const alpha = number(name + ' Alpha', initial.value[3], v => {
        const rgba = [...current.value.slice(0,3), unit(v)];
        return change(rgba)?.value?.[3] ?? rgba[3];
      }, .01);
      const tag = el('span','im-axis','A');
      dragLabel(tag,alpha,.01);
      alpha.classList.add('im-scalar');
      slot.append(tag,connect(alpha,c => editing(alpha,c.value[3])));
    }
  } else if (kind === 'number' || kind === 'slider') {
    const {slot,title} = field();
    if (kind === 'slider') {
      const slider = el('input', 'im-range');
      slider.type = 'range';
      slider.step = integer(initial.type) ? '1' : 'any';
      slider.setAttribute('aria-label', name + ' slider');
      // Unity's PowerSlider maps both signed endpoints through the
      // inverse power. Keep the adjacent number field in shader units.
      const transform = (x,power) => Math.sign(x) * Math.abs(x) ** power;
      const exponent = c => c.power > 0 && Number.isFinite(c.power) ? c.power : 1;
      slider.oninput = () => change(normalize(current,transform(slider.valueAsNumber,exponent(current))));
      slot.append(connect(slider,c => {
        const inverse = 1/exponent(c);
        slider.min = String(transform(c.min ?? 0,inverse));
        slider.max = String(transform(c.max ?? 1,inverse));
        slider.value = String(transform(c.value,inverse));
      }));
    }
    const input = normal(initial.value, n => change(n)?.value ?? n);
    if (kind === 'slider') input.classList.add('im-scalar');
    dragLabel(title,input, integer(initial.type) ? 1 : .03);
    slot.append(connect(input,c => editing(input,c.value)));
  } else if (kind === 'check') {
    const {slot, title} = field();
    const toggle = check(name, initial.value, next => change(next));
    title.onclick = () => toggle.click();
    slot.append(connect(toggle, c => toggle.checked = !!c.value));
  } else if (kind === 'select' || kind === 'object' || kind === 'popup') {
    const {slot} = field();
    const pick = el('select', 'wi-select');
    pick.setAttribute('aria-label',name);
    for (const [i, option] of (initial.options ?? []).entries()) pick.add(new Option(option, String(i)));
    pick.onchange = () => change(Number(pick.value));
    slot.append(connect(pick,c => {
      if(kind==='object'){
        slot.classList.toggle('has-reference',!!c.reference);
        if(c.icon)slot.dataset.symbol=c.icon;else delete slot.dataset.symbol;
      }
      const missing = c.value == null || c.value < 0 || c.value >= (c.options?.length ?? 0);
      if (pick.options.length > (c.options?.length ?? 0)) pick.remove(pick.options.length-1);
      if (missing) {
        const empty = new Option(String(c.display ?? 'None'), '');
        empty.disabled = true;
        pick.add(empty);
      }
      pick.value = missing ? '' : String(c.value);
      pick.disabled ||= !c.options?.length;
    }));
  } else if (kind === 'text') {
    const {slot} = field();
    const input = el(initial.multiline ? 'textarea' : 'input','wi-text');
    if (initial.multiline) input.style.height = (initial.height || 64) + 'px';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label',name);
    input.onblur = () => {
      if (!input.isConnected || disabled()) return;
      if (input.value !== String(current.value ?? '')) change(input.value);
    };
    input.onkeydown = e => {
      if (e.isComposing) return;
      if (e.key === 'Escape') input.value = current.value ?? '';
      if ((e.key === 'Enter' && !initial.multiline) || e.key === 'Escape') {
        e.preventDefault();
        input.blur();
      }
    };
    slot.append(connect(input, c => editing(input,c.value)));
  } else {
    box.classList.add('im-help');
    box.textContent = shell.unsupported+' · ' + (label || kind);
  }

  box.dataset.kind = kind;
  if(initial.style && typeof initial.style==='string')box.dataset.style=initial.style;
  if (initial.key != null) box.dataset.key = initial.key;
  if (label) box.dataset.label = label;
  return {box, update(command) {
    current = command;
    box.classList.toggle('im-disabled', !!disabled());
    box.style.setProperty('--depth', String(Math.max(0, command.indent || 0)));
    box.title = command.tip || label;
    box.dataset.index = command.index;
    for (const update of sync) update(command);
  }};
}

// Commands may change position when an editor branches. Reuse controls that
// keep their shape so pointer capture and keyboard focus survive a repaint.
function* layout(commands) {
  // The list footer operates on its parent SerializedProperty. It doesn't
  // consume OnInspectorGUI command indices, including in nested arrays.
  const pending=[];
  function* endLists(depth){
    while(pending.length&&pending.at(-1).indent>=depth){
      const array=pending.pop();
      yield {kind:'array-footer',key:array.key,indent:array.indent,array};
    }
  }
  // Consecutive EditorGUI controls can share a GetControlRect row, e.g.
  // a resizable number field followed by a button at the right edge.
  for(let i=0;i<commands.length;i++) {
    const first=commands[i];
    yield* endLists(first.indent??0);
    if(first.kind==='paint'&&first.shapes?.length){
      const [x,y,w,h]=first.rect;
      const controls=[];
      while(commands[i+1]?.rect&&['button','check'].includes(commands[i+1].kind)){
        const [cx,cy,cw,ch]=commands[i+1].rect;
        if(cx<x||cy<y||cx+cw>x+w||cy+ch>y+h)break;
        controls.push(commands[++i]);
      }
      yield {...first,kind:'surface',controls};
      continue;
    }
    if(first.footer&&first.value)pending.push(first);
    let last=first;
    while(last.rect && commands[i+1]?.rect && last.rect[1]===commands[i+1].rect[1]
        && last.rect[0]+last.rect[2]<=commands[i+1].rect[0]+0.01) {
      if(last===first)yield {kind:'begin',style:'positioned'};
      yield last;
      last=commands[++i];
    }
    yield last;
    if(last!==first)yield {kind:'end'};
  }
  yield* endLists(-1);
}

export function mountEditor(editor, onChange, onError) {
  const body = el('div','im-gui');
  let previous = new Map();
  function edit(command, value, op = 'set') {
    try {
      const result = editor.edit(command, value, op) ?? editor.commands;
      render(result);
      onChange(editor);
      const changed = result[command.index];
      return changed?.kind === command.kind && changed?.key === command.key ? changed : undefined;
    } catch (error) {
      onError(error);
      redraw();
      return command;
    }
  }
  function render(commands = editor.commands) {
    if(editor.material)body.dataset.material=editor.materialLayout;
    const locations = new Map([[body,0]]);
    const next = new Map();
    const occurrences = new Map();
    const parents = [body];
    for (const command of layout(commands)) {
      const c = command;
      if (c.kind === 'end') {
        if (parents.length > 1) parents.pop();
        continue;
      }
      const parent = parents.at(-1);
      const key = JSON.stringify([c.kind,c.key,c.label,c.type,c.style,c.hdr,c.showAlpha,c.showEyedropper,c.width,c.height,c.options,c.axes,c.icon,c.help,c.types,
        c.caption,c.linked != null,c.multiline,c.count != null,Array.isArray(c.value) && c.value.length,
        c.controls?.map(item=>[item.kind,item.style,item.label])]);
      const count = occurrences.get(key) || 0;
      occurrences.set(key, count + 1);
      const id = key + count;
      let item = previous.get(id);
      if (c.kind === 'begin') {
        item ??= {box:el('div',c.style === 'vertical' ? 'im-stack' : c.style === 'positioned' ? 'im-rect-line' : c.style === 'axes' ? 'im-axis-group' : 'im-line')};
        if(c.style?.startsWith('material-'))item.box.className='im-'+c.style;
        parents.push(item.box);
        locations.set(item.box,0);
      } else {
        item ??= makeRow(c,edit);
        item.update(c);
        if(c.hdr)item.box.dataset.hdr='true';
        if(c.showAlpha===false)item.box.dataset.noAlpha='true';
        if(c.kind==='color'&&editor.material&&c.showEyedropper!==false&&!item.box.querySelector('.im-color-tools')){
          const slot=item.box.querySelector('.im-slot');
          const tools=el('button','im-color-tools');
          tools.type='button';
          tools.title='Pick color';
          tools.setAttribute('aria-label',(c.label||c.key)+' eyedropper');
          tools.onclick=async()=>{
            const picker=slot.querySelector('.im-color-picker');
            if(!window.EyeDropper){picker.click();return;}
            try{
              const {sRGBHex}=await new EyeDropper().open();
              picker.value=sRGBHex;
              picker.dispatchEvent(new Event('input',{bubbles:true}));
            }catch{ /* cancelling a colour sample leaves the previous value */ }
          };
          slot.append(tools);
        }
        if(c.kind==='color'&&editor.material&&c.showEyedropper!==false)item.box.querySelector('.im-color-tools').disabled=!!(c.disabled||c.readOnly);
        if (c.rect) {
          const width=c.rect[2];
          item.box.style.flex=parent.classList.contains('im-rect-line')
            ? width<=44 ? '0 0 '+width+'px' : width+' 1 0'
            : '';
        }
      }
      next.set(id,item);
      const index = locations.get(parent);
      const old = parent.children[index];
      if (old !== item.box) parent.insertBefore(item.box,old ?? null);
      locations.set(parent,index + 1);
    }
    for (const [node,count] of locations) {
      while (node.childElementCount > count) node.lastElementChild.remove();
    }
    previous = next;
  }
  function redraw() {
    try {
      render(editor.run() ?? editor.commands);
    } catch (error) {
      previous.clear();
      body.replaceChildren(el('div','im-row im-error',String(error.message ?? error)));
      onError(error);
    }
  }
  redraw();
  return {body, redraw};
}
