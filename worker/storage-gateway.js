// Server-side proxy from the hosted app's /api/media routes to the owner's
// storage gateway. The gateway key stays in process.env and is never sent to
// the browser, logs, or source. Rotate/revoke routes are intentionally unused.
import {CAPACITY,ROM_LIMIT,readCover} from './media.js';

const CORE={nes:'NES',sfc:'SNES',smc:'SNES',gb:'Game Boy',gbc:'Game Boy Color',gba:'Game Boy Advance',md:'Genesis',gen:'Genesis',smd:'Genesis'};
const SLOT=/^(262144|1048576|4194304|16777216)\/[0-9]{4}$/;
const VIDEO_EXT=/\.(mp4|webm|mkv|mov|m4v|ogv)$/i;
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const failure=(message,status=400)=>json({error:message},status);
const core=name=>CORE[String(name||'').split('.').at(-1)?.toLowerCase()];
const validGameName=name=>typeof name==='string'&&name.length>0&&name.length<=180&&!/[\u0000-\u001f\u007f/\\]/.test(name)&&name.includes('.')&&Object.hasOwn(CORE,name.split('.').at(-1).toLowerCase());

export function gatewayConfigured(env=process.env){
 const url=gatewayBase(env),key=env?.MEGADIVE_STORAGE_KEY;
 return !!url&&typeof key==='string'&&key.length>0;
}
function gatewayBase(env){
 const raw=typeof env?.MEGADIVE_STORAGE_URL==='string'?env.MEGADIVE_STORAGE_URL.trim():'';
 if(!raw)return '';
 try{
  const url=new URL(raw);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return '';
  return url.origin;
 }catch{return ''}
}
function sameOriginWrite(request){
 const site=request.headers.get('Sec-Fetch-Site');
 if(site&&site!=='same-origin'&&site!=='none')return false;
 if(!site){
  const origin=request.headers.get('Origin');
  if(!origin||origin==='null')return false;
 }
 return request.headers.get('X-MegaDive-Library')==='1';
}
function slotId(raw){
 let id=String(raw||'');
 if(id.startsWith('games/'))id=id.slice(6);
 return SLOT.test(id)?id:'';
}
function publicGame(raw){
 if(!raw||typeof raw!=='object')return null;
 const name=String(raw.name||raw.filename||raw.title||'').trim();
 const id=slotId(raw.id||raw.key||raw.path||raw.slot);
 if(!id||!validGameName(name))return null;
 const size=Number(raw.size)||0;
 if(size<1||size>ROM_LIMIT)return null;
 return {id,name,size,system:raw.system||core(name)||'ROM',etag:String(raw.etag||raw.ETag||''),kind:'game'};
}
function listItems(data){
 const list=Array.isArray(data)?data:Array.isArray(data?.items)?data.items:Array.isArray(data?.files)?data.files:Array.isArray(data?.games)?data.games:[];
 return list.map(publicGame).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name));
}
function usageOf(data,items){
 const used=Number(data?.used??data?.usage?.used??data?.usage?.bytes);
 const capacity=Number(data?.capacity??data?.usage?.capacity??data?.usage?.limit);
 return {
  used:Number.isFinite(used)?used:items.reduce((n,item)=>n+item.size,0),
  capacity:Number.isFinite(capacity)&&capacity>0?capacity:CAPACITY
 };
}
async function collect(request,limit){
 const length=request.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)<1||Number(length)>limit))throw Error('ROM exceeds 16 MiB.');
 if(!request.body)throw Error('No file received.');
 const reader=request.body.getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();throw Error('ROM exceeds 16 MiB.')}chunks.push(value)}}finally{reader.releaseLock()}
 if(!n)throw Error('Empty file.');
 const bytes=new Uint8Array(n);let i=0;for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.byteLength}return bytes;
}
function redact(text,key){
 const value=String(text||'');
 return key?value.split(key).join('[redacted]'):value;
}
async function gatewayFetch(env,path,init,fetcher){
 const base=gatewayBase(env),key=env.MEGADIVE_STORAGE_KEY;
 const headers=new Headers(init.headers||{});
 headers.set('X-MegaDive-Key',key);
 headers.delete('Cookie');
 const response=await fetcher(base+path,{...init,headers,redirect:'error',cache:'no-store'});
 return response;
}
async function gatewayError(response,key,fallback){
 let message=fallback;
 try{
  const data=await response.clone().json();
  if(data?.error)message=redact(data.error,key);
 }catch{}
 const status=response.status===401||response.status===403?502:response.status;
 return failure(message,status>=400?status:502);
}
function downloadPath(id,etag){
 const path='/api/files/'+id.split('/').map(encodeURIComponent).join('/');
 return etag?path+'?etag='+encodeURIComponent(etag):path;
}

