import * as THREE from './three.module.min.js';
import {GLTFLoader} from './GLTFLoader.js';
export const MAX_MODEL=16*1024*1024;
export function validateGLB(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<20||buffer.byteLength>MAX_MODEL)throw Error('GLB must be 20 bytes–16 MB');
 const view=new DataView(buffer);
 if(view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buffer.byteLength)throw Error('Invalid GLB 2.0');
 const n=view.getUint32(12,true);if(view.getUint32(16,true)!==0x4e4f534a||n>buffer.byteLength-20||n>2*1024*1024)throw Error('Invalid GLB JSON');
 const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)).trim());
 if(doc.asset?.version!=='2.0')throw Error('Invalid glTF asset');
 for(const list of ['buffers','images'])for(const v of doc[list]||[])if(v.uri!==undefined)throw Error('Use a self-contained GLB; external resources are blocked');
 if((doc.nodes||[]).length>2500||(doc.meshes||[]).length>700||(doc.materials||[]).length>400||(doc.images||[]).length>64)throw Error('GLB exceeds scene limits');
 let total=0;for(const a of doc.accessors||[]){if(!Number.isInteger(a.count)||a.count<0||a.count>1_000_000)throw Error('GLB accessor limit');total+=a.count}
 if(total>4_000_000)throw Error('GLB vertex budget exceeded');
 if((doc.extensionsRequired||[]).some(x=>/draco|meshopt|basisu/i.test(x)))throw Error('Compressed extension not available; export uncompressed GLB');
 return doc;
}
function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open('megadive-assets-v1',1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains('models'))r.result.createObjectStore('models')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function txn(mode,fn){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('models',mode),store=tx.objectStore('models');let req;try{req=fn(store)}catch(e){db.close();reject(e);return}tx.oncomplete=()=>{db.close();resolve(req.result)};tx.onerror=()=>{db.close();reject(tx.error)};tx.onabort=()=>{db.close();reject(tx.error||Error('Asset storage failed'))}})}
export class AssetLibrary{
 constructor({native=false,headers=()=>({})}={}){this.native=native;this.headers=headers}
 async put(buffer,name){
  validateGLB(buffer);const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('');
  // Parse before storing: malformed imports cannot replace the world.
  const candidate=await this.decode(buffer);disposeModel(candidate);
  if(this.native){const r=await fetch('/api/asset',{method:'POST',headers:{...this.headers(),'Content-Type':'application/octet-stream'},body:buffer,signal:AbortSignal.timeout(25000)});const d=await r.json();if(!r.ok||d.id!==id)throw Error(d.error||'Asset save failed')}
  else await txn('readwrite',s=>s.put(buffer,id));
  return {id,name:String(name).replace(/[\x00-\x1f]/g,'').slice(0,100)||'Local model',size:buffer.byteLength,tags:''};
 }
 async get(id){
  if(!/^[a-f0-9]{64}$/.test(id))throw Error('Invalid model ID');
  if(this.native){const r=await fetch('/api/asset?id='+id,{headers:this.headers(),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Model unavailable');return r.arrayBuffer()}
  const data=await txn('readonly',s=>s.get(id));if(!data)throw Error('Model not in local cache');return data;
 }
 async decode(bytes){validateGLB(bytes);const loader=new GLTFLoader();const g=await loader.parseAsync(bytes,'');const root=g.scene;
  // Normalize imported geometry about its bounding box, preserving aspect ratio.
  const bounds=new THREE.Box3().setFromObject(root),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3()),extent=Math.max(size.x,size.y,size.z);
  if(!Number.isFinite(extent)||extent<=0){disposeModel(root);throw Error('Model has no finite visible extent')}
  const group=new THREE.Group();root.position.sub(center);group.add(root);group.scale.setScalar(1/extent);return group;
 }
 async load(id){return this.decode(await this.get(id))}
}
export function disposeModel(root){const g=new Set(),m=new Set(),t=new Set();root.traverse(o=>{if(o.geometry)g.add(o.geometry);for(const a of Array.isArray(o.material)?o.material:o.material?[o.material]:[]){m.add(a);for(const v of Object.values(a))if(v?.isTexture)t.add(v)}});for(const x of t){x.image?.close?.();x.dispose()}for(const x of m)x.dispose();for(const x of g)x.dispose()}
