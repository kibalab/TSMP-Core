// The compiled ShaderGUI owns order and conditional statements. This host
// supplies Unity's MaterialProperty references and MaterialEditor controls.
import {obj, Unsupported} from './machine.js';
import {components,vec} from './world.js';
import {unknown,clamp} from './library.js';
import {legacyStandard} from './material-fallback.js';

const title=x=>x?.text??(typeof x==='string'?x:'');
const vector4=v=>vec('UnityEngine.Vector4',v);
const asRect=(h=18)=>vec('UnityEngine.Rect',[33,0,515,h]);
const scalar=x=>x?.$enum?x.value:x;
const typeOf=p=>p.meta.shaderType||({ObjectReference:'Texture',Integer:'Int',Vector4:'Vector'})[p.meta.kind]||p.meta.kind;
const number=x=>Number(Number(x).toPrecision(7));
const isTexture=p=>p?.meta?.kind==='ObjectReference';
function keyword(state,key,on) {
  const keys=new Set(state.keywords);
  if(on)keys.add(key);else keys.delete(key);
  state.keywords=[...keys];
}
function fixEmission(target){
  const s=target.$material, c=target._EmissionColor;
  if(!s||!c)return;
  if((s.giFlags&2)&&Math.max(c.r,c.g,c.b)===0)s.giFlags|=4;
  else if(s.giFlags!==4)s.giFlags&=3;
}
export function restoreMaterial(target){
  const e=target.$entity;
  if(e.type!=='UnityEngine.Material')return;
  target.$material={queue:-1,defaultQueue:2000,giFlags:4,instancing:false,doubleSidedGI:false,
    supportsInstancing:!!e.fields.find(f=>f.name==='_Mode'),...e.material,
    passEnabled:{...e.material?.passEnabled},keywords:[...(e.material?.keywords||[])],uv:Object.create(null),tags:Object.create(null)};
  for(const f of e.fields)if(f.kind==='ObjectReference')target.$material.uv[f.name]=[...(f.scaleOffset||[1,1,0,0])];
  target.$shader=obj('UnityEngine.Shader',{name:e.shader,fields:e.fields,queue:target.$material.defaultQueue});
}

