import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {resolve,dirname,relative,join,sep} from 'node:path';
import assert from 'node:assert/strict';
import {parse} from 'yaml';
import {sources,languages,site,editionDir} from '../scripts/original.mjs';
import {unity,captureId,capturePath} from '../scripts/site-settings.mjs';
import {targets} from '../scripts/inspector-fields.mjs';
process.chdir(site);
const read=path=>readFileSync(path,'utf8');
const json=p=>JSON.parse(read(p));
const cfg=parse(read('tora.yml'));
const versions=Object.keys(sources);
const base=(edition,locale)=>[cfg.editions[edition].prefix,cfg.locales[locale].prefix].filter(Boolean).join('/');
const ids=new Map(versions.map(v=>[v,readdirSync(join(editionDir(v),'docs'),{recursive:true})
  .filter(p=>p.endsWith('.md')).map(p=>p.slice(0,-3).split(sep).join('/')).sort()]));
const expectedCount=v=>ids.get(v).length;
const outDirs=process.argv.slice(2);
for(const out of outDirs.length?outDirs:['build','help']){
  for(const [name,src] of [['tsmp-symbol.svg','logo.svg'],['tsmp-logo.svg','brand/tsmp-logo.svg'],['tsmp-compact.svg','brand/tsmp-compact.svg']]){
    const svg=read(join(out,'brand',name));
    assert.equal(svg,read(src));
    assert(svg.includes('<path ')&&!/<(?:image|text|script|foreignObject)\b|data:image/i.test(svg),name+' must be self-contained paths');
  }
  const pages=json(out+'/pages.json'),topics=json(out+'/help-map.json').topics;
  const byUrl=new Map(pages.map(p=>[p.url,p]));
  const groups=new Map(), sections=new Map(), active=new Map();
  const missing=new Set(), failures=new Set();
  const files=new Set(readdirSync(out,{recursive:true}).map(f=>f.split(sep).join('/')));
  const asset=(file,href)=>{
    let [path,hash]=href.replaceAll('&amp;','&').split('#');
    path=decodeURIComponent(path.split('?')[0]);
    if(!path)return [file,hash];
    const ref=relative(resolve(out),resolve(out,dirname(file),path)).split(sep).join('/')+(path.endsWith('/')?'/index.html':'');
    return [ref.replace(/^\//,''),hash];
  };
  const matched=(url,name)=>byUrl.get(url) || (failures.add(name+' missing '+url),{});
  assert.equal(byUrl.size,pages.length);
  assert.equal(pages.length,versions.reduce((n,id)=>n+expectedCount(id)*languages.length,0));
  for(const page of pages){
    const {edition,locale,id,url}=page;
    const key=edition+'/'+locale;
    if(!groups.has(key))groups.set(key,new Set());
    groups.get(key).add(id);
    const sectionKey=edition+'/'+id;
    if(sections.has(sectionKey))assert.deepEqual(page.sections,sections.get(sectionKey),url+' anchors');
    sections.set(sectionKey,page.sections);
    if(!active.has(id))active.set(id,new Set());
    active.get(id).add(edition);
  }
  const sets=new Map();
  const skin=read(join(out,'inspector/skin.js'));
  for(const v of versions){
    for(const lang of languages)assert.deepEqual([...groups.get(v+'/'+lang)].sort(),ids.get(v),v+' '+lang+' page inventory');
    const path='inspector/'+(v==='main'?unity:'v'+v)+'/';
    const head=read(join(out,path,'index.html'));
    assert(head.includes('src="../scene-'+captureId(v)+'.js"'),path);
    assert(head.includes('src="../skin.js"')&&head.indexOf('src="../skin.js"')<head.indexOf('src="../scene-'));
    const {skin:original,...data}=json(capturePath(v));
    assert(skin==='window.tsmpSkin='+JSON.stringify(original)+';\n',v+' Unity skin');
    const scene=read(join(out,'inspector/scene-'+captureId(v)+'.js'));
    assert(scene==='window.tsmpExport='+JSON.stringify(data)+';window.tsmpExport.skin=window.tsmpSkin;\n',v+' scene');
    const ctx=read(join(out,path,'context.js'));
    assert(ctx.startsWith('window.tsmpEdition='+JSON.stringify(v)+';'));
    const context=JSON.parse(ctx.split('window.tsmpTopics=')[1].trim().slice(0,-1));
    for(const [lang,links] of Object.entries(context))for(const link of Object.values(links)){
      const [file,hash]=asset(path+'index.html',link);
      const dest=matched(file,v+' inspector help');
      assert.equal(dest.edition,v,file);
      assert.equal(dest.locale,lang,file);
      if(hash)assert(dest.sections.includes(hash),file+'#'+hash);
    }
    sets.set(v,new Set());
  }
  let panels=0,branches=0;
  for(const {edition,locale,id,url} of pages){
    const html=read(join(out,url));
    const report=desc=>{if(failures.size<12)failures.add(url+' '+desc)};
    const visit=ref=>asset(url,ref);
    if(!html.includes('brand/tsmp-compact.svg')||!html.includes('brand/tsmp-symbol.svg')||!html.includes('brand/favicon.svg'))report('missing TSMP branding');
    if(id==='index' && edition==='main')assert(html.includes('brand/tsmp-logo.svg'),url);
    if(id!=='index'&&html.includes('brand/tsmp-logo.svg'))report('full logo outside home page');
    if(/class="lab-tools"|data-tora-panel=|data-control="unity"|id="kd-tutorial"|주요 필드|6000\.1\.13f1|tsmp:lesson/.test(html))report('renderer controls or obsolete tutorial');
    if(/:::choice |:::unity-inspector|::case (unity|vrchat)/.test(html))report('uncompiled markup');
    for(const [kind,expected] of [['language',languages],['edition',[...active.get(id)]]]){
      const content=html.match(new RegExp('<div data-switch="'+kind+'">([\\s\\S]*?)</div>'))?.[1] || '';
      if(expected.length===1&&!content)continue;
      const found=new Set();
      for(const [,href] of content.matchAll(/<a href="([^"]+)"/g)){
        const [ref]=visit(href);
        const dest=matched(ref,url+' '+kind);
        if(dest.id!==id || (kind==='language'?dest.edition!==edition:dest.locale!==locale))report('switch links to '+ref);
        found.add(kind==='language'?dest.locale:dest.edition);
      }
      if(found.size!==expected.length || expected.some(k=>!found.has(k)))report('incomplete '+kind+' menu '+found.size+'/'+expected.length);
    }
    const small=html.match(/<source [^>]*srcset="([^"]*brand\/tsmp-symbol\.svg)"/);
    if(!small||visit(small[1])[0]!=='brand/tsmp-symbol.svg')report('missing mobile brand');
    const native=(html.match(/data-case="unity"/g)||[]).length;
    assert.equal(native,(html.match(/data-case="vrchat"/g)||[]).length,url);
    if(id==='index'||id==='getting-started/installation')assert(native&&html.includes('data-control="platform"'),url);
    branches+=native;
    for(const [,key,href] of html.matchAll(/<iframe class="tsmp-lab" data-kind="([^"]+)"[^>]*data-src="([^"]+)"/g)){
      const [path]=visit(href);
      const params=new URLSearchParams(href.split('?')[1].replaceAll('&amp;','&'));
      const [obj,component]=targets[key];
      assert.equal(path,'inspector/'+(edition==='main'?unity:'v'+edition)+'/index.html',url);
      assert.equal(params.get('object'),obj,url);
      assert.equal(params.get('component'),component||null,url);
      assert.equal(params.get('lang'),locale,url);
      assert.equal(params.get('panel'),'content',url);
      sets.get(edition).add(key);
      panels++;
    }
    for(const [,ref] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)){
      if(/^[a-z]+:|^\/\//i.test(ref))continue;
      const [file,hash]=visit(ref);
      if(!files.has(file)){if(missing.size<12)missing.add(url+' → '+ref);continue;}
      const dest=byUrl.get(file);
      if(hash && dest && !dest.sections.includes(hash) && hash!=='top' && hash!=='kd-content'){
        const target=file===url?html:read(join(out,file));
        if(!target.includes('id="'+hash+'"'))report('invalid fragment '+ref);
      }
    }
  }
  for(const [version,keys] of sets) {
    assert(keys.has('setup')&&keys.has('decoder')&&keys.has('encoder')&&keys.has('humanoid'),version);
    if(version==='main')assert.deepEqual([...keys].sort(),Object.keys(targets).sort());
    for(const key of keys)for(const lang of languages){
      const prefix=version==='main'&&lang==='en'?'':version+'/'+lang+'/';
      const link=topics[prefix+'tsmp.'+key];
      assert(link,prefix+key);
      const [url,hash]=link.split('#');
      const p=matched(url,key);
      assert.equal(p.edition,version);
      assert.equal(p.locale,lang);
      assert(p.sections.includes(hash),link);
    }
  }
  console.log(out,pages.length+' pages, '+panels+' inspectors, '+branches+' platform choices, '+groups.size+' release/locale combinations');
  assert.deepEqual([...missing,...failures],[]);
}
