import { vec, components } from './world.js';

// Native editor widgets backed only by properties present in this export.
// For user components the managed editor or the serialized fallback owns the UI.
const radians = Math.PI / 180;
const rounded = n => Math.round(n * 1e6) / 1e6;

// Unity applies the local rotations in Z, X, Y order (qy * qx * qz).
function quaternion(angles) {
  const [x,y,z] = angles.map(n => n * radians * .5);
  const [sx,sy,sz] = [x,y,z].map(Math.sin);
  const [cx,cy,cz] = [x,y,z].map(Math.cos);
  return [
    cy*sx*cz + sy*cx*sz,
    sy*cx*cz - cy*sx*sz,
    cy*cx*sz - sy*sx*cz,
    cy*cx*cz + sy*sx*sz
  ];
}
function euler(values,hint) {
  const length = Math.hypot(...values);
  if (!length) return [0,0,0];
  const q = values.map(n => n / length);
  if (hint) {
    const previous = quaternion(hint);
    const dot = q.reduce((sum,n,i) => sum + n*previous[i],0);
    if (Math.abs(dot) >= 1 - 1e-12) return hint;
  }
  const [x,y,z,w] = q;
  const sin = Math.max(-1,Math.min(1,2*(w*x - y*z)));
  const pole = Math.abs(sin) > 1 - 1e-12;
  return [
    Math.asin(sin),
    pole ? Math.atan2(2*(w*y - x*z),1 - 2*(y*y + z*z)) : Math.atan2(2*(x*z + w*y),1 - 2*(x*x + y*y)),
    pole ? 0 : Math.atan2(2*(x*y + w*z),1 - 2*(x*x + z*z))
  ].map(n => rounded(n/radians));
}

function rotation(gui, property, label, hint) {
  if (!property?.value) return;
  const value = euler(components(property.value),hint?.value && components(hint.value));
  gui.push('vector',label,{
    key:property.path, value, disabled:property.meta.readOnly, tip:property.meta.tooltip,
    set:angles => {
      property.value = vec('UnityEngine.Quaternion',quaternion(angles));
      if (hint) hint.value = vec('UnityEngine.Vector3',angles);
    }
  });
}

function transform(gui) {
  const position = gui.find('m_LocalPosition');
  const orientation = gui.find('m_LocalRotation');
  const scale = gui.find('m_LocalScale');
  if (!position || !orientation || !scale) return false;
  gui.property(position,'Position');
  rotation(gui,orientation,'Rotation',gui.find('m_LocalEulerAnglesHint'));
  const linked = gui.find('m_ConstrainProportionsScale');
  const value = components(scale.value);
  gui.push('vector','Scale',{
    key:scale.path, value, disabled:scale.meta.readOnly, tip:scale.meta.tooltip,
    linked:linked ? !!linked.value : undefined,
    set:next => {
      if (!Array.isArray(next)) {
        if (linked && !linked.meta.readOnly) linked.value = Number(next.linked);
        return;
      }
      const axis = next.findIndex((v,i) => v !== value[i]);
      if (linked?.value && axis >= 0 && value[axis]) {
        const factor = next[axis] / value[axis];
        const scaled = value.map(n => Number((n * factor).toPrecision(12)));
        if (scaled.every(Number.isFinite)) next = scaled;
      }
      scale.value = vec('UnityEngine.Vector3',next);
    }
  });
  return true;
}

function section(gui,key,label,initial,draw) {
  const open = initial !== gui.expanded.has(key);
  gui.push('fold',label,{value:open,key,
    set:next => !!next !== initial ? gui.expanded.add(key) : gui.expanded.delete(key)});
  if (open) {
    gui.indent++;
    try { draw(); } finally { gui.indent--; }
  }
}

function boundedNumber(gui,property,label,min) {
  if (!property) return;
  gui.push('number',label,{
    key:property.path, type:'float', value:property.value, min, tip:property.meta.tooltip,
    disabled:property.meta.readOnly, set:n => property.value = Math.max(min,n)
  });
}

function layerMask(gui,p) {
  if (!p) return;
  const source = gui.r.data.layers ?? ['Default','TransparentFX','Ignore Raycast','','Water','UI'];
  const labels = ['Nothing','Everything'];
  const masks = [0,-1];
  for (let i=0; i<32; i++) {
    if (!source[i] && (p.value === -1 || !(p.value & 1<<i))) continue;
    labels.push(source[i] || 'Layer ' + i);
    masks.push(1<<i);
  }
  const current = p.value | 0;
  const index = masks.indexOf(current);
  const display = labels[index] ?? labels.filter((_,i) => i > 1 && (current & masks[i])).join(', ');
  gui.push('select',p.meta.label,{
    key:p.path, options:labels, value:index, display, tip:p.meta.tooltip,
    disabled:p.meta.readOnly, set:i => p.value = i < 2 ? masks[i] : current ^ masks[i]
  });
}

