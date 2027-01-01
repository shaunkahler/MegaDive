// Local visual preview of the browser assets plus the same media Worker API
// backed by a private on-disk bucket. Never connects to live R2 or credentials.
import {createServer} from 'node:http';
import {stat,createReadStream,mkdirSync,readFileSync,writeFileSync,existsSync,unlinkSync,openSync,readSync,closeSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {handleMedia} from '../worker/media.js';
import {gatewayConfigured} from '../worker/storage-gateway.js';
import {handleHostedMedia} from '../worker/hosted-media.js';

const root=fileURLToPath(new URL('../dist/',import.meta.url));
const storeDir=fileURLToPath(new URL('../.media-library/',import.meta.url));
mkdirSync(storeDir,{recursive:true});
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json',webmanifest:'application/manifest+json',txt:'text/plain; charset=utf-8'};
const metaPath=join(storeDir,'index.json');
const readIndex=()=>{try{return JSON.parse(readFileSync(metaPath,'utf8'))}catch{return {}}};
const writeIndex=data=>writeFileSync(metaPath,JSON.stringify(data));
const blobPath=key=>join(storeDir,key.replace(/[^a-zA-Z0-9._-]/g,'_')+'.bin');
function readBlob(key,range){
 const path=blobPath(key);if(!existsSync(path))return null;
 if(!range)return readFileSync(path);
 const fd=openSync(path,'r');
 try{
  const buf=Buffer.alloc(range.length);
  const n=readSync(fd,buf,0,range.length,range.offset);
  return buf.subarray(0,n);
 }finally{closeSync(fd)}
}
const bucket={
 async list({prefix}){
  const index=readIndex();
  return {objects:Object.values(index).filter(e=>e.key.startsWith(prefix)),truncated:false};
 },
 async head(key){return readIndex()[key]||null},
 async get(key,opts){const e=readIndex()[key];if(!e)return null;const body=readBlob(key,opts?.range);if(!body)return null;return {...e,body,size:e.size}},
 async put(key,bytes,opts={}){
  if(opts.onlyIf&&readIndex()[key])return null;
  const body=typeof bytes==='string'?Buffer.from(bytes):Buffer.from(bytes);
  const entry={key,size:body.length,etag:crypto.randomUUID(),customMetadata:opts.customMetadata||{}};
  writeFileSync(blobPath(key),body);
  const index=readIndex();index[key]=entry;writeIndex(index);return entry;
 },
 async delete(key){const index=readIndex();delete index[key];writeIndex(index);try{unlinkSync(blobPath(key))}catch{}}
};

async function readBody(req){
 const chunks=[];for await (const chunk of req)chunks.push(chunk);
 return chunks.length?Buffer.concat(chunks):undefined;
}

const server=createServer(async (req,res)=>{
 let url;try{url=new URL(req.url,'http://'+(req.headers.host||'localhost'))}catch{res.writeHead(400).end();return}
 if(url.pathname.startsWith('/api/media/')||url.pathname==='/api/media'){
  try{
   const headers=new Headers();
   for(const [key,value] of Object.entries(req.headers))if(typeof value==='string')headers.set(key,value);
   const body=['GET','HEAD'].includes(req.method)?undefined:await readBody(req);
   const request=new Request(url,{method:req.method,headers,body});
   const response=gatewayConfigured(process.env)?await handleHostedMedia(request,process.env):await handleMedia(request,{BUCKET:bucket});
   res.writeHead(response.status,Object.fromEntries(response.headers));
   if(req.method==='HEAD')return res.end();
   if(response.body){
    const reader=response.body.getReader();
    while(true){const {done,value}=await reader.read();if(done)break;res.write(Buffer.from(value))}
   }
   res.end();
  }catch(error){
   res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:error.message||'Request failed.'}));
  }
  return;
 }
 if(url.pathname.startsWith('/api/')){res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({error:'Local visual preview has no production storage or device bridge.'}));return}
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return}
 const name=url.pathname==='/'?'index.html':url.pathname==='/library'?'library.html':url.pathname.slice(1);
 if(!/^[a-zA-Z0-9_.-]+$/.test(name)||!Object.hasOwn(mime,name.split('.').at(-1))||name.startsWith('.')){res.writeHead(404).end('Not found');return}
 const file=join(root,name);
 stat(file,(error,info)=>{if(error||!info.isFile()){res.writeHead(404).end('Not found');return}
  res.writeHead(200,{'Content-Type':mime[name.split('.').at(-1)],'Content-Length':info.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if(req.method==='HEAD')return res.end();createReadStream(file).pipe(res)
 });
});
const port=Number(process.env.PORT||3000);server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`MegaDive local visual preview on port ${port}`));
