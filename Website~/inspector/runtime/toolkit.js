import {obj, Unsupported} from './machine.js';
import {unknown} from './library.js';
import {vec, components} from './world.js';

// Retained logical UIElements tree. Nodes keep the original managed identities;
// callbacks therefore see the same captured objects across repaint and edits.
const engine = 'UnityEngine.UIElements.';
const className = owner => owner.split('`')[0].split('.').at(-1);
const list = value => Array.isArray(value) ? value : value?.items ?? value?.$items ?? [];
const text = value => value == null ? '' : String(value);
const kinds = {
  Toggle:'check', ToggleButton:'check', ToolbarToggle:'check', RadioButton:'check',
  Button:'button', ToolbarButton:'button', RepeatButton:'button',
  TextElement:'label', Label:'label', HelpBox:'help', Foldout:'fold', PropertyField:'property',
  TextField:'text', ToolbarSearchField:'text', IntegerField:'number', UnsignedIntegerField:'number',
  FloatField:'number', DoubleField:'number', LongField:'number', UnsignedLongField:'number',
  Slider:'slider', SliderInt:'slider', DropdownField:'select', PopupField:'select',
  EnumField:'select', RadioButtonGroup:'select', ObjectField:'object',
  Vector2Field:'vector', Vector3Field:'vector', Vector4Field:'vector', RectField:'vector',
  Vector2IntField:'vector', Vector3IntField:'vector', ColorField:'color', IMGUIContainer:'imgui'
};
const containers = new Set(['VisualElement','BindableElement','Box','GroupBox','ScrollView',
  'Toolbar','ToolbarSpacer','TemplateContainer','InspectorElement','BaseField','TwoPaneSplitView']);
const numberTypes = {FloatField:'System.Single', Slider:'System.Single', DoubleField:'System.Double',
  UnsignedIntegerField:'System.UInt32', UnsignedLongField:'System.UInt64', LongField:'System.Int64'};
const managedType = node => numberTypes[node.type] || (node.kind==='check' || node.kind==='fold' ?
  'System.Boolean' : node.kind==='text' ? 'System.String' : 'System.Int32');

function construct(self,m,args) {
  const type = className(m.owner);
  const kind = kinds[type] || (containers.has(type) ? 'group' : null);
  if (!kind) return unknown;
  const node = self.$ui = {
    type, kind, parent:null, children:[], enabled:true, visible:true, text:'', label:'',
    name:'', tooltip:'', bindingPath:'', value:0, lowValue:0, highValue:10, choices:[],
    style:obj(engine+'IStyle',{display:0, visibility:0}), classes:new Set(),
    changes:[], propertyChanges:[], clicks:[], tracks:[], multiline:false
  };
  const [a,b] = args;
  if (kind==='property') {
    node.prop=a;
    node.label=b || '';
  } else if (kind==='label'||kind==='help') {
    node.text=a??'';
    if(kind==='help') node.messageType=b;
  } else if(kind==='button'||kind==='imgui') {
    if (a) node.clicks.push(a);
  } else {
    const offset=m.args[0]==='System.String'?1:0;
    if (offset) node.label=a??'';
    if (kind==='text') node.value='';
    if (kind==='vector'||kind==='color')node.value=vec('UnityEngine.'+type.replace('Field',''),[]);
    if (kind==='slider') {
      node.lowValue=args[offset]??0;
      node.highValue=args[offset+1]??10;
      node.value=node.lowValue;
    }
    if (kind==='select') {
      if(type==='EnumField') node.value=args[offset]??0;
      else {
        node.choices=args[offset]??[];
        const initial=args[offset+1]??0;
        node.value=typeof initial==='number' && type!=='RadioButtonGroup' ? list(node.choices)[initial] : initial;
      }
    }
  }
  return self;
}

function bind(node,runtime) {
  if (node.prop) return node.prop;
  if (!node.bindingPath) return null;
  const p = runtime.gui.find(node.bindingPath);
  if (!p) throw new Unsupported('Unresolved bindingPath: '+node.bindingPath);
  return p;
}