function layers(gui) {
  const include = gui.find('m_IncludeLayers');
  const exclude = gui.find('m_ExcludeLayers');
  if (include || exclude) section(gui,'layerOverrides','Layer Overrides',true,() => {
    gui.property(gui.find('m_LayerOverridePriority'));
    layerMask(gui,include);
    layerMask(gui,exclude);
  });
}

function rigidbody(gui) {
  const read = key => gui.find('m_' + key);
  if (!read('Mass')) return false;
  const modern = /^(6000|6)\./.test(gui.r.data.version);
  boundedNumber(gui,read('Mass'),'Mass',1e-7);
  boundedNumber(gui,read('LinearDamping') ?? read('Drag'),modern ? 'Linear Damping' : 'Drag',0);
  boundedNumber(gui,read('AngularDamping') ?? read('AngularDrag'),modern ? 'Angular Damping' : 'Angular Drag',0);
  const center = read('ImplicitCom');
  gui.property(center,'Automatic Center Of Mass');
  if (center && !center.value) gui.property(read('CenterOfMass'),'Center Of Mass');
  const tensor = read('ImplicitTensor');
  gui.property(tensor,'Automatic Tensor');
  if (tensor && !tensor.value) {
    gui.property(read('InertiaTensor'),'Inertia Tensor');
    rotation(gui,read('InertiaRotation'),'Inertia Tensor Rotation');
  }
  for (const key of ['UseGravity','IsKinematic','Interpolate','CollisionDetection']) gui.property(read(key));
  const mask = read('Constraints');
  if (mask) section(gui,mask.path,'Constraints',false,() => {
    for (const [label,shift] of [['Freeze Position',1],['Freeze Rotation',4]]) {
      gui.push('begin','',{style:'axes'});
      gui.push('label',label);
      for (let i=0; i<3; i++) {
        const bit = 1 << (shift + i);
        const axis = 'XYZ'[i];
        gui.push('check',label+' '+axis,{
          key:mask.path + '.' + bit, caption:axis, value:!!(mask.value & bit),
          disabled:mask.meta.readOnly, set:on => mask.value = on ? mask.value | bit : mask.value & ~bit
        });
      }
      gui.push('end','');
    }
  });
  layers(gui);
  return true;
}

// A null SerializedProperty on a native component is often exported as
// UnityEngine.Object. Recover the native slot's type for its picker and caption.
function reference(gui,p,label,type) {
  if (!p) return;
  gui.object(label,p.value,'UnityEngine.'+type,{
    key:p.path, tip:p.meta.tooltip, disabled:p.meta.readOnly, set:value => { p.value=value; }
  });
}

function meshFilter(gui) {
  const slot = gui.find('m_Mesh');
  if (!slot) return false;
  reference(gui,slot,'Mesh','Mesh');
  return true;
}

function boxCollider(gui) {
  if (!gui.find('m_Size')) return false;
  const modern = /^(6000|6)\./.test(gui.r.data.version);
  // Interactive shape handles live in the Scene view; serialized coordinates
  // below remain editable independently of those tools.
  gui.push('label','Edit Collider',{key:'editCollider',tip:'Scene handles require the Unity Editor.'});
  gui.property(gui.find('m_IsTrigger'));
  gui.property(gui.find('m_ProvidesContacts'));
  reference(gui,gui.find('m_Material'),'Material',modern?'PhysicsMaterial':'PhysicMaterial');
  gui.property(gui.find('m_Center'));
  gui.property(gui.find('m_Size'));
  layers(gui);
  return true;
}

function animator(gui) {
  if (!gui.find('m_Controller')) return false;
  reference(gui,gui.find('m_Controller'),'Controller','RuntimeAnimatorController');
  reference(gui,gui.find('m_Avatar'),'Avatar','Avatar');
  gui.property(gui.find('m_ApplyRootMotion'),'Apply Root Motion');
  gui.property(gui.find('m_AnimatePhysics'),'Animate Physics');
  gui.property(gui.find('m_UpdateMode'),'Update Mode');
  gui.property(gui.find('m_CullingMode'),'Culling Mode');
  const warning = gui.find('m_WarningMessage')?.value;
  if (warning) gui.push('help',warning,{style:'warning'});
  return true;
}

