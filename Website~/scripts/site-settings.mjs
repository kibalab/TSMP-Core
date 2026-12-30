import {sources} from './original.mjs';
export const settings={
  schema:1,
  id:'tsmp',title:'TSMP',
  docsLabel:{en:'Documentation',ko:'문서',ja:'ドキュメント'},
  url:'https://kibalab.github.io/TSMP-Core/',logo:'logo.svg',accent:'#146d70',
  locale:'en',
  locales:{en:{label:'English',prefix:''},ko:{label:'한국어',prefix:'ko'},ja:{label:'日本語',prefix:'ja'}},
  edition:'main',
  editions:Object.fromEntries(Object.keys(sources).map(id=>[id,id==='main'?{label:'main',prefix:'',storageId:'current'}:{label:'v'+id,prefix:'v'+id}])),
  components:{'unity-inspector':{manifest:'components/fields.yml',permissions:['source']}},
  areas:[
    {home:'index',label:'Guide',labels:{ko:'가이드',ja:'ガイド'}},
    {home:'developer/index',label:'Developer',labels:{ko:'개발자',ja:'開発者'},folders:['developer']},
    {home:'scripting-api/index',label:'Scripting API',folders:['scripting-api']}
  ],
  redirects:{'docs/intro':'intro',quickstart:'getting-started/quickstart'},
  axes:{platform:{
    label:'Runtime',labels:{ko:'실행 환경',ja:'実行環境'},scope:'site',default:'vrchat',
    options:{unity:{label:'Native Unity',labels:{ko:'네이티브 Unity',ja:'ネイティブ Unity'}},vrchat:{label:'VRChat Udon'}}
  }}
};
export const unity='2022.3.22f1';
export const captureId=id=>id==='main'||id==='1.2.0-beta.1'?'main':id;
export const capturePath=id=>captureId(id)==='main'?'inspector/'+unity+'/inspector.json':'inspector/archives/'+id+'/inspector.json';
