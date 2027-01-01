// Local media library. Catalog rows stay even when a fetch fails; bytes are
// cached on add or first play so cloud items do not vanish after launch.
import {itemKey,mediaKind,normalizeItem,titleFromName,gameSystem} from './media-catalog.js';

const DB='megadive-media-library',VERSION=2;
function openDb(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,VERSION);
  req.onupgradeneeded=()=>{
   const db=req.result;
   if(!db.objectStoreNames.contains('items'))db.createObjectStore('items',{keyPath:'id'});
   if(!db.objectStoreNames.contains('blobs'))db.createObjectStore('blobs');
   if(!db.objectStoreNames.contains('covers'))db.createObjectStore('covers');
   if(!db.objectStoreNames.contains('sources'))db.createObjectStore('sources');
  };
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
}
function txDone(tx){return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error||Error('Storage unavailable'))})}

export function createMemoryStore(seed=[]){
 const items=new Map(),blobs=new Map(),covers=new Map();let folder=null;
 for(const row of seed){const item=normalizeItem(row);if(item)items.set(item.id,item)}
 return {
  async getFolder(){return folder},
  async setFolder(value){folder=value},
  async list(){return [...items.values()]},
  async get(id){return items.get(id)||null},
  async put(item,blob){
   const row=normalizeItem({...item,cached:blob?true:item.cached});
   if(!row)throw Error('Unsupported media file.');
   items.set(row.id,row);
   if(blob)blobs.set(row.id,blob);
   return row;
  },
  async blob(id){return blobs.get(id)||null},
  async remove(id){items.delete(id);blobs.delete(id);covers.delete(id)},
  async setCover(id,blob){if(blob)covers.set(id,blob);else covers.delete(id);const row=items.get(id);if(row){row.customCover=!!blob;items.set(id,row)}},
  async cover(id){return covers.get(id)||null},
  async setArtwork(id,blob){if(blob)covers.set(id,blob)}
 };
}

export function createIndexedStore(){
 async function withStore(name,mode,fn){
  const db=await openDb();
  try{
   const tx=db.transaction(name,mode),store=tx.objectStore(name);
   const result=await fn(store);
   await txDone(tx);
   return result;
  }finally{db.close()}
 }
 return {
  async getFolder(){return withStore('sources','readonly',store=>new Promise((resolve,reject)=>{const req=store.get('games');req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)}))},
  async setFolder(value){return withStore('sources','readwrite',store=>new Promise((resolve,reject)=>{const req=value?store.put(value,'games'):store.delete('games');req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error)}))},
  async list(){return withStore('items','readonly',store=>new Promise((resolve,reject)=>{const req=store.getAll();req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error)}))},
  async get(id){return withStore('items','readonly',store=>new Promise((resolve,reject)=>{const req=store.get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)}))},
  async put(item,blob){
   const row=normalizeItem({...item,cached:blob?true:!!item.cached});
   if(!row)throw Error('Unsupported media file.');
   const db=await openDb();
   try{
    const tx=db.transaction(['items','blobs'],'readwrite');
    tx.objectStore('items').put(row);
    if(blob)tx.objectStore('blobs').put(blob,row.id);
    await txDone(tx);
    return row;
   }finally{db.close()}
  },
  async blob(id){return withStore('blobs','readonly',store=>new Promise((resolve,reject)=>{const req=store.get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)}))},
  async remove(id){
   const db=await openDb();
   try{const tx=db.transaction(['items','blobs','covers'],'readwrite');tx.objectStore('items').delete(id);tx.objectStore('blobs').delete(id);tx.objectStore('covers').delete(id);await txDone(tx)}
   finally{db.close()}
  },
  async setCover(id,blob){
   const db=await openDb();
   try{
    const tx=db.transaction(['items','covers'],'readwrite');
    if(blob)tx.objectStore('covers').put(blob,id);else tx.objectStore('covers').delete(id);
    const store=tx.objectStore('items');
    const row=await new Promise((resolve,reject)=>{const req=store.get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)});
    if(row){row.customCover=!!blob;store.put(row)}
    await txDone(tx);
   }finally{db.close()}
  },
  async cover(id){return withStore('covers','readonly',store=>new Promise((resolve,reject)=>{const req=store.get(id);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)}))},
  async setArtwork(id,blob){if(!blob)return;return withStore('covers','readwrite',store=>new Promise((resolve,reject)=>{const req=store.put(blob,id);req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error)}))}
 };
}

export async function migrateLegacyGames(store,legacy){
 if(!legacy)return;
 let names=[];
 try{names=await legacy('list')}catch{return}
 for(const name of names||[]){
  const kind=mediaKind(name);if(kind!=='game')continue;
  const id=itemKey(kind,name);
  if(await store.get(id))continue;
  try{
   const file=await legacy('get',name);if(!file)continue;
   await store.put({id,name,kind,system:gameSystem(name),size:file.size,title:titleFromName(name),source:'local',cached:true},file);
  }catch{/* Keep browsing even if one legacy copy is unreadable. */}
 }
}

export function browserStore(){
 if(typeof indexedDB==='undefined')return createMemoryStore();
 return createIndexedStore();
}
