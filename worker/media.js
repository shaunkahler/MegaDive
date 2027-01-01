const MiB=1024*1024;
export const CAPACITY=1024*MiB;
export const ROM_LIMIT=16*MiB;
export const VIDEO_LIMIT=1024*MiB;
export const CHUNK=8*MiB;
// Bounded slot pools enforce the total quota even during concurrent uploads.
const POOLS=[{size:MiB/4,count:1024},{size:MiB,count:256},{size:4*MiB,count:64},{size:16*MiB,count:16}];
const CORE={nes:'NES',sfc:'SNES',smc:'SNES',gb:'Game Boy',gbc:'Game Boy Color',gba:'Game Boy Advance',md:'Genesis',gen:'Genesis',smd:'Genesis'};
const VIDEO_EXT=/\.(mp4|webm|mkv|mov|m4v|ogv)$/i;
const prefix='games/';
const videoPrefix='videos/';
const uploadPrefix='uploads/';
const slotPattern=/^games\/(262144|1048576|4194304|16777216)\/[0-9]{4}$/;
const videoPattern=/^videos\/[a-zA-Z0-9-]{8,80}$/;
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const failure=(message,status=400)=>json({error:message},status);
const core=name=>CORE[name.split('.').at(-1)?.toLowerCase()];
const validGameName=name=>typeof name==='string'&&name.length>0&&name.length<=180&&!/[\u0000-\u001f\u007f/\\]/.test(name)&&name.includes('.')&&Object.hasOwn(CORE,name.split('.').at(-1).toLowerCase());
const validVideoName=name=>typeof name==='string'&&name.length>0&&name.length<=180&&!/[\u0000-\u001f\u007f/\\]/.test(name)&&VIDEO_EXT.test(name);
const kindOf=name=>validVideoName(name)?'video':validGameName(name)?'game':'';
const videoType=name=>({mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',ogv:'video/ogg',mov:'video/quicktime',mkv:'video/x-matroska'}[String(name||'').split('.').at(-1)?.toLowerCase()]||'application/octet-stream');
function slotKey(pool,index){return prefix+pool.size+'/'+String(index).padStart(4,'0')}
function validSlot(key){if(!slotPattern.test(key))return false;const [,size,index]=key.split('/');return POOLS.some(p=>p.size===Number(size)&&Number(index)<p.count)}
async function listPrefix(bucket,want){
 const objects=[];let cursor;
 do{
  const page=await bucket.list({prefix:want,limit:1000,include:['customMetadata'],cursor});
  for(const o of page.objects)objects.push(o);
  cursor=page.truncated?page.cursor:undefined;
 }while(cursor);
 return objects;
}
async function listGames(bucket){return (await listPrefix(bucket,prefix)).filter(o=>validSlot(o.key))}
async function listVideos(bucket){return (await listPrefix(bucket,videoPrefix)).filter(o=>videoPattern.test(o.key))}
function videoSize(o){return Number(o.customMetadata?.size||o.size)||0}
function publicGame(o){const m=o.customMetadata||{};return {id:o.key.slice(prefix.length),name:m.name||'Game',size:o.size,system:core(m.name||'')||'ROM',etag:o.etag,kind:'game'}}
function publicVideo(o){const m=o.customMetadata||{};return {id:'v/'+o.key.slice(videoPrefix.length),name:m.name||'Video',size:videoSize(o),system:'Video',etag:o.etag,kind:'video'}}
function safeOrigin(request,url){return request.headers.get('Origin')===url.origin&&request.headers.get('X-MegaDive-Library')==='1'}
function serviceUploadAllowed(request,env){
 const supplied=request.headers.get('X-MegaDive-Upload-Key');
 if(typeof supplied!=='string'||request.headers.has('Origin')||request.headers.has('Cookie')||request.headers.has('oai-authenticated-user-id'))return false;
 // Independently rotatable gateway key; the prior import credential stays valid.
 return [env.MEGADIVE_SERVICE_UPLOAD_KEY,env.MEGADIVE_GATEWAY_UPLOAD_KEY].some(expected=>{
  if(typeof expected!=='string'||expected.length<32||supplied.length!==expected.length)return false;
  let mismatch=0;for(let i=0;i<expected.length;i++)mismatch|=expected.charCodeAt(i)^supplied.charCodeAt(i);
  return mismatch===0;
 });
}
// A separate key and fixed R2 object protect owner-specific metadata even if a
// deployment later changes its audience. Existing ROM import keys do not grant
// radio access, and the radio key grants no other library operations.
const RADIO_KEY='radio/catalog-v1.json',RADIO_LIMIT=8*MiB;
function radioServiceAllowed(request,env){
 const supplied=request.headers.get('X-MegaDive-Upload-Key'),expected=env.MEGADIVE_RADIO_UPLOAD_KEY;
 if(typeof supplied!=='string'||typeof expected!=='string'||expected.length<32||supplied.length!==expected.length||request.headers.has('Origin')||request.headers.has('Cookie')||request.headers.has('oai-authenticated-user-id'))return false;
 let mismatch=0;for(let i=0;i<expected.length;i++)mismatch|=expected.charCodeAt(i)^supplied.charCodeAt(i);
 return mismatch===0
}
function radioOwnerAllowed(request,env){
 const id=request.headers.get('oai-authenticated-user-id');
 if(!id)return false;
 if(typeof env.MEGADIVE_RADIO_OWNER_ID==='string'&&env.MEGADIVE_RADIO_OWNER_ID)return id===env.MEGADIVE_RADIO_OWNER_ID;
 const email=request.headers.get('oai-authenticated-user-email'),owner=env.MEGADIVE_RADIO_OWNER_EMAIL;
 return typeof owner==='string'&&!!owner&&typeof email==='string'&&email.toLowerCase()===owner.toLowerCase()
}
function validatedRadio(input){
 const key=id=>typeof id==='string'&&/^[A-Za-z0-9:._-]{1,160}$/.test(id);
 const str=(v,n)=>typeof v==='string'&&v.length<=n;
 if(!input||input.schema_version!==1||!input.tracks||typeof input.tracks!=='object'||Array.isArray(input.tracks)||!Array.isArray(input.stations)||input.stations.length>100)throw Error('Invalid radio catalog.');
 const records=Object.entries(input.tracks),tracks=Object.create(null);
 if(records.length>12000)throw Error('Too many radio tracks.');
 for(const [id,t] of records){
  if(!key(id)||!t||typeof t!=='object'||Array.isArray(t)||!str(t.title,240)||!str(t.artist,240)||(t.album!=null&&!str(t.album,240))||(t.video_id!=null&&(typeof t.video_id!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(t.video_id))))throw Error('Invalid radio track.');
  tracks[id]={title:t.title,artist:t.artist,album:t.album??null,video_id:t.video_id??null,verified_current_availability:t.verified_current_availability===true,verified_embedding:t.verified_embedding===true,verified_recording_version:t.verified_recording_version===true,verified_rightsholder:t.verified_rightsholder===true}
 }
 let count=0;
 const refs=a=>{
  if(!Array.isArray(a)||a.length>12000||a.some(id=>!key(id)||!Object.hasOwn(tracks,id)))throw Error('Invalid station track references.');
  count+=a.length;if(count>100000)throw Error('Too many radio entries.');return a
 };
 const known=new Set(),stations=[];
 for(const s of input.stations){
  if(!s||!key(s.id)||known.has(s.id)||!str(s.name,240)||(s.description!=null&&!str(s.description,800)))throw Error('Invalid radio station.');
  known.add(s.id);const track_ids=refs(s.track_ids);
  const original_track_ids=s.original_track_ids==null?null:refs(s.original_track_ids);
  stations.push({id:s.id,name:s.name,description:s.description||'',track_ids,original_track_ids});
 }
 return {schema_version:1,stations,tracks}
}
function handleWatch(request,env){
 if(!radioOwnerAllowed(request,env))return failure('Private Watch catalog not authorized.',403);
 if(request.method!=='GET'&&request.method!=='HEAD')return failure('Method not allowed.',405);
 const chunks=[];for(let i=0;i<16;i++){const value=env['MEGADIVE_WATCH_CATALOG_'+i];if(typeof value!=='string'||!value)break;chunks.push(value)}
 if(!chunks.length)return failure('Watch catalog not found.',404);
 try{const catalog=validatedRadio(JSON.parse(chunks.join('')));return new Response(request.method==='HEAD'?null:JSON.stringify(catalog),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}catch{return failure('Watch catalog invalid.',503)}
}
async function handleRadio(request,env,path){
 const service=path==='/api/media/service/radio';
 if(service?!radioServiceAllowed(request,env):!radioOwnerAllowed(request,env))return failure('Private radio catalog not authorized.',403);
 if(!env.BUCKET)return failure('Private radio storage unavailable.',503);
 if(request.method==='GET'||request.method==='HEAD'){
  const item=await env.BUCKET.get(RADIO_KEY);if(!item)return failure('Radio catalog not found.',404);
  return new Response(request.method==='HEAD'?null:item.body,{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 }
 if(service&&request.method==='POST'){
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))return failure('Send a JSON catalog.',415);
  let data;
  try{const bytes=await collect(request,RADIO_LIMIT,'Radio catalog exceeds 8 MiB.');data=validatedRadio(JSON.parse(new TextDecoder().decode(bytes)))}
  catch(e){return failure(String(e.message||'Invalid radio catalog.').slice(0,180),400)}
  const body=JSON.stringify(data);
  await env.BUCKET.put(RADIO_KEY,body,{httpMetadata:{contentType:'application/json'},customMetadata:{schema:'1'}});
  return json({ok:true,stations:data.stations.length,tracks:Object.keys(data.tracks).length,linked:Object.values(data.tracks).filter(t=>t.video_id).length},201)
 }
 return failure('Method not allowed.',405)
}
async function collect(request,limit,label){
 const length=request.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)<1||Number(length)>limit))throw Error(label);
 if(!request.body)throw Error('No file received.');
 const reader=request.body.getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();throw Error(label)}chunks.push(value)}}finally{reader.releaseLock()}
 if(!n)throw Error('Empty file.');
 const bytes=new Uint8Array(n);let i=0;for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.byteLength}return bytes;
}
async function bodyBytes(body){
 if(!body)return new Uint8Array();
 if(body instanceof Uint8Array)return body;
 if(typeof body==='string')return new TextEncoder().encode(body);
 return new Uint8Array(await new Response(body).arrayBuffer());
}
function parseRange(header,size){
 if(!header)return null;
 const match=/^bytes=(\d*)-(\d*)$/.exec(header.trim());
 if(!match)return null;
 let start=match[1]===''?null:Number(match[1]),end=match[2]===''?null:Number(match[2]);
 if(start===null&&end===null)return null;
 if(start===null){start=Math.max(0,size-end);end=size-1}
 else if(end===null||end>=size)end=size-1;
 if(!Number.isInteger(start)||!Number.isInteger(end)||start>end||start>=size)return {unsatisfiable:true};
 return {start,end,length:end-start+1};
}
async function objectResponse(bucket,key,request,size,etag,type='application/octet-stream'){
 const range=parseRange(request.headers.get('Range'),size);
 if(range?.unsatisfiable)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
 const item=range?await bucket.get(key,{range:{offset:range.start,length:range.length}}):await bucket.get(key);
 if(!item)return failure('Item not found.',404);
 let body=item.body;
 if(range&&item.size===size&&body&&typeof body!=='string'&&body.byteLength===size)body=body.subarray?body.subarray(range.start,range.end+1):body.slice(range.start,range.end+1);
 const headers={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','ETag':etag||item.etag||''};
 if(range){headers['Content-Range']='bytes '+range.start+'-'+range.end+'/'+size;headers['Content-Length']=String(range.length);return new Response(request.method==='HEAD'?null:body,{status:206,headers})}
 headers['Content-Length']=String(size);
 return new Response(request.method==='HEAD'?null:body,{headers});
}
async function usedBytes(bucket){
 const games=await listGames(bucket),videos=await listVideos(bucket);
 return games.reduce((n,o)=>n+o.size,0)+videos.reduce((n,o)=>n+videoSize(o),0);
}
async function saveGame(bucket,name,bytes){
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 const objects=await listGames(bucket),occupied=new Set(objects.map(o=>o.key));
 const duplicate=objects.find(o=>o.customMetadata?.sha256===digest&&o.customMetadata?.name===name);
 if(duplicate)return {item:publicGame(duplicate),duplicate:true};
 if(await usedBytes(bucket)+bytes.byteLength>CAPACITY)return {error:'The library has no remaining storage slot for this file.',status:507};
 for(const pool of POOLS){
  if(bytes.byteLength>pool.size)continue;
  for(let i=0;i<pool.count;i++){
   const key=slotKey(pool,i);if(occupied.has(key))continue;
   const put=await bucket.put(key,bytes,{onlyIf:new Headers({'If-None-Match':'*'}),customMetadata:{name,sha256:digest},httpMetadata:{contentType:'application/octet-stream'}});
   if(put)return {item:publicGame({...put,customMetadata:{name}}),duplicate:false};
  }
 }
 return {error:'The library has no remaining storage slot for this file.',status:507};
}
async function commitVideo(bucket,name,uploadId,partCount,size){
 if(await usedBytes(bucket)+size>CAPACITY)return {error:'The library has no remaining storage.',status:507};
 const id=crypto.randomUUID(),key=videoPrefix+id,type=videoType(name);
 if(partCount===1){
  const part=await bucket.get(uploadPrefix+uploadId+'/parts/0000');
  if(!part)return {error:'Upload is incomplete.',status:400};
  const bytes=await bodyBytes(part.body);
  const put=await bucket.put(key,bytes,{customMetadata:{name,parts:'1',size:String(size)},httpMetadata:{contentType:type}});
  return {item:publicVideo({...put,key,size,customMetadata:{name,size:String(size)}}),duplicate:false};
 }
 for(let i=0;i<partCount;i++){
  const part=await bucket.get(uploadPrefix+uploadId+'/parts/'+String(i).padStart(4,'0'));
  if(!part)return {error:'Upload is incomplete.',status:400};
  await bucket.put(key+'/parts/'+String(i).padStart(4,'0'),await bodyBytes(part.body),{customMetadata:{name}});
 }
 const put=await bucket.put(key,new Uint8Array(),{customMetadata:{name,parts:String(partCount),size:String(size)},httpMetadata:{contentType:type}});
 return {item:publicVideo({key,size,etag:put?.etag||id,customMetadata:{name,size:String(size)}}),duplicate:false};
}
async function readVideo(bucket,id,request){
 const key=videoPrefix+id;
 const meta=await bucket.head(key);if(!meta)return failure('Item not found.',404);
 const parts=Number(meta.customMetadata?.parts||1),size=videoSize(meta),type=videoType(meta.customMetadata?.name);
 if(parts<=1)return objectResponse(bucket,key,request,meta.size||size,meta.etag,type);
 const requestedRange=parseRange(request.headers.get('Range'),size);
 if(requestedRange?.unsatisfiable)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
 const range=requestedRange||{start:0,end:size-1,length:size};
 const headers={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','ETag':meta.etag||'','Content-Length':String(range.length)};
 const status=requestedRange?206:200;
 if(requestedRange)headers['Content-Range']='bytes '+range.start+'-'+range.end+'/'+size;
 if(request.method==='HEAD')return new Response(null,{status,headers});
 let offset=0,i=0;
 const stream=new ReadableStream({
  async pull(controller){
   while(i<parts&&offset<=range.end){
    const partKey=key+'/parts/'+String(i++).padStart(4,'0');
    const info=await bucket.head(partKey);
    if(!info){controller.error(Error('Video part missing'));return}
    const partStart=offset,partEnd=offset+info.size-1;
    offset+=info.size;
    if(partEnd>=range.start&&partStart<=range.end){
     const from=Math.max(0,range.start-partStart),to=Math.min(info.size,range.end-partStart+1);
     const part=await bucket.get(partKey,{range:{offset:from,length:to-from}});
     if(!part){controller.error(Error('Video part missing'));return}
     let bytes=await bodyBytes(part.body);
     if(bytes.byteLength===info.size)bytes=bytes.subarray(from,to);
     controller.enqueue(bytes);
     if(offset>range.end||i>=parts)controller.close();
     return;
    }
   }
   controller.close();
  }
 });
 return new Response(stream,{status,headers});
}
export async function readCover(system,name){
 const folders={NES:'Nintendo - Nintendo Entertainment System',SNES:'Nintendo - Super Nintendo Entertainment System','Game Boy':'Nintendo - Game Boy','Game Boy Color':'Nintendo - Game Boy Color','Game Boy Advance':'Nintendo - Game Boy Advance',Genesis:'Sega - Mega Drive - Genesis'};
 const folder=folders[system];if(!folder||!name)return failure('Cover not found.',404);
 const base=String(name).replace(/\.[^.]+$/,'').replace(/[&*/:`<>?\\|]/g,'_');
 const stripped=base.replace(/\s*[\(\[].*$/,'').trim()||base;
 const dotted=stripped.endsWith('.')?stripped:stripped+'.';
 const titles=[...new Set([base,stripped,dotted,stripped+' (World)',dotted+' (World)',stripped+' (USA)',dotted+' (USA)',stripped+' (Europe)',dotted+' (Europe)',stripped+' (Japan)',dotted+' (Japan)',stripped+' (USA, Europe)',dotted+' (USA, Europe)'])];
 for(const kind of ['Named_Boxarts','Named_Titles','Named_Snaps']){
  for(const title of titles){
   const url='https://thumbnails.libretro.com/'+encodeURIComponent(folder)+'/'+kind+'/'+encodeURIComponent(title)+'.png';
   try{
    const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(2500)});
    if(!response.ok)continue;
    const type=response.headers.get('content-type')||'';
    if(!type.startsWith('image/'))continue;
    return new Response(response.body,{headers:{'Content-Type':type.split(';')[0],'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});
   }catch{/* Try the next artwork name or type. */}
  }
 }
 return failure('Cover not found.',404);
}
export async function handleMedia(request,env){
 const url=new URL(request.url),p=url.pathname;
 if(p==='/api/media/watch')return handleWatch(request,env);
 if(p==='/api/media/radio'||p==='/api/media/service/radio')return handleRadio(request,env,p);
 if(request.method==='GET'&&p==='/api/media/cover')return readCover(url.searchParams.get('system')||core(url.searchParams.get('name')||'')||'',url.searchParams.get('name')||'');
 if(!env.BUCKET)return failure('Online library storage is not available.',503);
 const b=env.BUCKET;
 if((request.method==='GET'||request.method==='HEAD')&&p==='/api/media/games'){
  const objects=await listGames(b);
  return json({items:objects.map(publicGame).sort((a,b)=>a.name.localeCompare(b.name)),used:objects.reduce((n,o)=>n+o.size,0),capacity:CAPACITY,maxFileSize:ROM_LIMIT});
 }
 if((request.method==='GET'||request.method==='HEAD')&&(p==='/api/media/items'||p==='/api/media')){
  const games=await listGames(b),videos=await listVideos(b);
  const items=[...games.map(publicGame),...videos.map(publicVideo)].sort((a,b)=>a.name.localeCompare(b.name));
  return json({items,used:await usedBytes(b),capacity:CAPACITY,maxFileSize:ROM_LIMIT,maxVideoSize:VIDEO_LIMIT});
 }
 if(request.method==='POST'&&(p==='/api/media/games'||p==='/api/media/service/games')){
  if(p==='/api/media/service/games'){
   if(!serviceUploadAllowed(request,env))return failure('Service upload not authorized.',403);
  }else if(!safeOrigin(request,url))return failure('Upload from the library page.',403);
  let name=url.searchParams.get('name')||'';
  if(!validGameName(name))return failure('Choose a supported uncompressed ROM file.');
  let bytes;try{bytes=await collect(request,ROM_LIMIT,'ROM exceeds 16 MiB.')}catch(e){return failure(e.message,413)}
  const saved=await saveGame(b,name,bytes);
  if(saved.error)return failure(saved.error,saved.status);
  return json({item:saved.item,duplicate:saved.duplicate},saved.duplicate?200:201);
 }
 if(request.method==='POST'&&p==='/api/media/uploads'){
  if(!safeOrigin(request,url))return failure('Upload from the library page.',403);
  const name=url.searchParams.get('name')||'',kind=kindOf(name);
  if(!kind)return failure('Choose a supported game or video file.');
  let size=0;try{size=Number((await request.json()).size)}catch{return failure('Upload size is required.')}
  const limit=kind==='video'?VIDEO_LIMIT:ROM_LIMIT;
  if(!Number.isSafeInteger(size)||size<1||size>limit)return failure(kind==='video'?'Video exceeds 1 GiB.':'ROM exceeds 16 MiB.',413);
  const id=crypto.randomUUID();
  await b.put(uploadPrefix+id,new TextEncoder().encode(JSON.stringify({name,kind,size,received:0,parts:0})),{customMetadata:{name}});
  return json({uploadId:id,chunkSize:CHUNK},201);
 }
 if(p.startsWith('/api/media/uploads/')){
  if(!safeOrigin(request,url))return failure('Upload from the library page.',403);
  const rest=p.slice('/api/media/uploads/'.length),finish=rest.endsWith('/finish'),id=decodeURIComponent(finish?rest.slice(0,-7):rest);
  if(!/^[a-zA-Z0-9-]{8,80}$/.test(id))return failure('Upload not found.',404);
  const metaObj=await b.get(uploadPrefix+id);if(!metaObj)return failure('Upload not found.',404);
  const meta=JSON.parse(new TextDecoder().decode(await bodyBytes(metaObj.body)));
  if(request.method==='PUT'&&!finish){
   const offset=Number(url.searchParams.get('offset'));
   if(offset!==meta.received)return failure('Upload offset mismatch.',409);
   const remaining=meta.size-meta.received;
   if(remaining<=0)return failure('Upload is already complete.',409);
   let bytes;try{bytes=await collect(request,Math.min(CHUNK,remaining),'Chunk exceeds the remaining upload size or 8 MiB.')}catch(e){return failure(e.message,413)}
   await b.put(uploadPrefix+id+'/parts/'+String(meta.parts).padStart(4,'0'),bytes,{customMetadata:{name:meta.name}});
   meta.received+=bytes.byteLength;meta.parts++;
   await b.put(uploadPrefix+id,new TextEncoder().encode(JSON.stringify(meta)),{customMetadata:{name:meta.name}});
   return json({received:meta.received});
  }
  if(request.method==='POST'&&finish){
   if(meta.received!==meta.size)return failure('Upload is incomplete.',400);
   let saved;
   if(meta.kind==='game'){
    const bytes=new Uint8Array(meta.size);let offset=0;
    for(let i=0;i<meta.parts;i++){
     const part=await b.get(uploadPrefix+id+'/parts/'+String(i).padStart(4,'0'));
     if(!part)return failure('Upload is incomplete.',400);
     const chunk=await bodyBytes(part.body);bytes.set(chunk,offset);offset+=chunk.byteLength;
    }
    saved=await saveGame(b,meta.name,bytes);
   }else saved=await commitVideo(b,meta.name,id,meta.parts,meta.size);
   for(let i=0;i<meta.parts;i++)await b.delete(uploadPrefix+id+'/parts/'+String(i).padStart(4,'0'));
   await b.delete(uploadPrefix+id);
   if(saved.error)return failure(saved.error,saved.status);
   return json({item:saved.item,duplicate:saved.duplicate},saved.duplicate?200:201);
  }
 }
 if(p.startsWith('/api/media/games/')){
  const key=prefix+p.slice('/api/media/games/'.length);
  if(!validSlot(key))return failure('Game not found.',404);
  if(request.method==='GET'||request.method==='HEAD'){
   const item=await b.head(key);if(!item)return failure('Game not found.',404);
   const tag=url.searchParams.get('etag');if(tag&&tag!==item.etag)return failure('Library changed; refresh and try again.',409);
   return objectResponse(b,key,request,item.size,item.etag);
  }
  if(request.method==='DELETE'){
   if(!safeOrigin(request,url))return failure('Delete from the library page.',403);
   const item=await b.head(key);if(!item)return failure('Game not found.',404);
   if(url.searchParams.get('etag')!==item.etag)return failure('Library changed; refresh and try again.',409);
   await b.delete(key);return json({ok:true});
  }
 }
 if(p.startsWith('/api/media/items/')){
  const id=decodeURIComponent(p.slice('/api/media/items/'.length));
  if(id.startsWith('v/')){
   const vid=id.slice(2);if(!/^[a-zA-Z0-9-]{8,80}$/.test(vid))return failure('Item not found.',404);
   if(request.method==='GET'||request.method==='HEAD')return readVideo(b,vid,request);
   if(request.method==='DELETE'){
    if(!safeOrigin(request,url))return failure('Delete from the library page.',403);
    const key=videoPrefix+vid,item=await b.head(key);if(!item)return failure('Item not found.',404);
    const parts=Number(item.customMetadata?.parts||1);
    for(let i=1;i<parts;i++)await b.delete(key+'/parts/'+String(i).padStart(4,'0'));
    if(parts>1)await b.delete(key+'/parts/0000');
    await b.delete(key);return json({ok:true});
   }
  }
  const key=prefix+id;
  if(!validSlot(key))return failure('Item not found.',404);
  if(request.method==='GET'||request.method==='HEAD'){
   const item=await b.head(key);if(!item)return failure('Item not found.',404);
   return objectResponse(b,key,request,item.size,item.etag);
  }
  if(request.method==='DELETE'){
   if(!safeOrigin(request,url))return failure('Delete from the library page.',403);
   const item=await b.head(key);if(!item)return failure('Item not found.',404);
   await b.delete(key);return json({ok:true});
  }
 }
 return failure('Not found.',404);
}
