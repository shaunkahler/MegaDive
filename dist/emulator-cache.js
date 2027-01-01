// Host-managed EmulatorJS cache. The opaque game frame never receives Cache
// Storage or IndexedDB; the parent fetches pinned CDN assets and reuses them.
export const EMULATOR_CACHE='megadive-emulator-4.2.3';
export const EMULATOR_CDN='https://cdn.emulatorjs.org/4.2.3/';
const MAX_ASSET=32*1024*1024;

export function allowedEmulatorAsset(url){
 try{
  const parsed=new URL(url);
  return parsed.origin==='https://cdn.emulatorjs.org'&&parsed.pathname.startsWith('/4.2.3/')&&!parsed.username&&!parsed.password;
 }catch{return false}
}

export async function loadEmulatorAsset(url,{fetcher=fetch,cacheStore=globalThis.caches}={}){
 if(!allowedEmulatorAsset(url))throw Error('Blocked emulator asset.');
 let cache=null;
 try{cache=cacheStore?await cacheStore.open(EMULATOR_CACHE):null}catch{cache=null}
 if(cache){
  try{
   const hit=await cache.match(url);
   if(hit)return hit.arrayBuffer();
  }catch{/* A broken cache entry falls through to the network. */}
 }
 const response=await fetcher(url,{credentials:'omit',redirect:'error',cache:'no-store'});
 if(!response.ok)throw Error('Emulator asset unavailable.');
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength<1||bytes.byteLength>MAX_ASSET)throw Error('Emulator asset unavailable.');
 if(cache){
  try{await cache.put(url,new Response(bytes.slice(0),{headers:{'Content-Type':response.headers.get('content-type')||'application/octet-stream','Cache-Control':'public, max-age=31536000'}}))}catch{/* Playback still works if the cache is full. */}
 }
 return bytes;
}
