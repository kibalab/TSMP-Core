import {get,short,obj,Unsupported} from './machine.js';
import {unknown,math,describe} from './library.js';

export const vectorType=t=>/^UnityEngine\.(Vector[234](Int)?|Quaternion|Rect(Int)?|Color(32)?|Bounds(Int)?)$/.test(t);
export function axes(type) {
  if (type.includes('Color'))return ['r','g','b','a'];
  if (type.includes('Rect'))return ['x','y','width','height'];
  if (type.includes('Bounds'))return ['x','y','z','sizeX','sizeY','sizeZ'];
  return ['x','y','z','w'].slice(0,type.includes('2')?2:type.includes('3')?3:4);
}
export function vec(type,values) {
  const result=obj(type);
  axes(type).forEach((k,i)=>result[k]=values[i]??(type.endsWith('Color')&&i===3?1:0));
  return result;
}
export const components=v=>axes(v.$type).map(k=>v[k]??0);
const unity='UnityEngine.';
function vector(type,n,v,args,raw) {
  const [a,b,c]=args, vs=()=>components(v);
  switch(n) {
    case '.ctor':{
      const out=vec(type,args);
      if(raw?.$addr)raw.set(out);else if(v)Object.assign(v,out);
      return out;
    }
    case 'get_identity':return vec(type,[0,0,0,1]);
    case 'get_zero':return vec(type,[]);
    case 'get_one':case 'get_white':return vec(type,[1,1,1,1]);
    case 'get_red':case 'get_right':return vec(type,[1,0,0,1]);
    case 'get_green':case 'get_up':return vec(type,[0,1,0,1]);
    case 'get_blue':case 'get_forward':return vec(type,[0,0,1,1]);
    case 'get_black':return vec(type,[0,0,0,1]);
    case 'get_clear':return vec(type,[0,0,0,0]);
    // Changing a lower edge keeps the opposite edge fixed in UnityEngine.Rect.
    case 'get_xMin':return v.x;
    case 'get_yMin':return v.y;
    case 'set_xMin':v.width+=v.x-a;v.x=a;return;
    case 'set_yMin':v.height+=v.y-a;v.y=a;return;
    case 'get_xMax':return v.x+v.width;
    case 'get_yMax':return v.y+v.height;
    case 'get_center':if(type.includes('Rect'))return vec('UnityEngine.Vector2',[v.x+v.width/2,v.y+v.height/2]);break;
    case 'set_xMax':v.width=a-v.x;return;
    case 'set_yMax':v.height=a-v.y;return;
    case 'get_magnitude':return Math.hypot(...vs());
    case 'get_sqrMagnitude':return vs().reduce((sum,x)=>sum+x*x,0);
    case 'get_Item':return vs()[a];
    case 'set_Item':v[axes(type)[a]]=b;return;
    case 'op_Equality':return components(a).every((x,i)=>x===components(b)[i]);
    case 'op_Inequality':return !components(a).every((x,i)=>x===components(b)[i]);
    case 'op_Addition':case 'op_Subtraction':case 'op_Division':case 'op_Multiply':
    case 'Lerp':case 'Min':case 'Max': {
      const result=axes(type).map(k=>{
        const x=typeof a==='number'?a:a[k], y=typeof b==='number'?b:b[k];
        return n==='op_Addition'?x+y:n==='op_Subtraction'?x-y:n==='op_Division'?x/y:
          n==='op_Multiply'?x*y:math(n,[x,y,c]);
      });
      return vec(type,result);
    }
  }
  if(n.startsWith('get_')&&Object.hasOwn(v??{},n.slice(4)))return v[n.slice(4)];
  if(n.startsWith('set_')&&v){v[n.slice(4)]=a;return;}
  return unknown;
}
export function world(r,m,self,args,raw,create) {
  const {vm,entities}=r;
  const {owner:t,name:n}=m, [a,b,c]=args;
  const ent=self?.$entity;
  const owner=x=>entities.get(x?.$entity?.gameObject)||x;
  const children=x=>(owner(x)?.$entity?.children??[]).map(id=>entities.get(id)).filter(Boolean);
  const componentsOf=x=>(owner(x)?.$entity?.components??[]).map(id=>entities.get(id)).filter(Boolean);
  const transform=x=>componentsOf(x).find(v=>vm.isa(v.$type,'UnityEngine.Transform'))??null;
  const parent=x=>entities.get(owner(x)?.$entity?.parent);
  const bytype=(x,type)=>x?.$type===type||vm.isa(x?.$type,type);
  const all=(base,down,up,depth=0)=>{
    if(!base||depth>80)return [];
    return [...componentsOf(base),...(down?children(base).flatMap(x=>all(x,true,false,depth+1)):[]),
      ...(up?all(parent(base),false,true,depth+1):[])];
  };
  if(vectorType(t)&&n==='op_Implicit'&&vectorType(m.returns))return vec(m.returns,components(a));
  if(vectorType(t))return vector(t,n,self,args,raw);
  if(t==='UnityEngine.Mathf')return math(n,args);
  if(t==='UnityEngine.Object') {
    switch(n) {
      case 'op_Equality':return a===b;
      case 'op_Inequality':return a!==b;
      case 'op_Implicit':return a!=null;
      case 'get_name':return owner(self)?.$entity?.name??self?.name??'';
      case 'set_name':if(ent)ent.name=a;else self.name=a;return;
      case 'ToString':return describe(self);
      case 'GetInstanceID':return ent?.id??0;
      case 'FindObjectOfType':case 'FindObjectsOfType':case 'FindObjectsByType':
      case 'FindAnyObjectByType':case 'FindFirstObjectByType':{
        const target=m.generics?.[0]??a?.name;
        const result=[...entities.values()].filter(x=>bytype(x,target)&&!owner(x).$entity?.external);
        return n.includes('Objects')?result:result[0]??null;
      }
    }
  }
  if(t==='UnityEngine.Component'||t==='UnityEngine.GameObject'||t==='UnityEngine.Behaviour'||t==='UnityEngine.Transform') {
    if(n.startsWith('GetComponent')||n==='TryGetComponent') {
      const type=m.generics?.[0]??a?.name??a;
      const found=all(owner(self),n.includes('Children'),n.includes('Parent')).filter(x=>bytype(x,type));
      if(n==='TryGetComponent'){args.at(-1).set(found[0]??null);return !!found.length;}
      if(n.startsWith('GetComponents'))return found;
      return found[0]??null;
    }
    switch(n) {
      case 'get_transform':return transform(self);
      case 'get_gameObject':return owner(self);
      case 'get_layer':return owner(self).$entity.layer;
      case 'get_tag':return owner(self).$entity.tag;
      case 'get_scene':return obj(unity+'SceneManagement.Scene',{valid:!ent?.external});
      case 'get_activeSelf':case 'get_activeInHierarchy':return owner(self).$entity.active;
      case 'get_enabled':return ent?.enabled!==false;
      case 'set_enabled':ent.enabled=!!a;return;
      case 'get_isActiveAndEnabled':return ent?.enabled!==false&&owner(self).$entity.active!==false;
      case 'get_parent':return transform(parent(self));
      case 'get_childCount':return children(self).length;
      case 'GetChild':return transform(children(self)[a]);
      case 'Find':return transform(children(self).find(x=>x.$entity.name===a));
      case 'IsChildOf':for(let x=owner(self);x;x=parent(x))if(transform(x)===a)return true;return false;
      case 'get_localPosition':case 'get_position':return self.m_LocalPosition;
      case 'get_localScale':return self.m_LocalScale;
      case 'get_localRotation':case 'get_rotation':return self.m_LocalRotation;
      case 'set_localPosition':case 'set_position':self.m_LocalPosition=a;return;
      case 'set_localScale':self.m_LocalScale=a;return;
      case 'set_localRotation':case 'set_rotation':self.m_LocalRotation=a;return;
    }
  }
  if(t==='UnityEngine.SceneManagement.Scene'&&n==='IsValid')return self.valid!==false;
  if(t==='UnityEngine.Application'&&n==='get_unityVersion')return r.data.version;
  if(['UnityEngine.Application','UnityEditor.EditorApplication'].includes(t)){
    if(['get_isPlaying','get_isCompiling','get_isUpdating','get_isPlayingOrWillChangePlaymode'].includes(n))return false;
    if(n==='get_isEditor')return true;
    if(n==='get_timeSinceStartup')return 1;
    if(n==='add_delayCall'){r.pending.push(a);return;}
    if(n.startsWith('add_')||n.startsWith('remove_'))return;
  }
  if(t==='UnityEngine.Time'&&n.startsWith('get_'))return 0;
  if(t==='UnityEngine.Debug'&&n.startsWith('Log')){r.logs.push(describe(a));return;}
  if(t==='UnityEngine.Resources'&&n==='Load')return [...entities.values()].find(x=>x.$entity.name===a)??null;
  if(t==='UnityEditor.AssetDatabase'){
    // Only exported objects, never an editor connection or a filesystem.
    const path=x=>x?.$entity?.assetPath||'';
    const assets=[...entities.values()].filter(x=>path(x));
    if(n==='FindAssets'){
      const term=String(a).match(/t:(\w+)/i)?.[1]?.toLowerCase();
      return [...new Set(assets.filter(v=>!term||term===short(v.$type).toLowerCase()||
        term==='prefab'&&path(v).endsWith('.prefab')).map(path))];
    }
    if(n==='GUIDToAssetPath'||n==='AssetPathToGUID')return a;
    if(n==='GetAssetPath')return path(a);
    if(n==='LoadAssetAtPath'||n==='LoadMainAssetAtPath') {
      const type=m.generics?.[0]??b?.name;
      return assets.find(v=>path(v)===a&&(!type||bytype(v,type)))??null;
    }
    if(n==='Contains')return !!path(a);
  }
  if(t==='UnityEditor.EditorUtility'){
    if(n==='SetDirty')return;
    if(n==='IsPersistent')return !!owner(a)?.$entity?.external;
  }
  if(t.endsWith('.PrefabStageUtility')&&n.startsWith('Get'))return null;
  if(t==='UnityEditor.Undo'&&['RecordObject','RecordObjects','RegisterCompleteObjectUndo'].includes(n))return;
  // A web edit updates only the in-memory object, never the source prefab.
  if(t==='UnityEditor.PrefabUtility'&&n==='RecordPrefabInstancePropertyModifications')return;
  if(t==='UnityEngine.Texture'||t==='UnityEngine.RenderTexture') {
    if(n==='IsCreated')return !!self?.$created;
    if(n==='Release'){self.$created=false;return;}
    if(n==='Create'){self.$created=true;return true;}
    if(n.startsWith('get_'))return self?.[n.slice(4)]??vm.zero(m.returns);
    if(n.startsWith('set_')){if(self)self[n.slice(4)]=a;return;}
  }
  if(t==='UnityEngine.Material'){
    if(n==='HasProperty')return Object.hasOwn(self,a);
    if(n==='get_shader')return self.$entity?.shader?obj('UnityEngine.Shader',{name:self.$entity.shader}):null;
    if(/^Get(Texture|Float|Int|Color|Vector)$/.test(n))return self[a]??vm.zero(m.returns);
    if(/^Set(Texture|Float|Int|Color|Vector)$/.test(n)){self[a]=b;return;}
    if(n==='EnableKeyword'||n==='DisableKeyword'){self['keyword:'+a]=n==='EnableKeyword';return;}
  }
  if(t==='UnityEngine.Shader'&&n==='PropertyToID')return a;
  if(t==='UnityEngine.Shader'&&n==='get_isSupported')return false;
  if(t==='UnityEngine.SystemInfo'&&n.startsWith('Supports'))return false;
  if(t==='UnityEngine.TextAsset'&&n==='get_text')return '';
  if(n==='.ctor'&&['UnityEngine.MonoBehaviour','UnityEngine.ScriptableObject','UnityEditor.Editor',
    'UnityEditor.GUIDrawer','UnityEditor.PropertyDrawer','UnityEditor.IMGUI.Controls.BoxBoundsHandle',
    'UnityEngine.PropertyAttribute','UnityEngine.Object','System.Attribute'].includes(t))return;
  return unknown;
}
