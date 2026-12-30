import {layer,limit,place} from './popups.js';
import {openMenu} from './context.js';
import {el} from './object.js';

const modes=['byte','float','hsv'];
// Session-only starter chips. No user-owned Unity library is exported.
const libraries=new Map([['Default',['00AAFF','B266FF','00CC99','19B224','3366AA']
  .map((hex,i)=>({name:'Swatch '+(i+1),color:fromHex(hex)}))]]);
let library='Default',listMode=false;
let prefs={};
export function configureColors(settings){
  prefs={mode:0,hdrMode:0,presets:true,...settings};
}
const byte=x=>Math.round(limit(x)*255);
const gamma=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const display=(rgb,hdr=false)=>'#'+rgb.slice(0,3).map(v=>byte(hdr?gamma(v):v).toString(16).padStart(2,'0')).join('').toUpperCase();
const decimal=x=>String(+x.toFixed(5));
function fromHex(text){
  return text.replace(/^#/,'').match(/../g).map(s=>parseInt(s,16)/255);
}
function hsv([r,g,b],last=0){
  const v=Math.max(r,g,b),d=v-Math.min(r,g,b);
  let h=last;
  if(d>1e-9)h=((r===v?(g-b)/d:g===v?(b-r)/d+2:(r-g)/d+4)+6)%6/6;
  return [h,v?d/v:0,v];
}
function rgb([h,s,v]){
  return [5,3,1].map(n=>{const k=(n+h*6)%6;return v*(1-s*Math.max(0,Math.min(k,4-k,1)));});
}
function button(name,label=''){
  const control=el('button','',label);
  control.type='button';
  control.setAttribute('aria-label',name);
  control.title=name;
  return control;
}
function drag(node,handler){
  node.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('button,input,select')||!e.isPrimary)return;
    e.preventDefault();
    node.setPointerCapture(e.pointerId);
    const rect=node.getBoundingClientRect();
    const move=p=>handler(limit((p.clientX-rect.left)/rect.width),limit((p.clientY-rect.top)/rect.height),p,e,rect);
    node.onpointermove=move;
    node.onlostpointercapture=()=>{node.onpointermove=null;};
    move(e);
  });
}
function textField(label,cls){
  const input=el('input',cls);
  input.type='text';input.autocomplete='off';input.spellcheck=false;
  input.setAttribute('aria-label',label);
  input.onfocus=()=>input.select();
  return input;
}
function setText(input,value){
  if(document.activeElement!==input&&input.value!==value)input.value=value;
}