export class MaterialHost {
  constructor(gui) {
    this.gui=gui;
    this.target=gui.target;
    this.vm=gui.r.vm;
    this.entity=this.target.$entity;
    this.state=this.target.$material;
    this.editor=obj('UnityEditor.MaterialEditor',{$target:this.target});
    this.drawers=new Map();
    this.props=this.entity.fields.map(meta=>{
      const field=gui.find(meta.name);
      const p=obj('UnityEditor.MaterialProperty',{name:meta.name,meta,path:meta.name});
      Object.defineProperties(p,{
        value:{get:()=>field.value,set:value=>{field.value=value;}},
        textureScaleAndOffset:{get:()=>this.state.uv[p.name],set:v=>{
          if(!v.every((x,i)=>x===this.state.uv[p.name][i])){
            this.state.uv[p.name]=[...v];gui.changed=gui.dirty=true;
          }
        }}
      });
      return p;
    });
    this.byName=new Map(this.props.map(p=>[p.name,p]));
  }
  prop(key){return this.byName.get(key);}
  draw(){
    this.stack=[];
    this.defaultLayout=false;
    const {gui,entity:e,vm}=this;
    const meta=e.material;
    gui.labelWidth=0;
    if(meta?.unsupported)gui.r.warn('ShaderGUI not resolved: '+meta.unsupported);
    try{
      if(meta?.onGUI>=0) {
        if(!this.code){
          this.code=vm.instantiate(meta.type);
          if(meta.ctor>=0)vm.call(meta.ctor,this.code);
        }
        vm.call(meta.onGUI,this.code,[this.editor,this.props]);
      }else if(!meta&&legacyStandard(this)){
        this.legacy=true;
      }else this.defaults();
    }catch(err){
      // An unsupported API should not leave the inspector half rendered.
      gui.r.warn((meta?.type||e.shader)+' · '+err.message);
      gui.begin(null);
      this.defaults(true);
    }
    for(const c of gui.list){
      if(c.kind==='number'||c.kind==='slider') c.value=number(c.value);
      if(c.kind==='vector'||c.kind==='color')c.value=c.value.map(number);
      if(c.kind==='label'&&c.style==='bold')c.kind='header';
    }
  }
  validate(){
    const method=this.entity.material?.validate;
    if(method>=0&&this.code)this.vm.call(method,this.code,[this.target]);
  }
  defaults(safe=false){
    this.defaultLayout=true;
    for(const p of this.props)if(!p.meta.hidden)this.field(p,p.meta.label,0,safe);
    this.gui.push('space','',{height:12});
    this.footer();
  }
  // A ShaderGUI can compare the previous material value with the one
  // returned by the control. Deliver the input at that call site.
  control(kind,label,options){
    const gui=this.gui;
    const c=gui.push(kind,label,{...options,defer:true});
    if(!c.disabled&&gui.event?.index===c.index&&gui.event.kind===kind&&gui.event.key===c.key){
      c.set(gui.event.input);
      gui.changed=gui.dirty=true;
    }
    return c;
  }
  heading(name){this.gui.push('header',name);}
  popup(label,options,value,set,key,indent=0){
    this.control('select',label,{key,value,options,set,indent});
  }
  changed(p){
    if(this.gui.event?.key===p.name)this.gui.changed=true;
  }
  field(p,label,indent=0,safe=false){
    if(!p)return;
    const {gui}=this,f=p.meta, key=p.name, flags=f.shaderFlags||0;
    label=title(label)||f.label||key;
    let editor=null;
    if(!safe)for(const raw of f.attributes||[]){
      const parsed=/^([\w.]+)(?:\((.*)\))?$/.exec(raw.trim());
      if(!parsed)continue;
      const name=parsed[1],args=parsed[2]?.split(',').map(x=>x.trim())??[];
      if(name==='Header')gui.push('header',args.join(', '),{style:'decorator',indent});
      else if(name==='Space')gui.push('space','',{height:Math.max(0,clamp(Number(args[0]??6)||0,0,1000)-2)});
      else {
        const custom=f.materialDrawers?.find(d=>d.attribute===raw);
        if(custom?.decorator)this.customDrawer(custom,p,label);
        else if(custom||['Toggle','ToggleUI','ToggleOff','Enum','KeywordEnum','IntRange','PowerSlider'].includes(name))
          editor={name,args,custom};
      }
    }
    this.changed(p);
    if(editor?.custom){this.customDrawer(editor.custom,p,label);return;}
    const readOnly=!!(flags&2);
    const opt={key,indent,value:p.value,disabled:readOnly,tip:f.tooltip||''};
    const {name,args=[]}=editor??{};
    if(name?.startsWith('Toggle')){
      this.control('check',label,{...opt,style:'property',value:Math.abs(p.value)>.001,set:v=>{
        p.value=+v;
        const off=name==='ToggleOff';
        if(name!=='ToggleUI')keyword(this.state,args[0]||key.toUpperCase()+(off?'_OFF':'_ON'),off?!v:v);
      }});
      return;
    }
    if(name==='KeywordEnum'||name==='Enum'){
      const asKeywords=name==='KeywordEnum';
      const options=asKeywords?args:f.enumNames||args.filter((x,i)=>i%2===0);
      const values=asKeywords?args.map((_,i)=>i):f.enumValues||args.filter((x,i)=>i%2).map(Number);
      if(options.length&&values.length===options.length){
        this.control('select',label,{...opt,options,value:values.indexOf(p.value),set:i=>{
          p.value=values[i];
          if(asKeywords)options.forEach((s,j)=>keyword(this.state,(key+'_'+s.replaceAll(' ','_')).toUpperCase(),i===j));
        }});
        return;
      }
    }
    if(isTexture(p)){
      this.textureField(label,p,indent,!(flags&4));
    }else if(f.kind==='Color'||f.kind==='Vector4'){
      this.control(f.kind==='Color'?'color':'vector',label,{...opt,value:components(p.value),hdr:!!(flags&16),
        set:v=>{p.value=vec(f.type,v);}});
    }else{
      const ranged=f.min!==''&&f.min!=null&&f.max!==''&&f.max!=null;
      const int=f.kind==='Integer'||name==='IntRange';
      const min=ranged?Number(f.min):undefined,max=ranged?Number(f.max):undefined;
      this.control(ranged?'slider':'number',label,{...opt,type:int?'int':'float',min,max,
        power:name==='PowerSlider'?Number(args[0]):1,
        set:x=>{const value=clamp(x,min??-Infinity,max??Infinity);p.value=int?Math.round(value):Math.fround(value);}});
    }
  }
  customDrawer(d,p,label){
    const method=d.onGUI>=0?d.onGUI:d.onString;
    if(!(method>=0))throw new Unsupported('Missing material drawer: '+d.type);
    const key=p.name+'|'+d.attribute;
    if(!this.drawers.has(key)){
      const o=this.vm.instantiate(d.type);
      const args=d.args.map((a,i)=>this.vm.il.methods[d.ctor].args[i]==='System.String'?a:+a);
      this.vm.call(d.ctor,o,args);
      this.drawers.set(key,o);
    }
    const old=this.gui.drawing;
    this.gui.drawing=p;
    try{
      this.vm.call(method,this.drawers.get(key),[asRect(),p,method===d.onGUI?obj('UnityEngine.GUIContent',{text:label}):label,this.editor]);
    }finally{this.gui.drawing=old;}
  }
  textureField(label,p,indent,showUV){
    this.gui.push('begin','',{style:'material-texture'});
    this.textureControl(label,p,indent,'large');
    if(showUV)this.uv(p,indent+1);
    this.gui.push('end','');
  }
  textureControl(label,p,indent,style){
    const gui=this.gui;
    const choices=[null,...[...gui.r.entities.values()].filter(t=>t?.$entity?.width!=null&&
      (t===p.value||!p.meta.dimension||p.meta.dimension===2&&/Texture2D|RenderTexture/.test(t.$type)||
       p.meta.dimension===3&&/Texture3D/.test(t.$type)||p.meta.dimension===4&&/Cubemap/.test(t.$type)))];
    if(p.value&&!choices.includes(p.value))choices.push(p.value);
    this.control('texture',title(label),{key:p.name,style,indent,value:choices.indexOf(p.value??null),
      objectType:'UnityEngine.Texture',ids:choices.map(v=>v?.$entity?.id??0),
      preview:gui.r.data.textureIcons?.[p.value?.$entity?.id],
      tip:label?.tooltip||'',options:choices.map(v=>v?.$entity?.name||'None (Texture)'),
      disabled:!!(p.meta.shaderFlags&2),set:i=>{p.value=choices[i]??null;}});
    this.changed(p);
  }
  texture(label,p,extra=null,indent=0,extra2=null,hdr=false,showAlpha=true){
    this.gui.push('begin','',{style:'material-inline'});
    this.textureControl(label,p,indent,'mini');
    if(extra)this.field(extra,extra.meta.label||label,0);
    if(hdr&&this.gui.list.at(-1)?.kind==='color')Object.assign(this.gui.list.at(-1),{hdr,showAlpha});
    if(extra2)this.field(extra2,extra2.meta.label||label,0);
    this.gui.push('end','');
    return asRect(20);
  }
  uv(p,indent=0){
    for(const [i,label] of [[0,'Tiling'],[2,'Offset']]){
      const key=p.name+'_'+label;
      this.control('vector',label,{key,indent,value:p.textureScaleAndOffset.slice(i,i+2),set:pair=>{
        const v=[...p.textureScaleAndOffset];v.splice(i,2,...pair);p.textureScaleAndOffset=v;
      }});
      if(this.gui.event?.key===key)this.gui.changed=true;
    }
  }
  emission(){
    const s=this.state;
    this.control('check','Emission',{key:'giEmission',value:s.giFlags!==4,set:x=>{s.giFlags=x?2:4;},style:'material'});
    return s.giFlags!==4;
  }
  lightmap(indent=2){
    const s=this.state,values=[1,2,0];
    this.popup('Global Illumination',['Realtime','Baked','None'],values.indexOf(s.giFlags&3),i=>{s.giFlags=values[i];},'giFlags',indent);
  }
  queue(){
    const {state:s,gui}=this;
    const values=[-1,2000,2450,3000], options=['From Shader','Geometry','AlphaTest','Transparent'];
    if(!values.includes(s.queue)){
      const near=[1,2,3].reduce((a,i)=>Math.abs(values[i]-s.queue)<Math.abs(values[a]-s.queue)?i:a);
      const diff=s.queue-values[near];
      options.push(options[near]+(diff>0?'+':'')+diff);values.push(s.queue);
    }
    gui.push('begin','',{style:'material-queue'});
    this.popup('Render Queue',options,values.indexOf(s.queue),i=>{s.queue=values[i];},'queue');
    this.control('number','Render Queue Value',{key:'queueValue',type:'int',value:s.queue<0?s.defaultQueue:s.queue,
      set:n=>{s.queue=clamp(Math.trunc(n),-1,5000);}});
    gui.push('end','');
  }
  flag(key,label){
    if(key==='instancing'&&!this.state.supportsInstancing)return;
    this.control('check',label,{key,style:'material',value:!!this.state[key],set:v=>{this.state[key]=!!v;}});
  }
  footer(){
    this.queue();
    this.flag('instancing','Enable GPU Instancing');
    this.flag('doubleSidedGI','Double Sided Global Illumination');
  }
  external(m,self,args){
    const {owner:t,name:n}=m,[a,b,c,d]=args;
    const gui=this.gui;
    if(t==='UnityEditor.ShaderGraph.GraphUtil'&&n==='IsShaderGraph')return !!a?.$material?.shaderGraph;
    if(t==='Unity.Rendering.Universal.ShaderUtils'){
      if(n==='GetShaderID'&&this.state.shaderId!=null)return this.state.shaderId;
      if(n==='HasMotionVectorLightModeTag')return !!this.state.hasMotionVectors;
      if(n==='IsSpacewarpSupported')return !!this.state.spacewarp;
    }
    if(t==='UnityEditor.Rendering.MaterialHeaderScopeList'){
      if(n==='.ctor'){self.headers=[];self.mask=this.state.expandedAreas??scalar(a)??-1;return;}
      if(n==='RegisterHeaderScope'){
        const help=!!this.vm.il.types.find(type=>type.name===m.args[1])?.helpURL;
        self.headers.push({content:a,bit:scalar(b),draw:c,help});return;
      }
      if(n==='DrawHeaders'){
        for(const {content,bit,draw,help} of self.headers){
          const label=title(content);
          this.control('fold',label,{key:'header:'+bit,style:'material-section',help,tip:content?.tooltip,
            value:!!(self.mask&bit),set:v=>{self.mask=v?self.mask|bit:self.mask&~bit;}});
          if(self.mask&bit){
            this.vm.invoke(draw,[b]);
            gui.push('space','',{height:6});
          }
        }
        gui.labelWidth=0;
        return;
      }
    }
    if(t==='UnityEditor.Rendering.MaterialEditorExtension'){
      const p=b;
      if(n==='IntPopupShaderProperty'||n==='PopupShaderProperty'){
        const values=args[4]||d.map((_,i)=>i);
        this.popup(title(c),d.map(title),values.indexOf(p.value),i=>{p.value=values[i];},p.name,gui.indent);
        return p.value;
      }
      if(n==='IntSliderShaderProperty'){
        this.control('slider',title(args[4]),{type:'int',key:p.name,value:p.value,min:c,max:d,indent:gui.indent,
          set:v=>{p.value=clamp(Math.round(v),c,d);}});
        return p.value;
      }
    }
    if(t==='UnityEngine.Rendering.CoreUtils'&&n==='SetKeyword'&&a?.$material){keyword(a.$material,b,c);return;}
    if(t==='UnityEditor.ShaderGUI'){
      if(n==='.ctor')return;
      if(n==='OnGUI')return this.defaults();
      if(n==='ValidateMaterial')return;
      if(n==='FindProperty'){
        const p=b.find(x=>x.name===a);
        if(!p&&c!==0)throw new Unsupported('Missing shader property '+a);
        return p||null;
      }
    }
    if(t==='UnityEditor.MaterialProperty'){
      const p=self;
      switch(n){
        case 'get_name':return p.name;
        case 'get_displayName':return p.meta.label;
        case 'get_targets':return [this.target];
        case 'get_hasMixedValue':return false;
        case 'get_type':case 'get_propertyType':return ['Color','Vector','Float','Range','Texture','Int'].indexOf(typeOf(p));
        case 'get_flags':case 'get_propertyFlags':return p.meta.shaderFlags|0;
        case 'get_textureDimension':return p.meta.dimension??0;
        case 'get_rangeLimits':return vec('UnityEngine.Vector2',[+p.meta.min,+p.meta.max]);
        case 'get_textureScaleAndOffset':return vector4(p.textureScaleAndOffset);
        case 'set_textureScaleAndOffset':p.textureScaleAndOffset=components(a);return;
      }
      if(/^get_(float|int|vector|color|texture)Value$/.test(n))return this.vm.copy(p.value);
      if(/^set_(float|int|vector|color|texture)Value$/.test(n)){p.value=this.vm.copy(a);return;}
    }
    if(t==='UnityEditor.MaterialEditor'){
      const p=args.find(x=>x?.$type==='UnityEditor.MaterialProperty');
      const label=args.find(x=>typeof x==='string'||x?.$type==='UnityEngine.GUIContent')??p?.meta.label;
      const indent=gui.indent+Number(args[m.args.lastIndexOf('System.Int32')]??0);
      switch(n){
        case 'get_customShaderGUI':return this.code;
        case 'GetMaterialProperties':return this.props;
        case 'GetMaterialProperty':return typeof b==='string'?this.prop(b):this.props[b];
        case 'BeginProperty':this.stack.push(gui.drawing);gui.drawing=p;return;
        case 'EndProperty':gui.drawing=this.stack.pop();return;
        case 'RegisterPropertyChangeUndo':case 'PropertiesChanged':case 'ApplyMaterialPropertyDrawers':return;
        case 'SetDefaultGUIWidths':this.defaultLayout=true;return;
        case 'PropertiesDefaultGUI':this.defaults();return gui.changed;
        case 'ShaderProperty':case 'DefaultShaderProperty':
        case 'RangeProperty':case 'FloatProperty':case 'IntegerProperty':case 'VectorProperty':
        case 'ColorProperty':case 'TextureProperty':{
          this.field(p,label,indent,n==='DefaultShaderProperty');
          return p?.value;
        }
        case 'TexturePropertySingleLine':case 'TexturePropertyWithHDRColor':
          return this.texture(a,b,c,gui.indent,d?.$type==='UnityEditor.MaterialProperty'?d:null,n==='TexturePropertyWithHDRColor',!!args.at(-1));
        case 'TexturePropertyTwoLines':
          this.texture(a,b,c,gui.indent);
          if(args[4])this.field(args[4],d,gui.indent+2);
          return asRect(40);
        case 'TexturePropertyMiniThumbnail':this.texture(label,p,null,gui.indent);return p.value;
        case 'TextureScaleOffsetProperty':this.uv(p,gui.indent);return vector4(p.textureScaleAndOffset);
        case 'EmissionEnabledProperty':return this.emission();
        case 'LightmapEmissionFlagsProperty':case 'LightmapEmissionProperty':return this.lightmap(indent);
        case 'RenderQueueField':return this.queue();
        case 'EnableInstancingField':return this.flag('instancing','Enable GPU Instancing');
        case 'DoubleSidedGIField':return this.flag('doubleSidedGI','Double Sided Global Illumination');
        case 'FixupEmissiveFlag':fixEmission(a);return;
        case 'HelpBoxWithButton':gui.push('help',title(a),{style:'info'});return gui.respond(gui.push('button',title(b)),false);
        case 'GetDefaultPropertyHeight':case 'GetPropertyHeight':return isTexture(p)?70:18;
      }
    }
    if(t==='UnityEditor.MaterialPropertyDrawer'&&n==='.ctor')return;
    if(t==='UnityEditor.EditorUserBuildSettings'&&n==='get_activeBuildTarget')return this.gui.r.data.buildTarget??19;
    if(t==='UnityEditorInternal.InternalEditorUtility'&&n==='IsMobilePlatform')return [9,13].includes(a);
    if(t==='UnityEngine.Color'&&n==='get_maxColorComponent')return Math.max(self.r,self.g,self.b);
    if(t==='System.Enum'&&n==='HasFlag')return (scalar(self)&scalar(a))===scalar(a);
    if(t==='UnityEngine.Debug'&&n==='LogFormat')return;
    if(t==='UnityEditor.EditorGUILayout'&&n==='Space'&&!args.length){gui.push('space','',{height:6});return;}
    return unknown;
  }
}

