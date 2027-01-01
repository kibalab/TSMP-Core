import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export function installBrand(out){
  const dir=join(out,'brand');
  mkdirSync(dir,{recursive:true});
  for(const name of ['tsmp-compact.svg','tsmp-logo.svg','manual.css']){
    copyFileSync(join('brand',name),join(dir,name));
  }
  const symbol=readFileSync('logo.svg','utf8');
  writeFileSync(join(dir,'tsmp-symbol.svg'),symbol);
  writeFileSync(join(dir,'favicon.svg'),symbol.replace('  <g id="symbol">',
    '  <style>@media(prefers-color-scheme:dark){svg{fill:#f3f4f6}}</style>\n  <g id="symbol">'));
  return dir;
}

export function brandPage(html,dir,home){
  // Leave the original link and its relative destination intact. The small
  // wordmark has no subtitle. Early manuals keep their actual protocol title.
  const mark='<picture><source media="(max-width: 385px)" srcset="'+dir+'/tsmp-symbol.svg">'+
    '<img class="tsmp-wordmark" alt="TSMP" width="116" height="22" src="'+dir+'/tsmp-compact.svg"></picture>';
  const branded=html.replace(/(<a class="kd-brand" [^>]*>)<img [^>]*><span>TSMP<\/span>/,'$1'+mark)
    .replace(/<link rel="icon" href="[^"]+">/,'<link rel="icon" href="'+dir+'/favicon.svg">')
    .replace('</head>','<link rel="stylesheet" href="'+dir+'/manual.css"></head>');
  assert(branded.includes('class="tsmp-wordmark"'),'Missing Tora brand link');
  if(!home)return branded;
  return branded.replace('<h1>Trans Sync Media Protocol</h1>',
    '<h1 class="tsmp-title"><img width="1604" height="305" src="'+dir+'/tsmp-logo.svg" alt="">'+
    '<span>Trans Sync Media Protocol</span></h1>');
}
