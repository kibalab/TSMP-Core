import { Unsupported, obj, get, blank, bounded } from './machine.js';

export const unknown=Symbol('external');
export const clamp=(n,lo,hi)=>n<lo?lo:n>hi?hi:n;
export const describe=x=> x?.$type==='UnityEngine.GUIContent'?x.text??'':x?.$entity?.name??x?.name??blank(x);
export const typeobject=name=>obj('System.Type',{name});
export function math(name,args) {
  const [a,b,c]=args;
  switch(name){
    case 'Max':return Math.max(...(Array.isArray(a)?a:args));
    case 'Min':return Math.min(...(Array.isArray(a)?a:args));
    case 'Abs':return Math.abs(a);
    case 'Clamp':return clamp(a,b,c);
    case 'Clamp01':return clamp(a,0,1);
    case 'Round':case 'RoundToInt':return a%1===0.5 && Math.floor(a)%2===0 ? Math.floor(a) :
      a%1===-0.5&&Math.floor(a)%2===0 ? Math.floor(a) : Math.round(a);
    case 'CeilToInt':case 'Ceil':case 'Ceiling':return Math.ceil(a);
    case 'FloorToInt':case 'Floor':return Math.floor(a);
    case 'Sign':return a<0?-1:1;
    case 'Lerp':return a+(b-a)*clamp(c,0,1);
    case 'LerpUnclamped':return a+(b-a)*c;
    case 'InverseLerp':return a===b?0:clamp((c-a)/(b-a),0,1);
    case 'Repeat':return a-Math.floor(a/b)*b;
    case 'Approximately':return Math.abs(b-a)<Math.max(1e-6*Math.max(Math.abs(a),Math.abs(b)),1e-44);
    case 'NextPowerOfTwo':return a===0?0:2**Math.ceil(Math.log2(a));
    case 'ClosestPowerOfTwo':return a===0?0:2**Math.round(Math.log2(a));
    case 'IsPowerOfTwo':return a>0&&!(a&(a-1));
    case 'Pow':case 'Sqrt':case 'Sin':case 'Cos':case 'Tan':case 'Asin':case 'Acos':case 'Atan':
    case 'Atan2':case 'Exp':case 'Log10':case 'Trunc':return Math[name.toLowerCase()](...args);
    case 'Log':return b?Math.log(a)/Math.log(b):Math.log(a);
    default:return unknown;
  }
}

const numberTypes=/^System\.(Int\d+|UInt\d+|SByte|Byte|Boolean|Single|Double|Char)$/;
function fmt(v,s=''){
  if (v==null)return '';
  if(typeof v==='number'&&s) {
    const n=clamp(parseInt(s.slice(1),10)||0,0,24);
    if(/^f/i.test(s))return v.toFixed(s.length===1?2:n);
    if(/^d/i.test(s))return String(v).padStart(n,'0');
    if(/^x/i.test(s))return (v>>>0).toString(16).padStart(n,'0').toUpperCase();
    if(/^0\.0+$/.test(s))return v.toFixed(s.length-2);
  }
  return describe(v);
}
const format=(text,args)=>text.replace(/{(\d+)(?::([^}]*))?}/g,(_,i,s)=>fmt(args[i],s));
function asList(x){return Array.isArray(x)?x:x?.items??[];}
function compare(a,b){return a<b?-1:a>b?1:0;}
function initialize(vm,array,handle) {
  const raw=vm.il.fields[Number(handle.token.slice(2))]?.data;
  if(!raw)throw new Unsupported('Missing constant array');
  const bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));
  const view=new DataView(bytes.buffer);
  const element=array.$type.slice(0,-2);
  const type=vm.types.get(element);
  const storage=type?.isEnum ? (type.enumStorage??'System.Int32') : element;
  const kind=storage.replace(/^System\./,'');
  const reader={Byte:'Uint8',SByte:'Int8',Int16:'Int16',UInt16:'Uint16',Int32:'Int32',UInt32:'Uint32',
    Single:'Float32',Double:'Float64',Char:'Uint16',Boolean:'Uint8'}[kind];
  if(!reader)throw new Unsupported('Static array of '+kind);
  for(let i=0;i<array.length;i++)array[i]=view['get'+reader](i*bytes.length/array.length,true);
}

