import {obj,Unsupported} from './machine.js';
import {unknown} from './library.js';

// Reflection is limited to metadata and managed bodies in this particular
// export. Never resolve a method from a browser global or a JS prototype.
const tables=new WeakMap();
const flags={ignoreCase:1,declaredOnly:2,instance:4,static:8,public:16,nonPublic:32,flatten:64};
const defaults=flags.public|flags.instance|flags.static;
const parameter=(type,i)=>obj('System.Reflection.ParameterInfo',{type,position:i});
const own=(target,k)=>target!=null&&Object.hasOwn(target,k);
const elementType=type=>typeof type==='string'&&/\[,*\]$/.test(type)?type.slice(0,type.lastIndexOf('[')):null;

function metadata(vm) {
  if(tables.has(vm))return tables.get(vm);
  const types=new Map(), memberships=new Map();
  const type=name=>{
    if(!name)return null;
    if(!types.has(name))types.set(name,obj('System.Type',{name}));
    return types.get(name);
  };
  function forType(name){
    if (!memberships.has(name))memberships.set(name,{Field:[],Method:[],Property:[],Constructor:[]});
    return memberships.get(name);
  }
  function member(kind,index,data){
    const {owner,name}=data;
    const m=obj('System.Reflection.'+kind+'Info',{kind,index,data,owner,name});
    forType(owner)[kind].push(m);
    return m;
  }
  const fields=vm.il.fields.map((f,i)=>member('Field',i,f));
  const methods=vm.il.methods.map((m,i)=>member(m.name==='.ctor'?'Constructor':'Method',i,m));
  for(const method of methods){
    const m=method.data;
    if(!/^(get|set)_/.test(m.name))continue;
    const name=m.name.slice(4), access=m.name.slice(0,3);
    const property=forType(m.owner).Property.find(p=>p.name===name) ??
      member('Property',method.index,{owner:m.owner,name,hasThis:m.hasThis,isPublic:false,isPrivate:true});
    property[access]=method;
    property.data.isPublic ||= m.isPublic!==false;
    property.data.isPrivate &&= !!m.isPrivate;
  }
  function* members(target,kind,mask) {
    for(let owner=target;owner;owner=vm.base(owner)) {
      const base=owner!==target;
      if(base&&(kind==='Constructor'||mask&flags.declaredOnly))return;
      for(const m of memberships.get(owner)?.[kind]??[]){
        if(m.name==='.cctor')continue;
        const f=m.data, isStatic=kind==='Field'?f.isStatic:!f.hasThis;
        if(base&&(f.isPrivate||isStatic&&!(mask&flags.flatten)))continue;
        if(!(mask&(isStatic?flags.static:flags.instance)))continue;
        if(!(mask&(f.isPublic===false?flags.nonPublic:flags.public)))continue;
        yield m;
      }
    }
  }
  const table={type,fields,methods,members};
  tables.set(vm,table);
  return table;
}

function attributeValue(table,type,value) {
  if(type==='System.String')return value;
  if(type==='System.Boolean')return Number(value==='true'||value==='1');
  if(type==='System.Type')return table.type(value);
  if(type==='System.Char')return value.charCodeAt(0);
  return Number(value);
}
function attribute(vm,table,spec){
  const result=vm.instantiate(spec.type);
  function decode(arg){
    if(arg.isNull)return null;
    const et=elementType(arg.type);
    return et?arg.values.map(v=>attributeValue(table,et,v)):attributeValue(table,arg.type,arg.value);
  }
  const positional=spec.fields.filter(f=>!f.named);
  if(spec.constructorId>=0)vm.call(spec.constructorId,result,positional.map(decode),false,true);
  for(const field of spec.fields) {
    if(!field.named&&spec.constructorId>=0)continue;
    const value=decode(field), key=field.name;
    if(!key||key.startsWith('$'))throw new Unsupported('Invalid custom attribute argument');
    const setter=vm.find(spec.type,'set_'+key,1);
    if(setter>=0)vm.call(setter,result,[value]);
    else if(own(result,'<'+key+'>k__BackingField'))result['<'+key+'>k__BackingField']=value;
    else result[key]=value;
  }
  return result;
}

