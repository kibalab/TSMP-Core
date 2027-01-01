// Read the committed Docusaurus files without checking out an old working tree.
import {execFileSync} from 'node:child_process';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
export const site=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const languages=['en','ko','ja'];
export const localeDir=lang=>lang==='en'?'docs':'translations/'+lang;
export const editionDir=id=>id==='main'?'':'editions/'+id+'/';
export const originalDir=lang=>lang==='en'?'docs':'i18n/'+lang+'/docusaurus-plugin-content-docs/current';
export const sources=JSON.parse(readFileSync(resolve(site,'scripts/original-refs.json'),'utf8'));
const git=(args,input)=>execFileSync('git',args,{cwd:site,input,maxBuffer:128*1024*1024,windowsHide:true});
export function originals(){
  const cache=resolve(site,'.test-results/upstream');
  mkdirSync(cache,{recursive:true});
  const all=new Map(),blobs=new Map();
  for(const [id,commit] of Object.entries(sources)){
    const index=resolve(cache,commit+'.json');
    if(!existsSync(index)){
      const tree=git(['ls-tree','-rz',commit,'--','docs','i18n','src/pages/index.tsx','sidebars.ts']).toString().split('\0');
      const files={};
      for(const entry of tree.filter(Boolean)){
        const [meta,path]=entry.split('\t');
        const hash=meta.split(' ')[2];
        if(!/^(?:docs\/.*\.mdx?|i18n\/(?:ko|ja)\/(?:code\.json|docusaurus-plugin-content-docs\/current(?:\/.*\.mdx?|\.json))|sidebars\.ts|src\/pages\/index\.tsx)$/.test(path))continue;
        files[path]=hash;
      }
      assert(files['docs/intro.md'],commit+' does not contain Website~/docs');
      writeFileSync(index,JSON.stringify(files));
    }
    const files=JSON.parse(readFileSync(index,'utf8'));
    for(const sha of Object.values(files))if(!blobs.has(sha))blobs.set(sha,null);
    all.set(id,{commit,files,read:path=>{
      const sha=files[path];
      assert(sha,'Missing '+path+' in '+id);
      return blobs.get(sha).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    }});
  }
  const hashes=[...blobs.keys()];
  const result=git(['cat-file','--batch'],hashes.join('\n')+'\n');
  let pos=0;
  for(const key of hashes){
    const eol=result.indexOf(10,pos);
    const [sha,type,len]=result.subarray(pos,eol).toString().split(' ');
    assert.equal(type,'blob');
    assert.equal(sha,key);
    const body=result.subarray(eol+1,eol+1+Number(len)).toString('utf8');
    blobs.set(sha,body);
    pos=eol+Number(len)+2;
  }
  return all;
}
