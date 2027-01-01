import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {extname,join,resolve} from 'node:path';

const [inspectorRoot,coreRoot]=process.argv.slice(2);
const {chromium}=createRequire(resolve(inspectorRoot,'package.json'))('playwright');
const folder=resolve(coreRoot,'Website~','inspector');
const targets=JSON.parse(await readFile(join(folder,'targets.json'),'utf8'));
const versions=['2022.3.22f1'];
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json'};
const server=createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,'http://127.0.0.1').pathname;
    if(path==='/favicon.ico')return res.writeHead(204).end();
    const [,version,name]=path.split('/');
    if(!versions.includes(version)||!/^[a-z-]+\.(?:html|js|css|json)$/.test(name))return res.writeHead(404).end();
    const content=await readFile(join(folder,name==='inspector.json'?version:'runtime',name));
    res.writeHead(200,{'Content-Type':mime[extname(name)]});
    res.end(content);
  }catch{res.writeHead(500).end();}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const errors=[];
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--disable-gpu']});
  console.log('Browser',browser.version());
  const page=await browser.newPage({viewport:{width:554,height:800}});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url());});
  page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:'))errors.push(r.url());});
  const root=page.locator('#panel');
  const field=label=>root.getByLabel(label,{exact:true});
  const button=name=>root.getByRole('button',{name,exact:true});
  const tab=name=>root.getByRole('tab',{name,exact:true}).click();
  for(const version of versions){
    for(const [key,[object,component]] of Object.entries(targets)){
      const query=new URLSearchParams({object,theme:version.startsWith('6')?'dark':'light',panel:component?'content':'1'});
      if(component)query.set('component',component);
      await page.goto('http://127.0.0.1:'+server.address().port+'/'+version+'/index.html?'+query);
      const diagnostic=()=>page.locator('#messages li').allTextContents();
      try{
        await page.locator('html[data-ready=true][data-text-ready=true]').waitFor({state:'attached'});
        assert.equal(await root.getAttribute('data-version'),version);
        const all=root.locator('.wi-component');
        if(component){
          assert.equal(await all.count(),1);
          assert.equal((await all.getAttribute('data-type')).split('.').at(-1),component);
        }else{
          assert.ok(await all.count()>=2);
        }
        if(key==='setup'){
          for(const [i,capacity] of [1560,2800,7000,4560].entries()){
            await tab('Codec');
            await field('Active Codec').selectOption(String(i));
            await tab('Debug');
            assert.equal(await field('Codec Payload Capacity').inputValue(),String(capacity));
          }
          await tab('Frame');
          await field('Sample Size').fill('99');
          await field('Sample Size').press('Enter');
          assert.equal(await field('Sample Size').inputValue(),'8');
        }
        if(key==='toggle'){
          const select=field('Target Object');
          assert.match(await select.locator('option:checked').textContent(),/Sync Cube/);
          await select.selectOption('0');
          assert.equal(await select.inputValue(),'0');
          const mode=field('Receive Interpolation');
          await mode.selectOption({label:'Continuous'});
          assert.ok(await field('Continuous Interpolation Rate').isVisible());
        }
        if(key==='humanoid'){
          const surface=root.locator('.im-handles');
          const points=surface.locator('circle:not([fill=none])');
          assert.equal(await surface.locator('polyline').count(),21);
          assert.equal(await points.count(),22);
          const selected=await points.first().getAttribute('fill');
          await button('Clear').click();
          assert.notEqual(await points.first().getAttribute('fill'),selected);
          await button('Hips').click();
          assert.equal(await points.first().getAttribute('fill'),selected);
          await button('All').click();
          assert.ok((await points.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('fill')))).every(color=>color===selected));
          const check=field('Include Finger Bones');
          const old=await check.isChecked();
          await check.click();
          assert.equal(await check.isChecked(),!old);
          for(const name of ['Receive Settings','Diagnostics'])await button(name).click();
          assert.ok(await field('Encoded Pose Bytes').isVisible());
          if(process.env.PROBE_SCREENSHOTS)await root.screenshot({path:join(inspectorRoot,'.validation','tora-probe-'+version,'Results','rig.png')});
        }
        await page.setViewportSize({width:360,height:725});
        if(key==='humanoid')await button('Right Toes').click();
        assert.ok(await root.locator('.wi-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'horizontal overflow');
        await page.setViewportSize({width:554,height:800});
        assert.deepEqual(await diagnostic(),[]);
        assert.deepEqual(errors,[]);
      }catch(err){
        console.error(version,key,await diagnostic(),errors);
        throw err;
      }
    }
    console.log(version,Object.keys(targets).length,'routes, 360/554 px, codecs, clamp, conditional fields and rig map OK');
  }
}finally{
  await browser?.close();
  server.close();
}
