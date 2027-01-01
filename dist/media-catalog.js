// Unified games + videos catalog helpers. Bytes stay in local cache, online
// storage or a granted folder; the shelf only needs stable item records.
export const ROM_LIMIT=16*1024*1024;
export const VIDEO_LIMIT=2*1024*1024*1024;
export const COVER_LIMIT=2*1024*1024;
const GAME_SYSTEMS=Object.freeze({nes:'NES',sfc:'SNES',smc:'SNES',gb:'Game Boy',gbc:'Game Boy Color',gba:'Game Boy Advance',md:'Genesis',gen:'Genesis',smd:'Genesis'});
const GAME_CORES=Object.freeze({nes:'nes',sfc:'snes',smc:'snes',gb:'gb',gbc:'gbc',gba:'gba',md:'segaMD',gen:'segaMD',smd:'segaMD'});
const LIBRETRO=Object.freeze({
 NES:'Nintendo - Nintendo Entertainment System',
 SNES:'Nintendo - Super Nintendo Entertainment System',
 'Game Boy':'Nintendo - Game Boy',
 'Game Boy Color':'Nintendo - Game Boy Color',
 'Game Boy Advance':'Nintendo - Game Boy Advance',
 Genesis:'Sega - Mega Drive - Genesis'
});
const VIDEO_EXT=/\.(mp4|webm|mkv|mov|m4v|ogv)$/i;
const COVER_EXT=/\.(png|jpe?g|webp|gif)$/i;
const LIBRETRO_BAD=/[&*/:`<>?\\|]/g;

export function fileExt(name){return /^.+\.([a-z0-9]+)$/i.exec(String(name||''))?.[1].toLowerCase()||''}
export function romCore(name){const ext=fileExt(name);return Object.hasOwn(GAME_CORES,ext)?GAME_CORES[ext]:null}
export function gameSystem(name){const ext=fileExt(name);return Object.hasOwn(GAME_SYSTEMS,ext)?GAME_SYSTEMS[ext]:''}
export function isVideoName(name){return VIDEO_EXT.test(String(name||''))}
export function isCoverName(name){return COVER_EXT.test(String(name||''))}
export function mediaKind(name){if(romCore(name))return 'game';if(isVideoName(name))return 'video';return ''}
export function mediaLimit(kind){return kind==='video'?VIDEO_LIMIT:ROM_LIMIT}
export function titleFromName(name){return String(name||'Untitled').replace(/\.[^.]+$/,'').replace(/[_]+/g,' ').trim()||'Untitled'}
export function itemKey(kind,name){return String(kind||'')+'\n'+String(name||'').toLowerCase()}
export function safeMediaName(name){return typeof name==='string'&&name.length>0&&name.length<=180&&!/[\u0000-\u001f\u007f/\\]/.test(name)&&!!mediaKind(name)}
export function libretroRepo(system){return LIBRETRO[system]||''}
export function libretroTitle(name){return titleFromName(name).replace(LIBRETRO_BAD,'_')}
export function coverCandidates(item){
 if(!item||item.kind!=='game')return [];
 const repo=libretroRepo(item.system||gameSystem(item.name));if(!repo)return [];
 const title=libretroTitle(item.name),encoded=encodeURIComponent(title)+'.png';
 const folder=encodeURIComponent(repo);
 return [
  'https://thumbnails.libretro.com/'+folder+'/Named_Boxarts/'+encoded,
  'https://thumbnails.libretro.com/'+folder+'/Named_Titles/'+encoded,
  'https://thumbnails.libretro.com/'+folder+'/Named_Snaps/'+encoded
 ];
}
export function coverProxyPath(item){
 if(!item||item.kind!=='game')return '';
 const system=item.system||gameSystem(item.name);if(!libretroRepo(system))return '';
 return '/api/media/cover?system='+encodeURIComponent(system)+'&name='+encodeURIComponent(item.name);
}
export function fallbackLabel(item){
 const title=item?.title||titleFromName(item?.name);
 const system=item?.kind==='video'?'Video':(item?.system||gameSystem(item?.name)||'Game');
 return {title,system};
}
export function normalizeItem(raw,source='local'){
 if(!raw||typeof raw!=='object')return null;
 const name=String(raw.name||'').trim();
 const kind=raw.kind||mediaKind(name);
 if(!kind||!safeMediaName(name))return null;
 const size=Number(raw.size)||0;
 if(size<0||size>mediaLimit(kind))return null;
 const system=kind==='video'?'Video':(raw.system||gameSystem(name));
 return {
  id:String(raw.id||itemKey(kind,name)),
  name,kind,system,size,
  title:raw.title||titleFromName(name),
  source:raw.source||source,
  onlineId:raw.onlineId||raw.remoteId||'',
  etag:raw.etag||'',
  cached:!!raw.cached,
  cover:raw.cover||'',
  customCover:!!raw.customCover,
  androidId:raw.androidId||'',
  androidCoverId:raw.androidCoverId||'',
  folderKey:raw.folderKey||'',
  folderPath:raw.folderPath||'',
  progress:Number.isFinite(raw.progress)?raw.progress:null
 };
}
export function mergeLibrary(localItems=[],onlineItems=[],androidItems=[]){
 const map=new Map();
 const put=(raw,source)=>{
  const item=normalizeItem(raw,source);if(!item)return;
  const key=item.folderKey||itemKey(item.kind,item.name),prev=map.get(key);
  if(!prev){map.set(key,item);return}
  map.set(key,{
   ...prev,...item,
   id:prev.id||item.id,
   source:prev.cached||prev.source==='local'?prev.source:item.source,
   cached:prev.cached||item.cached,
   onlineId:item.onlineId||prev.onlineId,
   etag:item.etag||prev.etag,
   androidId:item.androidId||prev.androidId,
   customCover:prev.customCover||item.customCover,
   cover:prev.customCover?prev.cover:(item.cover||prev.cover),
   size:item.size||prev.size
  });
 };
 for(const item of localItems)put({...item,cached:item.cached!==false,source:item.source||'local'},item.source||'local');
 for(const item of onlineItems)put({...item,onlineId:item.onlineId||item.id,source:'online',cached:false},'online');
 for(const item of androidItems)put({...item,source:item.source||'android',cached:false},'android');
 return [...map.values()].sort((a,b)=>a.title.localeCompare(b.title)||a.name.localeCompare(b.name));
}
export function shelfMetrics(width=1080){
 const cardW=168,cardH=236,gap=18,left=36,right=36;
 const view=Math.max(cardW,width-left-right);
 return {cardW,cardH,gap,left,right,view,stride:cardW+gap};
}
export function shelfMaxScroll(count,width=1080){
 const m=shelfMetrics(width);
 if(count<=0)return 0;
 return Math.max(0,count*m.stride-m.gap-m.view);
}
export function clampShelfScroll(scroll,count,width=1080){
 return Math.min(shelfMaxScroll(count,width),Math.max(0,Number(scroll)||0));
}
export function scrollShelf(scroll,delta,count,width=1080){
 return clampShelfScroll((Number(scroll)||0)+delta,count,width);
}
export function visibleShelfRange(scroll,count,width=1080){
 const m=shelfMetrics(width),start=Math.max(0,Math.floor(scroll/m.stride)-1),end=Math.min(count,Math.ceil((scroll+m.view)/m.stride)+1);
 return {start,end,...m};
}
export function hitShelfCard(x,y,scroll,count,top=136,width=1080){
 const m=shelfMetrics(width);
 if(y<top||y>top+m.cardH)return -1;
 const local=x-m.left+scroll;
 if(local<0)return -1;
 const index=Math.floor(local/m.stride);
 if(index<0||index>=count)return -1;
 if(local-index*m.stride>m.cardW)return -1;
 return index;
}
