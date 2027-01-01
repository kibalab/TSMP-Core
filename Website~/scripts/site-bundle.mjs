import {readFileSync,writeFileSync,mkdirSync,readdirSync,copyFileSync} from 'node:fs';
import {dirname,join,resolve,relative,sep} from 'node:path';
import {buildSync} from 'esbuild';
import {brandPage,installBrand} from './brand.mjs';
import assert from 'node:assert/strict';
import {languages} from './original.mjs';
import {captureId,capturePath,unity} from './site-settings.mjs';
import {targets,resolveTarget} from './inspector-fields.mjs';

const read=p=>readFileSync(p,'utf8');
const json=p=>JSON.parse(read(p));
const write=(path,data)=>{mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data)};
const rel=(from,to)=>relative(dirname(from),to).split(sep).join('/');

const digest=(version,id)=>version+'/'+id;

// Keep Docusaurus bookmarks, query strings and in-page links working on Pages.
function redirect(old,dest,search=false){
  write(old,'<!doctype html><meta charset="utf-8"><title>TSMP</title><meta name="robots" content="noindex">'+
    '<noscript><meta http-equiv="refresh" content="0;url='+dest+'"></noscript><a href="'+dest+'">TSMP</a>'+
    '<script>const target=new URL(document.querySelector("a").href);target.search=location.search;target.hash=location.hash;'+
    (search?'if(!target.searchParams.has("q"))target.searchParams.set("q","");':'')+
    'location.replace(target.href)</script>');
}

// The renderer and skin loader are common to all the editions. Each inspector
// loads the scene matching the TSMP release that owns the current document.
export function bundleSite({out,command,cfg,editions,expected}){
  const apps=join(out,'inspector');
  mkdirSync(apps,{recursive:true});
  for(const [src,dest] of [['runtime/site.js','runtime.js'],['bridge.js','bridge.js']]){
    buildSync({entryPoints:['inspector/'+src],bundle:true,format:'iife',outfile:join(apps,dest),target:'es2020',minify:true});
  }
  for(const name of readdirSync('inspector/runtime').filter(s=>s.endsWith('.css')))copyFileSync('inspector/runtime/'+name,join(apps,name));
  copyFileSync('inspector/bridge.css',join(apps,'bridge.css'));
  const brand=installBrand(out);
  const html=read('inspector/runtime/index.html')
    .replace('<html lang="en">','<html lang="en" class="inspector-only content-only">')
    .replaceAll('href="./','href="../');
  const help=json(join(out,'help-map.json')).topics;
  const pages=json(join(out,'pages.json'));
  const urls=new Set(pages.map(p=>resolve(out,p.url)));
  assert.equal(pages.length,expected.size*languages.length);
  assert.equal(urls.size,pages.length);
  const editorPath=id=>id==='main'?unity:'v'+id;
  const scenes=new Set();
  let skin;
  for(const version of editions){
    const context={};
    const scene=captureId(version);
    if(!scenes.has(scene)){
      const raw=read(capturePath(version)),data=JSON.parse(raw);
      assert.equal(data.version,unity);
      assert.deepEqual(data.il.diagnostics,[]);
      assert.deepEqual(data.warnings,[]);
      for(const [key,{panels}] of expected){
        if(!key.startsWith(version+'/'))continue;
        for(const id of panels)assert(resolveTarget(data,id),key+' missing '+id);
      }
      // Unity 2022.3.22f1 exports the same textures and font data for every TSMP tag.
      const encoded=JSON.stringify(data.skin);
      if(!skin){
        skin=encoded;
        write(join(apps,'skin.js'),'window.tsmpSkin='+skin+';\n');
      }
      assert(encoded===skin,version+' has a different Unity skin');
      delete data.skin;
      write(join(apps,'scene-'+scene+'.js'),'window.tsmpExport='+JSON.stringify(data)+';window.tsmpExport.skin=window.tsmpSkin;\n');
      scenes.add(scene);
    }
    for(const lang of languages){
      const prefix=version===cfg.edition&&lang===cfg.locale?'':version+'/'+lang+'/';
      context[lang]={};
      for(const [key,[,component]] of Object.entries(targets)){
        if(!component)continue;
        const route=help[prefix+'tsmp.'+key];
        if(!route)continue;
        const [path,hash]=route.split('#');
        const platform=['ffmpeg','transform-array'].includes(key)?'?platform=unity':'';
        context[lang][component]='../../'+path+platform+(hash?'#'+hash:'');
      }
    }
    const folder=join(apps,editorPath(version));
    write(join(folder,'index.html'),html.replace('<script type="module" src="./site.js"></script>',
      '<script defer src="./context.js"></script><script defer src="../skin.js"></script><script defer src="../scene-'+scene+'.js"></script><script defer src="../runtime.js"></script>'));
    write(join(folder,'context.js'),'window.tsmpEdition='+JSON.stringify(version)+';window.tsmpTopics='+JSON.stringify(context)+';\n');
  }
  let count=0;
  for(const {edition,locale,id,url} of pages){
    const file=join(out,url), path=rel(file,apps);
    const page=expected.get(digest(edition,id));
    assert(page,file);
    let source=brandPage(read(file),rel(file,brand),id==='index');
    if(command==='web'&&edition===cfg.edition&&id==='index'){
      // The former /search?q=... page now opens Tora's localized search dialog.
      const search=join(dirname(file),'search','index.html');
      assert(!urls.has(resolve(search)));
      redirect(search,'../',true);
      source=source.replace('</body>',`<script>
document.addEventListener('DOMContentLoaded',()=>{
  const params=new URLSearchParams(location.search);
  if(!params.has('q'))return;
  document.querySelector('[data-search]')?.click();
  const input=document.querySelector('dialog[open] input[role=combobox]');
  if(input){
    input.value=params.get('q').slice(0,200);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  }
});
</script></body>`);
    }
    if(page.panels.length){
      const seen=[];
      const body=source.replace(/<section class="tc-panel" data-tora-panel="[^"]*?&quot;target&quot;:&quot;inspector\.([a-z0-9-]+)&quot;[^"]*"[^>]*>[\s\S]*?<\/section>/g,(_,key)=>{
        const [object,component]=targets[key];
        const params=new URLSearchParams({object,lang:locale,panel:'content'});
        if(component)params.set('component',component);
        const route=path+'/'+editorPath(edition)+'/index.html?'+params;
        seen.push(key);
        return '<iframe class="tsmp-lab" data-kind="'+key+'" title="'+(component||object)+'" data-src="'+route.replaceAll('&','&amp;')+'" aria-busy="true" referrerpolicy="no-referrer"></iframe>';
      });
      assert.deepEqual(seen,page.panels,file+' inspector conversion');
      count+=seen.length;
      write(file,body.replace('</head>','<link rel="stylesheet" href="'+path+'/bridge.css"><script defer src="'+path+'/bridge.js"></script></head>'));
    }else write(file,source);
    // Retain the Docusaurus routes already used by the package READMEs.
    if(command!=='web'||edition!==cfg.edition||id==='index')continue;
    const old=join(out,cfg.locales[locale].prefix,'docs',id.replace(/\/index$/,''),'index.html');
    assert(!urls.has(resolve(old)));
    redirect(old,rel(old,file).replace(/index\.html$/,''));
  }
  write(join(out,'.nojekyll'),'');
  console.log(command,editions.length+' editions, '+pages.length+' pages, '+count+' inspectors, '+scenes.size+' Unity scenes');
}
