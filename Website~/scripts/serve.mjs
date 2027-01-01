import {createServer} from 'node:http';
import {createReadStream,statSync,realpathSync} from 'node:fs';
import {sep,resolve,extname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=realpathSync(fileURLToPath(new URL('../build/',import.meta.url)));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.xml':'application/xml','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const port=Number(process.env.PORT||4383);
export const server=createServer((req,res)=>{
  try {
    const uri=new URL(req.url,'http://localhost');
    if(uri.pathname==='/favicon.ico')return res.writeHead(204).end();
    const part=decodeURIComponent(uri.pathname).replace(/^\/(?:TSMP-Core\/)?/,'');
    let path=resolve(dir,part);
    if(path!==dir&&!path.startsWith(dir+sep))throw Error();
    if(statSync(path).isDirectory()){
      if(!uri.pathname.endsWith('/')) {
        res.writeHead(301,{Location:uri.pathname+'/'+uri.search}).end();
        return;
      }
      path=join(path,'index.html');
    }
    if(!realpathSync(path).startsWith(dir+sep)||!statSync(path).isFile())throw Error();
    res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    createReadStream(path).on('error',()=>res.destroy()).pipe(res);
  } catch {res.writeHead(404).end('Not found')}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/ko/'));
