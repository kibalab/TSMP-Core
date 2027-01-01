// The text remains in the DOM for editing, selection and accessibility.
// TextCore supplies glyph metrics and a fallback bitmap. When the matching
// editor font is available, supersample its outlines before compositing.
const printable = /^[\x20-\x7e]{1,180}$/;
const selector = [
  '.im-caption','.im-axis','.im-message','.wi-component-name','.wi-tag-label','.wi-layer-label','.wi-static-label',
  '.wi-color-name','.wi-color-mode','.wi-color-number','.wi-color-hex','.wi-hex-label',
  '.wi-color-fold button:first-child','.wi-dropdown[data-style=toolkit] [role=option]',
  '.im-tex-button','.im-tex-line','.wi-shader-label','.wi-shader-edit','input.wi-text','select.wi-select','.wi-add','.im-button:not([data-icon])'
].join(',');
function context(width,height,read=false) {
  const node=document.createElement('canvas');
  node.width=width;node.height=height;
  return node.getContext('2d',{willReadFrequently:read});
}
// A single 12 px alpha mask loses fine strokes when positioned on a
// fractional baseline. Re-sample the same bundled Inter outlines at a
// higher resolution. TextCore continues to supply positions and advances.
// The integral tables are made lazily per glyph, independent of UI content.
function coverageAtlas(face,size) {
  if(![10,12,13].includes(size) || ![...document.fonts].some(f=>
    f.status==='loaded' && f.family.replace(/['"]/g,'')==='Editor UI' && Number(f.weight)===face))return null;
  const scale=8, cell=(size+5)*scale, stride=cell+1;
  const ctx=context(cell,cell,true), cache=new Map();
  ctx.font=face+' '+(size*scale)+'px "Editor UI"';
  ctx.textBaseline='alphabetic';
  function glyph(ch){
    let sum=cache.get(ch);
    if(sum)return sum;
    ctx.clearRect(0,0,cell,cell);
    ctx.fillText(ch,2*scale,size*scale);
    const pixels=ctx.getImageData(0,0,cell,cell).data;
    sum=new Uint32Array(stride*stride);
    for(let y=0;y<cell;y++){
      let row=0;
      for(let x=0;x<cell;x++){
        row+=pixels[4*(y*cell+x)+3];
        sum[(y+1)*stride+x+1]=row+sum[y*stride+x+1];
      }
    }
    cache.set(ch,sum);
    return sum;
  }
  return (ch,x,base,alpha,w,h)=>{
    if(ch===' ')return;
    const sum=glyph(ch);
    const left=Math.round((x-2)*scale),top=Math.round((base-size)*scale);
    for(let y=Math.max(0,Math.floor(top/scale));y<h&&y*scale<top+cell;y++){
      const a=Math.max(y*scale-top,0)*stride,b=Math.min((y+1)*scale-top,cell)*stride;
      for(let i=Math.max(0,Math.floor(left/scale));i<w&&i*scale<left+cell;i++){
        const l=Math.max(i*scale-left,0),r=Math.min((i+1)*scale-left,cell);
        const value=sum[b+r]-sum[a+r]-sum[b+l]+sum[a+l];
        if(value>0)alpha[y*w+i]+=value/(scale*scale);
      }
    }
  };
}
async function loadAtlas(atlas){
  if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(atlas.src)||
     !Array.isArray(atlas.glyphs)||atlas.glyphs.length!==665)return;
  const image=new Image();
  image.src=atlas.src;
  await image.decode();
  if(image.width>1024||image.height>1024)return;
  const g=context(image.width,image.height);
  g.drawImage(image,0,0);
  const bitmap=g.getImageData(0,0,image.width,image.height).data;
  const face=atlas.face==='SemiBold'?600:400;
  const scale=100;
  const measure=context(1,1);
  measure.font=face+' '+(atlas.size*scale)+'px "Editor UI"';
  measure.fontKerning='normal';
  const widths=new Map();
  function width(s){
    if(!widths.has(s))widths.set(s,measure.measureText(s).width/scale);
    return widths.get(s);
  }
  const pairs=new Map();
  if(Array.isArray(atlas.kern)){
    for(let i=0;i+1<atlas.kern.length;i+=2)pairs.set(atlas.kern[i],atlas.kern[i+1]);
  }
  const kern=pairs.size?(a,b)=>pairs.get(a.charCodeAt(0)*128+b.charCodeAt(0))||0
    :(a,b)=>width(a+b)-width(a)-width(b);
  // Legacy IMGUI measures every glyph in whole pixels. Using the
  // fractional advances from modern editors here causes cumulative drift.
  const snap=document.documentElement.dataset.profile==='2022';
  return {atlas,bitmap,face,kern,snap,coverage:snap?null:coverageAtlas(face,atlas.size)};
}
function typeset(face,text,w,h,align,offset,base,ink,clip) {
  const {atlas,bitmap,kern}=face;
  const glyphs=atlas.glyphs;
  const positions=[];
  let pen=0;
  for(let i=0;i<text.length;i++){
    const k=(text.charCodeAt(i)-32)*7;
    if(i&&!face.snap)pen+=kern(text[i-1],text[i]);
    positions.push([k,pen]);
    pen+=face.snap?Math.round(glyphs[k+6]):glyphs[k+6];
  }
  let start=align==='center'?Math.floor(w/2)+offset-pen/2:align==='right'?w-pen-offset:offset;
  if(face.snap){
    if(align==='center' && pen%2!==0)start=Math.floor(start)-1;
    else start=Math.round(start);
    base=Math.round(base);
  }
  if(start<0||!clip&&start+pen>w+1)return '';
  const ctx=context(w,h);
  const pixels=ctx.createImageData(w,h);
  const alpha=new Float32Array(w*h);
  for(const [k,pos] of positions){
    if(face.coverage) {
      face.coverage(String.fromCharCode(k/7+32),start+pos,base,alpha,w,h);
      continue;
    }
    const x=start+pos+Math.floor(glyphs[k+4]),y=base-Math.ceil(glyphs[k+5]);
    const left=Math.floor(x),top=Math.floor(y),dx=x-left,dy=y-top;
    const ac=glyphs[k],ar=glyphs[k+1],gw=glyphs[k+2],gh=glyphs[k+3];
    if(gw>w+1||gh>h+1)continue;
    for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){
      const val=bitmap[4*((ar+j)*atlas.width+ac+i)+3];
      if(!val)continue;
      const xx=left+i,yy=top+j,t=yy*w+xx;
      if(xx>=0 && xx<w && yy>=0 && yy<h)alpha[t]+=val*(1-dx)*(1-dy);
      if(xx+1>=0&&xx+1<w&&yy>=0&&yy<h)alpha[t+1]+=val*dx*(1-dy);
      if(xx>=0&&xx<w&&yy+1>=0&&yy+1<h)alpha[t+w]+=val*(1-dx)*dy;
      if(xx+1>=0&&xx+1<w&&yy+1>=0&&yy+1<h)alpha[t+w+1]+=val*dx*dy;
    }
  }
  for(let i=0;i<alpha.length;i++)if(alpha[i]){
    const p=i*4;
    pixels.data[p]=ink[0];pixels.data[p+1]=ink[1];pixels.data[p+2]=ink[2];
    // Approximate the soft edge of editor text at small sizes.
    const t=Math.min(1,alpha[i]/255);
    const edge=face.face===600 ? 2.10+t*(-3.26+2.07*t)
      : atlas.size===10 ? 1.90+t*(-2.80+1.77*t) : 2.08+t*(-3.15+1.94*t);
    pixels.data[p+3]=face.coverage ? 255*t*edge : alpha[i];
  }
  ctx.putImageData(pixels,0,0);
  return 'url("'+ctx.canvas.toDataURL()+'")';
}
export function installText(skin,panel) {
  if(!skin?.glyphs?.length){
    document.documentElement.dataset.textReady='fallback';
    return ()=>{};
  }
  let pending=0,ready=false;
  const faces=new Map(),memo=new Map();
  const schedule=()=>{
    if(!pending&&ready)pending=requestAnimationFrame(refresh);
  };
  function refresh(){
    pending=0;
    const changes=[];
    for (const element of panel.querySelectorAll(selector)){
      const rect=element.getBoundingClientRect();
      const width=Math.round(rect.width),height=Math.round(rect.height);
      if(!width||!height)continue;
      const style=getComputedStyle(element);
      const input=element.tagName==='INPUT',select=element.tagName==='SELECT';
      let text=input?element.value:select?element.selectedOptions[0]?.text:element.textContent;
      const size=parseFloat(style.fontSize),weight=Number(style.fontWeight)>=550?600:400;
      const face=faces.get(size+'/'+weight);
      const reset=()=>{if(element.hasAttribute('data-glyphs'))changes.push([element,'']);};
      if(!face||!text||!printable.test(text)||width>1800||height>28||devicePixelRatio!==1){
        reset();continue;
      }
      const classic=document.documentElement.dataset.profile==='2022';
      const fold=element.classList.contains('im-fold-toggle');
      let align=style.textAlign;
      if(align==='start'||input||select||fold)align='left';
      if(element.matches('.im-button:not(.im-fold-toggle),.wi-add,.wi-shader-edit'))align='center';
      let offset=parseFloat(style.paddingLeft)+parseFloat(style.borderLeftWidth);
      if(align==='right')offset=parseFloat(style.paddingRight)+parseFloat(style.borderRightWidth);
      if (align==='center') {
        // IMGUI rounds a toolbar button's centre in panel coordinates.
        offset=element.matches('.im-tab') ? Math.round(rect.left+rect.width/2)-Math.round(rect.left)-Math.floor(width/2) : 0;
      }
      if(fold)offset=element.closest('.im-fold') && weight===400 ? 15 : 16;
      if(element.matches('.im-caption.im-linked')&&!element.closest('[data-material]')&&element.scrollWidth>width){reset();continue;}
      const object=select && element.closest('.im-object');
      const action=element.matches('.wi-add,.im-action button,.wi-shader-edit');
      const title=element.classList.contains('wi-component-name');
      const hint=size===10?3.66:input?4.66:object?4.84:select||action?3.83:4.39;
      let baseline=height/2+hint;
      if(element.matches('.im-caption,.im-axis,.im-label .im-message'))baseline-=1;
      if(size===10 && element.matches('.im-label .im-message'))baseline+=.5;
      if(size===10 && element.matches('.im-help .im-message'))baseline-=.5;
      if(element.matches('.im-axis'))offset+=1;
      if(object)offset=element.closest('.has-reference')?16:3;
      if(object && element.closest('.has-reference[data-symbol="Mesh Icon"]'))offset+=1;
      if(select&&!object)offset=4;
      if(classic){
        // Different baseline and content offsets in the legacy Inter OTF skin.
        baseline=Math.floor(height/2)+(size===10||select&&!object||action?4:5);
        if(element.matches('.im-caption,.im-axis,.im-label .im-message'))baseline--;
        if(element.matches('.im-label.im-smallWrap .im-message'))baseline++;
        if(element.matches('[data-key=editCollider] .im-message'))baseline++;
        if(object&&!element.closest('.has-reference'))offset=3;
      }
      // Chromium serializes color-mix() as color(srgb 0..1), not rgb(0..255).
      // Treating these fractional components as bytes turned placeholders black.
      const scale=style.color.startsWith('color(srgb ')?255:1;
      const ink=style.color.match(/[\d.]+/g)?.slice(0,3).map(n=>Math.round(Number(n)*scale));
      if(!ink||ink.length!==3){reset();continue;}
      if(document.documentElement.dataset.theme==='dark'&&ink[0]===ink[1]&&ink[1]===ink[2]){
        if(classic){
          if(title||input||object||size===10)ink.fill(210);
          else if(select)ink.fill(228);
          else if(action)ink.fill(238);
          else ink.fill(196);
        }
        else if(title)ink.fill(212);
        else if(size===10)ink.fill(element.closest('.im-help')?200:226);
        else if(input)ink.fill(216);
        else if(object)ink.fill(classic||element.closest('.has-reference')?212:157);
        else if(select)ink.fill(228);
        else if(action)ink.fill(240);
        else if(fold)ink.fill(200);
        else if(ink[0]===196)ink.fill(200);
      }
      if(element.matches('.im-tex-line,.im-tex-button')&&document.documentElement.dataset.theme==='dark')ink.fill(136);
      if(title&&element.closest('.wi-material')&&document.documentElement.dataset.theme==='dark')ink.fill(161);
      if(element.matches('.wi-color-window input,.wi-color-name,.wi-hex-label,.wi-color-mode,.wi-color-fold button:first-child')){
        const darkInk=element.matches('.wi-color-mode')?228:element.matches('input,.wi-color-fold button')?210:196;
        ink.fill(document.documentElement.dataset.theme==='dark'?darkInk:9);
        if(element.matches('.wi-color-name,.wi-hex-label'))baseline=Math.floor(height/2)+(classic?5:4.39);
        if(element.matches('.wi-color-fold button')){offset=14;baseline=Math.floor(height/2)+4;}
      }
      if(document.documentElement.dataset.theme==='light'){
        if(object&&!classic&&!element.closest('.has-reference'))ink.fill(90);
        if(element.matches('.im-tex-line,.im-tex-button'))ink.fill(51);
        if(title&&element.closest('.wi-material'))ink.fill(40);
      }
      if(element.matches('.wi-dropdown [data-active]'))ink.fill(255);
      const clip=element.classList.contains('im-caption')&&!!element.closest('[data-material]');
      const key=JSON.stringify([face.face,size,text,width,height,align,offset,baseline,ink,clip]);
      if(!memo.has(key)){
        if(memo.size>=600)memo.delete(memo.keys().next().value);
        memo.set(key,typeset(face,text,width,height,align,offset,baseline,ink,clip));
      }
      changes.push([element,memo.get(key)]);
    }
    for(const [element,url] of changes){
      if(url){element.style.setProperty('--glyph-run',url);element.setAttribute('data-glyphs','');}
      else {element.removeAttribute('data-glyphs');element.style.removeProperty('--glyph-run');}
    }
    document.documentElement.dataset.textReady='true';
  }
  const prepare=async()=>{
    await document.fonts.ready;
    for(const atlas of skin.glyphs){
      const face=await loadAtlas(atlas).catch(()=>null);
      if(face)faces.set(atlas.size+'/'+face.face,face);
    }
    ready=true;schedule();
  };
  new ResizeObserver(schedule).observe(panel);
  new MutationObserver(schedule).observe(panel,{childList:true,subtree:true,characterData:true,
    attributes:true,attributeFilter:['hidden','aria-expanded','aria-selected','data-active']});
  window.addEventListener('resize',schedule);
  panel.addEventListener('change',schedule,true);
  panel.addEventListener('focusout',schedule,true);
  prepare().catch(()=>{ document.documentElement.dataset.textReady='fallback'; });
  return schedule;
}