export function library(vm,m,self,args,raw,create) {
  const {name:n,owner:t}=m,[a,b,c,d]=args;
  const invoke=(f,...params)=>vm.invoke(f,params);
  if(t==='System.Math'||t==='System.MathF')return math(n,args);
  if(t==='System.Runtime.CompilerServices.RuntimeHelpers'&&n==='InitializeArray')return initialize(vm,a,b);
  if(n==='.ctor'&&b?.method!=null) {
    self.$delegate={target:a,method:b.method};return self;
  }
  if(n==='Invoke'&&self?.$delegate)return vm.invoke(self,args);
  if(t==='System.Delegate'||t==='System.MulticastDelegate') {
    if(n==='Combine')return a&&b?(...v)=>{vm.invoke(a,v);return vm.invoke(b,v);}:a??b;
    if(n==='Remove')return a===b?null:a;
  }
  if(t==='System.Object') {
    if(n==='.ctor'||n==='Finalize')return;
    if(n==='GetType')return typeobject(self.$type??(typeof self==='string'?'System.String':'System.Int32'));
    if(n==='ReferenceEquals')return a===b;
    if(n==='Equals')return m.hasThis?self===a:a===b;
    if(n==='ToString')return describe(self);
  }
  if(t==='System.IO.Path'&&n==='GetDirectoryName')return a?.substring(0,a.lastIndexOf('/'))??null;
  if(t==='System.Type'||t==='System.Reflection.MemberInfo'){
    if(n==='GetTypeFromHandle')return typeobject(a.token.slice(2));
    if(n==='op_Equality')return a?.name===b?.name;
    if(n==='op_Inequality')return a?.name!==b?.name;
    if(n==='get_Name')return self.name.split(/[.+]/).at(-1);
    if(n==='get_FullName')return self.name;
    if(n==='get_BaseType')return typeobject(vm.base(self.name));
    if(n==='IsAssignableFrom')return vm.isa(a.name,self.name);
    if(n==='IsInstanceOfType')return vm.isa(a?.$type,self.name);
    if(n==='GetField')return obj('System.Reflection.FieldInfo',{name:a});
  }
  if(t==='System.Reflection.FieldInfo'){
    if(n==='GetValue')return a[self.name];
    if(n==='SetValue'){a[self.name]=b;return;}
  }
  if(t==='System.String'){
    switch(n) {
      case 'get_Length':return self.length;
      case 'get_Chars':return self.charCodeAt(a);
      case 'Concat':return (Array.isArray(a)?a:args).map(x=>fmt(x)).join('');
      case 'Format':return format(a,Array.isArray(b)?b:args.slice(1));
      case 'IsNullOrEmpty':return !a;
      case 'IsNullOrWhiteSpace':return !a?.trim();
      case 'op_Equality':return a===b;
      case 'op_Inequality':return a!==b;
      case 'Equals':return m.hasThis?self===a:a===b;
      case 'Join':return asList(b).join(a);
      case 'Compare':case 'CompareOrdinal':return compare(a,b);
      case 'CompareTo':return compare(self,a);
      case 'Contains':return self.includes(a);
      case 'StartsWith':return self.startsWith(a);
      case 'EndsWith':return self.endsWith(a);
      case 'IndexOf':return self.indexOf(typeof a==='number'?String.fromCharCode(a):a);
      case 'LastIndexOf':return self.lastIndexOf(typeof a==='number'?String.fromCharCode(a):a);
      case 'Substring':return self.slice(a,b==null?undefined:a+b);
      case 'Replace':return self.replaceAll(a,b);
      case 'Trim':return self.trim();
      case 'ToLower':case 'ToLowerInvariant':return self.toLowerCase();
      case 'ToUpper':case 'ToUpperInvariant':return self.toUpperCase();
      case 'ToString':return self;
    }
  }
  if(t==='System.Text.StringBuilder'){
    if(n==='.ctor'){self.buffer=typeof a==='string'?a:'';return self;}
    if(n==='ToString')return self.buffer;
    if(n==='get_Length')return self.buffer.length;
    if(n==='Clear'){self.buffer='';return self;}
    if(n==='Append'||n==='AppendLine'){self.buffer+=(m.args[0]==='System.Char'?String.fromCharCode(a):fmt(a))+(n==='AppendLine'?'\n':'');return self;}
    if(n==='AppendFormat'){self.buffer+=format(a,args.slice(1));return self;}
  }
  if(numberTypes.test(t)||t==='System.Enum'||t==='System.Convert') {
    if(n==='ToString')return t==='System.Boolean'?(self?'True':'False'):fmt(self??a,self==null?b:a);
    if(n==='CompareTo')return compare(self,a);
    if(n==='Equals')return self===a;
    if(n==='IsNaN')return Number.isNaN(a);
    if(n==='IsInfinity')return !Number.isFinite(a);
    if(n==='TryParse'){const v=Number(a);args.at(-1).set(v||0);return Number.isFinite(v);}
    if(n==='Parse'||n==='ToDouble'||n==='ToSingle')return Number(a);
    if(n==='ToInt32')return a|0;
    if(n==='ToUInt32')return a>>>0;
    if(n==='HasFlag')return (self&a)===a;
  }
  if(t==='System.Array'){
    switch(n) {
      case 'Empty':return [];
      case 'GetValue':return self[a];
      case 'SetValue':self[b]=a;return;
      case 'CreateInstance':return Array.from({length:bounded(b)},()=>vm.zero(a.name));
      case 'Clone':return self.slice();
      case 'get_Length':case 'GetLength':return self.length;
      case 'IndexOf':return a.indexOf(b);
      case 'Resize':{const items=get(a)??[];items.length=bounded(b);a.set(items);return;}
      case 'Copy':if(args.length===3)b.splice(0,c,...a.slice(0,c));else c.splice(d,args[4],...a.slice(b,b+args[4]));return;
      case 'Clear':a.fill(vm.zero(a.$type?.slice(0,-2)),b,b+c);return;
      case 'Sort':a.sort(b?(x,y)=>invoke(b,x,y):compare);return;
      case 'Find':return a.find(v=>invoke(b,v))??null;
      case 'Exists':return a.some(v=>invoke(b,v));
    }
  }
  if(t.startsWith('System.Linq.Enumerable')) {
    const xs=asList(a);
    const map=()=>b?xs.map(v=>invoke(b,v)):xs;
    const filtered=()=>b?xs.filter(v=>invoke(b,v)):xs;
    switch(n){
      case 'Any':return b?xs.some(v=>invoke(b,v)):!!xs.length;
      case 'All':return xs.every(v=>invoke(b,v));
      case 'Where':return filtered();
      case 'Select':return map();
      case 'ToArray':return xs.slice();
      case 'ToList':return obj(m.returns,{items:xs.slice()});
      case 'Count':return filtered().length;
      case 'Contains':return xs.includes(b);
      case 'Distinct':return [...new Set(xs)];
      case 'First':case 'FirstOrDefault':return filtered()[0]??vm.zero(m.returns);
      case 'Last':case 'LastOrDefault':return filtered().at(-1)??vm.zero(m.returns);
      case 'Max':return Math.max(...map());
      case 'Min':return Math.min(...map());
      case 'Sum':return map().reduce((x,y)=>x+y,0);
      case 'OrderBy':case 'OrderByDescending':return xs.slice().sort((x,y)=>
        compare(invoke(b,x),invoke(b,y))*(n==='OrderBy'?1:-1));
      case 'Take':return xs.slice(0,b);
      case 'Skip':return xs.slice(b);
      case 'Range':return Array.from({length:bounded(b)},(_,i)=>a+i);
      case 'Empty':return [];
    }
  }
  if(t.startsWith('System.Collections.')||t==='System.IDisposable'){
    if(n==='Dispose'&&!self?.scope)return;
    if(n==='.ctor'){
      if(t.includes('Dictionary'))self.map=new Map();
      else self.items=asList(a).slice();
      return self;
    }
    if(self?.map){
      switch(n){
        case 'get_Count':return self.map.size;
        case 'ContainsKey':return self.map.has(a);
        case 'get_Item':return self.map.get(a);
        case 'TryGetValue':b.set(self.map.get(a)??null);return self.map.has(a);
        case 'Add':case 'set_Item':self.map.set(a,b);return;
        case 'Remove':return self.map.delete(a);
        case 'Clear':self.map.clear();return;
      }
    }
    const items=asList(self);
    switch(n){
      case 'get_Count':return items.length;
      case 'get_Item':return vm.copy(items[a]);
      case 'set_Item':items[a]=b;return;
      case 'Add':if(t.includes('HashSet')&&items.includes(a))return false;items.push(vm.copy(a));return true;
      case 'Insert':items.splice(a,0,b);return;
      case 'RemoveAt':items.splice(a,1);return;
      case 'Remove':if(!items.includes(a))return false;items.splice(items.indexOf(a),1);return true;
      case 'Clear':items.length=0;return;
      case 'AddRange':items.push(...asList(a));return;
      case 'IndexOf':return items.indexOf(a);
      case 'Sort':items.sort(a?(x,y)=>invoke(a,x,y):compare);return;
      case 'ToArray':return items.slice();
      case 'Contains':return items.includes(a);
      case 'GetEnumerator':return obj(m.returns,{items,pos:-1});
      case 'MoveNext':return ++self.pos<items.length;
      case 'get_Current':return items[self.pos];
      case 'Find':return items.find(x=>invoke(a,x))??null;
      case 'FindIndex':return items.findIndex(x=>invoke(a,x));
    }
  }
  return unknown;
}
