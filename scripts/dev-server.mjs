// Local visual preview of the exact browser assets. Never connects to live R2,
// Android capabilities, production credentials or the owner's game library.
import {createServer} from 'node:http';
import {stat,createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json',webmanifest:'application/manifest+json',txt:'text/plain; charset=utf-8'};
const server=createServer((req,res)=>{
 let path;try{path=new URL(req.url,'http://localhost').pathname}catch{res.writeHead(400).end();return}
 if(path.startsWith('/api/')){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:'Local visual preview has no production storage or device bridge.'}));return}
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
 const name=path==='/'?'index.html':path==='/library'?'library.html':path.slice(1);
 if(!/^[a-zA-Z0-9_.-]+$/.test(name)||!Object.hasOwn(mime,name.split('.').at(-1))||name.startsWith('.')){res.writeHead(404).end('Not found');return}
 const file=join(root,name);
 stat(file,(error,info)=>{if(error||!info.isFile()){res.writeHead(404).end('Not found');return}
  res.writeHead(200,{'Content-Type':mime[name.split('.').at(-1)],'Content-Length':info.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if(req.method==='HEAD')return res.end();createReadStream(file).pipe(res)
 });
});
const port=Number(process.env.PORT||3000);server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`MegaDive local visual preview on port ${port}`));
