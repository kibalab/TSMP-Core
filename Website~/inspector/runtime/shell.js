// Only the surrounding viewer and its notices are translated. The Inspector
// keeps the component names, fields and values supplied by Unity.
const languages = {
  en: {
    title:'Web Inspector', scope:'Inspector view', full:'Full object', single:'Component',
    theme:'Theme', dark:'Dark', light:'Light', reset:'Reset', project:'Project',
    objects:'GameObjects', hierarchy:'Hierarchy', search:'Search objects', placeholder:'Search',
    selectObject:'Select an object', selectComponent:'Select a component', inspector:'Inspector',
    material:'Material', asset:'Asset', loading:'Loading the Inspector…', issues:'Diagnostics',
    status:'Changes apply only to this page. Reset restores the exported values.',
    noObjects:'The export contains no GameObjects.', empty:'No matching objects.',
    expand:name=>'Expand '+name, collapse:name=>'Collapse '+name,
    failed:'Could not open the Inspector.', local:'Serve this folder through a static web server.',
    shader:'Change the shader in the Unity Editor.', noComponents:'No components to display.',
    add:'Add components in the Unity Editor.', unsupported:'Unsupported control',
    format:'Choose a PNG, JPEG or WebP image.', image:'Could not open the image.',
    deleteFile:path=>'Delete '+path+'?', deletion:'This removes the item on this page only. Reset to restore it.',
    remove:'Delete', cancel:'Cancel'
  },
  ko: {
    title:'웹 인스펙터', scope:'표시 범위', full:'오브젝트 전체', single:'컴포넌트만',
    theme:'테마', dark:'다크', light:'라이트', reset:'초기화', project:'프로젝트',
    objects:'게임 오브젝트', hierarchy:'계층 구조', search:'오브젝트 검색', placeholder:'검색',
    selectObject:'오브젝트 선택', selectComponent:'컴포넌트 선택', inspector:'인스펙터',
    material:'머티리얼', asset:'에셋', loading:'인스펙터를 불러오는 중입니다.', issues:'진단 정보',
    status:'변경한 값은 이 페이지에만 적용됩니다. 초기화하면 내보낸 상태로 돌아갑니다.',
    noObjects:'내보낸 게임 오브젝트가 없습니다.', empty:'검색 결과가 없습니다.',
    expand:name=>name+' 펼치기', collapse:name=>name+' 접기',
    failed:'인스펙터를 열지 못했습니다.', local:'정적 웹 서버를 통해 폴더를 열어 주세요.',
    shader:'셰이더는 Unity 에디터에서 변경할 수 있습니다.', noComponents:'표시할 컴포넌트가 없습니다.',
    add:'컴포넌트는 Unity 에디터에서 추가할 수 있습니다.', unsupported:'지원하지 않는 컨트롤',
    format:'PNG, JPEG, WebP 이미지를 선택해 주세요.', image:'이미지를 열지 못했습니다.',
    deleteFile:path=>path+' 항목을 삭제할까요?', deletion:'이 페이지에서만 삭제되며 초기화로 복원할 수 있습니다.',
    remove:'삭제', cancel:'취소'
  },
  ja: {
    title:'ウェブインスペクター', scope:'表示範囲', full:'全体', single:'コンポーネント',
    theme:'テーマ', dark:'ダーク', light:'ライト', reset:'リセット', project:'プロジェクト',
    objects:'ゲームオブジェクト', hierarchy:'ヒエラルキー', search:'オブジェクトを検索', placeholder:'検索',
    selectObject:'オブジェクトを選択', selectComponent:'コンポーネントを選択', inspector:'インスペクター',
    material:'マテリアル', asset:'アセット', loading:'インスペクターを読み込んでいます。', issues:'診断情報',
    status:'変更はこのページにのみ適用されます。リセットするとエクスポート時の値に戻ります。',
    noObjects:'エクスポートにゲームオブジェクトがありません。', empty:'一致するオブジェクトがありません。',
    expand:name=>name+' を展開', collapse:name=>name+' を折りたたむ',
    failed:'インスペクターを開けませんでした。', local:'静的ウェブサーバーでこのフォルダーを開いてください。',
    shader:'シェーダーは Unity エディターで変更できます。', noComponents:'表示するコンポーネントがありません。',
    add:'コンポーネントは Unity エディターで追加できます。', unsupported:'未対応のコントロール',
    format:'PNG、JPEG、WebP 形式の画像を選択してください。', image:'画像を開けませんでした。',
    deleteFile:path=>path+' を削除しますか？', deletion:'このページからのみ削除されます。リセットで復元できます。',
    remove:'削除', cancel:'キャンセル'
  }
};
const requested=new URLSearchParams(globalThis.location?.search).get('lang');
export const language=Object.hasOwn(languages,requested)?requested:'en';
export const shell=languages[language];

export function translateShell(){
  document.documentElement.lang=language;
  document.title=shell.title;
  for(const el of document.querySelectorAll('[data-copy]'))el.textContent=shell[el.dataset.copy];
  for(const el of document.querySelectorAll('[data-aria]'))el.setAttribute('aria-label',shell[el.dataset.aria]);
  document.getElementById('filter').placeholder=shell.placeholder;
}