function normalize(node,v) {
  switch(node.kind) {
    case 'fold': case 'check':return Number(!!v);
    case 'slider':{
      const n=Math.min(Math.max(node.lowValue,node.highValue),Math.max(Math.min(node.lowValue,node.highValue),v));
      return node.type==='SliderInt' ? Math.round(n) : Math.fround(n);
    }
    case 'number':return node.type==='FloatField' ? Math.fround(v) : node.type==='DoubleField'?+v:Math.trunc(v);
    case 'text':return text(v);
    default:return v;
  }
}
function equal(a,b) {
  if (Object.is(a,b))return true;
  if(a?.$type && a.$type===b?.$type && /^UnityEngine\.(Vector|Rect|Color)/.test(a.$type))
    return components(a).every((n,i)=>n===components(b)[i]);
  return false;
}

function change(runtime,element,next,notify,write) {
  const node=element.$ui, before=node.value;
  const value=normalize(node,next);
  if(equal(before,value))return;
  node.value=value;
  const property=bind(node,runtime);
  if(write && property) {
    property.value=value;
    node.lastBound=property.value;
  }
  if(!notify)return;
  const evt=obj(engine+'ChangeEvent`1['+(node.valueType||managedType(node))+']',{
    previousValue:before,newValue:value,target:element,currentTarget:element,changedProperty:property
  });
  for(const cb of [...node.changes]) {
    runtime.vm.invoke(cb,[evt]);
    if(evt.immediate)break;
  }
  if(property && !evt.immediate) {
    evt.$type='UnityEditor.UIElements.SerializedPropertyChangeEvent';
    for (const cb of [...node.propertyChanges])runtime.vm.invoke(cb,[evt]);
  }
}

function detach(element) {
  const node=element.$ui;
  if (!node.parent) return;
  const children=node.parent.$ui.children;
  children.splice(children.indexOf(element),1);
  node.parent=null;
}
function attach(parent,child,index) {
  if (!child?.$ui) throw new Unsupported('Expected VisualElement child');
  for(let current=parent;current;current=current.$ui.parent)
    if(current===child) throw new Unsupported('Cannot create a cycle in a VisualElement hierarchy');
  detach(child);
  child.$ui.parent=parent;
  parent.$ui.children.splice(index,0,child);
}
function* descendants(root,depth=0) {
  if(depth>128)throw new Unsupported('VisualElement nesting limit exceeded');
  yield root;
  for(const child of root.$ui.children) yield* descendants(child,depth+1);
}
function inTree(element,key) {
  for(let e=element;e;e=e.$ui.parent)if(!e.$ui[key])return false;
  return true;
}
function updateCallbacks(array,fn,remove) {
  const i=array.findIndex(cb=>cb===fn || (fn?.$delegate && fn.$delegate.target===cb?.$delegate?.target &&
    fn.$delegate.method===cb?.$delegate?.method));
  if(remove && i>=0)array.splice(i,1);
  if(!remove&&i<0)array.push(fn);
  return true;
}