export function materialAPI(m,self,args) {
  const {owner:t,name:n}=m,[a,b]=args;
  if(t==='UnityEngine.Shader'&&self?.fields){
    if(n==='GetPropertyCount')return self.fields.length;
    if(n==='GetPropertyNameId'||n==='GetPropertyName')return self.fields[a]?.name;
    if(n==='GetPropertyDescription')return self.fields[a]?.label;
    if(n==='GetPropertyAttributes')return self.fields[a]?.attributes||[];
    if(n==='GetPropertyFlags')return self.fields[a]?.shaderFlags|0;
    if(n==='FindPropertyIndex')return self.fields.findIndex(f=>f.name===a);
    if(n==='get_renderQueue')return self.queue;
    if(n==='get_isSupported')return true;
  }
  if(t!=='UnityEngine.Material'||!self?.$material)return unknown;
  const state=self.$material;
  switch(n){
    case 'get_shader':return self.$shader;
    case 'GetShaderPassEnabled':return state.passEnabled?.[a]??true;
    case 'SetShaderPassEnabled':(state.passEnabled??=Object.create(null))[a]=!!b;return;
    case 'HasProperty':return self.$entity.fields.some(f=>f.name===a);
    case 'get_renderQueue':return state.queue<0?state.defaultQueue:state.queue;
    case 'get_rawRenderQueue':return state.queue;
    case 'set_renderQueue':state.queue=a;return;
    case 'get_globalIlluminationFlags':return state.giFlags;
    case 'set_globalIlluminationFlags':state.giFlags=scalar(a);return;
    case 'get_enableInstancing':return state.instancing;
    case 'set_enableInstancing':state.instancing=!!a;return;
    case 'get_doubleSidedGI':return state.doubleSidedGI;
    case 'set_doubleSidedGI':state.doubleSidedGI=!!a;return;
    case 'EnableKeyword':case 'DisableKeyword':keyword(state,a,n==='EnableKeyword');return;
    case 'IsKeywordEnabled':return state.keywords.includes(a);
    case 'get_shaderKeywords':return [...state.keywords];
    case 'set_shaderKeywords':state.keywords=[...a];return;
    case 'SetOverrideTag':if(a==='RenderType')state.renderType=b;state.tags[a]=b;return;
    case 'GetTag':return a==='RenderType'?state.renderType:state.tags[a]??args[2]??'';
    case 'GetPropertyState':for(const ref of args.slice(1))ref?.set?.(0);return;
    case 'GetTextureScale':case 'GetTextureOffset':return vec('UnityEngine.Vector2',state.uv[a]?.slice(n==='GetTextureScale'?0:2)||[]);
    case 'SetTextureScale':case 'SetTextureOffset':state.uv[a]?.splice(n==='SetTextureScale'?0:2,2,...components(b));return;
    case 'GetInteger':return self[a]??0;
    case 'SetInteger':self[a]=b;return;
  }
  return unknown;
}
