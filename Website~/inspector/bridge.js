// Only initialize inspectors that are close to the viewport. Each iframe
// runs one independent copy of the exported Unity editor and its scene.
const frames=[...document.querySelectorAll('iframe.tsmp-lab')];
const local=location.protocol==='file:';
const dark=matchMedia('(prefers-color-scheme: dark)');
const skin=()=>document.documentElement.dataset.theme || (dark.matches?'dark':'light');
const runtime=document.querySelector('[data-group="platform"]');
const platform=()=>runtime?.querySelector('[data-case="vrchat"]:not([hidden])')?'vrchat':'unity';
const followsRuntime=frame=>['stage-lights','humanoid','blendshapes'].includes(frame.dataset.kind);
function mount(frame){
  const url=new URL(frame.dataset.src,location.href);
  url.searchParams.set('theme',skin());
  if(followsRuntime(frame))url.searchParams.set('platform',platform());
  frame.src=url.href;
}
const viewport=new IntersectionObserver(entries=>{
  for(const {target:frame,isIntersecting} of entries){
    if(!isIntersecting)continue;
    mount(frame);
    viewport.unobserve(frame);
  }
},{rootMargin:'140px 0px'});
for(const frame of frames)viewport.observe(frame);
if(runtime)new MutationObserver(()=>{
  for(const frame of frames){
    if(!followsRuntime(frame)||!frame.hasAttribute('src'))continue;
    if(new URL(frame.src).searchParams.get('platform')===platform())continue;
    frame.setAttribute('aria-busy','true');
    mount(frame);
  }
}).observe(runtime,{attributes:true,subtree:true,attributeFilter:['hidden']});
addEventListener('message',event=>{
  if(event.origin!==(local?'null':location.origin) || event.data?.kind!=='tsmp:height')return;
  const frame=frames.find(item=>item.contentWindow===event.source);
  const h=event.data.height;
  if(!frame || !Number.isFinite(h))return;
  frame.style.setProperty('--lab-height',Math.min(850,Math.max(56,h))+'px');
  frame.removeAttribute('aria-busy');
});
function updateSkin(){
  for(const frame of frames)if(frame.hasAttribute('src')){
    frame.contentWindow?.postMessage({kind:'tsmp:theme',value:skin()},local?'*':location.origin);
  }
}
new MutationObserver(updateSkin).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
dark.addEventListener('change',updateSkin);
