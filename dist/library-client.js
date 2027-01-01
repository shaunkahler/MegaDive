// Same-origin online library client. ChatGPT Sites still serves the original
// /api/media/games R2 routes; newer /items, chunked uploads and covers are used
// when the Worker provides them. Missing storage is a soft failure.
const head={'X-MegaDive-Library':'1'};
async function readJSON(response){
 let data;try{data=await response.json()}catch{throw Error('The online library is unavailable.')}
 if(!response.ok)throw Error(data.error||'Request failed.');
 return data;
}
async function getJSON(path,fetcher){
 const response=await fetcher(path,{cache:'no-store',credentials:'same-origin'});
 if(response.status===404||response.status===405)return null;
 return readJSON(response);
}
export async function probeOnline(fetcher=fetch){
 try{
  const items=await fetcher('/api/media/items',{cache:'no-store',credentials:'same-origin'});
  if(items.ok)return true;
  const games=await fetcher('/api/media/games',{cache:'no-store',credentials:'same-origin'});
  return games.ok;
 }catch{return false}
}
export async function listOnline(fetcher=fetch){
 const items=await getJSON('/api/media/items',fetcher);
 if(items)return Array.isArray(items.items)?items.items.map(normalizeOnline):[];
 const games=await readJSON(await fetcher('/api/media/games',{cache:'no-store',credentials:'same-origin'}));
 return Array.isArray(games.items)?games.items.map(item=>normalizeOnline({...item,kind:'game'})):[];
}
function normalizeOnline(item){
 return {...item,kind:item.kind||(/\.(mp4|webm|mkv|mov|m4v|ogv)$/i.test(item.name)?'video':'game'),onlineId:item.onlineId||item.id};
}
export function onlineItemURL(entry){
 const id=encodeURIComponent(entry.onlineId||entry.id);
 const etag=entry.etag?'?etag='+encodeURIComponent(entry.etag):'';
 if(entry.kind==='video'||String(entry.onlineId||entry.id).startsWith('v/'))return '/api/media/items/'+id+etag;
 return '/api/media/games/'+id+etag;
}
export async function readOnline(entry,{fetcher=fetch,onProgress}={}){
 const id=entry.onlineId||entry.id;
 if(entry.kind==='video'||String(id).startsWith('v/'))throw Error('Play online videos from the stream URL.');
 const paths=['/api/media/items/'+encodeURIComponent(id),'/api/media/games/'+encodeURIComponent(id)+(entry.etag?'?etag='+encodeURIComponent(entry.etag):'')];
 let response=null;
 for(const path of paths){
  response=await fetcher(path,{cache:'no-store',credentials:'same-origin'});
  if(response.ok||response.status!==404)break;
 }
 if(!response?.ok){
  let message='Could not fetch this item.';
  try{message=(await response.json()).error||message}catch{}
  throw Error(message);
 }
 const total=Number(response.headers.get('Content-Length'))||entry.size||0;
 if(!response.body||!total){
  const bytes=await response.arrayBuffer();
  onProgress?.(1);
  return new File([bytes],entry.name);
 }
 const reader=response.body.getReader(),chunks=[];let received=0;
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  chunks.push(value);received+=value.byteLength;
  if(total)onProgress?.(Math.min(1,received/total));
 }
 onProgress?.(1);
 return new File(chunks,entry.name);
}
export async function uploadOnline(file,{fetcher=fetch,onProgress}={}){
 const startResponse=await fetcher('/api/media/uploads?name='+encodeURIComponent(file.name),{method:'POST',headers:{...head,'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({size:file.size})});
 if(startResponse.status===404||startResponse.status===405){
  if(!/\.(nes|sfc|smc|gb|gbc|gba|md|gen|smd)$/i.test(file.name))throw Error('This host cannot store videos online yet.');
  const data=await readJSON(await fetcher('/api/media/games?name='+encodeURIComponent(file.name),{method:'POST',body:file,headers:head,credentials:'same-origin'}));
  onProgress?.(1);return data;
 }
 const start=await readJSON(startResponse);
 if(start.duplicate)return start;
 const id=start.uploadId,chunk=start.chunkSize||1024*1024;
 let offset=0;
 while(offset<file.size){
  const slice=file.slice(offset,Math.min(file.size,offset+chunk));
  await readJSON(await fetcher('/api/media/uploads/'+encodeURIComponent(id)+'?offset='+offset,{method:'PUT',headers:head,credentials:'same-origin',body:slice}));
  offset+=slice.size;onProgress?.(Math.min(1,offset/file.size));
 }
 return readJSON(await fetcher('/api/media/uploads/'+encodeURIComponent(id)+'/finish',{method:'POST',headers:head,credentials:'same-origin'}));
}
export async function removeOnline(entry,fetcher=fetch){
 const raw=String(entry.onlineId||entry.id),id=encodeURIComponent(raw);
 const path=raw.startsWith('v/')||entry.kind==='video'?'/api/media/items/'+id:'/api/media/games/'+id+'?etag='+encodeURIComponent(entry.etag||'');
 const response=await fetcher(path,{method:'DELETE',headers:head,credentials:'same-origin'});
 if(response.status===404&&!raw.startsWith('v/')){
  await readJSON(await fetcher('/api/media/items/'+id,{method:'DELETE',headers:head,credentials:'same-origin'}));
  return;
 }
 await readJSON(response);
}
