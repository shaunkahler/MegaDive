import {registrySpec} from './activity-core.js';
// MegaDive world format v1: data, never executable code. Shared by the editor, runtime and local AI.
export const FORMAT='megadive-world-v1',MAX_OBJECTS=96,MAX_WORLDS=18,MAX_CATALOG=1_200_000;
export const BASES=['coast','studio','blank','relay'];
export const SHAPES=['box','sphere','cylinder','cone','torus','platform','portal','vehicle','jetpack','model','light'];
export const COLORS=['#70d7c2','#e6bc79','#d18a91','#6c91d7','#f0ece2','#526973','#804bba'];
const clone=x=>JSON.parse(JSON.stringify(x));
const bounded=(n,min,max)=>Math.max(min,Math.min(max,n));
const number=(v,min,max,name)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid '+name);return v};
const triple=(v,min,max,name)=>{if(!Array.isArray(v)||v.length!==3)throw Error('Invalid '+name);return v.map(n=>number(n,min,max,name))};
const name=(v,max=64)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x1f]/.test(v))throw Error('Invalid name');return v.trim()};
export const uid=()=>globalThis.crypto?.randomUUID?.().replaceAll('-','')||Date.now().toString(36)+Math.random().toString(36).slice(2);
const idOK=v=>typeof v==='string'&&/^[a-z0-9_-]{1,64}$/i.test(v);
const color=v=>{if(typeof v!=='string'||!/^#[a-f0-9]{6}$/i.test(v))throw Error('Invalid color');return v.toLowerCase()};
export function httpsURL(v){const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password||v.length>2048)throw Error('Enter a normal HTTPS URL');return u.href}
export function normalizeBehavior(v){
 if(v==null)return {type:'none'};
 if(!v||typeof v!=='object')throw Error('Invalid interaction');
 switch(v.type){
  case 'none':case 'spin':case 'mount':case 'equip':case 'collect':return {type:v.type};
  case 'browser':return {type:'browser',url:httpsURL(v.url)};
  case 'world':if(idOK(v.worldId))return {type:'world',worldId:v.worldId};break;
  case 'message':return {type:'message',text:name(v.text,120)};
 }
 throw Error('Unsupported world interaction');
}
export function objectSpec(o){
 if(!o||!idOK(o.id)||!SHAPES.includes(o.kind))throw Error('Invalid object');
 const out={id:o.id,name:name(o.name),kind:o.kind,position:triple(o.position,-100,100,'position'),rotation:triple(o.rotation||[0,0,0],-Math.PI*20,Math.PI*20,'rotation'),scale:triple(o.scale||[1,1,1],.05,30,'scale'),color:color(o.color||COLORS[0]),solid:o.solid!==false,dynamic:!!o.dynamic,frozen:!!o.frozen,spin:!!o.spin,behavior:normalizeBehavior(o.behavior)};
 if(o.kind==='model'){if(!/^[a-f0-9]{64}$/.test(o.assetId||''))throw Error('Missing valid local asset');out.assetId=o.assetId;}
 if(['light','portal','jetpack'].includes(o.kind)){out.solid=false;out.dynamic=false;}
 if(out.frozen)out.dynamic=false;
 return out;
}
export function worldSpec(w){
 if(!w||!idOK(w.id)||!BASES.includes(w.base)||!Array.isArray(w.objects)||w.objects.length>MAX_OBJECTS)throw Error('Invalid world document');
 const objects=w.objects.map(objectSpec),ids=new Set(objects.map(o=>o.id));if(ids.size!==objects.length)throw Error('Duplicate object IDs');
 return {format:FORMAT,id:w.id,title:name(w.title),base:w.base,objects,spawn:triple(w.spawn||[0,0,6],-30,30,'spawn'),sky:color(w.sky||'#9dcbd5'),revision:Number.isSafeInteger(w.revision)&&w.revision>=0?w.revision:0};
}
export function createObject(kind,pos,extra={}){
 const scale=kind==='platform'?[3,.35,3]:kind==='portal'?[1.6,2.6,.35]:kind==='vehicle'?[1.4,.65,2]:kind==='jetpack'?[.6,.8,.45]:kind==='light'?[.4,.4,.4]:[1,1,1];
 return objectSpec({id:uid(),name:kind[0].toUpperCase()+kind.slice(1),kind,position:pos,rotation:[0,0,0],scale,color:COLORS[0],solid:true,behavior:kind==='vehicle'?{type:'mount'}:kind==='jetpack'?{type:'equip'}:{type:'none'},...extra});
}
export function createWorld(title='New world',base='blank',id=uid()){return worldSpec({id,title,base,objects:[],spawn:[0,0,6],sky:base==='studio'?'#9cb9c9':'#9dcbd5',revision:0})}
const relay=()=>{const w=createWorld('Orb relay','relay','relay');w.objects=[[-5,0],[-2,-5],[3,-6],[6,-1],[4,4],[-4,5]].map(([x,z],i)=>createObject('sphere',[x,1.1,z],{id:'orb'+i,name:'Relay orb '+(i+1),color:COLORS[i%COLORS.length],scale:[.65,.65,.65],solid:false,spin:true,behavior:{type:'collect'}}));return w};
const initial=()=>({version:1,active:'coast',worlds:[createWorld('The overlook','coast','coast'),createWorld('The studio','studio','studio'),relay()],history:{},redo:{},assets:[],bookmarks:[],storage:{},poses:{},activities:registrySpec(null),settings:{metrics:false,aiPort:0,aiModel:'local-model'}});
function validateCatalog(v){
 if(!v||v.version!==1||!Array.isArray(v.worlds)||!v.worlds.length||v.worlds.length>MAX_WORLDS)throw Error('Invalid world catalog');
 const out=initial();out.worlds=v.worlds.map(worldSpec);const ids=new Set(out.worlds.map(w=>w.id));if(ids.size!==out.worlds.length)throw Error('Duplicate worlds');
 out.active=ids.has(v.active)?v.active:out.worlds[0].id;
 for(const k of ['history','redo']){out[k]={};for(const w of out.worlds){const arr=v[k]?.[w.id];if(Array.isArray(arr))out[k][w.id]=arr.slice(-12).map(e=>({label:name(e.label,96),world:worldSpec({...e.world,id:w.id})}));}}
 out.assets=(Array.isArray(v.assets)?v.assets:[]).slice(0,48).map(a=>{if(!/^[a-f0-9]{64}$/.test(a.id)||!Number.isInteger(a.size)||a.size<1||a.size>16*1024*1024)throw Error('Invalid asset');return {id:a.id,name:name(a.name,100),size:a.size,tags:typeof a.tags==='string'?a.tags.slice(0,150):''}});
 out.bookmarks=(Array.isArray(v.bookmarks)?v.bookmarks:[]).slice(0,40).map(b=>({id:idOK(b.id)?b.id:uid(),name:name(b.name,80),url:httpsURL(b.url)}));
 out.poses={};for(const w of out.worlds){const p=v.poses?.[w.id];if(p&&[p.x,p.z,p.yaw,p.pitch].every(Number.isFinite))out.poses[w.id]={x:bounded(p.x,-30,30),z:bounded(p.z,-30,30),yaw:bounded(p.yaw,-10000,10000),pitch:bounded(p.pitch,-1.15,1.15)}}
 out.storage={};for(const w of out.worlds){const o=v.storage?.[w.id];if(o&&typeof o==='object'&&!Array.isArray(o)&&JSON.stringify(o).length<=8192)out.storage[w.id]=clone(o)}
 out.activities=registrySpec(v.activities);
 out.settings={metrics:!!v.settings?.metrics,aiPort:Number.isInteger(v.settings?.aiPort)&&v.settings.aiPort>=1024&&v.settings.aiPort<=65535?v.settings.aiPort:0,aiModel:typeof v.settings?.aiModel==='string'?v.settings.aiModel.slice(0,100):'local-model'};
 return out;
}
export class WorldCatalog{
 constructor(saved,onChange=()=>{}){this.onChange=onChange;this.state=saved?validateCatalog(saved):initial();this.selected=''}
 get current(){return this.world(this.state.active)}
 world(id){return this.state.worlds.find(w=>w.id===id)}
 list(){return this.state.worlds.map(w=>({id:w.id,title:w.title,base:w.base,revision:w.revision,count:w.objects.length}))}
 snapshot(){return clone(this.state)}
 restore(saved){this.state=validateCatalog(saved);this.selected='';return this.current}
 emit(reason){const v=JSON.stringify(this.state);if(v.length>MAX_CATALOG)throw Error('Local catalog full; export or remove worlds');this.onChange(v,reason)}
 change(fn,label='Edit world'){
  const old=this.snapshot(),before=clone(this.current),work=clone(this.current);
  try{fn(work);const after=worldSpec({...work,revision:before.revision+1});this.state.worlds[this.state.worlds.findIndex(w=>w.id===before.id)]=after;const h=this.state.history[before.id]||[];this.state.history[before.id]=[...h,{label:name(label,96),world:before}].slice(-12);this.state.redo[before.id]=[];this.emit(label);return after}catch(e){this.state=old;throw e}
 }
 create(title,base){if(this.state.worlds.length>=MAX_WORLDS)throw Error('World limit reached');const old=this.snapshot();try{const w=createWorld(title,base);this.state.worlds.push(w);this.state.active=w.id;this.selected='';this.emit('Create world');return w}catch(e){this.state=old;throw e}}
 switch(id){if(!this.world(id))throw Error('World unavailable');this.state.active=id;this.selected='';this.emit('Enter world');return this.current}
 rename(title){return this.change(w=>{w.title=title},'Rename world')}
 removeWorld(id){if(['coast','studio','relay'].includes(id))throw Error('Built-in worlds cannot be removed');if(!this.world(id))throw Error('Unknown world');this.state.worlds=this.state.worlds.filter(w=>w.id!==id);for(const k of ['history','redo','storage','poses'])delete this.state[k][id];if(this.state.active===id)this.state.active='coast';this.selected='';this.emit('Delete world')}
 importWorld(data){const w=worldSpec({...data,id:uid(),revision:0});if(this.state.worlds.length>=MAX_WORLDS)throw Error('World limit reached');const old=this.snapshot();try{this.state.worlds.push(w);this.state.active=w.id;this.selected='';this.emit('Import world');return w}catch(e){this.state=old;throw e}}
 replaceWorld(data){const w=worldSpec({...data,id:this.current.id,revision:this.current.revision});return this.change(target=>Object.assign(target,w),'Apply source')}
 add(o){const spec=objectSpec(o);this.change(w=>w.objects.push(spec),'Add '+spec.name);this.selected=spec.id;return spec}
 update(id,patch,label='Transform object'){return this.change(w=>{const n=w.objects.findIndex(o=>o.id===id);if(n<0)throw Error('Object not found');w.objects[n]=objectSpec({...w.objects[n],...patch,id})},label)}
 remove(id){this.change(w=>{if(!w.objects.some(o=>o.id===id))throw Error('Object not found');w.objects=w.objects.filter(o=>o.id!==id)},'Delete object');if(this.selected===id)this.selected=''}
 duplicate(id){const o=this.current.objects.find(o=>o.id===id);if(!o)throw Error('Object not found');return this.add({...o,id:uid(),name:(o.name+' copy').slice(0,64),position:[o.position[0]+1,o.position[1],o.position[2]]})}
 select(id){this.selected=this.current.objects.some(o=>o.id===id)?id:'';return this.current.objects.find(o=>o.id===this.selected)||null}
 undo(redo=false){const id=this.current.id,from=redo?'redo':'history',to=redo?'history':'redo';const src=this.state[from][id]||[];if(!src.length)return false;const old=this.snapshot();try{const entry=src.pop(),before=clone(this.current),dest=this.state[to][id]||[];this.state[to][id]=[...dest,{label:entry.label,world:before}].slice(-12);this.state.worlds[this.state.worlds.findIndex(w=>w.id===id)]=worldSpec({...entry.world,id,revision:before.revision+1});this.select(this.selected);this.emit(redo?'Redo':'Undo');return true}catch(e){this.state=old;throw e}}
 setPose(p){const old=this.state.poses[this.current.id];const next={x:p.x,z:p.z,yaw:p.yaw,pitch:p.pitch};if(!Object.values(next).every(Number.isFinite))return;this.state.poses[this.current.id]=next;try{this.emit('Position')}catch{if(old)this.state.poses[this.current.id]=old}}
 asset(a){const found=this.state.assets.find(x=>x.id===a.id);if(found)return found;if(this.state.assets.length>=48)throw Error('Asset catalog full');this.state.assets.push(a);this.emit('Import model');return a}
 tag(id,tags){const a=this.state.assets.find(x=>x.id===id);if(!a)throw Error('Model not found');a.tags=tags.slice(0,150);this.emit('Asset tags')}
 bookmark(title,url){if(this.state.bookmarks.length>=40)throw Error('Bookmark limit');this.state.bookmarks.push({id:uid(),name:name(title,80),url:httpsURL(url)});this.emit('Add experience')}
 unbookmark(id){this.state.bookmarks=this.state.bookmarks.filter(b=>b.id!==id);this.emit('Remove experience')}
 setActivities(value){const old=this.state.activities;try{this.state.activities=registrySpec(value);this.emit('Activities')}catch(e){this.state.activities=old;throw e}}
 setting(key,value){if(!['metrics','aiPort','aiModel'].includes(key))throw Error('Unknown setting');const candidate=validateCatalog({...this.state,settings:{...this.state.settings,[key]:value}});this.state.settings=candidate.settings;this.emit('Settings')}
}
export function decodeCatalog(s){try{return JSON.parse(s)}catch{return null}}
export function clampScale(v){return v.map(n=>bounded(n,.05,30))}
export function resolveLocalCommand(raw,selected,assets=[]){
 const text=raw.trim().toLowerCase().replace(/[.!?]+$/,'');
 if(!text)return null;
 const aliases={cube:'box',ball:'sphere',pillar:'cylinder',floor:'platform',car:'vehicle'};
 const shape=text.match(/^(?:add|create|spawn|place)(?: (?:a|an|the))? (box|cube|sphere|ball|cylinder|pillar|cone|torus|platform|floor|portal|car|vehicle|jetpack|light)$/);
 if(shape)return {op:'add',kind:aliases[shape[1]]||shape[1]};
 const routes={'undo':'undo','redo':'redo','go home':'home','return home':'home','open browser':'browser','open files':'files','show my library':'assets','open settings':'settings','show map':'map','open code':'code','jump':'jump','living mode':'living','create mode':'create'};
 if(routes[text])return {op:routes[text]};
 const move=text.match(/^(?:move (?:it|selected|this)|move) (left|right|up|down|forward|back)(?: (\d+(?:\.\d+)?) ?(?:m|meters?))?$/);
 if(move&&selected){const dist=bounded(Number(move[2]||.3),.01,10),dir={left:[-1,0,0],right:[1,0,0],up:[0,1,0],down:[0,-1,0],forward:[0,0,-1],back:[0,0,1]}[move[1]];return {op:'update',patch:{position:selected.position.map((n,i)=>bounded(n+dir[i]*dist,-100,100))}}}
 if(selected){
  if(['make it bigger','make this bigger','make this twice as big','make it twice as big','double its size','double size'].includes(text))return {op:'update',patch:{scale:clampScale(selected.scale.map(n=>n*2))}};
  if(['make it smaller','half size'].includes(text))return {op:'update',patch:{scale:clampScale(selected.scale.map(n=>n*.5))}};
  if(['freeze','freeze it','freeze in place'].includes(text))return {op:'update',patch:{frozen:true,dynamic:false}};
  if(['unfreeze','unfreeze it'].includes(text))return {op:'update',patch:{frozen:false}};
  if(['duplicate','duplicate it'].includes(text))return {op:'duplicate'};
  if(['spin','spin it','stop spinning'].includes(text))return {op:'update',patch:{spin:text!=='stop spinning'}};
  const c=text.match(/^make (?:it|this|the selected object) (red|green|blue|white|purple|gold|cyan)$/);if(c)return {op:'update',patch:{color:{red:'#d45b60',green:'#56b477',blue:'#528bd8',white:'#eeeeee',purple:'#9966cc',gold:'#e9be60',cyan:'#70d7c2'}[c[1]]}};
 }
 const asset=assets.filter(a=>text==='place '+a.name.toLowerCase()||text==='add '+a.name.toLowerCase()||a.tags.split(',').some(tag=>tag.trim()&&text==='place '+tag.trim().toLowerCase()));if(asset.length===1)return {op:'asset',asset:asset[0]};
 return null;
}
export function createSDK(catalog,host){
 // Trusted host owns the object; downloaded HTML never gets a host reference.
 const bus=new EventTarget();
 return Object.freeze({version:'1.2',activities:Object.freeze({list:()=>host.activitiesList(),open:id=>host.openActivity(id),close:id=>host.closeActivity(id),park:()=>host.parkActivity(),running:()=>host.runningActivities(),reviewManifest:manifest=>host.reviewActivity(manifest)}),scene:Object.freeze({list:()=>clone(catalog.current.objects),select:id=>catalog.select(id),create:o=>catalog.add(o),update:(id,p)=>catalog.update(id,p),remove:id=>catalog.remove(id),duplicate:id=>catalog.duplicate(id)}),
 worlds:Object.freeze({list:()=>catalog.list(),current:()=>clone(catalog.current),create:(title,base)=>host.createWorld(title,base),open:id=>host.openWorld(id),undo:()=>catalog.undo(),redo:()=>catalog.undo(true),export:()=>JSON.stringify(catalog.current,null,2)}),
 player:Object.freeze({pose:()=>clone(host.pose()),home:()=>host.home(),jump:()=>host.jump()}),
 navigate:Object.freeze({world:id=>host.openWorld(id),browser:u=>host.openBrowser(httpsURL(u)),experience:u=>host.openExperience(httpsURL(u))}),
 device:Object.freeze({status:()=>host.deviceStatus(),openSettings:()=>host.openSettings()}),files:Object.freeze({open:()=>host.openFiles()}),browser:Object.freeze({open:()=>host.openBrowserPanel(),navigate:u=>host.openBrowser(httpsURL(u))}),
 assets:Object.freeze({list:()=>clone(catalog.state.assets),place:id=>host.placeAsset(id)}),
 storage:Object.freeze({get:key=>{const d=catalog.state.storage[catalog.current.id]||{};return Object.hasOwn(d,key)?clone(d[key]):null},set:(key,value)=>{if(!/^[a-zA-Z0-9_.-]{1,60}$/.test(key)||['__proto__','constructor','prototype'].includes(key))throw Error('Invalid key');const d={...(catalog.state.storage[catalog.current.id]||{}),[key]:clone(value)};if(JSON.stringify(d).length>8192)throw Error('Storage limit');catalog.state.storage[catalog.current.id]=d;catalog.emit('Storage')}}),
 events:Object.freeze({on:(type,fn)=>{const cb=e=>fn(e.detail);bus.addEventListener(type,cb);return ()=>bus.removeEventListener(type,cb)},emit:(type,detail)=>bus.dispatchEvent(new CustomEvent(type,{detail:clone(detail)}))}),
 permissions:Object.freeze({list:()=>['scene.edit','world.storage','assets.local','navigation.user-mediated'],request:async cap=>({granted:['scene.edit','world.storage','assets.local','navigation.user-mediated'].includes(cap)})})});
}
