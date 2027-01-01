import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {bundleSite} from './site-bundle.mjs';
import {parse} from 'yaml';
import assert from 'node:assert/strict';
import {site,editionDir,localeDir,sources,languages} from './original.mjs';
import {settings,captureId} from './site-settings.mjs';
import {verifyFields,targets} from './inspector-fields.mjs';

process.chdir(site);
const read=p=>readFileSync(p,'utf8');
const command=process.argv[2]||'web';
assert(['web','check','help'].includes(command));
const out=process.argv.includes('--stage')?'.test-results/candidate-'+command:(command==='help'?'help':'build');
const cfg=parse(read('tora.yml'));
assert.deepEqual(cfg.editions,settings.editions,'Release pins and navigation differ');
assert.deepEqual(cfg.axes.platform,settings.axes.platform,'Unexpected runtime choices');
assert.deepEqual(Object.keys(cfg.locales),languages);
const flatten=items=>items.flatMap(item=>typeof item==='string'?[item]:flatten(item.pages));
const expected=new Map();
const editions=Object.keys(sources);
const digest=(version,id)=>version+'/'+id;
for(const version of editions){
  let canonical;
  for(const lang of languages){
    const root=editionDir(version)+localeDir(lang)+'/';
    const order=flatten(parse(read(root+'nav.yml')));
    canonical??=order;
    assert.deepEqual(order,canonical,root+' nav');
    assert.equal(new Set(order).size,order.length);
    for(const id of order){
      const file=root+id+'.md';
      const body=read(file);
      const key=digest(version,id);
      const panels=[...body.matchAll(/^:::unity-inspector\r?\n([\s\S]*?)^:::\r?$/gm)].map(([,yaml])=>{
        const model=parse(yaml), target=model.target.slice('inspector.'.length);
        assert.equal(model.source,'@shared/inspector/'+captureId(version)+'.json',file);
        assert.equal(model.component,targets[target]?.at(-1),file);
        return target;
      });
      const page={panels,choices:[...body.matchAll(/^:::choice platform(?: required)?\r?$/gm)].length};
      if(lang===cfg.locale)expected.set(key,page);
      else assert.deepEqual(page,expected.get(key),file+' translation drift');
    }
  }
}
verifyFields(site);
const local=join(homedir(),'Projects/Toramaki/native/target/release',process.platform==='win32'?'tora.exe':'tora');
// A local source build can change without a version bump. Use the verified
// release when present, while allowing an explicit CLI for CI or local tests.
const win=process.platform==='win32';
const release=join(site,'.tools/tora-0.15.0',win?'tora.exe':'tora');
const expectedHash=win?'c2903718c018832a42a7f988ed86803e32edacd0f4fdb9a801b68efc3e352bb8':'3640fa6f89f65a74b782538a2b916fb5728308e9734202985407b61b7b59bfa0';
const cli=process.env.TORA_BIN || (existsSync(release)?release:existsSync(local)?local:'tora');
if(cli===release)assert.equal(createHash('sha256').update(readFileSync(release)).digest('hex'),expectedHash,'Tora 0.15.0 binary mismatch');
const run=(args,stdio='inherit')=>execFileSync(cli,args,{stdio,encoding:'utf8'});
assert.match(run(['--version'],'pipe'),/\b0\.15\.0\b/);
const args=['.'];
if(command!=='help' && process.env.TORA_URL)args.push('--url',process.env.TORA_URL);
if(command==='check'){
  run(['check',...args]);
  process.exit(0);
}
run(['build',...args,'--target',command,'--out',out]);

bundleSite({out,command,cfg,editions,expected});
