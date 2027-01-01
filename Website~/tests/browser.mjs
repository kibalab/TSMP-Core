import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {readFileSync,mkdirSync} from 'node:fs';
import {once} from 'node:events';
import {unity} from '../scripts/site-settings.mjs';
import {targets} from '../scripts/inspector-fields.mjs';
import {sources,languages} from '../scripts/original.mjs';

const external=process.env.TSMP_PREVIEW;
process.env.PORT='0';
const server=external?null:(await import('../scripts/serve.mjs')).server;
if(server&&!server.listening)await once(server,'listening');
const base=external||'http://127.0.0.1:'+server.address().port+'/TSMP-Core/';
const screenshots=process.env.SNAPSHOTS;
const editions=Object.keys(sources),errors=[];
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--disable-gpu']});
  console.log('Chrome',browser.version());
  const page=await browser.newPage({viewport:{width:1440,height:964}});
  page.setDefaultTimeout(32000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('requestfailed',req=>{if(req.failure()?.errorText!=='net::ERR_ABORTED')errors.push(req.url())});
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url())});
  page.on('request',req=>{if(/^https?:/.test(req.url())&&!req.url().startsWith(new URL(base).origin+'/'))errors.push(req.url())});
  const go=async href=>{
    await page.goto(href,{waitUntil:'load'});
    await page.locator('#kd-content').waitFor();
  };
  const snap=async name=>{
    if(!screenshots)return;
    mkdirSync('.test-results/screens',{recursive:true});
    await page.waitForTimeout(270);
    await page.screenshot({path:'.test-results/screens/'+name+'.png',animations:'disabled'});
  };
  const inspect=async(key,edition='main')=>{
    const frame=page.locator('iframe.tsmp-lab[data-kind="'+key+'"]');
    await frame.scrollIntoViewIfNeeded();
    const child=frame.contentFrame();
    await child.locator('html[data-ready=true][data-text-ready=true][data-version="'+unity+'"]').waitFor({state:'attached'});
    await page.locator('iframe[data-kind="'+key+'"]:not([aria-busy])').waitFor();
    assert.equal(await child.locator('.page-header:visible,.wi-tabbar:visible').count(),0);
    assert.equal(await child.locator('html').evaluate(()=>window.tsmpEdition),edition);
    const panel=child.locator('#panel');
    const component=targets[key][1];
    if(component)assert((await panel.locator('.wi-component').first().getAttribute('data-type')).endsWith('.'+component),key);
    else assert(await panel.locator('.wi-component').count()>1);
    assert.deepEqual(await child.locator('#messages li').allTextContents(),[],key+' load');
    return {panel,child,field:label=>panel.getByLabel(label,{exact:true}),tab:label=>panel.getByRole('tab',{name:label,exact:true}).click()};
  };
  const axis=page.locator('[data-control=platform] button');
  const mode=async name=>{
    await page.locator('[data-case="'+name+'"]:visible').first().waitFor();
    assert.equal(await page.locator('[data-case="'+(name==='unity'?'vrchat':'unity')+'"]:visible').count(),0);
  };
  const picker=page.locator('.kd-switch summary');
  const menu=kind=>page.locator('[data-switch='+kind+'] a');
  async function choose(kind,label){
    if(!await menu(kind).first().isVisible())await picker.click();
    const link=menu(kind).and(page.getByRole('link',{name:label,exact:true}));
    const dest=new URL(await link.getAttribute('href'),page.url());
    await link.click();
    await page.waitForURL(u=>u.pathname===dest.pathname);
    await page.locator('#kd-content').waitFor();
  }
  const runs=external?[['web',base]]:[['web',base],['offline',pathToFileURL('help/').href]];
  for(const [view,url] of runs){
    const path=p=>url+p+(view==='offline'?'index.html':'');
    await go(path('ko/'));
    for(const selector of ['.tsmp-title img','.kd-brand .tsmp-wordmark']){
      assert(await page.locator(selector).evaluate(el=>el.complete && el.naturalWidth>0),view+' '+selector);
    }
    assert.equal(await page.locator('#kd-content a[href*="getting-started/quickstart"]').count(),1);
    await snap(view+'-home');
    await go(path('ko/getting-started/installation/')+'?platform=vrchat#package-installation');
    assert.deepEqual(await axis.allTextContents(),['네이티브 Unity','VRChat Udon']);
    await mode('vrchat');
    await axis.first().click();
    await mode('unity');
    await page.reload();
    await mode('unity');
    await picker.click();
    assert.equal(await menu('edition').count(),editions.length);
    assert.equal(await menu('language').count(),3);
    await snap(view+'-versions');
    await choose('edition','v1.1.0');
    await mode('unity');
    assert(page.url().includes('/v1.1.0/ko/getting-started/installation/'),page.url());
    await choose('language','日本語');
    await mode('unity');
    assert(page.url().includes('/v1.1.0/ja/getting-started/installation/'),page.url());
    await axis.last().click();
    await mode('vrchat');
    await choose('language','English');
    await mode('vrchat');
    await choose('edition','v0.0.1');
    await mode('vrchat');
    assert(page.url().includes('/v0.0.1/getting-started/installation/'),page.url());
    await go(path('ko/components/setup/')+'?platform=unity#tabs');
    assert.equal(await page.locator('.lab-tools,.lab-modes,.tc-panel,.kt-progress').count(),0);
    const setup=await inspect('setup');
    await setup.tab('Auto');
    await setup.field('Apply On Validate').uncheck();
    await setup.tab('Frame');
    for(const [label,n] of [['Width',1920],['Height',1080],['Sample Size',99]]){
      await setup.field(label).fill(String(n));
      await setup.field(label).press('Enter');
    }
    assert.equal(await setup.field('Sample Size').inputValue(),'8');
    assert.match(await setup.field('Active Blocks').inputValue(),/240.*135/);
    await snap(view+'-setup');
    const [doc]=await Promise.all([page.waitForEvent('popup'),setup.child.locator('a.wi-reference').click()]);
    await doc.waitForURL('**/ko/components/setup/index.html#tabs');
    await doc.close();
    await page.locator('details.kd-tools summary').focus();
    await page.keyboard.press('Control+k');
    await page.locator('input[type=search][role=combobox]').fill('TSMPDecoder');
    await page.locator('#ks-grid').getByText(/TSMPDecoder/i).first().waitFor();
    await page.keyboard.press('Escape');
    await go(path('v1.1.0/ja/components/setup/'));
    const previous=await inspect('setup','1.1.0');
    await previous.tab('Codec');
    const ref=await previous.child.locator('a.wi-reference').getAttribute('href');
    assert.match(ref,/v1\.1\.0\/ja\/components\/setup\/index\.html#tabs$/);
    await go(path('ko/guides/compression/')+'?platform=vrchat');
    const sample=await inspect('stage-lights');
    assert.equal(await sample.field('Compression').inputValue(),'Standard (Udon CPU)');
    assert(await sample.field('Compression').isDisabled());
    await axis.first().click();
    await mode('unity');
    await sample.panel.locator('select[aria-label="Compression"]').waitFor();
    await sample.panel.getByRole('button',{name:'Field Compression (2)',exact:true}).click();
    assert.equal(await sample.field('Byte Limit').count(),2);
    await sample.field('Compression').selectOption({label:'None'});
    assert.equal(await sample.field('Byte Limit').count(),0);
    await sample.panel.locator('select[aria-label="Positions"]').selectOption({label:'ANDC Fields'});
    assert.equal(await sample.field('Byte Limit').count(),1);
    await snap(view+'-compression');
    console.log(view,'edition, language, runtime persistence, clamp, search and local help OK');
  }
  if(!external){
    await go(base+'ko/docs/components/setup/?platform=unity#tabs');
    await page.waitForURL('**/ko/components/setup/?platform=unity#tabs');
    await mode('unity');
    await go(base+'ja/search/?q=TSMPDecoder');
    await page.waitForURL('**/ja/?q=TSMPDecoder');
    await page.locator('#ks-grid').getByText(/TSMPDecoder/i).first().waitFor();
    await go(base+'ko/troubleshooting/?platform=unity');
    await mode('unity');
    const guide=page.locator('#kd-content');
    const text=()=>guide.innerText();
    assert.match(await text(),/Managed Stripping/);
    await axis.last().click();
    await mode('vrchat');
    assert.doesNotMatch(await text(),/Managed Stripping/);
    assert.match(await text(),/UdonSharp/);
    await go(base+'v0.0.1/ko/getting-started/installation/?platform=unity');
    await mode('unity');
    assert.match(await text(),/Worlds SDK 3\.9\.0/);
    assert.match(await text(),/0\.2\.0-beta\.1/);
    assert.match(await text(),/com\.kibalab\.tsmp\.core["]?:\s*["]0\.0\.1/);
  }
  await go(base+'ko/guides/texture-transport/?platform=vrchat');
  const ffmpeg=page.locator('iframe[data-kind=ffmpeg]');
  assert(!await ffmpeg.isVisible());
  await axis.first().click();
  await mode('unity');
  const publisher=await inspect('ffmpeg');
  await publisher.field('Frame Rate').fill('150');
  await publisher.field('Frame Rate').press('Enter');
  assert.equal(await publisher.field('Frame Rate').inputValue(),'120');
  await axis.last().click();
  assert(!await ffmpeg.isVisible());
  await go(base+'ko/getting-started/quickstart/');
  const home=await inspect('controller');
  await home.tab('Codec');
  await home.field('Active Codec').selectOption('2');
  await home.tab('Debug');
  assert.equal(await home.field('Codec Payload Capacity').inputValue(),'7000');
  await page.locator('details.kd-tools summary').click();
  await page.locator('[data-mode=dark]').click();
  await home.child.locator('html[data-theme=dark]').waitFor({state:'attached'});
  await page.keyboard.press('Escape');
  await snap('controller');
  await go(base+'ko/guides/shader-receive/');
  const shader=await inspect('decoder');
  const channel=shader.field('Shader Channel');
  await channel.selectOption({index:1});
  await shader.panel.getByText('Copy Shader Lookup',{exact:true}).first().waitFor();
  await channel.selectOption({index:0});
  assert.equal(await shader.panel.getByText('Copy Shader Lookup',{exact:true}).count(),0);
  if(!external){
    for(const [folder,edition,rate] of [['v0.0.1/','0.0.1','60'],['v0.2.0/','0.2.0','30']]){
      await go(base+folder+'ko/components/encoder/');
      const encoder=await inspect('encoder',edition);
      assert.equal(await encoder.field('Frame Rate').inputValue(),rate);
      if(edition==='0.0.1')await snap('historical-encoder');
    }
  }
  const paths=new Map();
  for(const p of JSON.parse(readFileSync('build/pages.json','utf8')).filter(p=>p.edition==='main'&&p.locale==='ko')){
    const html=readFileSync('build/'+p.url,'utf8');
    for(const [,key] of html.matchAll(/<iframe class="tsmp-lab" data-kind="([^"]+)"/g))paths.set(key,p.url);
  }
  assert.deepEqual([...paths.keys()].sort(),Object.keys(targets).sort());
  let current;
  for(const [key,url] of [...paths].sort((a,b)=>a[1].localeCompare(b[1]))){
    if(url!==current)await go(base+url+'?platform=unity');
    current=url;
    const {panel,child}=await inspect(key);
    if(['humanoid','blendshapes','transform-array'].includes(key)){
      await panel.getByLabel('Compression',{exact:true}).selectOption({index:1});
      await panel.getByLabel('Automatic Budget',{exact:true}).uncheck();
      assert.equal(await panel.getByLabel('Packet Byte Limit',{exact:true}).inputValue(),'256');
      await panel.getByLabel('Compression',{exact:true}).selectOption({label:'None'});
    }
    if(key==='humanoid'){
      await panel.getByRole('button',{name:'Clear',exact:true}).click();
      await panel.getByRole('button',{name:'Hips',exact:true}).click();
      assert.equal(await panel.locator('.im-handles polyline').count(),21);
    }
    if(key==='toggle'){
      await panel.getByLabel('Receive Interpolation',{exact:true}).selectOption({label:'Continuous'});
      assert(await panel.getByLabel('Continuous Interpolation Rate',{exact:true}).isVisible());
    }
    assert.deepEqual(await child.locator('#messages li').allTextContents(),[],key);
  }
  console.log(paths.size,'current inspector targets OK');
  await page.setViewportSize({width:390,height:844});
  await go(base+'ja/?platform=unity');
  const logo=page.locator('.tsmp-title img');
  assert(await logo.evaluate(el=>el.naturalWidth>0 && el.getBoundingClientRect().top>document.querySelector('.kd-bar').getBoundingClientRect().bottom),'mobile home logo');
  await snap('mobile-home');
  await picker.click();
  await snap('mobile-menu');
  await choose('edition','v0.0.1');
  await mode('unity');
  assert(page.url().includes('/v0.0.1/ja/'),page.url());
  await snap('mobile-history');
  if(!external)for(const [i,edition] of editions.entries()){
    const lang=languages[i%3];
    const prefix=(edition==='main'?'':'v'+edition+'/')+(lang==='en'?'':lang+'/');
    await go(base+prefix+'components/setup/?platform='+(i%2?'unity':'vrchat'));
    const editor=await inspect('setup',edition);
    await editor.tab('Frame');
    assert(await editor.field('Width').isVisible(),edition);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),edition+' mobile overflow');
    const cropped=await picker.locator('span').first().evaluate(el=>el.scrollWidth>el.clientWidth+1);
    assert(!cropped,edition+' version text is clipped');
    if(i===editions.length-1)await snap('mobile-historical-setup');
  }
  assert.deepEqual(errors.slice(0,6),[]);
  console.log('Chrome mobile, edition navigation and request integrity OK');
}finally{
  await browser?.close();
  server?.close();
}