function fieldValue(vm,member,target,value,write){
  if(member?.kind!=='Field')throw new Unsupported('Unresolved FieldInfo');
  const f=member.data;
  if(f.isStatic){
    vm.init(f.owner);
    const cell=vm.statics.get(member.index)??{value:vm.zero(f.type)};
    if(write)cell.value=vm.copy(value);
    vm.statics.set(member.index,cell);
    return write?undefined:vm.copy(cell.value);
  }
  if(target==null||f.name.startsWith('$'))throw new Unsupported('Invalid field receiver '+f.name);
  if(write){target[f.name]=vm.copy(value);return;}
  return own(target,f.name)?vm.copy(target[f.name]):vm.zero(f.type);
}

function typeName(value){
  if(value?.$type)return value.$type;
  if(Array.isArray(value))return 'System.Array';
  return {string:'System.String',number:'System.Int32',boolean:'System.Boolean'}[typeof value];
}
function enumApi(vm,m,args){
  const [a,b,c]=args;
  const generic=m.generics?.[0], name=generic??a?.name;
  const info=vm.types.get(name);
  if(!info?.isEnum||!info.enumNames?.length)return unknown;
  const values=info.enumValues.map(Number),names=info.enumNames;
  const value=generic?a:b;
  switch(m.name) {
    case 'GetNames':case 'GetEnumNames':return names.slice();
    case 'GetValues':case 'GetEnumValues':return values;
    case 'GetName':case 'GetEnumName':return names[values.indexOf(value)]??null;
    case 'IsDefined':case 'IsEnumDefined':return typeof value==='string'?names.includes(value):values.includes(value);
    case 'Parse':case 'TryParse':{
      const ignoreCase=(generic?b:c)===1;
      const i=names.findIndex(s=>ignoreCase?s.toLowerCase()===value.toLowerCase():s===value);
      const v=i<0&&/^-?\d+$/.test(value)?Number(value):values[i];
      if(m.name==='TryParse'){args.at(-1).set(v??0);return v!==undefined;}
      if(v===undefined)throw new Unsupported('Unknown enum value '+value);
      return v;
    }
    case 'ToObject':return b;
  }
  return unknown;
}

