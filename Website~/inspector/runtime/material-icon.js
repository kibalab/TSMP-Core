// A small material preview when Unity's asynchronous AssetPreview isn't ready.
// This approximates lighting from exposed properties, without executing shader code.
const cache = new Map();
const clamp = x => Math.max(0, Math.min(1, x));

function sphere(color, flat, metallic, specular, smoothness) {
  const key = JSON.stringify([color, flat, metallic, specular, smoothness]);
  if (cache.has(key)) return cache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const image = context.createImageData(32, 32);
  const reflect = specular ?? color.map(c => .04 * (1 - metallic) + c * metallic);
  const diffuse = 1 - (specular ? clamp(Math.max(...specular.slice(0, 3))) : metallic);
  const power = 2 / Math.max(.001, (1 - smoothness) ** 4);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const nx = (x - 15.5) / 15, ny = (y - 15.5) / 15;
      const nz2 = 1 - nx * nx - ny * ny;
      if (nz2 < 0) continue;
      const nz = Math.sqrt(nz2);
      const index = (32 * y + x) * 4;
      // Upper-left key light, broad sky reflection above the horizon, grazing rim.
      const light = .18 + .84 * Math.max(0, .64 * nz - .51 * nx - .57 * ny);
      const sky = .5 - .5 * Math.tanh((ny * nz - .075) * (2 + 20 * smoothness ** 3));
      const highlight = Math.max(0, .905 * nz - .28 * nx - .32 * ny) ** power;
      const rim = smoothness * (1 - nz) ** 3;
      for (let i = 0; i < 3; i++) {
        const environment = .23 + .22 * light + (.25 + .1 * i) * sky;
        const glint = highlight * smoothness * (.2 + .08 * power) * (.12 + reflect[i]);
        const lit = color[i] * diffuse * light + reflect[i] * environment + glint + rim;
        image.data[index + i] = 255 * (flat ? color[i] : lit);
      }
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const url = canvas.toDataURL();
  if (cache.size >= 64) cache.delete(cache.keys().next().value);
  cache.set(key, url);
  return url;
}

export function materialIcon(element, {shader, state, fields, values}) {
  if (!element) return;
  // Use the native shader preview until the user changes a lighting input.
  const appearance = JSON.stringify(fields.filter(f => f.kind === 'Color' ||
    ['_Smoothness','_Glossiness','_Metallic'].includes(f.name)).map(f => values[f.name]));
  if (state && state.initialAppearance == null) state.initialAppearance = appearance;
  let url = state?.initialAppearance === appearance ? state.thumbnail : null;
  if (!url) {
    const colors = fields.filter(f => f.kind === 'Color');
    const main = colors.find(f => f.shaderFlags & 256); // ShaderPropertyFlags.MainColor
    const albedo = values[main?.name] ?? values._BaseColor ?? values._Color;
    const tint = albedo ?? values[colors.find(f => !f.hidden)?.name] ?? [1, 1, 1];
    const flat = /\bunlit\b/i.test(shader) || (!albedo && state?.renderType === '');
    const gloss = values._Smoothness ?? values._Glossiness ?? 0;
    url = sphere(tint, flat, clamp(values._Metallic ?? 0), values._SpecColor, clamp(gloss));
  }
  if (!url) return;
  element.querySelector('svg')?.style.setProperty('display', 'none');
  element.style.backgroundImage = 'url("' + url + '")';
  element.style.backgroundSize = 'contain';
  element.style.backgroundRepeat = 'no-repeat';
  element.style.backgroundPosition = 'center';
}
