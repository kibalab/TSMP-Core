import {originals,site,editionDir,languages,localeDir,originalDir} from './original.mjs';
import {settings,captureId} from './site-settings.mjs';
import {platform} from './platform.mjs';
import {verifyFields} from './inspector-fields.mjs';
import {mkdirSync,readFileSync,writeFileSync,existsSync,copyFileSync} from 'node:fs';
import {dirname,resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {parse,stringify} from 'yaml';

const root=resolve(site,'.test-results/restored');
const all=originals();
const targets=JSON.parse(readFileSync(join(site,'inspector/targets.json'),'utf8'));
function write(path,text){
  const file=join(root,path);
  mkdirSync(dirname(file),{recursive:true});
  const value=text.trimEnd()+'\n';
  if(!existsSync(file)||readFileSync(file,'utf8')!==value)writeFileSync(file,value);
}
const yaml=value=>stringify(value,{lineWidth:0}).trim();
const front=(meta,body)=>'---\n'+yaml(meta)+'\n---\n\n'+body.trim()+'\n';
const local=(lang,en,ko,ja)=>({en,ko,ja})[lang];

// Parse the data portion of the original TypeScript sidebar without evaluating it.
function navigation(s,lang) {
  const tr=lang==='en'?{}:JSON.parse(s.read('i18n/'+lang+'/docusaurus-plugin-content-docs/current.json'));
  const nav=['index'], stack=[nav];
  let label;
  for(const raw of s.read('sidebars.ts').split('\n')){
    const line=raw.trim();
    const key=line.match(/^label: '([^']+)'/);
    const file=line.match(/^'([^']+)',?$/);
    if(key)label=tr['sidebar.docs.category.'+key[1]]?.message||key[1];
    else if(file)stack.at(-1).push(file[1]);
    else if(line.startsWith('items: [')){
      const group={title:label,pages:[]};
      stack.at(-1).push(group);
      stack.push(group.pages);
    }else if(line.startsWith(']')&&stack.length>1)stack.pop();
  }
  return nav;
}
function home(s,lang) {
  const source=s.read('src/pages/index.tsx');
  const trPath='i18n/'+lang+'/code.json';
  const tr=s.files[trPath]?JSON.parse(s.read(trPath)):{};
  const messages={};
  for(const [,key,label] of source.matchAll(/<Translate id="homepage\.([^"]+)"[^>]*>\s*([^<]*?)\s*<\/Translate>/g))messages[key]=label.trim();
  for(const [,key,label] of source.matchAll(/id: 'homepage\.([^']+)',\s*message: '([^']+)'/g))messages[key]=label;
  const t=k=>tr['homepage.'+k]?.message||messages[k];
  const old=!t('title');
  const title=t('title')||'Texture Stream Messaging Protocol';
  const description=t('subtitle')||local(lang,
    'TSMP transports structured runtime data through rendered texture frames, with UdonSharp-compatible encoder, decoder, network behaviours, and a default Luma4 texture path.',
    'TSMP는 렌더링한 텍스처 프레임으로 런타임 데이터를 전송합니다. 인코더, 디코더, 네트워크 컴포넌트가 UdonSharp를 지원하며 기본 코덱은 Luma4입니다.',
    'TSMP は描画したテクスチャフレームを使ってランタイムデータを送信します。エンコーダー、デコーダー、ネットワークコンポーネントは UdonSharp に対応し、標準コーデックは Luma4 です。');
  const doc=t('action.docs')||local(lang,'Read the docs','문서 보기','ドキュメント');
  const start=t('action.start')||local(lang,'Quickstart','빠른 시작','クイックスタート');
  const install=local(lang,'Installation','설치','インストール');
  const native=local(lang,
    'TSMP sends structured runtime data between Unity scenes through rendered texture frames.',
    'TSMP는 Unity 씬의 런타임 데이터를 텍스처 프레임에 담아 전송합니다.',
    'TSMP は Unity シーンのランタイムデータをテクスチャフレームに記録して送信します。');
  const lines=['# '+title,'['+doc+'](./intro.md) · ['+start+'](./getting-started/quickstart.md)',
    [':::choice platform required','::case unity',native,'','['+install+' · UPM](./getting-started/installation.md?platform=unity)','::case vrchat',description,'','['+install+' · VPM](./getting-started/installation.md?platform=vrchat)',':::'].join('\n')];
  if(!old){
    for(const [k,path] of [['quickstart','getting-started/quickstart'],['setup','components/setup'],['developer','developer/index']]){
      assert(t('link.'+k+'.text'),k);
      lines.push('**['+t('link.'+k+'.title')+'](./'+path+'.md)**  \n'+t('link.'+k+'.text'));
    }
  }else{
    const list=[...source.matchAll(/title: '([^']+)',\s*text: '([^']+)'/g)].map(([,title,text])=>[title,text]);
    for(const [i,[title,text]] of list.entries()){
      const detail=local(lang,text,[
        'UdonSharp 상태를 텍스처 스트림에 기록하고 수신 측 TSMP 네트워크 컴포넌트에서 복원합니다.',
        '기본 Luma4 코덱으로 전송 경로를 먼저 확인합니다.',
        'Setup과 코덱 검색, 디버그 캔버스, 문제 해결 방법을 설명합니다.'
      ][i],[
        'UdonSharp の状態をテクスチャストリームに記録し、受信側の TSMP ネットワークコンポーネントで復元します。',
        '標準の Luma4 コーデックでテクスチャの伝送経路を確認します。',
        'Setup、コーデックの検出、デバッグキャンバスとトラブルシューティングを扱います。'
      ][i]);
      const caption=local(lang,title,['VRChat 런타임','기본 코덱 Luma4','설정과 진단'][i],['VRChat ランタイム','標準コーデック Luma4','設定と診断'][i]);
      lines.push('**['+caption+'](./'+['components/network-behaviour','codecs/overview','components/setup'][i]+'.md)**  \n'+detail);
    }
  }
  return lines.join('\n\n');
}
const findHeadings=body=>{
  const result=[];let offset=0,fenced=false;
  for(const line of body.split('\n')){
    if(/^\s*```/.test(line))fenced=!fenced;
    if(!fenced&&/^#{2,6} /.test(line))result.push({line,offset,level:line.indexOf(' ')});
    offset+=line.length+1;
  }
  return result;
};
const slug=line=>line.match(/\{#([\w-]+)\}\s*$/)?.[1]||line.toLowerCase().replace(/[^\w -]/g,'').trim().replace(/[ _]+/g,'-').replace(/^-+|-+$/g,'');
function anchors(heads){
  const used=new Set();
  return heads.map(({line},i)=>{
    const name=slug(line)||'section-'+(i+1);
    let key=name,j=1;
    while(used.has(key))key=name+'-'+j++;
    used.add(key);return key;
  });
}
function placements(id,v){
  // Each insertion follows the original passage that introduces its component.
  const map={
    'getting-started/quickstart':{'1-add-the-controller-prefab':['controller'],'3-pick-data-to-synchronize':['sync-cube']},
    'components/setup':{tabs:['setup']},
    'components/encoder':{'how-to-use-it':['encoder']},
    'components/decoder':{'how-to-use-it':['decoder']},
    'components/network-behaviour':{'network-id':['network']},
    'components/sync-components':{'transform-sync':['transform'],'humanoid-pose-sync':['humanoid'],'vrchat-avatar-pose-sync':['avatar','avatar-rig'],'blend-shape-sync':['blendshapes'],'animator-sync':['animator'],'timeline-sync':['timeline'],'gameobject-toggle':['toggle']},
    'components/debug-canvas':{'what-to-assign':['debug']},
    'codecs/overview':{luma4:['codec-luma4']},
    'guides/obs-spout-loopback':{'sender-path':['spout']},
    'guides/texture-transport':{'ffmpeg-publishing-from-unity':['ffmpeg']},
    'guides/shader-receive':{'check-the-channel-first':['decoder']},
    'scripting-api/codec':{'shipped-codec-examples-and-compatibility':['codec-rgb16','codec-rgb20','codec-color256']}
  };
  if(!['0.0.1','0.0.2','0.0.3-beta.1'].includes(v))map['components/debug-canvas']['reading-common-states']=['transsync'];
  return map[id]||{};
}
function transform(id,lang,v,raw){
  const body=raw.replace(/^---\n[\s\S]*?\n---\n/,'').trim().replace(/^＃＃ /gm,'## ');
  const prepared=platform(id,lang,body,v).trim();
  if(/^# /m.test(prepared))return prepared;
  const {title}=parse(raw.match(/^---\n([\s\S]*?)\n---\n/)[1]);
  assert(title,lang+'/'+id);
  return '# '+title+'\n\n'+prepared;
}
const stats={};
const failures=[];
write('tora.yml',yaml(settings));
write('components/fields.yml','version: 1\nneeds: [source]');
copyFileSync(join(site,'logo.svg'),join(root,'logo.svg'));
for(const [v,s] of all){
  const prefix=editionDir(v);
  const paths=Object.keys(s.files).filter(p=>/^docs\/.+\.md$/.test(p));
  const ids=paths.map(p=>p.slice(5,-3));
  const navItems=arr=>arr.flatMap(x=>typeof x==='string'?[x]:navItems(x.pages));
  for(const lang of languages){
    const path=prefix+localeDir(lang)+'/';
    const tree=navigation(s,lang);
    assert.deepEqual(navItems(tree).sort(),['index',...ids].sort(),v+' '+lang+' nav');
    write(path+'nav.yml',yaml(tree));
    write(path+'index.md',home(s,lang));
  }
  const active=new Set();
  let choices=1;
  for(const id of ids){
    const bodies=languages.map(lang=>transform(id,lang,v,s.read(originalDir(lang)+'/'+id+'.md')));
    const english=findHeadings(bodies[0]);
    const idsEn=anchors(english);
    const inserts=placements(id,v);
    const help={};
    const panel=key=>[':::unity-inspector','source: "@shared/inspector/'+captureId(v)+'.json"','component: '+targets[key].at(-1),'target: inspector.'+key,':::'].join('\n');
    const ffmpeg=id==='guides/texture-transport'&&bodies[0].includes('**FFmpeg publishing');
    if(ffmpeg){help['tsmp.ffmpeg']='output-path';active.add('ffmpeg')}
    for(const anchor of idsEn)for(const key of inserts[anchor]||[]){
      if(!active.has(key))help['tsmp.'+key]=anchor;
      active.add(key);
    }
    for(const [i,lang] of languages.entries()){
      const body=bodies[i];
      const heads=findHeadings(body);
      if(heads.length!==english.length){
        failures.push([v,id,lang,english.length,heads.length].join(' '));continue;
      }
      const parts=[];
      let prev=0;
      for(const [j,{line,offset}] of heads.entries()){
        parts.push(body.slice(prev,offset));
        parts.push(line.replace(/\s*\{#[^}]+\}\s*$/,'').trimEnd()+' {#'+idsEn[j]+'}');
        prev=offset+line.length;
        const keys=inserts[idsEn[j]]||[];
        if(keys.length){
          const end=heads.slice(j+1).find(h=>h.level<=heads[j].level)?.offset??body.length;
          assert.equal(end,heads[j+1]?.offset??body.length,'Nested placement: '+id+' '+idsEn[j]);
          parts.push(body.slice(prev,end).trimEnd()+'\n\n');
          prev=end;
          for(const key of keys)parts.push(panel(key)+'\n\n');
        }
      }
      parts.push(body.slice(prev));
      let text=parts.join('').trimEnd();
      if(ffmpeg){
        const nextCase=text.indexOf('\n::case vrchat',text.indexOf('FFmpeg'));
        assert(nextCase>0,lang+' ffmpeg choice');
        text=text.slice(0,nextCase)+'\n\n'+panel('ffmpeg')+text.slice(nextCase);
      }
      if(i===0)choices+=[...text.matchAll(/^:::choice platform/gm)].length;
      const meta=Object.keys(help).length?{help}:null;
      write(prefix+localeDir(lang)+'/'+id+'.md',meta?front(meta,text):text);
    }
  }
  stats[v]={docs:ids.length+1,choices,inspectors:[...active]};

}
if(failures.length)throw Error('Different headings: '+[...new Set(failures.map(t=>t.slice(t.indexOf(' ')+1)))].join(' | '));
verifyFields(root,true,process.argv.includes('--text-only'));
writeFileSync(join(site,'.test-results/restored-stats.json'),JSON.stringify(stats,null,2));
console.log('Restored '+all.size+' editions, '+Object.values(stats).reduce((n,d)=>n+d.docs*3,0)+' pages');
