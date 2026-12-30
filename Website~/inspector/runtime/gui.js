import {obj,short,bounded,Unsupported, get} from './machine.js';
import {components,vec,vectorType} from './world.js';
import {clamp,describe,unknown} from './library.js';
import {builtin} from './builtins.js';
import {drawTree} from './toolkit.js';

const nice=name=>short(name).replace(/^m_/,'').replace(/([a-z0-9])([A-Z])/g,'$1 $2')
  .replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').replace(/([a-z])(\d)/g,'$1 $2').replace(/^./,s=>s.toUpperCase());
const isContent=x=>x?.$type==='UnityEngine.GUIContent';
const label=x=>typeof x==='string'?x:isContent(x)?x.text:'';
const content=(text='',tooltip='')=>obj('UnityEngine.GUIContent',{text,tooltip});
const rect=(x=18,y=0,w=530,h=18)=>vec('UnityEngine.Rect',[x,y,w,h]);
const integer=/^System\.(U?Int\d+|S?Byte|Char)$/;
const toNumber=(v,int)=>int?Math.trunc(v):Math.fround(v);
const arrayValue=p=>Array.isArray(p.value)?p.value:p.value?.items??[];
const boolValue=v=>Number(!!v);
function elementInfo(p,i) {
  const where=p.meta;
  const type=where.type.endsWith('[]')?where.type.slice(0,-2):where.type.split('[').slice(1).join('[').slice(0,-1);
  const kind=integer.test(type)?'Integer':type==='System.String'?'String':type==='System.Boolean'?'Boolean':
    type==='System.Single'||type==='System.Double'?'Float':vectorType(type)?short(type):'ObjectReference';
  return {...(where.children[i]??where.element??where.children[0]??{type,kind,drawer:-1,children:[]}),label:'Element '+i,
    path:p.path+'.Array.data['+i+']',name:String(i)};
}
function property(gui,meta,parent,key=meta.name) {
  const value=parent[key];
  if((meta.kind==='ManagedReference'||meta.kind==='Generic')&&!meta.isArray){
    const template=gui.r.data.templates?.[value?.$type??meta.type];
    const children=template&&(meta.type!==value?.$type||!meta.children.length)?template.fields:meta.children;
    meta={...meta,children:children.map(f=>({...f,path:(meta.path||meta.name)+'.'+f.name}))};
  }
  const p=obj('UnityEditor.SerializedProperty',{meta,path:meta.path||meta.name,parent,key});
  Object.defineProperty(p,'value',{get:()=>parent[key],set:x=>{
    if(parent[key]!==x){parent[key]=x;gui.changed=true;gui.dirty=true;}
  }});
  p.element=i=>property(gui,elementInfo(p,i),arrayValue(p),i);
  p.resize=n=>{
    const array=arrayValue(p);
    const size=bounded(Math.max(0,Math.min(2048,n|0)));
    const meta=elementInfo(p,0);
    while(array.length<size)array.push(array.length&&meta.kind!=='ManagedReference'?
      gui.r.clone(array.at(-1)):gui.r.defaultValue(meta));
    array.length=size;gui.dirty=gui.changed=true;
  };
  return p;
}

const setter=(value,p)=>{p.value=value;};

// GetIterator returns one mutable cursor. Keep a separate property snapshot
// for each control so its setter still addresses the same field after Next.
function advance(gui,iterator,enterChildren,visibleOnly) {
  const {stack,current}=iterator;
  if(enterChildren&&current?.value!=null){
    if(current.meta.isArray){
      stack.push({items:arrayValue(current),i:0,get:i=>current.element(i)});
    }else if(current.meta.children?.length){
      const items=current.meta.children;
      stack.push({items,i:0,get:i=>property(gui,items[i],current.value)});
    }
  }
  while(stack.length) {
    const row=stack.at(-1);
    if(row.i>=row.items.length){stack.pop();continue;}
    const item=row.get(row.i++);
    if(visibleOnly&&item.meta.hidden)continue;
    iterator.current=item;
    return true;
  }
  iterator.current=null;
  return false;
}

