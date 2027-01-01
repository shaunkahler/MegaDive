// MegaDive Activities v1. Manifests are data, not executable plug-ins.
export const ACTIVITY_FORMAT='megadive-activity-v1';
export const MAX_ACTIVITIES=20,MAX_MANIFEST_BYTES=16384,MAX_REPLY_BYTES=65536;
export const DEFAULT_PINS=['md.timer','md.prompt','md.notes','md.browser','md.worlds','md.create'];
const ID=/^[a-z][a-z0-9_-]{0,31}$/;
const APP=/^[a-z][a-z0-9_-]{0,25}(?:\.[a-z][a-z0-9_-]{0,25}){1,3}$/;
const forbidden=new Set(['__proto__','constructor','prototype']);
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const validID=v=>typeof v==='string'&&ID.test(v)&&!forbidden.has(v);
const string=(v,max,name,blank=false)=>{if(typeof v!=='string'||v.length>max||(!blank&&!v.trim())||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v))throw Error('Invalid '+name);return v};
const list=(v,max,name)=>{if(!Array.isArray(v)||v.length>max)throw Error('Invalid '+name);return v};
const unique=(v,name)=>{if(new Set(v).size!==v.length)throw Error('Duplicate '+name)};
const path=v=>{if(typeof v!=='string'||v.length>100||!v.split('.').every(k=>!forbidden.has(k)&&(/^[a-zA-Z_$][a-zA-Z0-9_$-]{0,31}$/.test(k)||/^(0|[1-9][0-9]{0,2})$/.test(k))))throw Error('Invalid response path');return v};
const clean=(v,max=1800)=>String(v??'').replace(/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,max);
export const BUILTIN_ACTIVITIES=Object.freeze([
 {id:'md.retro',name:'Games',icon:'play',description:'Select a ROM to play or resume a game.'},
 {id:'md.watch',name:'Watch',icon:'play',description:'Independent curated video channels.'},
 {id:'md.video',name:'Local videos',icon:'play',description:'Your saved or uploaded video files.'},
 {id:'md.radio',name:'Radio',icon:'music',description:'Your mood-based stations and a balanced shuffle across them.'},
 {id:'md.soundcloud',name:'SoundCloud',icon:'music',description:'Independent background music player.'},
 {id:'md.tv',name:'TV',icon:'play',description:'Place a video screen in your world.'},
 {id:'md.arcade',name:'Circuit Run',icon:'play',description:'Tiny offline arcade puzzle, loaded on demand.'},
 {id:'md.timer',name:'Timer',icon:'timer',description:'A countdown, then back to your world.'},
 {id:'md.prompt',name:'Ask AI',icon:'ai',description:'A quick prompt to your local model.'},
 {id:'md.notes',name:'Notes',icon:'note',description:'One private scratchpad.'},
 {id:'md.browser',name:'Browser',icon:'web',description:'Open the web when you need it.'},
 {id:'md.worlds',name:'Worlds',icon:'world',description:'Travel between your spaces.'},
 {id:'md.create',name:'Create',icon:'create',description:'Build and edit your world.'},
 {id:'md.grid',name:'Three in a row',icon:'board',description:'A two-player local board game.'},
 {id:'md.files',name:'Files',icon:'files',description:'Manage authorized files.'},
 {id:'md.settings',name:'Settings',icon:'settings',description:'Device and movement settings.'},
 {id:'md.explore',name:'Explore',icon:'play',description:'Games and saved experiences.'},
 {id:'md.map',name:'Map',icon:'map',description:'See your current world.'}
].map(Object.freeze));
const icons=new Set([...BUILTIN_ACTIVITIES.map(a=>a.icon),'app','music','chat','chart']);
export function endpointURL(raw){
 string(raw,240,'endpoint URL');let u;try{u=new URL(raw)}catch{throw Error('Invalid endpoint URL')}
 const h=u.hostname.toLowerCase();
 // Exact HTTPS endpoint. No raw IPs, local hostnames, ports, credentials, fragments, or pre-baked query secrets.
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search||!h.includes('.')||!/[a-z]/.test(h.split('.').at(-1))||!/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(h)||/\.(?:localhost|local|internal|lan|home|test|invalid)$/.test(h)||h==='localhost')throw Error('Use a public HTTPS hostname and exact path (no credentials, query, or custom port)');
 return u.href;
}
export function manifestSpec(raw){
 if(!obj(raw)||raw.format!==ACTIVITY_FORMAT||typeof raw.id!=='string'||!APP.test(raw.id)||raw.id.startsWith('md.')||raw.id.split('.').some(k=>forbidden.has(k)))throw Error('Invalid activity ID or format');
 if(new TextEncoder().encode(JSON.stringify(raw)).length>MAX_MANIFEST_BYTES)throw Error('Activity manifest is too large');
 const s=raw.surface;if(!obj(s)||!['card','board'].includes(s.layout))throw Error('Choose a card or board surface');
 const fields=list(s.fields??[],s.layout==='board'?1:3,'fields').map(f=>{
  if(!obj(f)||!validID(f.id)||['from','to'].includes(f.id))throw Error('Invalid field ID');
  const label=string(f.label,28,'field label');
  if(f.type==='choice'){
   const options=list(f.options,6,'choices').map(o=>{if(!obj(o))throw Error('Invalid choice');return {label:string(o.label,24,'choice label'),value:string(o.value,64,'choice value')}});
   if(!options.length)throw Error('Choice requires options');unique(options.map(o=>o.value),'choice values');
   const value=f.default??options[0].value;if(!options.some(o=>o.value===value))throw Error('Invalid default choice');
   return {id:f.id,label,type:'choice',options,default:value};
  }
  if(f.type!=='text')throw Error('Unsupported field type');
  const maxLength=Number.isInteger(f.maxLength)&&f.maxLength>=1&&f.maxLength<=1000?f.maxLength:240;return {id:f.id,label,type:'text',default:string(f.default??'',Math.min(240,maxLength),'default text',true),maxLength};
 });
 unique(fields.map(f=>f.id),'fields');
 const allowed=new Set(fields.map(f=>f.id));
 let board=null;
 if(s.layout==='board'){
  const b=s.board;if(!obj(b)||!Number.isInteger(b.rows)||!Number.isInteger(b.cols)||b.rows<2||b.rows>8||b.cols<2||b.cols>8)throw Error('Board must be 2–8 rows and columns');
  const cells=b.initial??Array(b.rows*b.cols).fill('');if(!Array.isArray(cells)||cells.length!==b.rows*b.cols)throw Error('Board cell count does not match');
  board={rows:b.rows,cols:b.cols,initial:cells.map(x=>string(x,6,'cell',true)),select:b.select==='move'?'move':'cell',response:b.response?path(b.response):null};
  allowed.add('from');if(board.select==='move')allowed.add('to');
 }
 const endpoints=list(raw.endpoints??[],4,'endpoints').map(e=>{
  if(!obj(e)||!validID(e.id)||!['GET','POST'].includes(e.method))throw Error('Invalid endpoint');
  return {id:e.id,url:endpointURL(e.url),method:e.method};
 });unique(endpoints.map(e=>e.id),'endpoints');
 const actions=list(s.actions??[],s.layout==='board'?3:4,'actions').map(a=>{
  if(!obj(a)||!validID(a.id)||!endpoints.some(e=>e.id===a.endpoint))throw Error('Invalid endpoint action');
  const input=list(a.input??[],5,'action inputs').map(k=>{if(!allowed.has(k))throw Error('Action references unknown input');return k});unique(input,'action inputs');
  return {id:a.id,label:string(a.label,24,'action label'),endpoint:a.endpoint,input,required:list(a.required??[],5,'required inputs').map(k=>{if(!input.includes(k))throw Error('Required field is not sent');return k}),response:a.response?path(a.response):null};
 });
 unique(actions.map(a=>a.id),'actions');if(!actions.length)throw Error('Add at least one action');
 return {format:ACTIVITY_FORMAT,id:raw.id,name:string(raw.name,30,'activity name'),version:string(raw.version??'1.0.0',24,'version'),description:string(raw.description??'',160,'description',true),icon:icons.has(raw.icon)?raw.icon:'app',endpoints,surface:{layout:s.layout,display:s.layout==='card'&&s.display==='metric'?'metric':'text',title:string(s.title??raw.name,40,'surface title'),description:string(s.description??'',160,'surface description',true),fields,actions,board}};
}
export function registrySpec(raw){
 const installed=[],seen=new Set();
 for(const candidate of Array.isArray(raw?.installed)?raw.installed.slice(0,MAX_ACTIVITIES):[]){try{const a=manifestSpec(candidate);if(!seen.has(a.id)){installed.push(a);seen.add(a.id)}}catch{}}
 const known=new Set([...BUILTIN_ACTIVITIES.map(a=>a.id),...installed.map(a=>a.id)]);
 const pinned=Array.isArray(raw?.pinned)?[...new Set(raw.pinned.filter(id=>known.has(id)))].slice(0,6):[...DEFAULT_PINS];
 return {installed,pinned,note:typeof raw?.note==='string'?clean(raw.note,2000):''};
}
export function readPath(data,p){if(!p)return null;let value=data;for(const k of path(p).split('.')){if(value===null||typeof value!=='object'||!Object.hasOwn(value,k))return null;value=value[k]}return value}
export function initialInputs(manifest){return Object.fromEntries(manifest.surface.fields.map(f=>[f.id,f.default]))}
export function selectionValue(board,index){return String.fromCharCode(97+index%board.cols)+(board.rows-Math.floor(index/board.cols))}
export function requestSpec(manifest,actionId,values,selection=[]){
 const a=manifest.surface.actions.find(a=>a.id===actionId);if(!a)throw Error('Unknown activity action');
 const e=manifest.endpoints.find(e=>e.id===a.endpoint);if(!e)throw Error('Endpoint unavailable');
 const payload=Object.create(null);
 for(const k of a.input){
  let v;if(k==='from'||k==='to'){const i=selection[k==='from'?0:1];v=Number.isInteger(i)&&i>=0&&i<manifest.surface.board.rows*manifest.surface.board.cols?selectionValue(manifest.surface.board,i):''}
  else{const f=manifest.surface.fields.find(f=>f.id===k);v=String(values[k]??'');if(f.type==='choice'){if(!f.options.some(o=>o.value===v))throw Error('Invalid choice')}else if(v.length>f.maxLength)throw Error('Field too long')}
  if(a.required.includes(k)&&!v.trim())throw Error('Complete '+(manifest.surface.fields.find(f=>f.id===k)?.label||k));payload[k]=v;
 }
 const url=new URL(endpointURL(e.url));const opts={method:e.method,mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',headers:{Accept:'application/json'}};
 if(e.method==='GET'){for(const k of Object.keys(payload))url.searchParams.set(k,payload[k])}
 else{opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(payload)}
 return {endpoint:e,action:a,url:url.href,opts,payload};
}
async function jsonReply(response){
 if(!response.ok)throw Error('Service returned HTTP '+response.status);
 if(!/^(?:application\/(?:[\w.+-]+\+)?json)(?:;|$)/i.test(response.headers.get('Content-Type')||''))throw Error('Service must return JSON');
 const length=Number(response.headers.get('Content-Length')||0);if(length>MAX_REPLY_BYTES)throw Error('Response too large');
 if(!response.body?.getReader)throw Error('Streaming response unavailable');
 const reader=response.body.getReader();let size=0;const chunks=[];
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_REPLY_BYTES)throw Error('Response too large');chunks.push(value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 const raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length}
 try{return JSON.parse(new TextDecoder().decode(raw))}catch{throw Error('Invalid JSON response')}
}
export async function fetchManifest(raw,fetcher=fetch,signal){return manifestSpec(await jsonReply(await fetcher(endpointURL(raw),{method:'GET',mode:'cors',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',headers:{Accept:'application/json'},signal})))}
export async function executeRequest(manifest,request,fetcher=fetch,signal){
 const r=await fetcher(request.url,{...request.opts,signal});
 const body=await jsonReply(r);const val=readPath(body,request.action.response);
 const output=typeof val==='string'||typeof val==='number'||typeof val==='boolean'?clean(val):request.action.response?'No display value returned.':'Request completed.';
 let cells=null;const b=manifest.surface.board;
 if(b?.response){const c=readPath(body,b.response);if(Array.isArray(c)&&c.length===b.rows*b.cols&&c.every(v=>typeof v==='string'&&v.length<=6))cells=c.map(v=>clean(v,6));else throw Error('Service returned an invalid board')}
 return {output,cells};
}
export class ActivityRegistry{
 constructor(read,write){this.read=read;this.write=write}
 get state(){return registrySpec(this.read())}
 list(){return [...BUILTIN_ACTIVITIES,...this.state.installed]}
 get(id){return this.list().find(a=>a.id===id)}
 commit(s){this.write(registrySpec(s))}
 install(raw){const a=manifestSpec(raw),s=this.state,i=s.installed.findIndex(p=>p.id===a.id);if(i<0){if(s.installed.length>=MAX_ACTIVITIES)throw Error('Activity limit reached');s.installed.push(a)}else s.installed[i]=a;this.commit(s);return a}
 remove(id){const s=this.state;if(!s.installed.some(a=>a.id===id))return false;s.installed=s.installed.filter(a=>a.id!==id);s.pinned=s.pinned.filter(p=>p!==id);this.commit(s);return true}
 pin(id){if(!this.get(id))throw Error('Activity unavailable');const s=this.state;if(s.pinned.includes(id))s.pinned=s.pinned.filter(p=>p!==id);else{if(s.pinned.length>=6)throw Error('Unpin a shortcut first');s.pinned.push(id)}this.commit(s)}
 saveNote(value){const s=this.state;s.note=clean(value,2000);this.commit(s)}
}