export function reflect(vm,m,self,args){
  const {owner,name}=m,[a,b,c]=args;
  if(owner==='System.Enum')return enumApi(vm,m,args);
  if(!(owner==='System.Type'||owner==='System.Attribute'||owner.startsWith('System.Reflection.')||
      owner==='System.Object'&&name==='GetType'||owner==='System.Activator'))return unknown;
  const table=metadata(vm), type=table.type;
  if(owner==='System.Attribute'&&name==='.ctor')return self;
  if(owner==='System.Object')return type(typeName(self));
  if(name==='op_Equality'||name==='op_Inequality') {
    const same=a===b || a==null&&b==null || a?.$type==='System.Type'&&a?.name===b?.name;
    return name==='op_Equality'?same:!same;
  }
  if(name==='GetTypeFromHandle')return type(a.token.slice(2));
  if(name==='GetFieldFromHandle')return table.fields[Number(a.token.slice(2))];
  if(name==='GetMethodFromHandle')return table.methods[Number(a.token.slice(2))];
  if(name==='GetCustomAttribute'||name==='GetCustomAttributes'||name==='IsDefined') {
    const target=m.hasThis?self:a, explicit=m.hasThis?a:b;
    const requested=m.generics?.[0]??explicit?.name;
    const matching=(target?.data?.attributes??[]).filter(attr=>!requested||vm.isa(attr.type,requested));
    if(name==='IsDefined')return matching.length!==0;
    if(name==='GetCustomAttribute')return matching.length?attribute(vm,table,matching[0]):null;
    return matching.map(spec=>attribute(vm,table,spec));
  }
  if(owner==='System.Activator'&&name==='CreateInstance'){
    const target=m.generics?.[0]??a.name, params=m.generics?.length?[]:Array.isArray(b)?b:[];
    const id=vm.find(target,'.ctor',params.length);
    if(id>=0&&vm.il.methods[id].owner===target)return vm.call(id,vm.instantiate(target),params,false,true);
    if(vm.valueType(target))return vm.zero(target);
    throw new Unsupported('Constructor not included in export: '+target);
  }
  if(!self)return unknown;
  if(self.$type==='System.Type') {
    const t=self.name, info=vm.types.get(t);
    switch(name){
      case 'get_Name':return t.split('[')[0].split(/[.+]/).at(-1);
      case 'get_FullName':case 'ToString':return t;
      case 'get_Namespace':return t.slice(0,Math.max(0,t.split('[')[0].lastIndexOf('.')));
      case 'get_BaseType':return type(info?.parent);
      case 'get_IsArray':return !!elementType(t);
      case 'get_IsValueType':return vm.valueType(t);
      case 'get_IsEnum':return !!info?.isEnum;
      case 'get_IsGenericType':return t.includes('`');
      case 'GetInterfaces':return (info?.interfaces??[]).map(type);
      case 'GetElementType':return type(elementType(t));
      case 'IsAssignableFrom':return !!a&&vm.isa(a.name,t);
      case 'IsInstanceOfType':return a!=null&&vm.isa(typeName(a),t);
      case 'IsSubclassOf':return !!a&&a.name!==t&&vm.isa(t,a.name);
      case 'Equals':return a?.name===t;
      case 'GetEnumValues':case 'GetEnumName':case 'GetEnumNames':case 'IsEnumDefined':return enumApi(vm,m,[self,...args]);
    }
    const match=name.match(/^Get(Field|Method|Property|Constructor)(s|ies)?$/);
    const kind=match?.[1]??(name==='GetProperties'?'Property':null);
    if(kind) {
      const i=m.args.indexOf('System.Reflection.BindingFlags');
      const mask=i>=0?args[i]:defaults;
      const members=[...table.members(t,kind,mask)];
      if(match?.[2]||name==='GetProperties')return members;
      const query=m.args[0]==='System.String'?a:null;
      const signature=args[m.args.indexOf('System.Type[]')];
      return members.find(member=>{
        if(query && (mask&flags.ignoreCase?query.toLowerCase()!==member.name.toLowerCase():member.name!==query))return false;
        const params=member.data.args??member.get?.data.args??[];
        return !signature||signature.length===params.length&&signature.every((t,i)=>t.name===params[i]);
      })??null;
    }
  }
  if(name==='get_Name')return self.name;
  if(name==='get_DeclaringType')return type(self.owner);
  if(name==='get_IsPublic')return self.data?.isPublic!==false;
  if(name==='get_IsPrivate')return !!self.data?.isPrivate;
  if(name==='get_IsStatic')return self.kind==='Field'?self.data.isStatic:!self.data.hasThis;
  if(name==='get_ParameterType')return type(self.type);
  if(name==='get_Position')return self.position;
  if(self.kind==='Field') {
    if(name==='get_FieldType')return type(self.data.type);
    if(name==='GetValue'||name==='SetValue')return fieldValue(vm,self,a,b,name==='SetValue');
  }
  if(self.kind==='Method'||self.kind==='Constructor') {
    if(name==='GetParameters')return self.data.args.map(parameter);
    if(name==='get_ReturnType')return type(self.data.returns);
    if(name==='Invoke'){
      const construct=self.kind==='Constructor';
      const values=args[m.args.indexOf('System.Object[]')]??[];
      return vm.call(self.index,construct?vm.instantiate(self.owner):a,values,true,construct);
    }
  }
  if(self.kind==='Property') {
    if(name==='get_CanRead')return !!self.get;
    if(name==='get_CanWrite')return !!self.set;
    if(name==='get_PropertyType')return type(self.get?.data.returns??self.set.data.args.at(-1));
    if(name==='GetIndexParameters')return (self.get?.data.args??self.set.data.args.slice(0,-1)).map(parameter);
    if(name==='GetGetMethod')return self.get??null;
    if(name==='GetSetMethod')return self.set??null;
    if(name==='GetValue'&&self.get)return vm.call(self.get.index,a,b??[],true);
    if(name==='SetValue'&&self.set)return vm.call(self.set.index,a,[...(c??[]),b],true);
  }
  return unknown;
}
