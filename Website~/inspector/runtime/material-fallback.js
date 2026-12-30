// Older snapshots contain only serialized shader properties, without ShaderGUI IL
// or property drawer attributes. Keep this path separate from current exports.
import {vec} from './world.js';

const previous=new WeakMap();
const modes=['Opaque','Cutout','Fade','Transparent'];
const enabled=value=>Math.abs(value)>0.001;

function validate(target,state,modeChanged) {
  const mode=target._Mode|0;
  const transparent=mode===2||mode===3;
  const cutout=mode===1;
  state.renderType=transparent?'Transparent':cutout?'TransparentCutout':'';
  target._SrcBlend=mode===2?5:1;
  target._DstBlend=transparent?10:0;
  target._ZWrite=transparent?0:1;
  const [min,max,queue]=transparent?[2501,3999,3000]:cutout?[2450,2500,2450]:[-1,2449,-1];
  if(modeChanged||state.queue<min||state.queue>max)state.queue=queue;

  const color=target._EmissionColor;
  if((state.giFlags&2)&&Math.max(color.r,color.g,color.b)===0)state.giFlags|=4;
  else if(state.giFlags!==4)state.giFlags&=3;

  const keywords=new Set(state.keywords);
  const set=(name,on)=>on?keywords.add(name):keywords.delete(name);
  set('_ALPHATEST_ON',cutout);
  set('_ALPHABLEND_ON',mode===2);
  set('_ALPHAPREMULTIPLY_ON',mode===3);
  set('_NORMALMAP',target._BumpMap||target._DetailNormalMap);
  set('_SPECGLOSSMAP',target._SpecGlossMap);
  set('_METALLICGLOSSMAP',target._MetallicGlossMap);
  set('_PARALLAXMAP',target._ParallaxMap);
  set('_DETAIL_MULX2',target._DetailAlbedoMap||target._DetailNormalMap);
  set('_SMOOTHNESS_TEXTURE_ALBEDO_CHANNEL_A',target._SmoothnessTextureChannel===1);
  set('_EMISSION',!(state.giFlags&4));
  if('_SpecularHighlights' in target)set('_SPECULARHIGHLIGHTS_OFF',!enabled(target._SpecularHighlights));
  if('_GlossyReflections' in target)set('_GLOSSYREFLECTIONS_OFF',!enabled(target._GlossyReflections));
  state.keywords=[...keywords];
}

export function legacyStandard(host) {
  const {target,state,gui}=host;
  const entity=target.$entity;
  if(entity?.material||entity?.shader&&!/^Standard(?: \(Specular setup\))?$/.test(entity.shader))return false;
  const prop=name=>host.prop(name);
  const mode=prop('_Mode'),main=prop('_MainTex'),detail=prop('_DetailAlbedoMap');
  const emission=prop('_EmissionMap'),color=prop('_EmissionColor');
  if(!mode||!main||!detail||!emission||!color||!prop('_Glossiness')||!prop('_Color'))return false;

  // Sync only changes made after loading. An existing black emission map must
  // stay black, and loading must preserve independent emission tiling.
  const last=previous.get(target);
  const uv=main.textureScaleAndOffset;
  if(last){
    if(uv?.some((x,i)=>x!==last.uv?.[i]))emission.textureScaleAndOffset=uv.slice();
    const {r,g,b}=color.value;
    if(!last.emission&&emission.value&&Math.max(r,g,b)<=0)color.value=vec('UnityEngine.Color',[1,1,1,1]);
  }
  validate(target,state,!!last&&last.mode!==mode.value);
  previous.set(target,{mode:mode.value,uv:uv?.slice(),emission:emission.value});

  const popup=(p,label,options,indent=0)=>{
    if(p)host.popup(label,options,p.value,i=>{p.value=i;},p.name,indent);
  };
  const toggle=(p,label)=>{
    if(p)gui.push('check',label,{key:p.name,value:enabled(p.value),set:on=>{p.value=+on;}});
  };

  popup(mode,'Rendering Mode',modes);
  host.heading('Main Maps');
  host.texture('Albedo',main,prop('_Color'));
  if(mode.value===1)host.field(prop('_Cutoff'),'Alpha Cutoff',3);
  const specular=prop('_SpecGlossMap')&&prop('_SpecColor');
  const map=prop(specular?'_SpecGlossMap':'_MetallicGlossMap');
  const scalar=specular||prop('_Metallic');
  if(map&&scalar)host.texture(specular?'Specular':'Metallic',map,map.value?null:scalar);
  const source=prop('_SmoothnessTextureChannel');
  const useScale=map?.value||source?.value===1;
  host.field(prop(useScale?'_GlossMapScale':'_Glossiness'),'Smoothness',2);
  popup(source,'Source',[specular?'Specular Alpha':'Metallic Alpha','Albedo Alpha'],3);
  host.texture('Normal Map',prop('_BumpMap'),target._BumpMap?prop('_BumpScale'):null);
  host.texture('Height Map',prop('_ParallaxMap'),target._ParallaxMap?prop('_Parallax'):null);
  host.texture('Occlusion',prop('_OcclusionMap'),target._OcclusionMap?prop('_OcclusionStrength'):null);
  host.texture('Detail Mask',prop('_DetailMask'));
  if(host.emission()){
    host.texture('Color',emission,color,0,null,true);
    host.lightmap(2);
  }
  host.uv(main);

  gui.push('space','',{height:6});
  host.heading('Secondary Maps');
  host.texture('Detail Albedo x2',detail);
  host.texture('Normal Map',prop('_DetailNormalMap'),prop('_DetailNormalMapScale'));
  host.uv(detail);
  popup(prop('_UVSec'),'UV Set',['UV0','UV1']);
  host.heading('Forward Rendering Options');
  toggle(prop('_SpecularHighlights'),'Specular Highlights');
  toggle(prop('_GlossyReflections'),'Reflections');
  gui.push('space','',{height:6});
  host.heading('Advanced Options');
  host.footer();
  return true;
}