export function toolkit(runtime,m,self,args,raw,create) {
  if (!/^Unity(Engine|Editor)\.UIElements\./.test(m.owner))return unknown;
  const type=className(m.owner), name=m.name;
  const [a,b,c]=args;
  if (type==='StyleEnum'||type==='StyleFloat'||type==='StyleLength'||type==='StyleInt'||type==='Length') {
    if(name==='op_Implicit'||name==='.ctor') {
      const value=obj(m.returns==='System.Void'?m.owner:m.returns,{value:a});
      if(raw?.$addr)raw.set(value);
      return value;
    }
    if(name==='get_value')return self?.value??self;
    if(name==='op_Equality')return (a?.value??a)===(b?.value??b);
    if(name==='op_Inequality')return (a?.value??a)!==(b?.value??b);
  }
  if(type==='IStyle'||type==='IResolvedStyle') {
    if(name.startsWith('set_')) {self[name.slice(4)]=a?.value??a;return;}
    if(name.startsWith('get_')){
      const v=self[name.slice(4)]??0;
      return m.returns.includes('.Style')?obj(m.returns,{value:v}):v;
    }
  }
  if(name==='.ctor')return construct(self,m,args);
  if(type.endsWith('Event')||type==='EventBase') {
    if(name.startsWith('get_'))return self[name.slice(4)];
    if(name==='StopImmediatePropagation'){self.immediate=true;return;}
    if(name==='StopPropagation'||name==='PreventDefault')return;
  }
  const element=m.hasThis ? self : a;
  const node=element?.$ui;
  if (!node)return unknown;
  const [first,second]=m.hasThis?args:args.slice(1);
  switch(name) {
    case 'RegisterValueChangedCallback': case 'UnregisterValueChangedCallback':
      node.valueType=m.generics?.[0]??node.valueType;
      return updateCallbacks(node.changes,first,name.startsWith('Unregister'));
    case 'RegisterValueChangeCallback':case 'UnregisterValueChangeCallback':
      return updateCallbacks(node.propertyChanges,first,name.startsWith('Unregister'));
    case 'RegisterCallback':case 'UnregisterCallback':{
      const event=m.generics?.[0]??'';
      const callbacks=event.includes('SerializedPropertyChangeEvent')?node.propertyChanges:
        event.includes('ChangeEvent`')?node.changes:event.endsWith('.ClickEvent')?node.clicks:null;
      if(!callbacks)return unknown;
      return updateCallbacks(callbacks,first,name.startsWith('Unregister'));
    }
    case 'add_clicked':case 'remove_clicked':return updateCallbacks(node.clicks,first,name==='remove_clicked');
    case 'BindProperty':node.prop=first;return;
    case 'Bind':return; // the inspector binds this tree to its active SerializedObject
    case 'Unbind':node.prop=null;node.bindingPath='';return;
    case 'TrackPropertyValue':node.tracks.push({prop:first,callback:second,last:first.value});return;
    case 'SetEnabled':node.enabled=!!first;return;
    case 'get_enabledInHierarchy':return inTree(element,'enabled');
    case 'get_enabledSelf':return node.enabled;
    case 'get_style':case 'get_resolvedStyle':return node.style;
    case 'get_hierarchy':case 'get_contentContainer':return element;
    case 'get_parent':return node.parent;
    case 'get_childCount':return node.children.length;
    case 'get_Item':case 'ElementAt':return node.children[first];
    case 'IndexOf':return node.children.indexOf(first);
    case 'Add':return attach(element,first,node.children.length);
    case 'Insert':return attach(element,second,first);
    case 'Clear':for(const child of [...node.children])detach(child);return;
    case 'RemoveFromHierarchy':return detach(element);
    case 'Remove':return detach(first);
    case 'RemoveAt':return detach(node.children[first]);
    case 'Contains':return [...descendants(element)].includes(first);
    case 'AddToClassList':node.classes.add(first);return;
    case 'RemoveFromClassList':node.classes.delete(first);return;
    case 'EnableInClassList':if(second)node.classes.add(first);else node.classes.delete(first);return;
    case 'ClassListContains':return node.classes.has(first);
    case 'ClearClassList':node.classes.clear();return;
    case 'Q':{
      const expected=m.generics?.[0];
      const classes=typeof second==='string'?[second]:list(second);
      return [...descendants(element)].find(e=>(!first||e.$ui.name===first)&&
        classes.every(k=>e.$ui.classes.has(k))&&(!expected||runtime.vm.isa(e.$type,expected)))??null;
    }
    case 'get_value':return node.value;
    case 'set_value':return change(runtime,element,first,true,node.bound);
    case 'SetValueWithoutNotify':return change(runtime,element,first,false,false);
    case 'get_index':return list(node.choices).indexOf(node.value);
    case 'set_index':return change(runtime,element,list(node.choices)[first],true,node.bound);
    case 'get_text':return node.type==='TextField'?node.value:node.text;
    case 'set_text':if(node.type==='TextField')return change(runtime,element,first,true,node.bound);
      node.text=first;return;
    case 'Focus':case 'Blur':case 'MarkDirtyRepaint':return;
  }
  const key=name.slice(4);
  if(['name','label','tooltip','visible','bindingPath','choices','highValue','lowValue','multiline',
      'valueType','isDelayed','isReadOnly','showInputField','objectType','userData','viewDataKey',
      'focusable','allowSceneObjects','showAlpha','hdr','showEyeDropper','pickingMode','tabIndex','maxLength','messageType'].includes(key)){
    if(name.startsWith('set_')) {node[key]=first;return;}
    if(name.startsWith('get_'))return node[key];
  }
  return unknown;
}

// Synchronize bindings before rendering. A notification from a control later
// in the hierarchy can toggle an earlier sibling in the same repaint.
function sync(runtime,element) {
  const node=element.$ui;
  const property=bind(node,runtime);
  if (property) {
    const value=property.value, initial=!node.bound;
    node.bound=true;
    if(initial || !equal(node.lastBound,value)) {
      node.lastBound=runtime.vm.copy(value);
      if(node.kind==='property' && initial) node.value=value;
      else change(runtime,element,value,true,false);
    }
  }
  for(const track of node.tracks){
    if(!equal(track.last,track.prop.value)) {
      track.last=runtime.vm.copy(track.prop.value);
      runtime.vm.invoke(track.callback,[track.prop]);
    }
  }
}