// The count, picker rows and footer operate on the same array that is shared
// with the material inspector. Unity duplicates the final entry when growing.
function materialList(gui,p) {
  const key = p.path, count = p.value?.length ?? 0, disabled = p.meta.readOnly;
  const open = gui.expanded.has(key);
  gui.push('array','Materials',{key,tip:p.meta.tooltip,count,disabled,value:open,max:2048,
    set:on => on ? gui.expanded.add(key) : gui.expanded.delete(key), resize:p.resize});
  if (!open) return;
  gui.indent += 2;
  try {
    for (let i=0; i<count; i++) reference(gui,p.element(i),'Element '+i,'Material');
  } finally { gui.indent -= 2; }
  gui.push('begin','',{style:'horizontal'});
  gui.push('button','+',{key:'materialAdd',width:28,tip:'Add material slot',
    disabled:disabled||count>=2048,set:()=>p.resize(count+1)});
  gui.push('button','−',{key:'materialRemove',width:28,tip:'Remove last material slot',
    disabled:disabled||!count,set:()=>p.resize(count-1)});
  gui.push('end','');
}

function meshRenderer(gui) {
  const materials = gui.find('m_Materials');
  if (!materials) return false;
  const read = name => gui.find('m_' + name);
  function select(p,label,options,values=options.map((_,i)=>i),forcedValue) {
    if (!p) return;
    gui.push('select',label,{key:p.path,options,value:values.indexOf(forcedValue??p.value),
      tip:p.meta.tooltip,disabled:p.meta.readOnly||forcedValue!=null,set:i=>{p.value=values[i];}});
  }

  materialList(gui,materials);
  // ContributeGI is a GameObject static flag. Older manifests omit it, so
  // keep any local override on this renderer and discard it on reset.
  const owner = gui.r.entities.get(gui.target.$entity.gameObject)?.$entity;
  const flags = owner?.staticFlags;
  const contributes = gui.target.$contributeGI ?? (flags != null ? !!(flags & 1) : !!owner?.static);
  const receive = read('ReceiveGI');
  const lightmapped = contributes && receive?.value === 1;
  section(gui,'lighting','Lighting',true,() => {
    gui.property(read('CastShadows'),'Cast Shadows');
    gui.property(read('ReceiveShadows'),'Receive Shadows');
    if (receive) {
      gui.push('check','Contribute Global Illumination',{key:'contributeGI',value:contributes,
        set:enabled=>{gui.target.$contributeGI=!!enabled;}});
      select(receive,'Receive Global Illumination',['Lightmaps','Light Probes'],[1,2],
        contributes?undefined:2);
    }
  });
  if (lightmapped) section(gui,'lightmapping','Lightmapping',true,() => {
    gui.property(read('ScaleInLightmap'),'Scale In Lightmap');
    gui.property(read('StitchLightmapSeams'),'Stitch Seams');
    reference(gui,read('LightmapParameters'),'Lightmap Parameters','LightmapParameters');
  });
  section(gui,'probes','Probes',true,() => {
    const usage = read('LightProbeUsage');
    if (!lightmapped) {
      select(usage,'Light Probes',['Off','Blend Probes','Use Proxy Volume','Custom Provided'],[0,1,2,4]);
      if (usage?.value === 2)
        reference(gui,read('LightProbeVolumeOverride'),'Proxy Volume Override','GameObject');
    }
    select(read('ReflectionProbeUsage'),'Reflection Probes',['Off','Blend Probes','Blend Probes And Skybox','Simple']);
    reference(gui,read('ProbeAnchor'),'Anchor Override','Transform');
  });
  section(gui,'additional','Additional Settings',false,() => {
    gui.property(read('MotionVectors'),'Motion Vectors');
    gui.property(read('DynamicOccludee'),'Dynamic Occlusion');
    gui.property(read('SmallMeshCulling'),'Small Mesh Culling');
    gui.property(read('StaticShadowCaster'),'Static Shadow Caster');
    gui.property(read('RenderingLayerMask'),'Rendering Layer Mask');
    reference(gui,read('AdditionalVertexStreams'),'Additional Vertex Streams','Mesh');
  });
  return true;
}

export function builtin(gui) {
  switch (gui.target.$entity.type) {
    case 'UnityEngine.Transform': return transform(gui);
    case 'UnityEngine.Rigidbody': return rigidbody(gui);
    case 'UnityEngine.BoxCollider': return boxCollider(gui);
    case 'UnityEngine.MeshFilter': return meshFilter(gui);
    case 'UnityEngine.MeshRenderer': return meshRenderer(gui);
    case 'UnityEngine.Animator': return animator(gui);
    default: return false;
  }
}