export class GUI {
  constructor(r,target) {
    this.r=r; this.target=target;
    this.expanded=new Set();this.drawers=new Map();
    this.serialized=obj('UnityEditor.SerializedObject',{target});
    this.cache=new Map();this.dirty=false;
    this.begin(null);
  }
  begin(event) {
    this.paint=null;this.handleColor=[1,1,1,1];
    this.list=[];this.indent=0;this.disabled=false;this.changed=false;
    this.event=event;this.checks=[];this.scopes=[];this.drawing=null;this.serial=0;
  }
  push(kind,title,properties={}) {
    if(this.list.length>=2500)throw new Unsupported('Too many controls in one inspector');
    const c={index:this.list.length,kind,label:String(title??''),indent:this.indent,
      key:this.drawing?.path??'',...properties};
    c.disabled=!!(this.disabled||properties.disabled);
    this.list.push(c);
    return c;
  }
  respond(cmd,original=cmd.value) {
    const e=this.event;
    if(!cmd.disabled&&e?.index===cmd.index&&e.kind===cmd.kind&&e.label===cmd.label){
      this.changed=true;
      return e.input;
    }
    return original;
  }
  find(path,target=this.target) {
    const record=target?.$entity;
    if(!record||!path)return null;
    const names=path.replace(/\.Array\.data\[(\d+)\]/g,'.$1').split('.');
    const field=record.fields.find(f=>f.name===names[0]);
    if(!field)return null;
    let p=property(this,field,target);
    for(const name of names.slice(1)) {
      if(p.meta.isArray)p=p.element(+name);
      else{
        const meta=p.meta.children.find(f=>f.name===name);
        if(!meta||!p.value)return null;
        p=property(this,meta,p.value);
      }
    }
    return p;
  }
  object(title,value,type,properties={}) {
    const vm=this.r.vm;
    const targets=[null,...[...this.r.entities.values()].filter(v=>v===value||vm.isa(v.$type,type)&&
      (properties.allowScene!==false||!!v.$entity.assetPath||!v.$entity.gameObject&&v.$type!=='UnityEngine.GameObject'))];
    if(value&&!targets.includes(value))targets.push(value);
    const format=x=>{
      if(!x)return 'None ('+nice(type.split('+').at(-1))+')';
      const name=x.$entity?.name??x.name??'';
      return x.$entity?.gameObject?name+' ('+nice(x.$type)+')':name;
    };
    const cmd=this.push('object',title,{...properties,options:targets.map(format),
      objectType:type,ids:targets.map(v=>v?.$entity?.id??0),
      value:targets.indexOf(value??null),display:format(value),icon:value?.$entity?.icon||'',reference:!!value});
    if(properties.set)cmd.set=i=>properties.set(targets[i]??null);
    return targets[this.respond(cmd)]??null;
  }
  defaults(exclude=[]) {
    if(!exclude.length && builtin(this))return this.changed;
    const entity=this.target.$entity;
    for(const p of entity.fields)if(!p.hidden&&!exclude.includes(p.name))this.property(this.find(p.name));
    return this.changed;
  }
  property(p,title) {
    if(p?.cursor)p=p.current;
    if(!p)return false;
    const f=p.meta,v=p.value, key=p.path, caption=title??f.label??nice(f.name);
    const saved=this.disabled;
    this.disabled ||= !!f.readOnly;
    try {
      if(f.space)this.push('space','',{height:f.space});
      if(f.header)this.push('header',f.header);
      if(f.drawer>=0&&this.drawing?.path!==key) {
        const drawer=this.r.data.drawers[f.drawer];
        if(drawer&&(drawer.onGUI>=0||drawer.createGUI>=0)) {
          const previous=this.drawing;
          try{
            this.drawing=p;
            this.drawDrawer(drawer,p,caption);
            return false;
          }finally{this.drawing=previous;}
        }
      }
      const fields={key,tip:f.tooltip??'',value:v,set:value=>{p.value=value;}};
      if(f.isArray||f.kind==='Generic'||f.kind==='ManagedReference') {
        const expanded=this.expanded.has(key),items=arrayValue(p);
        const types=f.kind==='ManagedReference'?f.variants:null;
        this.push('array',caption,{key,tip:f.tooltip,value:expanded,count:f.isArray?items.length:undefined,footer:f.isArray,
          types,managedType:v?.$type,
          assignType:type=>{
            if(type&&!types?.includes(type))return;
            p.value=type?this.r.construct(type):null;
            if(type)this.expanded.add(key);else this.expanded.delete(key);
          },
          set:next=>next?this.expanded.add(key):this.expanded.delete(key),resize:p.resize});
        if(expanded) {
          this.indent++;
          try{
            if(f.isArray)items.forEach((_,i)=>this.property(p.element(i)));
            else if(v)for(const meta of f.children)if(!meta.hidden)this.property(property(this,meta,v));
          }finally{this.indent--;}
        }
        return expanded;
      }
      if(f.kind==='ObjectReference'||f.kind==='ExposedReference')this.object(caption,v,f.type,{...fields,
        allowScene:!this.r.vm.isa(this.target.$type,'UnityEngine.ScriptableObject')});
      else if(f.kind==='Enum'){
        const values=f.optionValues?.map(Number)??f.options.map((_,i)=>i);
        this.push('select',caption,{...fields,value:values.indexOf(v),options:f.options,set:i=>{p.value=values[i];}});
      }else if(f.kind==='Boolean')this.push('check',caption,{...fields,value:!!v,set:x=>{p.value=+x;}});
      else if(vectorType(f.type)){
        const type=f.type.includes('Color')?'color':'vector';
        this.push(type,caption,{...fields,hdr:f.hdr,showAlpha:f.showAlpha,value:components(v),set:arr=>{p.value=vec(f.type,arr);}});
      }else if(['Float','Integer','Character','LayerMask'].includes(f.kind)) {
        const int=f.kind!=='Float';
        const min=f.min!==''&&f.min!=null?+f.min:undefined,max=f.max!==''&&f.max!=null?+f.max:undefined;
        this.push(min!=null&&max!=null?'slider':'number',caption,{...fields,type:int?'int':'float',min,max,
          set:x=>{p.value=toNumber(clamp(x,min??-Infinity,max??Infinity),int);}});
      } else if(f.kind==='String')this.push('text',caption,{...fields,value:v??''});
      else this.push('help',caption+' · '+f.kind,{key,style:'warning'});
      if(this.event?.key===key)this.changed=true;
      return false;
    } finally {this.disabled=saved;}
  }
  drawDrawer(drawer,p,caption) {
    const vm=this.r.vm;
    let instance=this.drawers.get(p.path);
    if(!instance) {
      instance=vm.instantiate(drawer.type);
      if(drawer.ctor>=0)vm.call(drawer.ctor,instance);
      const attr=p.meta.attribute;
      if(attr) {
        const a=vm.instantiate(attr.type);
        const args=attr.args.map((v,i)=>{
          const t=vm.il.methods[attr.ctor]?.args[i];
          return t==='System.String'?v:t==='System.Boolean'?Number(v==='true'):Number(v);
        });
        if(attr.ctor>=0)vm.call(attr.ctor,a,args);
        else attr.names.forEach((name,i)=>a[name]=args[i]);
        instance.$attribute=a;
      }
      instance.$field=obj('System.Reflection.FieldInfo',{name:p.meta.name,type:p.meta.type});
      this.drawers.set(p.path,instance);
    }
    if(drawer.onGUI>=0)vm.call(drawer.onGUI,instance,[rect(),p,content(caption,p.meta.tooltip)]);
    else {
      instance.$tree??=vm.call(drawer.createGUI,instance,[p]);
      drawTree(this.r,instance.$tree);
    }
  }
  scope(value,name,a,raw) {
    const scope=value??obj(name);
    if(!value&&raw?.$addr)raw.set(scope);
    scope.scope={disabled:this.disabled,indent:this.indent,name};
    if(name.includes('DisabledScope'))this.disabled ||= !!a;
    else if(name.includes('IndentLevelScope'))this.indent+=a??1;
    else if(name.includes('HorizontalScope'))this.push('begin','');
    else if(name.includes('VerticalScope'))this.push('begin','',{style:'vertical'});
    else if(name.includes('ChangeCheckScope')){scope.scope.changed=this.changed;this.changed=false;}
    return scope;
  }
  dispose(value) {
    const s=value.scope;
    this.disabled=s.disabled;this.indent=s.indent;
    if(s.name.includes('HorizontalScope')||s.name.includes('VerticalScope'))this.push('end','');
    if(s.changed)this.changed=true;
  }
  serializedAPI(n,p,args) {
    const [a,b]=args;
    if(n==='GetIterator'){
      const items=p.target?.$entity?.fields??[];
      return obj('UnityEditor.SerializedProperty',{cursor:true,current:null,
        stack:[{items,i:0,get:i=>property(this,items[i],p.target)}]});
    }
    if(p?.cursor){
      if(n==='NextVisible'||n==='Next')return advance(this,p,!!a,n==='NextVisible');
      if(n==='get_depth')return p.stack.length-1;
      if(n==='Copy')return obj(p.$type,{...p,stack:p.stack.map(row=>({...row}))});
      p=p.current;
    }
    switch(n) {
      case '.ctor':p.target=a;return;
      case 'get_serializedObject':return this.serialized;
      case 'get_targetObject':return p.target;
      case 'get_targetObjects':return [p.target];
      case 'Update':case 'UpdateIfRequiredOrScript':return false;
      case 'ApplyModifiedPropertiesWithoutUndo':case 'ApplyModifiedProperties':case 'get_hasModifiedProperties':return this.dirty;
      case 'get_hasMultipleDifferentValues':return false;
      case 'FindProperty':return this.find(a,p.target);
      case 'FindPropertyRelative':return this.find(p.path+'.'+a);
      case 'GetArrayElementAtIndex':return p.element(a);
      case 'get_displayName':return p.meta.label;
      case 'get_name':return p.meta.name;
      case 'get_propertyPath':return p.path;
      case 'get_tooltip':return p.meta.tooltip;
      case 'get_isArray':return !!p.meta.isArray;
      case 'get_arraySize':return arrayValue(p).length;
      case 'set_arraySize':p.resize(a);return;
      case 'DeleteArrayElementAtIndex':arrayValue(p).splice(a,1);this.dirty=true;return;
      case 'InsertArrayElementAtIndex':arrayValue(p).splice(a,0,this.r.vm.copy(arrayValue(p)[a]??null));this.dirty=true;return;
      case 'ClearArray':p.resize(0);return;
      case 'get_isExpanded':return this.expanded.has(p.path);
      case 'set_isExpanded':if(a)this.expanded.add(p.path);else this.expanded.delete(p.path);return;
      case 'get_enumNames':return p.meta.enumNames;
      case 'get_enumDisplayNames':return p.meta.options;
      case 'get_enumValueIndex':return p.meta.optionValues?.map(Number).indexOf(p.value)??p.value;
      case 'set_enumValueIndex':p.value=Number(p.meta.optionValues?.[a]??a);return;
      case 'Copy':return property(this,p.meta,p.parent,p.key);
      case 'Dispose':return;
    }
    if(/^get_.+Value$/.test(n))return p.value;
    if(/^set_.+Value$/.test(n)){p.value=a;return;}
    return unknown;
  }
  external(m,self,args,raw,create) {
    const {owner:t,name:n}=m, [a,b,c,d]=args;
    const vm=this.r.vm;
    // Early TSMP releases use the SDK as a host. The exported scene is
    // already compiled and has no live program/compile state to edit.
    if(t==='UdonSharpEditor.UdonSharpGUI'){
      const divider=(color=[.5,.5,.5,1],height=2,padding=4)=>this.push('paint','',{height,color,padding});
      if(n==='DrawDefaultUdonSharpBehaviourHeader'){
        if(c!==false && c!==0){
          const field=this.find('m_Script');
          if(field)this.property(field,'Script');
        }
        if(!b)divider();
        return false;
      }
      if(n==='DrawUILine'){
        divider(a?.$type?components(a):undefined,b,c);
        return;
      }
    }
    if(t==='UnityEngine.Event'){
      if(n==='get_current')return obj(t,{type:7}); // Repaint
      if(n==='get_type')return self.type;
    }
    if(t==='UnityEditor.ObjectNames'&&n==='NicifyVariableName')return nice(a);
    if(t==='UnityEditor.Handles'){
      if(n==='BeginGUI'||n==='EndGUI')return;
      if(n==='set_color'){this.handleColor=components(a);return;}
      if(n==='get_color')return vec('UnityEngine.Color',this.handleColor);
      if(this.paint){
        const shapes=this.paint.shapes??=[];
        bounded(shapes.length+1,4096);
        const color=this.handleColor;
        if(n==='DrawAAPolyLine'&&Array.isArray(b)){
          shapes.push({kind:'polyline',color,width:a,points:b.map(v=>[v.x,v.y])});return;
        }
        if((n==='DrawSolidDisc'||n==='DrawWireDisc')&&b.z){
          shapes.push({kind:'circle',color,fill:n==='DrawSolidDisc',x:a.x,y:a.y,r:c});return;
        }
      }
    }
    if(t==='UnityEngine.GUIContent'){
      if(n==='.ctor'){
        Object.assign(self,content(a?.text??(typeof a==='string'?a:''),typeof b==='string'?b:c));return self;
      }
      if(n==='get_none')return content();
      if(n.startsWith('get_'))return self[n.slice(4)]??null;
      if(n.startsWith('set_')){self[n.slice(4)]=a;return;}
    }
    if(t==='UnityEditor.Editor'){
      switch(n) {
        case 'get_target':return this.target;
        case 'get_targets':return [this.target];
        case 'get_serializedObject':return this.serialized;
        case 'OnInspectorGUI':case 'DrawDefaultInspector':return this.defaults();
        case 'DrawPropertiesExcluding':return this.defaults(b);
        case 'Repaint':return;
      }
    }
    if(t==='UnityEditor.PropertyDrawer'){
      if(n==='get_attribute')return self.$attribute;
      if(n==='get_fieldInfo')return self.$field;
    }
    if(t==='UnityEditor.SerializedObject'||t==='UnityEditor.SerializedProperty')return this.serializedAPI(n,self,args);
    if(t==='UnityEngine.GUIStyle'||t==='UnityEngine.GUISkin'||t==='UnityEditor.EditorStyles') {
      if(n.startsWith('get_'))return obj('UnityEngine.GUIStyle',{style:n.slice(4)});
      if(n==='.ctor')return Object.assign(self,{style:a?.style??a});
      if(n.startsWith('set_')){self[n.slice(4)]=a;return;}
      if(n==='op_Implicit')return obj('UnityEngine.GUIStyle',{style:a});
    }
    if(t==='UnityEditor.EditorGUIUtility'){
      switch(n){
        case 'AddCursorRect':return;
        case 'get_singleLineHeight':return this.r.data.lineHeight;
        case 'get_standardVerticalSpacing':return this.r.data.spacing;
        case 'get_currentViewWidth':return this.r.data.width;
        case 'get_fieldWidth':return this.fieldWidth??50;
        case 'set_fieldWidth':this.fieldWidth=a;return;
        case 'get_labelWidth':return this.labelWidth??this.r.data.labelWidth;
        case 'set_labelWidth':this.labelWidth=a;return;
        case 'get_isProSkin':return this.r.data.theme==='dark';
        case 'get_wideMode':return true;
        case 'TrIconContent':case 'IconContent':{
          const icon=content('',b??a);
          if(/^(?:d_)?LockIcon(?:-On)?$/.test(a))icon.image=obj('UnityEngine.Texture2D',{name:a.replace(/^d_/,'')});
          return icon;
        }
        case 'TrTextContent':return content(a,b);
      }
    }
    if(t.endsWith('Scope')){
      if(n==='.ctor')return this.scope(self,t,a,raw);
      if(n==='Dispose')return this.dispose(self);
      if(n==='get_changed')return this.changed;
    }
    if(t==='UnityEngine.GUILayoutUtility'&&n.startsWith('Get')){
      const width=this.r.data.width-22;
      if(n==='GetRect' && typeof a==='number' && typeof b==='number'){
        const opts=Object.assign({},...(Array.isArray(args.at(-1))?args.at(-1):[]));
        return rect(18,0,opts.width??(opts.expandWidth||a===0?width:a),opts.height??(typeof d==='number'?d:b));
      }
      return rect(18,0,width);
    }
    if(t==='UnityEditor.EditorGUI'&&n==='DrawRect'){
      const [x,y,w,h]=components(a);
      this.paint=this.push('paint','',{rect:[x,y,w,h],height:h,color:components(b)});
      return;
    }
    if(!['UnityEditor.EditorGUI','UnityEditor.EditorGUILayout','UnityEngine.GUI','UnityEngine.GUILayout'].includes(t))return unknown;
    const v=args.slice(),sig=m.args.slice();
    const position=sig[0]==='UnityEngine.Rect'?v.shift():null;
    if(position)sig.shift();
    const opts=m.args.at(-1)==='UnityEngine.GUILayoutOption[]'?Object.assign({},...(v.pop()??[])):{};
    if(position?.width>0)opts.rect=components(position);
    const hasLabel=['System.String','UnityEngine.GUIContent'].includes(sig[0]);
    const title=hasLabel?label(v[0]):'';
    const tip=v[0]?.tooltip??'';
    const offset=hasLabel?1:0;
    const original=v[offset];
    const control=(kind,value,extra={})=>this.respond(this.push(kind,title,{value,tip,...opts,...extra}));
    switch(n) {
      case 'get_skin':return obj('UnityEngine.GUISkin');
      case 'get_enabled':return !this.disabled;
      case 'set_enabled':this.disabled=!a;return;
      case 'set_changed':this.changed=!!a;return;
      case 'get_changed':return this.changed;
      case 'get_indentLevel':return this.indent;
      case 'set_indentLevel':this.indent=a;return;
      case 'set_showMixedValue':case 'EndFoldoutHeaderGroup':case 'FlexibleSpace':case 'EndScrollView':return;
      case 'BeginScrollView':return a;
      case 'Height':case 'Width':case 'MinHeight':case 'MaxHeight':case 'MinWidth':case 'MaxWidth':
      case 'ExpandWidth':case 'ExpandHeight':return {[n[0].toLowerCase()+n.slice(1)]:a};
      case 'BeginHorizontal':case 'BeginVertical':this.push('begin','',{style:n==='BeginHorizontal'?'horizontal':'vertical'});return rect();
      case 'EndHorizontal':case 'EndVertical':this.push('end','');return;
      case 'BeginDisabledGroup':this.scopes.push(this.disabled);this.disabled ||= !!a;return;
      case 'EndDisabledGroup':this.disabled=this.scopes.pop()??false;return;
      case 'BeginChangeCheck':this.checks.push(this.changed);this.changed=false;return;
      case 'EndChangeCheck':{const changed=this.changed;this.changed=!!this.checks.pop()||changed;return changed;}
      case 'BeginProperty':return b;
      case 'EndProperty':return;
      case 'GetControlRect':return rect();
      case 'GetPropertyHeight':return this.r.data.lineHeight;
      case 'Space':this.push('space','',{height:Number(a??this.r.data.lineHeight)});return;
      case 'PropertyField':return this.property(v[0],isContent(v[1])?label(v[1]):undefined);
      case 'Label':case 'LabelField':case 'PrefixLabel':{
        const style=v.find(p=>p?.style)?.style;
        this.push('label',title,{tip,style:({boldLabel:'bold',miniLabel:'small',miniBoldLabel:'smallBold',wordWrappedLabel:'wrap',wordWrappedMiniLabel:'smallWrap'})[style],
          value:label(v[1])||undefined});return;
      }
      case 'HelpBox':case 'Box':this.push('help',title,{style:['none','info','warning','error'][b]});return;
      case 'Button':case 'DropdownButton':case 'RepeatButton':{
        const requires=this.r.vm.actionBlocker();
        const icon=v[0]?.image?.name;
        const style=v.find(x=>x?.style)?.style;
        return this.respond(this.push('button',icon?title:title||tip||'Button',{...opts,requires,icon,style,
          disabled:!!requires,tip:requires?'Requires Unity Editor · '+requires:tip}),false);
      }
      case 'Toggle':case 'ToggleLeft':
        if(!hasLabel)return this.respond(this.push('check',label(v[1]),{...opts,tip:v[1]?.tooltip,value:!!v[0]}));
        return control('check',!!original);
      case 'Foldout':case 'BeginFoldoutHeaderGroup':
        return this.respond(this.push('fold',label(v[1]),{value:!!v[0]}));
      case 'Toolbar':case 'SelectionGrid':
        return this.respond(this.push('tabs','',{value:v[0],options:v[1].map(label)}));
      case 'ObjectField':return this.object(title,original,v[offset+1]?.name??'UnityEngine.Object',{tip,
        allowScene:v[offset+2]==null||!!v[offset+2]});
      case 'Popup':case 'IntPopup':{
        if(original?.meta){
          const names=v[offset+1].map(label),indices=v[offset+2]??names.map((_,i)=>i);
          const idx=this.respond(this.push('select',title||original.meta.label,
            {key:original.path,value:indices.indexOf(original.value),options:names}));
          original.value=indices[idx]; return;
        }
        const options=v[offset+1].map(label),indices=n==='IntPopup'?v[offset+2]:null;
        const selected=control('select',indices?indices.indexOf(original):original,{options});
        return indices?indices[selected]:selected;
      }
      case 'EnumPopup':{
        const type=vm.types.get(original?.$enum);
        if(!type)throw new Unsupported('Unknown enum');
        const index=control('select',type.enumValues.map(Number).indexOf(original.value),{options:type.enumNames.map(nice)});
        return Number(type.enumValues[index]);
      }
      case 'IntField':case 'LongField':case 'FloatField':case 'DoubleField':case 'DelayedIntField':case 'DelayedFloatField':{
        const int=/Int|Long/.test(n);
        return toNumber(control('number',original,{type:int?'int':'float'}),int);
      }
      case 'TextField':case 'TextArea':case 'DelayedTextField':{
        const labelled=sig[0]==='UnityEngine.GUIContent'||sig[1]==='System.String';
        return this.respond(this.push('text',labelled?title:'',{value:(labelled?v[1]:v[0])??'',multiline:n==='TextArea'}));
      }
      case 'Slider':case 'IntSlider':case 'HorizontalSlider':{
        const min=v[offset+1],max=v[offset+2],int=n==='IntSlider';
        const value=original?.meta?original.value:original;
        const cmd=this.push('slider',title||original?.meta?.label,{min,max,value,type:int?'int':'float'});
        const next=toNumber(clamp(this.respond(cmd),min,max),int);
        if(original?.meta){original.value=next;return;}
        return next;
      }
      case 'ColorField':{
        const bools=sig.flatMap((t,i)=>t==='System.Boolean'?[!!v[i]]:[]);
        return vec(original.$type,control('color',components(original),{
          showEyedropper:bools[0]??true,showAlpha:bools[1]??true,hdr:bools[2]??false
        }));
      }
      case 'Vector2Field':case 'Vector3Field':case 'Vector4Field':
      case 'Vector2IntField':case 'Vector3IntField':case 'RectField':
        return vec(original.$type,control('vector',components(original)));
    }
    return unknown;
  }
}