function uiCommand(runtime,element) {
  const node=element.$ui;
  const {kind,type,value}=node;
  const gui=runtime.gui;
  const p=bind(node,runtime);
  const label = (kind==='fold'||kind==='button'?node.text:'') || node.label || p?.meta?.label || node.name;
  const key = node.bindingPath || p?.meta?.name || node.name || label;
  const options = {
    value, key, disabled:gui.disabled || !!node.isReadOnly, tip:node.tooltip, type:className(managedType(node)),
    set:v=>change(runtime,element,v,true,true)
  };
  switch(kind) {
    case 'group':return;
    case 'property':
      if(!p)throw new Unsupported('PropertyField has no binding');
      return gui.property(p, node.label || undefined);
    case 'label':case 'help':return gui.push(kind,node.text,{tip:node.tooltip,disabled:gui.disabled});
    case 'imgui':
      for(const cb of node.clicks)runtime.vm.invoke(cb);
      return;
    case 'button':
      options.set=()=>{
        for(const cb of [...node.clicks])runtime.vm.invoke(cb,[obj(engine+'ClickEvent',{target:element,currentTarget:element})]);
      };
      break;
    case 'fold':case 'check':options.value=!!value;break;
    case 'slider':options.min=node.lowValue;options.max=node.highValue;break;
    case 'text':options.multiline=!!node.multiline;break;
    case 'vector':case 'color':
      if(kind==='color'){
        options.hdr=!!node.hdr;
        options.showAlpha=node.showAlpha==null||!!node.showAlpha;
        options.showEyedropper=node.showEyeDropper==null||!!node.showEyeDropper;
      }
      options.value=components(value);
      options.set=v=>change(runtime,element,vec(value.$type,v),true,true);
      break;
    case 'object':
      if(p)return gui.property(p,label);
      {
        const requested=node.objectType?.name||'UnityEngine.Object';
        const candidates=[null,...[...runtime.entities.values()].filter(e=>runtime.vm.isa(e.$type,requested)&&
          (node.allowSceneObjects!==false&&node.allowSceneObjects!==0||e.$entity.assetPath||!e.$entity.gameObject&&e.$type!=='UnityEngine.GameObject'))];
        options.objectType=requested;
        options.ids=candidates.map(v=>v?.$entity?.id??0);
        options.options=candidates.map(e=>e?.$entity?.name??'None');
        options.value=candidates.indexOf(value);
        options.set=i=>change(runtime,element,candidates[i],true,true);
      }
      break;
    case 'select': {
      if(type==='EnumField') {
        if(p)return gui.property(p,label);
        const data=runtime.vm.types.get(node.valueType);
        if(!data?.enumNames?.length)throw new Unsupported('Unbound EnumField requires enum type metadata');
        options.options=data.enumNames;
        options.value=data.enumValues.indexOf(String(value));
        options.set=i=>change(runtime,element,Number(data.enumValues[i]),true,true);
      } else {
        const choices=list(node.choices);
        options.options=choices.map(text);
        if(type!=='RadioButtonGroup') {
          options.value=choices.indexOf(value);
          options.set=i=>change(runtime,element,choices[i],true,true);
        }
      }
      break;
    }
  }
  return gui.push(kind,label,options);
}

export function drawTree(runtime,root) {
  if(!root?.$ui) throw new Unsupported('CreateInspectorGUI did not return a VisualElement');
  const gui=runtime.gui;
  for(const item of descendants(root)) sync(runtime,item);
  function emit(element,depth) {
    if(depth>128)throw new Unsupported('VisualElement nesting limit exceeded');
    const state=element.$ui;
    if(!state.visible||state.style.display===1||state.style.visibility===1||state.classes.has('unity-hidden'))return;
    const disabled=gui.disabled,indent=gui.indent;
    gui.disabled ||= !state.enabled;
    try {
      uiCommand(runtime,element);
      if(state.kind==='fold') {
        if(!state.value)return;
        gui.indent++;
      }
      for(const child of state.children)emit(child,depth+1);
    } finally {
      gui.indent=indent;
      gui.disabled=disabled;
    }
  }
  emit(root,0);
}
