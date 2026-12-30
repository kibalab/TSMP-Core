// A bounded CIL evaluator. No eval(), Function(), filesystem, or network bridge.
// Only methods present in this export and the explicit host API are callable.
export class Unsupported extends Error {}
export const get = x => x?.$addr ? x.get() : x;
export function addr(container,key) {
  return {$addr:true, get:()=>container[key], set:n=>{ container[key]=n; }};
}
export const obj = (type,fields={})=>Object.assign(Object.create(null),{$type:type},fields);
export const short = s=>s?.split('.').at(-1) || '';
export const truth = x=> !!get(x);
export const blank = x=>x==null?'':String(x);
const index = (op,s)=>/\.\d$/.test(op)?Number(op.at(-1)):Number(s);
function parse(line) {
  const n=line.indexOf(' ');
  return n<0?[line,'']:[line.slice(0,n),line.slice(n+1)];
}
const tooBig='Inspector execution budget exceeded';
export function bounded(x,limit=65536) {
  if (!Number.isInteger(x) || x<0 || x>limit) throw new Unsupported('Unsupported allocation size '+x);
  return x;
}
const primitive=/^System\.(Boolean|S?Byte|Char|U?Int(16|32|64|Ptr)|Double|Single|Decimal)$/;
const vector=/^UnityEngine\.(Vector[234](Int)?|Quaternion|Rect(Int)?|Color(32)?|Bounds(Int)?)$/;
export class Machine {
  constructor(data, external) {
    this.il=data;
    this.external=external;
    this.types=new Map(data.types.map(t=>[t.name,t]));
    this.byName=new Map();
    this.instructions=new Map();
    this.statics=new Map();
    this.ready=new Set();
    this.actions=new Map();
    this.ancestry=new Map();
    this.fieldList=new Map();
    this.frames=[];
    this.begin();
    for(const [i,m] of data.methods.entries()) this.byName.set(m.owner+'::'+m.name+'/'+m.args.length,i);
    for(const [i,f] of data.fields.entries()) if(!f.isStatic) {
      if(!this.fieldList.has(f.owner)) this.fieldList.set(f.owner,[]);
      this.fieldList.get(f.owner).push(i);
    }
  }
  begin() {this.left=1500000;this.allocations=500000;this.frames.length=0;}
  base(name){return this.types.get(name)?.parent;}
  isa(type,base) {
    if(!type||!base)return false;
    if(type===base||base==='System.Object')return true;
    if(type.endsWith('[]') && ['System.Array','System.Collections.IEnumerable'].includes(base))return true;
    if(!this.ancestry.has(type)){
      const chain=new Set();
      for(let t=type;t&&!chain.has(t);t=this.base(t)){
        chain.add(t);for(const iface of this.types.get(t)?.interfaces??[])chain.add(iface);
      }
      this.ancestry.set(type,chain);
    }
    return this.ancestry.get(type).has(base);
  }
  find(type,name,arity) {
    for(let t=type;t;t=this.base(t)) {
      const m=this.byName.get(t+'::'+name+'/'+arity);
      if(m!==undefined)return m;
    }
    return -1;
  }
  valueType(t){return primitive.test(t)||vector.test(t)||!!this.types.get(t)?.valueType;}
  zero(t,depth=0) {
    if(!t||depth>12)return null;
    if(primitive.test(t)||this.types.get(t)?.isEnum)return 0;
    if(this.valueType(t)) return this.instantiate(t,depth);
    return null;
  }
  instantiate(t,depth=0) {
    if(--this.allocations<0) throw new Unsupported(tooBig);
    const instance=obj(t);
    if(vector.test(t))for(const key of ['x','y','z','w','width','height','r','g','b','a']) instance[key]=0;
    for(let name=t;name;name=this.base(name))for(const i of this.fieldList.get(name)??[]) {
      const f=this.il.fields[i];
      instance[f.name]=this.zero(f.type,depth+1);
    }
    return instance;
  }
  copy(x) {
    if(!x?.$type||!this.valueType(x.$type)||x.$addr)return x;
    const ret=obj(x.$type,x);
    for(const key of Object.keys(x)) if(x[key]?.$type && this.valueType(x[key].$type))ret[key]=this.copy(x[key]);
    return ret;
  }
  init(t) {
    if(this.ready.has(t))return;
    this.ready.add(t);
    const n=this.types.get(t)?.cctor;
    if(n>=0 && this.il.methods[n]?.name==='.cctor') this.call(n,null,[]);
  }
  dispatch(id,instance){
    const m=this.il.methods[id],t=get(instance)?.$type;
    if(!t)return id;
    const exact=m.overrides?.find(o=>o.type===t);
    if(exact)return exact.method;
    for(let n=t;n&&n!==m.owner;n=this.base(n)) {
      const target=m.overrides?.find(o=>o.type===n);
      if(target)return target.method;
    }
    return id;
  }
  // A GUI button may call a native window or GPU even via a helper. Inspect
  // the guarded branch only. Never execute the handler just to discover this.
  actionBlocker() {
    const id=this.caller, at=this.next;
    if(id==null)return '';
    const key=id+':'+at;
    if(this.actions.has(key))return this.actions.get(key);
    const code=this.instructions.get(id);
    let i=at;
    while(/^(nop|stloc|ldloc)/.test(code[i]?.[0]))i++;
    let branch=[];
    if(code[i]?.[0].startsWith('brfalse'))branch=code.slice(i+1,+code[i][1]);
    if(code[i]?.[0].startsWith('brtrue')&&code[i+1]?.[0]==='ret')branch=code.slice(+code[i][1]);
    const blocked=this.nativeDependency(branch);
    this.actions.set(key,blocked);
    return blocked;
  }
  nativeDependency(branch) {
    const todo=[branch],seen=new Set(),strings=new Set();
    let reflected=false;
    while(todo.length) {
      const instructions=todo.pop();
      for(const [op,arg] of instructions) {
        if(op==='ldstr')strings.add(arg);
        if(!['call','callvirt','ldftn','ldvirtftn','newobj'].includes(op))continue;
        const m=this.il.methods[+arg];
        if(!m||seen.has(m))continue;
        seen.add(m);
        if(m.code?.length)todo.push(m.code.map(parse));
        else {
          const name=m.owner+'.'+m.name;
          if(/^(UnityEngine\.(Graphics|GL|Rendering\.AsyncGPUReadback)|UnityEditor\.(EditorWindow|AssetDatabase\.(CreateAsset|DeleteAsset|SaveAssets|MoveAsset|ImportAsset))|System\.(IO\.(File|Directory|FileStream)|Diagnostics\.Process|Net\.))/.test(name))return name;
          if(name==='System.Type.GetMethod')reflected=true;
        }
      }
      if(!todo.length&&reflected&&strings.size) {
        // Literal member names can also be passed through a reflection helper.
        for(const m of this.il.methods)if(!seen.has(m)&&m.code?.length&&strings.has(m.name)) {
          seen.add(m);todo.push(m.code.map(parse));
        }
        strings.clear();
      }
    }
    return '';
  }
  invoke(fn,args=[]) {
    if(typeof fn==='function')return fn(...args);
    if(fn?.$delegate)return this.call(fn.$delegate.method,fn.$delegate.target,args);
    throw new Unsupported('Not a managed delegate');
  }
  call(id,instance,args=[],virtual=false,newObject=false) {
    if(virtual)id=this.dispatch(id,instance);
    const m=this.il.methods[id];
    if(!m)throw new Unsupported('Missing method #'+id);
    if(this.frames.length>170||--this.left<0) throw new Unsupported(tooBig);
    const entry=m.owner+'::'+m.name;
    this.frames.push(entry);
    try {
      if(m.name!=='.cctor')this.init(m.owner);
      const self=get(instance);
      if(!m.code?.length) {
        const value=this.external(m,self,args.map((x,i)=>m.args[i].endsWith('&')?x:get(x)),instance,newObject);
        if(newObject)return value===undefined?self:value;
        return m.returns==='System.Boolean'?Number(!!value):value;
      }
      const result=this.execute(id,m,m.hasThis?[instance,...args]:args);
      return newObject?self:result;
    } catch(e) {
      if(!e.frames)e.frames=this.frames.slice(-12);
      throw e;
    } finally {this.frames.pop();}
  }
  execute(id,m,args) {
    if(!this.instructions.has(id))this.instructions.set(id,m.code.map(parse));
    const code=this.instructions.get(id);
    const locals=(m.locals??[]).map(t=>this.zero(t));
    const stack=[], handlers=m.handlers||[], leave=[];
    // CIL 'div' and 'mul' depend on the stack type. A float may have an
    // integral value (1f/2f is still 0.5), so retain numeric type tags.
    const tags=[];
    const pop=()=>stack.pop();
    const push=(x,tag='')=>{tags[stack.length]=tag;stack.push(x);};
    const numeric=t=> t==='System.Single'||t==='System.Double';
    const argType=i=>m.args[i-(m.hasThis?1:0)];
    const cmp=(op,a,b)=>{
      const x=op.includes('.un')&&typeof a==='number'?a>>>0:a;
      const y=op.includes('.un')&&typeof b==='number'?b>>>0:b;
      switch(op.split('.')[0]){
        case 'beq':case 'ceq':return x===y||(x==null&&y==null);
        case 'bne':return x!==y&&!(x==null&&y==null);
        case 'bge':return x>=y;
        case 'bgt':case 'cgt':return b==null?x!=null:x>y;
        case 'ble':return x<=y;
        case 'blt':case 'clt':return x<y;
      }
    };
    let pc=0;
    while(pc<code.length){
      if(--this.left<0||pc<0||stack.length>8192) throw new Unsupported(tooBig);
      const [op,s]=code[pc++];
      const base=op.split('.')[0];
      try {
      switch(base) {
        case 'nop':case 'volatile':case 'constrained':case 'readonly':case 'tail':case 'unaligned':break;
        case 'ldarg':{const i=index(op,s);push(args[i],argType(i));break;}
        case 'starg':args[index(op,s)]=pop();break;
        case 'ldarga':push(addr(args,index(op,s)));break;
        case 'ldloc':{const i=index(op,s);push(this.copy(locals[i]),m.locals[i]);break;}
        case 'ldloca':push(addr(locals,index(op,s)));break;
        case 'stloc':locals[index(op,s)]=pop();break;
        case 'ldstr':push(s);break;
        case 'ldnull':push(null);break;
        case 'ldc':push(op==='ldc.i4.m1'?-1:/^ldc\.i4\.\d$/.test(op)?+op.at(-1):op==='ldc.r4'?Math.fround(+s):+s,
          op==='ldc.r4'?'System.Single':op==='ldc.r8'?'System.Double':op==='ldc.i8'?'System.Int64':'System.Int32');break;
        case 'dup':push(this.copy(stack.at(-1)),tags[stack.length-1]);break;
        case 'pop':pop();break;
        case 'neg':push(-pop(),tags[stack.length]);break;
        case 'not':push(~pop());break;
        case 'br':pc=+s;break;
        case 'brtrue':if(pop())pc=+s;break;
        case 'brfalse':if(!pop())pc=+s;break;
        case 'ceq':case 'clt':case 'cgt': {
          const b=pop(),a=pop();push(+cmp(op,a,b));break;
        }
        case 'beq':case 'bne':case 'blt':case 'bgt':case 'ble':case 'bge': {
          const b=pop(),a=pop();if(cmp(op,a,b))pc=+s;break;
        }
        case 'switch':{const i=pop(),dests=s.split(',');if(dests[i]!=null)pc=+dests[i];break;}
        case 'add':case 'sub':case 'mul':case 'div':case 'rem':case 'shl':case 'shr':
        case 'and':case 'or':case 'xor': {
          let b=pop(),a=pop();
          const lhs=tags[stack.length],rhs=tags[stack.length+1];
          const type=numeric(lhs)?lhs:numeric(rhs)?rhs:lhs??rhs;
          const float=numeric(type), wide=type?.endsWith('64');
          const number=x=>push(type==='System.Single'?Math.fround(x):float||wide?x:x|0,type);
          if(op.endsWith('.un')){a>>>=0;b>>>=0;}
          switch(base){
            case 'add':number(a+b);break;
            case 'sub':number(a-b);break;
            case 'mul':number(float||wide?a*b:Math.imul(a,b));break;
            case 'div':if(!b&&!float)throw new Error('Divide by zero');number(float?a/b:Math.trunc(a/b));break;
            case 'rem':number(a%b);break;
            case 'shl':push(a<<b);break;
            case 'shr':push(op.endsWith('.un')?a>>>b:a>>b);break;
            case 'and':push(a&b);break;
            case 'or':push(a|b);break;
            case 'xor':push(a^b);break;
          }break;
        }
        case 'conv':{
          const n=pop(),k=op.replace('.ovf','').split('.')[1];
          push(k==='r4'?Math.fround(n):k==='r8'?+n:k==='r'?n>>>0:k==='u1'?n&255:
            k==='i1'?n<<24>>24:k==='u2'?n&65535:k==='i2'?n<<16>>16:k==='u4'?n>>>0:
            k==='i4'?n|0:Math.trunc(n),k==='r4'?'System.Single':k.startsWith('r')?'System.Double':k.endsWith('8')?'System.Int64':'System.Int32');break;
        }
        case 'ldsfld':case 'ldsflda':case 'stsfld':{
          const i=+s,f=this.il.fields[i]; this.init(f.owner);
          if(!this.statics.has(i))this.statics.set(i,{value:f.owner==='System.String'&&f.name==='Empty'?'':this.zero(f.type)});
          const cell=this.statics.get(i);
          if(base==='stsfld')cell.value=pop();
          else push(base==='ldsflda'?addr(cell,'value'):this.copy(cell.value),f.type);
          break;
        }
        case 'ldfld':case 'ldflda':case 'stfld': {
          const f=this.il.fields[+s];
          const value=base==='stfld'?pop():undefined;
          const o=get(pop());
          if(o==null)throw new Unsupported('Null receiver for '+f.owner+'.'+f.name);
          if(base==='stfld'){
            if(o.$entity && o[f.name]!==value)this.onWrite?.(o,f);
            o[f.name]=value;
          }
          else if(base==='ldflda')push(addr(o,f.name));
          else push(this.copy(o[f.name]??this.zero(f.type)),f.type);
          break;
        }
        case 'ldind':case 'ldobj':push(this.copy(get(pop())),op.endsWith('r4')?'System.Single':op.endsWith('r8')?'System.Double':s);break;
        case 'stind':case 'stobj':{const v=pop();pop().set(v);break;}
        case 'initobj':pop().set(this.zero(s));break;
        case 'newarr':{
          const count=bounded(pop(),262144);
          this.allocations-=count;
          if(this.allocations<0)throw new Unsupported(tooBig);
          const arr=Array.from({length:count},()=>this.zero(s));
          Object.defineProperty(arr,'$type',{value:s+'[]'});
          push(arr);break;
        }
        case 'ldlen':push(pop().length);break;
        case 'ldelem':case 'ldelema':case 'stelem':{
          const v=base==='stelem'?pop():null,idx=pop(),arr=pop();
          if(!arr||idx<0||idx>=arr.length) throw new Unsupported('Array index out of bounds '+idx);
          if(base==='stelem')arr[idx]=v;
          else push(base==='ldelema'?addr(arr,idx):this.copy(arr[idx]),op.endsWith('r4')?'System.Single':op.endsWith('r8')?'System.Double':s);
          break;
        }
        case 'box':if(this.types.get(s)?.isEnum)push({$enum:s,value:pop()});break;
        case 'unbox':if(stack.at(-1)?.$enum)push(pop().value);break;
        case 'castclass':break;
        case 'isinst':{
          const x=pop();
          push(x!=null&&(this.isa(x.$type,s)||typeof x==='string'&&s==='System.String'||s==='System.Object')?x:null);
          break;
        }
        case 'ldtoken':push({token:s});break;
        case 'ldftn':case 'ldvirtftn':push({method:base==='ldftn'?+s:this.dispatch(+s,pop())});break;
        case 'call':case 'callvirt':case 'newobj':{
          const callee=this.il.methods[+s],create=base==='newobj';
          if(!callee)throw new Unsupported('Unknown reference '+s);
          const params=stack.splice(stack.length-callee.args.length);
          const self=create?this.instantiate(callee.owner):callee.hasThis?pop():null;
          // Constrained enum calls pass a managed pointer, not a boxed object.
          const prefix=code[pc-2];
          if(callee.name==='ToString'&&!params.length&&prefix?.[0]==='constrained.'){
            const type=this.types.get(prefix[1]);
            if(type?.isEnum){
              const value=String(get(self));
              push(type.enumNames[type.enumValues.indexOf(value)]??value,callee.returns);
              break;
            }
          }
          this.caller=id;this.next=pc;
          const result=this.call(+s,self,params,base==='callvirt',create);
          if(create||callee.returns!=='System.Void')push(result,callee.returns);
          break;
        }
        case 'leave':{
          const pending=handlers.filter(h=>h.kind.toLowerCase()==='finally'&&pc-1>=h.start&&pc-1<h.end&&
            !(+s>=h.start&&+s<h.end)).sort((a,b)=>b.start-a.start);
          stack.length=0;
          leave.push(+s,...pending.map(h=>h.handler));pc=leave.pop();break;
        }
        case 'endfinally':{
          const destination=leave.pop()??code.length;
          if(typeof destination!=='number')throw destination;
          pc=destination;break;
        }
        case 'ret':return pop();
        case 'throw':case 'rethrow':throw new Unsupported('Managed exception: '+(pop()?.message||m.name));
        default:throw new Unsupported('CIL '+op);
      }
      } catch(error) {
        const handler=handlers.filter(h=>h.kind==='finally'&&pc-1>=h.start&&pc-1<h.end)
          .sort((a,b)=>b.start-a.start)[0];
        if(!handler)throw error;
        stack.length=0;leave.push(error);pc=handler.handler;
      }
    }
  }
}