export function openColor(anchor,command,change){
  if(anchor.getAttribute('aria-expanded')==='true')return;
  const hdr=!!command.hdr, hasAlpha=command.value.length>=4&&command.showAlpha!==false;
  const original=[...command.value];
  const wrap=el('div','wi-color-window');
  wrap.setAttribute('role','dialog');
  const title=hdr?'HDR Color':'Color';
  wrap.setAttribute('aria-label',title);
  const bar=el('div','wi-color-title',title);
  const exit=button('Close','×');
  bar.append(exit);
  const body=el('div','wi-color-body');
  body.dataset.hdr=String(hdr);
  wrap.append(bar,body);
  const handle=layer(anchor,wrap,cancel=>{
    if(cancel&&anchor.isConnected)change(original);
  });
  if(!handle)return;
  const {close}=handle;
  exit.onclick=()=>close();
  drag(bar,(_x,_y,e,start,rect)=>place(wrap,rect.x+e.clientX-start.clientX,rect.y+e.clientY-start.clientY));
  const top=el('div','wi-color-preview'),drop=button('Pick a color from the screen');
  const old=button('Restore original color'),sample=button('Current color');
  top.append(drop,old,sample);
  const ring=el('div','wi-color-ring');
  const dial=el('div','wi-hue-knob'),pad=el('div','wi-sv'),dot=el('div','wi-sv-knob');
  ring.append(dial,pad);pad.append(dot);
  const selector=el('select','wi-color-mode');
  selector.setAttribute('aria-label','Color mode');
  for(const [i,t] of ['RGB 0-255',hdr?'RGB 0-Inf':'RGB 0-1.0','HSV'].entries())selector.add(new Option(t,modes[i]));
  selector.value=modes[prefs[hdr?'hdrMode':'mode']]||'byte';
  selector.onchange=()=>{prefs[hdr?'hdrMode':'mode']=selector.selectedIndex;paint();};
  body.append(top,ring,selector);
  let base,wheel,alpha,stops,stopMax=10;
  function assign(value){
    const c=value.slice(0,3).map(v=>Math.max(0,v)),max=Math.max(...c);
    stops=hdr&&max>0&&(max>1||max<1/255)?Math.log2(max*255/191):0;
    stopMax=Math.max(stopMax,Math.abs(stops));
    base=c.map(x=>limit(x/2**stops));alpha=value[3]??1;
    wheel=hsv(base);
  }
  assign(original);
  function value(){
    const result=base.map(v=>v*2**stops);
    if(original.length>=4)result.push(alpha);
    return result;
  }
  function update(){
    const next=value(),actual=change(next);
    if(Array.isArray(actual)&&actual.some((n,i)=>Math.abs(n-next[i])>1e-5))assign(actual);
    paint();
  }
  function setWheel(h,s,v){
    wheel=[limit(h),limit(s),limit(v)];base=rgb(wheel);update();
  }
  function setRGB(c){base=c;wheel=hsv(base,wheel[0]);update();}
  old.onclick=()=>{assign(original);update();};
  sample.onclick=()=>{if(!hdr){hex.focus();hex.select();}};
  drop.disabled=!window.EyeDropper;
  drop.onclick=async()=>{
    try{
      const result=await new EyeDropper().open();
      if(!wrap.isConnected)return;
      const rgb=fromHex(result.sRGBHex);
      stops=0;setRGB(hdr?rgb.map(linear):rgb);
    }catch{/* Sampling can be cancelled by the user. */}
  };
  drag(ring,(x,y)=>setWheel((Math.atan2(.5-y,x-.5)/(2*Math.PI)+1)%1,wheel[1],wheel[2]));
  pad.onpointerdown=e=>e.stopPropagation();
  drag(pad,(x,y)=>setWheel(wheel[0],x,1-y));
  function channelValue(i){
    if(i===4)return stops;
    const mode=selector.value;
    const x=i===3?alpha:mode==='hsv'?wheel[i]:base[i];
    if(mode==='byte')return byte(x);
    if(mode==='hsv')return Math.round(x*(i===0?360:100));
    return x*(i===3?1:2**stops);
  }
  function setChannel(i,n){
    if(!Number.isFinite(n))return;
    const mode=selector.value;
    const normalized=limit(n/(mode==='byte'?255:mode==='hsv'?(i===0?360:100):1));
    if(i===4){stops=limit(n,-32,32);stopMax=Math.max(stopMax,Math.abs(stops));update();}
    else if(i===3){alpha=normalized;update();}
    else if(mode==='hsv'){const w=wheel.slice();w[i]=normalized;setWheel(...w);}
    else if(mode==='float'&&hdr){
      const next=value();next[i]=limit(n,0,65504);assign(next);update();
    }else{const c=base.slice();c[i]=normalized;setRGB(c);}
  }
  function channel(i){
    const row=el('div','wi-color-channel');
    const name=el('span','wi-color-name'),track=el('div','wi-color-track');
    const marker=el('div','wi-color-marker');
    const input=textField('','wi-color-number');
    input.inputMode='decimal';
    if(i===4)row.classList.add('wi-color-intensity');
    track.append(marker);row.append(name,track,input);body.append(row);
    drag(track,x=>{
      if(i===4)setChannel(4,(x*2-1)*stopMax);
      else if(i===3){alpha=x;update();}
      else if(selector.value==='hsv'){
        const w=wheel.slice();w[i]=x;setWheel(...w);
      }else{
        const c=base.slice();c[i]=selector.value==='byte'?byte(x)/255:x;setRGB(c);
      }
    });
    let startValue;
    drag(name,(_x,_y,e,start)=>{
      if(e===start)startValue=channelValue(i);
      setChannel(i,startValue+(e.clientX-start.clientX)*(i===4?.1:selector.value==='float'?.01:1));
    });
    input.oninput=()=>{if(input.value.trim()!=='')setChannel(i,Number(input.value));};
    input.onblur=()=>{input.value=decimal(channelValue(i));};
    input.onkeydown=e=>{
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();
        setChannel(i,channelValue(i)+(e.key==='ArrowUp'?1:-1)*(i===4?.1:selector.value==='float'?.01:1));
        input.value=decimal(channelValue(i));
      }
    };
    return {name,track,marker,input,i};
  }
  const channels=[0,1,2,...(hasAlpha?[3]:[])].map(channel);
  const hex=textField('Hexadecimal','wi-color-hex');
  const levels=[];
  if(!hdr){
    const field=el('label','wi-hex-row');
    field.append(el('span','wi-hex-label','Hexadecimal'),hex);body.append(field);
    hex.maxLength=9;
    function readHex(commit){
      let s=hex.value.trim().replace(/^#/,'');
      if(commit&&/^[0-9a-f]{3,4}$/i.test(s))s=s.split('').map(c=>c+c).join('');
      if(!/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s))return;
      const c=fromHex(s);
      if(hasAlpha&&c.length===4)alpha=c[3];
      setRGB(c.slice(0,3));
    }
    hex.oninput=()=>readHex(false);
    hex.onblur=()=>{if(hex.value.length<6)readHex(true);hex.value=display(base).slice(1);};
  }else{
    channels.push(channel(4));
    const row=el('div','wi-exposure');
    for(let i=-2;i<=2;i++){
      const stop=button('Exposure '+i,i>0?'+'+i:i<0?String(i):'');
      stop.onclick=()=>setChannel(4,stops+i);
      row.append(stop);levels.push(stop);
    }
    body.append(row);
  }
  function swatchButton(c,label){
    const b=button(label);b.style.backgroundColor=display(c);
    b.onclick=()=>{assign([...c.slice(0,3),hasAlpha?c[3]??1:alpha]);update();};
    return b;
  }
  function fold(text,key,grid){
    const row=el('div','wi-color-fold');
    const toggle=button(text,text);
    const expand=()=>{
      grid.hidden=!prefs[key];
      toggle.setAttribute('aria-expanded',String(!grid.hidden));
    };
    toggle.onclick=()=>{prefs[key]=!prefs[key];expand();place(wrap,wrap.offsetLeft,wrap.offsetTop);};
    expand();row.append(toggle);body.append(row,grid);return row;
  }
  if(prefs.colors?.length){
    const grid=el('div','wi-color-defaults');
    for(const [name,rgba] of prefs.colors)grid.append(swatchButton(fromHex(rgba),name));
    fold('Defaults','defaults',grid);
  }
  const chips=el('div','wi-color-chips');
  const chipTitle=fold('Swatches','presets',chips);
  const options=button('Swatch options');
  options.className='wi-swatch-options';
  chipTitle.append(options);
  // Edits live in this viewer session. No personal Unity preset library is read.
  function currentSwatch(){return [...value().slice(0,3),alpha];}
  function paintChips(){
    const swatches=libraries.get(library);
    chips.classList.toggle('wi-color-list',listMode);
    chips.replaceChildren(...swatches.map((item,i)=>{
      const b=swatchButton(item.color,item.name);
      if(listMode)b.append(el('span','wi-swatch-name',item.name));
      b.oncontextmenu=e=>openMenu(b,[
        {label:'Replace',action:()=>{item.color=currentSwatch();paintChips();}},
        {label:'Delete',action:()=>{swatches.splice(i,1);paintChips();}},
        {label:'Rename',action:()=>editName(b,item.name,text=>{item.name=text;})},
        {label:'Move To First',disabled:i===0,action:()=>{
          swatches.splice(i,1);swatches.unshift(item);paintChips();
        }}
      ],e);
      return b;
    }));
    const add=button('Add current color to swatches');
    add.className='wi-add-swatch';
    add.style.setProperty('--chip',display(base,hdr));
    add.onclick=()=>{swatches.push({name:'Swatch '+(swatches.length+1),color:currentSwatch()});paintChips();};
    chips.append(add);
    // List view or a newly wrapped row can grow a previously short window.
    // Keep the caption and scrollable area inside the available viewport.
    place(wrap,wrap.offsetLeft,wrap.offsetTop);
  }
  function editName(anchor,previous,commit){
    const dialog=el('div','wi-swatch-rename');
    const input=textField(previous?'Rename preset':'New library name','wi-color-rename');
    dialog.append(input);
    const {close}=layer(anchor,dialog,cancel=>{
      const name=input.value.trim();
      if(!cancel&&name){commit(name);paintChips();}
    });
    input.value=previous;
    input.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();e.stopPropagation();close();}
    };
    const rect=anchor.getBoundingClientRect();
    place(dialog,rect.x,rect.bottom);
    input.focus();
  }
  options.onclick=()=>openMenu(options,[
    {label:'Grid',checked:!listMode,action:()=>{listMode=false;paintChips();}},
    {label:'List',checked:listMode,action:()=>{listMode=true;paintChips();}},
    null,
    ...Array.from(libraries.keys(),name=>({label:name,checked:library===name,action:()=>{library=name;paintChips();}})),
    null,
    {label:'Create New Library...',action:()=>editName(options,'',name=>{
      if(!libraries.has(name))libraries.set(name,[]);
      library=name;
    })},
    null,
    {label:'Reveal Current Library Location',disabled:true}
  ]);
  paintChips();
  function gradient(i){
    const normalized=base.map(v=>byte(v)/255);
    // ColorMutator uses the 8-bit base color for 1D sliders, including
    // HDR. Apply the display transfer curve only after interpolating in
    // that linear space. The first few samples cover its steep dark end.
    const tint=c=>display(c.map(v=>(hdr?gamma(v):v)*256/255));
    if(i===3)return 'linear-gradient(to right,transparent,'+tint(normalized)+')';
    const points=hdr?[0,1/256,1/128,1/64,1/32,1/16]:[0];
    for(let n=1;n<=12;n++)points.push(n/12);
    const stops=points.map(t=>{
      const c=(selector.value==='hsv'?wheel:normalized).slice();c[i]=t;
      if(selector.value==='hsv'&&i===0){c[1]=1;c[2]=1;}
      return tint(selector.value==='hsv'?rgb(c):c)+' '+(100*t)+'%';
    });
    return 'linear-gradient(to right,'+stops.join(',')+')';
  }
  let paintedHue;
  function paint(){
    const [h,s,v]=wheel;
    const polar=h*Math.PI*2;
    dial.style.left=Math.round(108+96*Math.cos(polar))+'px';
    dial.style.top=Math.round(108-96*Math.sin(polar))+'px';
    dial.style.setProperty('--hue',display(rgb([h,1,1]),hdr));
    const [r,g,b]=base.map(linear);
    dot.style.setProperty('--knob',gamma(.2126*r+.7152*g+.0722*b)>.5?'black':'white');
    dot.style.left=Math.round(s*106)+'px';dot.style.top=Math.round((1-v)*106)+'px';
    if(h!==paintedHue){
      paintedHue=h;
      const hue=rgb([h,1,1]);
      pad.style.backgroundColor=display(hue);
      if(hdr){
        // Interpolate saturation and value before linear-to-display conversion.
        const box=document.createElement('canvas');box.width=box.height=106;
        const context=box.getContext('2d');
        const pixels=context.createImageData(106,106);
        for(let y=0;y<106;y++)for(let x=0;x<106;x++){
          const i=4*(y*106+x),s=(x+.5)/106,v=1-(y+.5)/106;
          for(let j=0;j<3;j++)pixels.data[i+j]=byte(gamma((1+(hue[j]-1)*s)*v));
          pixels.data[i+3]=255;
        }
        context.putImageData(pixels,0,0);
        pad.style.backgroundImage='url("'+box.toDataURL()+'")';
      }
    }
    const chip=(button,rgb,opacity)=>{
      button.style.backgroundColor=rgb;
      const color=rgb+byte(opacity).toString(16).padStart(2,'0');
      button.style.backgroundImage=opacity<1?'linear-gradient('+color+','+color+'),var(--checker)':'';
    };
    chip(old,display(original,hdr),original[3]??1);
    const color=display(value(),hdr);
    chip(sample,color,alpha);
    chips.querySelector('.wi-add-swatch').style.setProperty('--chip',display(base,hdr));
    for(const {name,track,marker,input,i} of channels){
      name.textContent=i===4?'Intensity':(selector.value==='hsv'?'HSVA':'RGBA')[i];
      input.setAttribute('aria-label',name.textContent);
      setText(input,decimal(channelValue(i)));
      const offset=i===4?stops/(2*stopMax)+.5:i===3?alpha:selector.value==='hsv'?wheel[i]:byte(base[i])/255;
      // Unity slides each thumb between its half-width insets.
      marker.style.left=Math.round(i===4?5+offset*97:3+offset*141)+'px';
      if(i!==4)track.style.setProperty('--gradient',gradient(i));
    }
    if(!hdr)setText(hex,display(base).slice(1));
    levels.forEach((b,i)=>{
      const c=value().slice(0,3).map(x=>x*2**(i-2));
      b.style.backgroundColor=display(c,true);
      b.style.color=gamma(c[0])*.3+gamma(c[1])*.59+gamma(c[2])*.11>.5?'#333':'#ddd';
    });
  }
  wrap.onkeydown=e=>{
    if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();e.target.blur();wrap.focus({preventScroll:true});}
    else if(e.key==='Enter'&&e.target===wrap)close();
    else if(e.key==='Tab'){
      const controls=[...wrap.querySelectorAll('input,select,button:not(:disabled)')].filter(n=>n.getClientRects().length);
      if(e.shiftKey&&e.target===controls[0]){e.preventDefault();controls.at(-1)?.focus();}
      else if(!e.shiftKey&&e.target===controls.at(-1)){e.preventDefault();controls[0]?.focus();}
    }
  };
  paint();
  const rect=anchor.getBoundingClientRect(),w=wrap.offsetWidth;
  const x=rect.right+w+6<=innerWidth?rect.right+6:rect.left-w-6>=0?rect.left-w-6:rect.right-w;
  place(wrap,x,Math.min(rect.top,innerHeight-wrap.offsetHeight-6));
}
