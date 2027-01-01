const MiB=1024*1024;
export const CAPACITY=1024*MiB;
export const ROM_LIMIT=16*MiB;
// Bounded slot pools enforce the total quota even during concurrent uploads.
const POOLS=[{size:MiB/4,count:1024},{size:MiB,count:256},{size:4*MiB,count:64},{size:16*MiB,count:16}];
const CORE={nes:'NES',sfc:'SNES',smc:'SNES',gb:'Game Boy',gbc:'Game Boy Color',gba:'Game Boy Advance',md:'Genesis',gen:'Genesis',smd:'Genesis'};
const prefix='games/';
const slotPattern=/^games\/(262144|1048576|4194304|16777216)\/[0-9]{4}$/;
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const failure=(message,status=400)=>json({error:message},status);
const core=name=>CORE[name.split('.').at(-1)?.toLowerCase()];
const validName=name=>typeof name==='string'&&name.length>0&&name.length<=180&&!/[\u0000-\u001f\u007f/\\]/.test(name)&&name.includes('.')&&Object.hasOwn(CORE,name.split('.').at(-1).toLowerCase());
function slotKey(pool,index){return prefix+pool.size+'/'+String(index).padStart(4,'0')}
function validSlot(key){if(!slotPattern.test(key))return false;const [,size,index]=key.split('/');return POOLS.some(p=>p.size===Number(size)&&Number(index)<p.count)}
async function list(bucket){
 const objects=[];let cursor;
 do{
  const page=await bucket.list({prefix,limit:1000,include:['customMetadata'],cursor});
  for(const o of page.objects)if(validSlot(o.key))objects.push(o);
  cursor=page.truncated?page.cursor:undefined;
 }while(cursor);
 return objects;
}
function publicEntry(o){const m=o.customMetadata||{};return {id:o.key.slice(prefix.length),name:m.name||'Game',size:o.size,system:core(m.name||'')||'ROM',etag:o.etag}}
function safeOrigin(request,url){return request.headers.get('Origin')===url.origin&&request.headers.get('X-MegaDive-Library')==='1'}
// Service imports are upload-only and require both the private Sites dispatch boundary
// and a dedicated runtime secret. Never allow a browser's session to use this route.
function serviceUploadAllowed(request,env){
 const expected=env.MEGADIVE_SERVICE_UPLOAD_KEY, supplied=request.headers.get('X-MegaDive-Upload-Key');
 if(typeof expected!=='string'||expected.length<32||typeof supplied!=='string'||supplied.length!==expected.length||request.headers.has('Origin')||request.headers.has('Cookie')||request.headers.has('oai-authenticated-user-id'))return false;
 let mismatch=0;for(let i=0;i<expected.length;i++)mismatch|=expected.charCodeAt(i)^supplied.charCodeAt(i);
 return mismatch===0;
}
async function collect(request){
 const length=request.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)<1||Number(length)>ROM_LIMIT))throw Error('ROM exceeds 16 MiB.');
 if(!request.body)throw Error('No file received.');
 const reader=request.body.getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>ROM_LIMIT){await reader.cancel();throw Error('ROM exceeds 16 MiB.')}chunks.push(value)}}finally{reader.releaseLock()}
 if(!n)throw Error('Empty file.');
 const bytes=new Uint8Array(n);let i=0;for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.byteLength}return bytes;
}
export async function handleMedia(request,env){
 const url=new URL(request.url),p=url.pathname;
 if(!env.BUCKET)return failure('Online library storage is not available.',503);
 const b=env.BUCKET;
 if(request.method==='GET'&&p==='/api/media/games'){
  const objects=await list(b);
  return json({items:objects.map(publicEntry).sort((a,b)=>a.name.localeCompare(b.name)),used:objects.reduce((n,o)=>n+o.size,0),capacity:CAPACITY,maxFileSize:ROM_LIMIT});
 }
 if(request.method==='POST'&&(p==='/api/media/games'||p==='/api/media/service/games')){
  if(p==='/api/media/service/games'){
   if(!serviceUploadAllowed(request,env))return failure('Service upload not authorized.',403);
  }else if(!safeOrigin(request,url))return failure('Upload from the library page.',403);
  let name=url.searchParams.get('name')||'';
  if(!validName(name))return failure('Choose a supported uncompressed ROM file.');
  let bytes;try{bytes=await collect(request)}catch(e){return failure(e.message,413)}
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
  const objects=await list(b),occupied=new Set(objects.map(o=>o.key));
  const duplicate=objects.find(o=>o.customMetadata?.sha256===digest&&o.customMetadata?.name===name);
  if(duplicate)return json({item:publicEntry(duplicate),duplicate:true});
  for(const pool of POOLS){
   if(bytes.byteLength>pool.size)continue;
   for(let i=0;i<pool.count;i++){
    const key=slotKey(pool,i);if(occupied.has(key))continue;
    // R2's atomic If-None-Match prevents an overwrite if another tab won the slot.
    const put=await b.put(key,bytes,{onlyIf:new Headers({'If-None-Match':'*'}),customMetadata:{name,sha256:digest},httpMetadata:{contentType:'application/octet-stream'}});
    if(put)return json({item:publicEntry({...put,customMetadata:{name}})},201);
   }
  }
  return failure('The library has no remaining storage slot for this file.',507);
 }
 if(p.startsWith('/api/media/games/')){
  const key=prefix+p.slice('/api/media/games/'.length);
  if(!validSlot(key))return failure('Game not found.',404);
  if(request.method==='GET'){
   const item=await b.get(key);if(!item)return failure('Game not found.',404);
   const tag=url.searchParams.get('etag');if(tag&&tag!==item.etag)return failure('Library changed; refresh and try again.',409);
   return new Response(item.body,{headers:{'Content-Type':'application/octet-stream','Content-Length':String(item.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
  if(request.method==='DELETE'){
   if(!safeOrigin(request,url))return failure('Delete from the library page.',403);
   const item=await b.head(key);if(!item)return failure('Game not found.',404);
   if(url.searchParams.get('etag')!==item.etag)return failure('Library changed; refresh and try again.',409);
   await b.delete(key);return json({ok:true});
  }
 }
 return failure('Not found.',404);
}
