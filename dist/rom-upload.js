import {zipEntries,unpack} from './zip-roms.js';
const limit=16*1024*1024;
const supported=name=>/\.(nes|sfc|smc|gb|gbc|gba|md|gen|smd)$/i.test(name);
export async function uploadGameFiles(files,{progress=()=>{},signal,fetcher=fetch}={}){
 let ok=0,skipped=0,failed=0,errors=[];
 function record(name,e){failed++;if(errors.length<8)errors.push(name+': '+(e?.message||e))}
 async function send(file){
  if(!supported(file.name)||file.size<1||file.size>limit)throw Error('Unsupported filename or size.');
  const r=await fetcher('/api/media/games?name='+encodeURIComponent(file.name),{method:'POST',body:file,headers:{'X-MegaDive-Library':'1'},credentials:'same-origin',signal});
  let data;try{data=await r.json()}catch{throw Error('The online library is unavailable.')}
  if(!r.ok)throw Error(data.error||'Request failed.');return data;
 }
 const one=async(name,get)=>{
  signal?.throwIfAborted();progress('Uploading '+name+'… ('+ok+' added, '+skipped+' already present)');
  try{const file=await get();signal?.throwIfAborted();const data=await send(file);if(data.duplicate)skipped++;else ok++}
  catch(e){signal?.throwIfAborted();record(name,e)}
 };
 for(const file of files){
  signal?.throwIfAborted();
  if(/\.zip$/i.test(file.name)){
   try{const entries=await zipEntries(file);if(!entries.length)throw Error('No supported ROMs found.');for(const entry of entries)await one(entry.name,()=>unpack(file,entry))}catch(e){signal?.throwIfAborted();record(file.name,e)}
  }else await one(file.name,async()=>file)
 }
 return {ok,skipped,failed,errors,summary:ok+' added · '+skipped+' already present · '+failed+' failed'};
}
