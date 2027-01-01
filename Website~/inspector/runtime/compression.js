const drawMethod = m => m.owner === 'K13A.TSMP.Editor.FieldCompressionInspector' && m.name === 'Draw';

export function compressionHost(data, platform, decode) {
  if (!data.compressionProfiles) return null;
  const profiles = new Map(data.compressionProfiles.map(asset => {
    const profile = {$type: asset.type, $entity: asset};
    for (const field of asset.fields) profile[field.name] = decode(field);
    return [asset.id, profile];
  }));
  const methods = data.il.methods.map(m => drawMethod(m) ? {...m, code: null} : m);
  return {
    il: {...data.il, methods},
    handles: drawMethod,
    draw(gui) {
      const menu = gui.target.$entity.compressionMenu;
      if (!menu) return;
      if (platform === 'vrchat') {
        gui.push('text', 'Compression', {disabled:true, value:'Standard (Udon CPU)'});
        gui.push('help', 'Managed compression profiles run in Unity without UdonSharp. Use a shader channel for GPU reception.', {style:'info'});
        return;
      }
      if (menu.packet.length) drawPacket(gui, menu, profiles);
      if (menu.fields.length) drawFields(gui, menu, profiles);
    }
  };
}

function drawPacket(gui, menu, profiles) {
  const target = gui.target;
  const assets = menu.packet.map(id => profiles.get(id));
  const profile = target.compression;
  gui.push('select', menu.fields.length ? 'Packet Compression' : 'Compression', {
    key:'compression', value:assets.indexOf(profile)+1, options:['None', ...assets.map(p => p.$entity.name)],
    set:i => { target.compression = assets[i-1] ?? null; }
  });
  if (!profile) return;
  gui.indent++;
  gui.property(gui.find('compression'), 'Profile');
  for (const f of profile.$entity.fields) gui.property(gui.find(f.name, profile));
  gui.push('check', 'Automatic Budget', {value:target.packetByteLimit === 0,
    set:auto => { target.packetByteLimit = auto ? 0 : 256; }});
  if (target.packetByteLimit) gui.property(gui.find('packetByteLimit'));
  gui.property(gui.find('fallbackToStandard'));
  gui.indent--;
}

function drawFields(gui, menu, profiles) {
  const settings = gui.target.fieldCompression;
  function choice(label, ids, item, inherit) {
    const assets = ids.map(id => profiles.get(id));
    gui.push('select', label, {
      key:'fieldCompression.'+(item.key ?? 'mode'),
      value:item.mode === 2 ? assets.indexOf(item.profile)+2 : item.mode,
      options:[inherit, 'None', ...assets.map(p => p.$entity.name)],
      set:i => { item.mode = Math.min(2, i); item.profile = assets[i-2] ?? null; }
    });
  }
  const available = [...new Set(menu.fields.flatMap(f => f.profiles))];
  choice('Compression', available, settings, menu.preferred ? 'Default ('+menu.preferred+')' : 'Default');
  const key = 'fieldCompression';
  const open = gui.expanded.has(key);
  gui.push('fold', 'Field Compression ('+menu.fields.length+')', {key, value:open,
    set:next => next ? gui.expanded.add(key) : gui.expanded.delete(key)});
  if (!open) return;
  const active = settings.mode === 2 || (settings.mode === 0 && menu.preferred);
  gui.indent++;
  for (const field of menu.fields) {
    let item = settings.fields.find(x => x.key === field.key);
    if (!item) {
      item = {key:field.key, mode:0, profile:null, fallbackToStandard:true, maxBytes:0};
      settings.fields.push(item);
    }
    choice(field.label, field.profiles, item, 'Inherit');
    if (item.mode === 1 || (!item.mode && !active)) continue;
    gui.indent++;
    gui.push('check', 'Fallback to Standard', {value:item.fallbackToStandard,
      tip:'Use the original value if compression fails or saves no bytes.',
      set:x => { item.fallbackToStandard = x; }});
    gui.push('number', 'Byte Limit', {type:'int', value:item.maxBytes, min:0, max:field.maxBytes,
      tip:'Includes the compression header. Zero uses the field limit.',
      set:x => { item.maxBytes = Math.max(0, Math.min(Math.trunc(x), field.maxBytes)); }});
    gui.indent--;
  }
  gui.indent--;
}
