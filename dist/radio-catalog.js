// Radio stations are metadata only. Playback goes to an official, visible player;
// unlinked/ambiguous recordings stay in the catalog but never enter the queue.
const ID=/^[A-Za-z0-9:._-]{1,160}$/;
export const VIDEO_ID=/^[A-Za-z0-9_-]{11}$/;
// Optional catalog quality metadata. It does not gate the official player's
// playback or automatic advancement; the provider determines availability.
export function isAutoPlayVerified(track){return !!track?.video_id && ['verified_current_availability','verified_embedding','verified_recording_version','verified_rightsholder'].every(k=>track[k]===true)}
const MODES=new Set(['shuffle','original']);
export const ALL_STATIONS='@all';
function text(v,limit=240){if(typeof v!=='string'||v.length>limit)throw Error('Invalid radio catalog text');return v}
function identifier(v){if(typeof v!=='string'||!ID.test(v))throw Error('Invalid radio catalog ID');return v}
function ids(v,tracks){if(!Array.isArray(v)||v.length>12000)throw Error('Invalid radio station tracks');return v.map(id=>{identifier(id);if(!Object.hasOwn(tracks,id))throw Error('Unknown radio track');return id})}
export function normalizeRadioCatalog(input){
 if(!input||input.schema_version!==1||!input.tracks||typeof input.tracks!=='object'||Array.isArray(input.tracks)||!Array.isArray(input.stations)||input.stations.length>100)throw Error('Invalid radio catalog');
 const tracks=Object.create(null),entries=Object.entries(input.tracks);if(entries.length>12000)throw Error('Too many radio tracks');
 for(const [id,r] of entries){
  identifier(id);if(!r||typeof r!=='object'||Array.isArray(r))throw Error('Invalid radio track');
  if(r.video_id!=null&&(typeof r.video_id!=='string'||!VIDEO_ID.test(r.video_id)))throw Error('Invalid YouTube candidate');
  tracks[id]={id,title:text(r.title),artist:text(r.artist),album:r.album==null?'':text(r.album),video_id:r.video_id||null,verified_current_availability:r.verified_current_availability===true,verified_embedding:r.verified_embedding===true,verified_recording_version:r.verified_recording_version===true,verified_rightsholder:r.verified_rightsholder===true};
 }
 const known=new Set(),stations=[];let total=0;
 for(const source of input.stations){
  const id=identifier(source?.id);if(known.has(id))throw Error('Duplicate radio station');known.add(id);
  const track_ids=ids(source.track_ids,tracks),original_track_ids=source.original_track_ids==null?null:ids(source.original_track_ids,tracks);
  total+=track_ids.length+(original_track_ids?.length||0);if(total>100000)throw Error('Too many radio entries');
  stations.push({id,name:text(source.name),description:text(source.description||'',800),track_ids,original_track_ids});
 }
 return {schema_version:1,stations,tracks};
}
export async function loadRadioCatalog(fetcher=fetch){
 const r=await fetcher('/api/media/radio',{cache:'no-store',credentials:'same-origin'});
 if(r.status===404)return normalizeRadioCatalog({schema_version:1,stations:[],tracks:{}});
 if(!r.ok)throw Error('Private radio catalog is unavailable.');
 return normalizeRadioCatalog(await r.json());
}
export function youtubeURL(id){if(!VIDEO_ID.test(id||''))throw Error('Invalid YouTube candidate');return 'https://www.youtube.com/watch?v='+id}
export function playableIds(catalog,station,mode='shuffle'){
 const src=mode==='original'&&station.original_track_ids?.length?station.original_track_ids:station.track_ids;
 const filtered=src.filter(id=>!!catalog.tracks[id]?.video_id);
 return mode==='original'?filtered:[...new Set(filtered)];
}
function shuffle(a,rng){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.max(0,Math.min(i,Math.floor(rng()*(i+1))));[a[i],a[j]]=[a[j],a[i]]}return a}
export function balancedQueue(catalog,rng=Math.random){
 const assigned=new Set(catalog.stations.flatMap(s=>s.track_ids));
 const bags=catalog.stations.map(s=>shuffle(playableIds(catalog,s),rng)).filter(a=>a.length),seen=new Set(),queue=[];
 // Preserve coverage of catalog entries that were not assigned a mood.
 const unassigned=Object.keys(catalog.tracks).filter(id=>!assigned.has(id)&&catalog.tracks[id].video_id);if(unassigned.length)bags.push(shuffle(unassigned,rng));
 // One selection per active station per round. A long station cannot crowd out
 // a short one, and recordings shared by multiple stations play only once.
 while(bags.some(b=>b.length)){
  for(const i of shuffle(bags.map((_,i)=>i),rng)){
   const bag=bags[i];while(bag.length&&seen.has(bag.at(-1)))bag.pop();
   if(bag.length){const id=bag.pop();seen.add(id);queue.push(id)}
  }
 }
 return queue
}
export class RadioQueue{
 constructor(catalog,rng=Math.random){this.catalog=catalog;this.rng=rng;this.stationId='';this.mode='shuffle';this.bag=[];this.cursor=-1;this.failed=new Set()}
 select(stationId,mode='shuffle',rejected=[]){
  if(stationId!==ALL_STATIONS&&!this.catalog.stations.some(s=>s.id===stationId))throw Error('Unknown radio station');
  this.stationId=stationId;this.mode=stationId===ALL_STATIONS?'shuffle':MODES.has(mode)?mode:'shuffle';this.failed=new Set(rejected);this.rebuild();return this.next()
 }
 eligible(){
  if(this.stationId===ALL_STATIONS)return Object.keys(this.catalog.tracks).filter(id=>!!this.catalog.tracks[id].video_id);
  const station=this.catalog.stations.find(s=>s.id===this.stationId);return station?playableIds(this.catalog,station,this.mode):[];
 }
 rebuild(previous=''){
  const ids=this.eligible();
  this.bag=this.stationId===ALL_STATIONS?balancedQueue(this.catalog,this.rng):this.mode==='original'?ids:shuffle(ids,this.rng);
  // A reshuffled cycle does not immediately replay the just-finished track.
  if(this.mode==='shuffle'&&this.bag.length>1&&this.bag[0]===previous){
   const j=this.bag.findIndex(id=>id!==previous);if(j>0)[this.bag[0],this.bag[j]]=[this.bag[j],this.bag[0]]
  }
  this.cursor=-1;
 }
 current(){return this.catalog.tracks[this.bag[this.cursor]]||null}
 next(){
  if(!this.eligible().some(id=>!this.failed.has(id))){this.cursor=-1;return null}
  const previous=this.current()?.id;
  for(let step=0;step<=this.bag.length*2;step++){
   if(++this.cursor>=this.bag.length){this.rebuild(previous);this.cursor=0}
   const t=this.current();if(t&&!this.failed.has(t.id))return t;
  }
  return null
 }
 previous(){
  for(let i=this.cursor-1;i>=0;i--)if(!this.failed.has(this.bag[i])){this.cursor=i;return this.current()}
  return this.current()
 }
 reject(id){if(this.catalog.tracks[id])this.failed.add(id)}
 rejectVideo(id){
  const video=this.catalog.tracks[id]?.video_id;if(!video)return;
  for(const t of Object.values(this.catalog.tracks))if(t.video_id===video)this.failed.add(t.id)
 }
 snapshot(){return {stationId:this.stationId,mode:this.mode,bag:this.bag.slice(),cursor:this.cursor}}
 restore(raw){
  if(!raw||!Array.isArray(raw.bag)||!raw.bag.length||raw.bag.length>12000||!Number.isInteger(raw.cursor)||raw.cursor<0||raw.cursor>=raw.bag.length)return false;
  try{
   this.select(raw.stationId,raw.mode);const eligible=new Set(this.eligible());
   if(!raw.bag.every(id=>eligible.has(id))||(this.mode==='shuffle'&&new Set(raw.bag).size!==raw.bag.length))return false;
   this.bag=raw.bag.slice();this.cursor=raw.cursor;return !!this.current()
  }catch{return false}
 }
}