export async function handleGatewayMedia(request,env=process.env,fetcher=fetch){
 const url=new URL(request.url),p=url.pathname;
 if(request.method==='GET'&&p==='/api/media/cover')return readCover(url.searchParams.get('system')||core(url.searchParams.get('name')||'')||'',url.searchParams.get('name')||'');
 if(!gatewayConfigured(env))return failure('Online library storage is not available.',503);
 const key=env.MEGADIVE_STORAGE_KEY;
 try{
  if((request.method==='GET'||request.method==='HEAD')&&(p==='/api/media/items'||p==='/api/media'||p==='/api/media/games')){
   const response=await gatewayFetch(env,'/api/files',{method:'GET'},fetcher);
   if(!response.ok)return gatewayError(response,key,'The online library is unavailable.');
   const data=await response.json();
   const items=listItems(data),usage=usageOf(data,items);
   return json({items,used:usage.used,capacity:usage.capacity,maxFileSize:ROM_LIMIT,videos:false,canDelete:false});
  }
  if(request.method==='POST'&&p==='/api/media/games'){
   if(!sameOriginWrite(request))return failure('Upload from the library page.',403);
   const name=url.searchParams.get('name')||'';
   if(VIDEO_EXT.test(name))return failure('Videos stay on this device.',415);
   if(!validGameName(name))return failure('Choose a supported uncompressed ROM file.');
   let bytes;try{bytes=await collect(request,ROM_LIMIT)}catch(e){return failure(e.message,413)}
   const response=await gatewayFetch(env,'/api/files?name='+encodeURIComponent(name),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:bytes},fetcher);
   if(!response.ok)return gatewayError(response,key,'Could not store this game.');
   let data={};try{data=await response.json()}catch{}
   const item=publicGame(data.item||data.file||data)||publicGame({id:data.id,name,size:bytes.byteLength,etag:data.etag});
   if(!item)return failure('The online library returned an unexpected item.',502);
   return json({item,duplicate:!!data.duplicate},data.duplicate?200:201);
  }
  if(request.method==='POST'&&p==='/api/media/uploads'){
   if(!sameOriginWrite(request))return failure('Upload from the library page.',403);
   const name=url.searchParams.get('name')||'';
   if(VIDEO_EXT.test(name))return failure('Videos stay on this device.',404);
   return failure('Not found.',404);
  }
  if(p.startsWith('/api/media/uploads/'))return failure('Not found.',404);
  if(p.startsWith('/api/media/games/')||p.startsWith('/api/media/items/')){
   const raw=p.startsWith('/api/media/games/')?p.slice('/api/media/games/'.length):decodeURIComponent(p.slice('/api/media/items/'.length));
   if(String(raw).startsWith('v/'))return failure('Videos stay on this device.',404);
   const id=slotId(raw);
   if(!id)return failure('Game not found.',404);
   if(request.method==='DELETE')return failure('This library cannot remove files from here.',405);
   if(request.method!=='GET'&&request.method!=='HEAD')return failure('Not found.',404);
   const etag=url.searchParams.get('etag')||'';
   const response=await gatewayFetch(env,downloadPath(id,etag),{method:request.method},fetcher);
   if(response.status===409)return failure('Library changed; refresh and try again.',409);
   if(!response.ok)return gatewayError(response,key,'Game not found.');
   const headers={'Content-Type':response.headers.get('content-type')||'application/octet-stream','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
   const tag=response.headers.get('etag');if(tag)headers.ETag=tag;
   const length=response.headers.get('content-length');if(length)headers['Content-Length']=length;
   return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
  }
  if(p==='/api/media/service/games')return failure('Not found.',404);
  return failure('Not found.',404);
 }catch{
  return failure('The online library is unavailable.',502);
 }
}
