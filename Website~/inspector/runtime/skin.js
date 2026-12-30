// Use the editor's own asset table. No scene capture or external URL participates in rendering.
const texRE=/^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const fontRE=/^data:font\/(?:ttf|otf|woff2?);base64,[A-Za-z0-9+/=]+$/;
const rgba=value=>/^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/.test(value)?value:'';
const px=n=>Number.isFinite(+n)? Math.min(64,Math.max(0,+n))+'px':'';
const icons={
  box:'GameObject Icon',inspector:'UnityEditor.InspectorWindow',transform:'Transform Icon',
  script:'cs Script Icon',mesh:'MeshFilter Icon',renderer:'MeshRenderer Icon',collider:'BoxCollider Icon',
  body:'Rigidbody Icon',material:'Material Icon'
};
const controlMap=[
  ['textfield','.wi-text'],['MiniPopup','.wi-select'],['ObjectField','.im-object .wi-select'],
  ['button','.im-action .im-button, .wi-add'],['minibutton','.im-action[data-style^=mini] .im-button'],
  ['toolbarbutton','.im-tabs .im-tab'],['HelpBox','.im-help']
];

// The 12px object picker uses bilinear samples of the original editor
// texture. Component headings use the browser's area filter instead.
function resolveIcon(uri, apply) {
  const source=new Image();
  source.onload=()=>{
    if(source.width!==64||source.height!==64)return;
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(source,0,0);
    const src=ctx.getImageData(0,0,64,64).data;
    function resized(side){
      canvas.width=canvas.height=side;
      const image=ctx.createImageData(side,side);
      for(let j=0;j<side;j++)for(let i=0;i<side;i++){
        const x=(i+.5)*64/side-.5,y=(j+.5)*64/side-.5;
        const u=Math.floor(x),v=Math.floor(y),dx=x-u,dy=y-v;
        const rgb=[0,0,0];
        let alpha=0;
        for(let k=0;k<4;k++){
          const p=4*((v+(k>>1))*64+u+(k&1));
          const weight=(k&1?dx:1-dx)*(k&2?dy:1-dy);
          alpha+=src[p+3]*weight;
          for(let c=0;c<3;c++)rgb[c]+=src[p+c]*weight;
        }
        const d=(j*side+i)*4;
        for(let c=0;c<3;c++)image.data[d+c]=rgb[c];
        image.data[d+3]=alpha;
      }
      ctx.putImageData(image,0,0);
      return 'url("'+canvas.toDataURL()+'")';
    }
    apply(resized(12));
  };
  source.src=uri;
}
export function installSkin(data){
  if(!data?.textures)return ()=>{};
  const host=document.documentElement, rules=document.createElement('style');
  rules.id='inspector-skin';document.head.append(rules);
  // Style declarations refer to validated, locally exported font data only.
  for(const f of data.fonts??[]){
    if(!fontRE.test(f.src))continue;
    const face=new FontFace('Editor UI','url("'+f.src+'")',{weight:String(f.weight||400),style:f.style||'normal'});
    document.fonts.add(face);
    face.load().catch(()=>document.fonts.delete(face));
  }
  const image=id=>{
    const uri=data.textures[id];
    return uri && texRE.test(uri)?'url("'+uri+'")':'';
  };
  const textures=new Map();
  for(const id of Object.keys(data.textures)){
    const url=image(id);
    if(!url)continue;
    const name='--editor-tex-'+textures.size;
    host.style.setProperty(name,url);
    textures.set(id,'var('+name+')');
    const [w,h]=data.sizes?.[id]||[];
    if(w===64 && h===64 && [data.icons,data.other?.icons].some(group=>Object.values(group||{}).includes(id))){
      resolveIcon(data.textures[id],small=>{
        host.style.setProperty(name+'-12',small);
      });
    }
  }
  return theme=>{
    const current=data.other?.theme===theme?data.other:data;
    const {styles={},icons:available={}}=current;
    const icon=key=>textures.get(available[key]);
    const lines=[];
    const set=(name,value)=>value?host.style.setProperty(name,value):host.style.removeProperty(name);
    host.dataset.skin=current.theme;
    for(const [key,value] of Object.entries({...available,...Object.fromEntries(
        Object.entries(icons).map(([alias,k])=>[alias,available[k]]))})){
      const ref=textures.get(value);
      if(!ref)continue;
      const selector='[data-symbol="'+CSS.escape(key)+'"]';
      const property=ref.slice(4,-1);
      lines.push(selector+'{--symbol:'+ref+';'+
        '--symbol-field:var('+property+'-12,'+ref+')}'+selector+' > svg{display:none}');
    }
    // Editor GUIStyle.Draw and UI Toolkit class names need not match.
    // Use the final style catalog first, falling back to the theme palette.
    for(const [name,selector] of controlMap){
      const style=styles[name];
      const when={normal:'',hover:':enabled:hover',onNormal:'[aria-selected=true]',
        onHover:'[aria-selected=true]:hover',active:':enabled:active',focused:':enabled:focus',
        onActive:'[aria-selected=true]:enabled:active',onFocused:'[aria-selected=true]:enabled:focus'};
      for(const [state,pseudo] of Object.entries(when)){
        const paint=style?.paint?.[state];
        if(!paint)continue;
        let body='';
        for(const [key,val] of [['color',paint.color],['background-color',paint.backgroundColor],['border-color',paint.borderColor]]){
          if(rgba(val)&&!val.toLowerCase().endsWith('00'))body+=key+':'+val+';';
        }
        if(Number.isFinite(paint.borderRadius))body+='border-radius:'+px(paint.borderRadius)+';';
        if(body)lines.push('.wi-inspector :is('+selector+')'+pseudo+'{'+body+'}');
      }
    }
    for(const [variable,name] of [['ink','ControlLabel'],['value','textfield']]){
      const s=styles[name];
      set('--wi-'+variable,rgba(s?.paint?.normal?.color)||rgba(s?.textColor));
    }
    // IMGUI draws these surfaces separately. Switching only field and text
    // styles leaves dark title separators and object-picker buttons behind.
    for(const [variable,name,prop='backgroundColor',state='normal'] of [
      ['heading','IN Title'],['hot','IN Title','backgroundColor','hover'],
      ['separator','IN Title','borderColor'],['object','IN BigTitle'],
      ['picker','ObjectFieldButton'],['picker-hover','ObjectFieldButton','backgroundColor','hover'],
      ['color-edge','ColorField','borderColor'],['shader-popup','MiniPopup'],
      ['shader-edge','MiniPopup','borderColor'],['shader-edit','button']
    ]){
      set('--wi-'+variable,rgba(styles[name]?.paint?.[state]?.[prop]));
    }
    set('--inspector-unlocked',textures.get(styles['IN LockButton']?.paint?.normal?.image)||icon('LockIcon'));
    set('--inspector-locked',textures.get(styles['IN LockButton']?.paint?.onNormal?.image)||icon('LockIcon-On'));
    for(const [alias,name] of Object.entries({
      'hue-ring':'ColorPickerHueRing','hue-hdr':'ColorPickerHueRing HDR',
      'hue-thumb':'ColorPickerHueRingThumb','sv-thumb':'ColorPicker2DThumb',
      'color-track':'ColorPickerSliderBackground','color-marker':'ColorPickerHorizThumb'
    }))set('--resource-'+alias,textures.get(styles[name]?.normal));
    set('--resource-menu-check',icon('Checkmark'));
    set('--resource-unity-logo',icon('UnityLogo')||icon('UnityLogoLarge'));
    set('--resource-hue-fill',icon('ColorPicker-HueRing-Thumb-Fill'));
    set('--resource-color-dropper',icon('EyeDropper.Large'));
    // These nine-slice sprites include the picker glyph in the right cap.
    for(const [name,key] of [['texture-thumb','ObjectFieldThumb'],['texture-mini','ObjectFieldMiniThumb']]){
      const ref=textures.get(styles[key]?.normal);
      host.classList.toggle('has-'+name,!!ref);
      set('--resource-'+name,ref);
    }
    host.classList.toggle('has-picker-ring',textures.has(styles.ColorPickerHueRing?.normal));
    const dropper=textures.get(styles.ColorField?.paint?.normal?.image);
    set('--resource-eyedropper',dropper);
    document.documentElement.classList.toggle('has-eyedropper',!!dropper);
    const fill=(name,key)=>styles[name]?.paint?.[key]?.image;
    for(const [variable,name] of Object.entries({
      open:'IN foldout on',closed:'IN Foldout',pick:'pick',info:'console.infoicon',
      warning:'console.warnicon',error:'console.erroricon',plus:'Toolbar Plus',minus:'Toolbar Minus',
      edit:'EditCollider',linked:'Linked',unlinked:'Unlinked',dropdown:'icon dropdown'
    }))set('--resource-'+variable,icon(name));
    for (const [varname,name,state] of [
      ['open','Foldout','onNormal'],['closed','Foldout','normal'],
      ['toggle','toggle','normal'],['checked','toggle','onNormal'],
      ['toggle-hover','toggle','hover'],['checked-hover','toggle','onHover'],
      ['popup','MiniPopup','normal'],['pick','ObjectFieldButton','normal']
    ]){
      const asset=fill(name,state);
      if(asset&&textures.has(asset))set('--resource-'+varname,textures.get(asset));
      else if(!['pick','open','closed'].includes(varname))set('--resource-'+varname,'');
    }
    // Scrollbar buttons in Chromium do not support transform. Rotate
    // the skin's own dropdown texture once for the upper arrow.
    const arrow = data.textures[fill('MiniPopup','normal')];
    set('--resource-up','');
    if (arrow && texRE.test(arrow)) {
      const sprite = new Image();
      sprite.onload = () => {
        if(host.dataset.skin !== current.theme || sprite.width > 64 || sprite.height > 64)return;
        const canvas = document.createElement('canvas');
        canvas.width = sprite.width; canvas.height = sprite.height;
        const ctx = canvas.getContext('2d');
        ctx.translate(sprite.width,sprite.height);
        ctx.scale(-1,-1);
        ctx.drawImage(sprite,0,0);
        set('--resource-up','url("'+canvas.toDataURL()+'")');
      };
      sprite.src = arrow;
    }
    rules.textContent=lines.join('\n');
  };
}
