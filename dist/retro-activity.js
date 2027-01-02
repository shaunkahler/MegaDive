import {PAD,XR_CONTROLS,XR_PRESETS} from './input-router.js';
import {ROM_LIMIT,VIDEO_LIMIT,gameSystem,isCoverName,itemKey,mediaKind,mediaLimit,romCore,titleFromName} from './media-catalog.js';
import {browserStore,migrateLegacyGames} from './media-store.js';
import {createShelfState,coverUrl,drawShelf,moveShelf,nudgeShelf,setShelfFilter,setShelfItems,shelfItems,shelfInfo,setShelfPage} from './media-shelf.js';
import {indexFolder,scanDirectory,MAX_FOLDER_ENTRIES} from './local-library.js';
import {zipEntries,unpack} from './zip-roms.js';
export {ROM_LIMIT,romCore};
export function validateROM(file){const core=romCore(file?.name);if(!core)throw Error('Use NES, SNES, GB, GBC, GBA or Genesis ROM files (uncompressed).');if(!Number.isSafeInteger(file.size)||file.size<1||file.size>ROM_LIMIT)throw Error('ROM must be between 1 byte and 16 MiB');return core}
export async function gameStore(op,key,file){
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('megadive-local-games',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('roms');
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error)
 });
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('roms',op==='list'||op==='get'?'readonly':'readwrite');
   const store=tx.objectStore('roms');
   const req=op==='list'?store.getAllKeys():op==='get'?store.get(key):op==='remove'?store.delete(key):store.add(file,key);
   tx.oncomplete=()=>resolve(req.result);
   tx.onabort=()=>reject(tx.error||Error('Storage unavailable'))
  })
 }finally{db.close()}
}
export function createActivity(api){
 let runtime=null,bitmap=null,file=null,core='',coreReady=false,hasFrame=false,ready=false,playing=false,direct=false,status='',timer=null,firstFrameTimer=null,lastTickAt=-Infinity,disposed=false,configuring=false,selectedControl='',gameOptions=false,foreground=true;
 const trace=(event,detail='')=>{try{console.info?.('[MegaDive/retro]',event,detail)}catch{}};
 const padName=id=>id===-1?'Off':Object.keys(PAD).find(k=>PAD[k]===id)||'Off';
 const setBinding=(key,id)=>{const current=api.controls.get();api.controls.set({...current,[key]:id});selectedControl='';update('Controller mapping saved.')};
 function drawControls({txt,btn,sub,footer}){
  const current=api.controls.get();
  if(selectedControl){
   const label=XR_CONTROLS.find(c=>c[0]===selectedControl)?.[1]||'Control';
   txt(label,28,112,31,'#e7f8f6',700);btn('module:controls','Back',838,85,214,55);
   const options=[-1,...Object.values(PAD)];
   options.forEach((id,i)=>btn('module:bind:'+id,padName(id),28+260*(i%4),155+72*Math.floor(i/4),244,62,current[selectedControl]===id));
   footer('Choose the virtual gamepad button for '+label+'.');return
  }
  const preset=name=>XR_CONTROLS.every(([k])=>current[k]===XR_PRESETS[name][k]);
  btn('module:preset:accessible','Right stick free',28,90,384,55,preset('accessible'));
  btn('module:preset:standard','Standard',426,90,312,55,preset('standard'));
  btn('module:controls-done','Done',752,90,300,55,true);
  XR_CONTROLS.forEach(([id,label],i)=>{const x=i<6?28:550,y=159+(i<6?i:i-6)*62;btn('module:remap:'+id,label+'  →  '+padName(current[id]),x,y,502,54)});
  footer('Left stick = D-pad · Right grip = Return to world. Thumb rests require controller support.');
 }
 let picker=null;
 const store=api.mediaStore||browserStore();
 const legacy=api.gameStore||(!api.deviceFiles&&typeof indexedDB!=='undefined'?gameStore:null);
 const shelf=createShelfState(),coverLoads=new Set();
 const defaultFolderLabel=api.deviceFiles?'Refresh device folders':api.chooseDirectory?'Link game folder':'Import local folder';
 shelf.folderLabel=defaultFolderLabel;
 let onlineReady=false,onlineItems=[],androidItems=[],folderItems=[],folderFiles=new Map(),folderArt=new Map(),linkedFolder=null,folderBusy=false,launching=false,refreshToken=0,launchToken=0,gameItemId='';
 const attempted=new Set();
 async function scanLinked(current){
  const record=await store.getFolder?.()||null;
  if(!current())return null;
  linkedFolder=record;shelf.linked=!!record;
  shelf.folderLabel=record?'Reconnect folder':defaultFolderLabel;
  const offline={items:record?.items||[],files:new Map(),covers:new Map()};
  if(!record)return offline;
  if(await record.handle.queryPermission({mode:'read'})!=='granted'){
   if(current())shelf.message='Reconnect '+record.name+' to play local games.';
   return offline;
  }
  const result=await scanDirectory(record.handle,record.id);
  if(!current())return null;
  shelf.folderLabel='Change game folder';
  if(shelf.message.startsWith('Reconnect '))shelf.message='';
  if(result.truncated)shelf.message='Folder scan limit reached; link a smaller folder to browse the rest.';
  // Preserve the last lightweight index even when the browser revokes access.
  try{await store.setFolder({...record,items:result.items})}catch{}
  return result;
 }
 async function refreshShelf(){
  const token=++refreshToken;shelf.busy=true;api.update();
  const current=()=>!disposed&&token===refreshToken;
  try{
   await migrateLegacyGames(store,legacy);
   const local=await store.list();
   if(!current())return;
   const publish=()=>{if(current()){setShelfItems(shelf,local,onlineItems,[...androidItems,...folderItems]);api.update();void loadCovers()}};
   publish();
   // Each source publishes independently; local folders do not wait for cloud.
   await Promise.all([
    (async()=>{try{
     const online=api.onlineMedia?await api.onlineMedia.list():api.onlineGames?(await api.onlineGames.list()).map(item=>({...item,kind:'game'})):[];
     if(current()){onlineReady=true;onlineItems=online;publish()}
    }catch{if(current())onlineReady=false}})(),
    (async()=>{if(!api.deviceFiles)return;const result=await scanAndroid();if(current()){androidItems=result.items;if(result.truncated)shelf.message='Device folder scan limited; some files may not be listed.';shelf.folderLabel='Refresh device folders';publish()}})(),
    (async()=>{try{
     const result=await scanLinked(current);
     if(current()&&result){folderItems=result.items;folderFiles=result.files;folderArt=result.covers;publish()}
    }catch{if(current()){folderItems=linkedFolder?.items||[];folderFiles=new Map();folderArt=new Map();shelf.folderLabel=linkedFolder?'Reconnect folder':defaultFolderLabel;publish()}}})()
   ]);
   if(current()){shelf.busy=false;api.update()}
  }catch(e){if(current()){shelf.busy=false;shelf.error=e.message||'Could not load the library.';api.update()}}
 }
 async function scanAndroid(){
  const found=[];let visited=0,truncated=false;
  async function walk(id,prefix,depth){
   if(depth>12||visited>=MAX_FOLDER_ENTRIES){truncated=true;return}
   let offset=0;
   do{
    const dir=await api.deviceFiles.list(id,offset);
    for(const entry of dir.entries||[]){
     if(++visited>MAX_FOLDER_ENTRIES){truncated=true;return}
     const path=prefix+entry.name;
     if(entry.directory)await walk(entry.id,path+'/',depth+1);
     else found.push({name:entry.name,path,ref:entry.id,size:entry.size>0?entry.size:undefined});
    }
    const next=dir.nextOffset;
    if(dir.truncated&&!(Number.isInteger(next)&&next>offset)){truncated=true;return}
    if(!dir.truncated)break;
    offset=next;
   }while(visited<MAX_FOLDER_ENTRIES);

  }
  try{await walk('','',0)}catch{truncated=true}
  return {...indexFolder(found,'device','android'),truncated};
 }
 function trimCovers(){
  const keep=new Set(shelfItems(shelf).map(i=>i.id));
  for(const [id,bitmap] of shelf.covers){if(shelf.covers.size<=48)break;if(!keep.has(id)){bitmap.close?.();shelf.covers.delete(id)}}
 }
 async function loadCovers(){
  if(typeof createImageBitmap!=='function'||disposed)return;
  // Only the current page can schedule artwork; three reads in flight maximum.
  const next=shelfItems(shelf).filter(item=>!shelf.covers.has(item.id)&&!coverLoads.has(item.id)&&!attempted.has(item.id));
  for(const item of next.slice(0,Math.max(0,3-coverLoads.size))){
   coverLoads.add(item.id);attempted.add(item.id);
   void (async()=>{try{
    let blob=await store.cover(item.id);
    if(!blob&&folderArt.has(item.id)){
     try{const local=await folderArt.get(item.id).getFile();if(local.size>0&&local.size<=8*1024*1024)blob=local}catch{}
    }else if(!blob&&item.androidCoverId&&api.deviceFiles?.readCover){
     try{blob=await api.deviceFiles.readCover(item.androidCoverId)||blob}catch{}
    }
    if(!blob&&item.source==='folder'&&!folderFiles.has(item.id))return;
    if(!blob){
     const url=coverUrl(item);if(!url)return;
     const response=await fetch(url,{cache:'force-cache',signal:AbortSignal.timeout(12000)});
     if(!response.ok)return;blob=await response.blob();
     }
    try{await store.setArtwork?.(item.id,blob)}catch{}
    const image=await createImageBitmap(blob,{resizeWidth:160,resizeQuality:'medium'});
    if(disposed){image.close?.();return}
    shelf.covers.set(item.id,image);trimCovers();api.update();
   }catch{/* Preserve the text tile when no artwork is available. */}
   finally{coverLoads.delete(item.id);void loadCovers()}})();
  }
 }
 async function linkFolder(){
  if(folderBusy)return;
  shelf.error='';shelf.message='';
  if(api.deviceFiles){shelf.more=false;await refreshShelf();if(!androidItems.length){shelf.message='Use the MegaDive companion to grant a game folder, then refresh.';api.update()}return}
  if(api.immersive?.()){
   shelf.message='Link local folders in flat mode; saved & online games play in VR.';api.update();return;
  }
  if(!api.chooseDirectory){
   if(!api.pickMedia){shelf.error='Folder selection is unavailable in this browser.';api.update();return}
   cancelPick();const p=picker={add:true,folder:true,error:'',busy:false};
   p.cleanup=api.pickMedia(false,files=>{if(picker!==p)return;cancelPick();if(files?.length)void importFolder(files);else api.update()},e=>{cancelPick();shelf.error=e.message;api.update()},'folder');api.update();return
  }
  folderBusy=true;
  try{
   // Invoke the picker/permission prompt before awaiting anything: it requires
   // a real user gesture. Save only the structured-cloneable directory handle.
   if(linkedFolder&&shelf.folderLabel==='Reconnect folder'&&api.chooseDirectory){
    if(await linkedFolder.handle.requestPermission({mode:'read'})!=='granted')throw Error('Folder access was not granted.');
   }else{
    const handle=await api.chooseDirectory();refreshToken++;
    const same=linkedFolder?.handle&&await handle.isSameEntry?.(linkedFolder.handle);
    const record={id:same?linkedFolder.id:crypto.randomUUID(),name:handle.name,handle};
    await store.setFolder(record);linkedFolder=record;
   }
   void api.persistLibrary?.()?.catch?.(()=>{});
   shelf.more=false;attempted.clear();await refreshShelf();
  }catch(e){if(e.name!=='AbortError')shelf.error=e.message||'Could not link the folder.'}
  finally{folderBusy=false;api.update()}
 }
 async function importFolder(files){
  if(folderBusy)return;folderBusy=true;shelf.message='Importing local folder…';api.update();
  let imported=0,skipped=0;
  try{
   void api.persistLibrary?.()?.catch?.(()=>{});
   const entries=Array.from(files).slice(0,MAX_FOLDER_ENTRIES).map(f=>({name:f.name,path:f.webkitRelativePath||f.name,ref:f,size:f.size}));
   const {items,files:refs,covers}=indexFolder(entries,'local','folder-import');
   for(const item of items){
    try{await store.put({...item,cached:true},refs.get(item.id));imported++;
     const cover=covers.get(item.id);if(cover&&cover.size<=8*1024*1024)await store.setArtwork(item.id,cover);
    }catch{skipped++}
   }
   shelf.message=imported+' games imported locally'+(skipped?' · '+skipped+' files could not be saved':'')+(files.length>MAX_FOLDER_ENTRIES?' · scan limit reached':'')+'.';
   attempted.clear();shelf.more=false;await refreshShelf();
  }catch(e){shelf.error=e.message||'Could not import folder.'}
  finally{folderBusy=false;api.update()}
 }
 async function remember(file,extra={}){
  const kind=mediaKind(file.name);if(!kind)throw Error('Choose a supported game or video.');
  if(file.size<1||file.size>mediaLimit(kind))throw Error(kind==='video'?'Video is too large for this browser.':'ROM must be between 1 byte and 16 MiB');
  // Keep large movies as Blobs. Copying them through arrayBuffer would pin the
  // whole file in memory. Games stay small enough to snapshot.
  const copy=kind==='video'?file:(typeof file.arrayBuffer==='function'?new File([await file.arrayBuffer()],file.name,{type:file.type||''}):file);
  const id=itemKey(kind,copy.name);
  await store.put({id,name:copy.name,kind,system:kind==='video'?'Video':gameSystem(copy.name),size:copy.size,title:titleFromName(copy.name),source:extra.source||'local',onlineId:extra.onlineId||'',etag:extra.etag||'',cached:true,androidId:extra.androidId||''},copy);
  return copy;
 }
 async function resolveItem(item,onProgress){
  if(item.source==='folder'){
   const handle=folderFiles.get(item.id);if(!handle)throw Error('Reconnect the game folder and refresh.');
   return handle.getFile();
  }
  const cached=await store.blob(item.id);
  if(cached)return cached;
  if(item.androidId&&api.deviceFiles){
   const file=await api.deviceFiles.read({id:item.androidId,name:item.name,size:item.size});
   return file;
  }
  if(item.kind==='video'&&(item.onlineId||item.source==='online')&&api.playVideoURL){
   return {stream:true,name:item.name,url:api.videoURL?.(item)||('/api/media/items/'+encodeURIComponent(item.onlineId||item.id))};
  }
  if((item.onlineId||item.source==='online')&&(api.onlineMedia||api.onlineGames)){
   const file=api.onlineMedia?await api.onlineMedia.read(item,{onProgress}):await api.onlineGames.read(item);
   return remember(file,{source:'online',onlineId:item.onlineId||item.id,etag:item.etag});
  }
  throw Error('This item is no longer available.');
 }
 async function launchIndex(index){
  const item=shelfItems(shelf)[index];if(!item||launching||(runtime&&!ready))return;
  const token=++launchToken;launching=true;shelf.more=false;shelf.selected=index;shelf.fetchingId=item.id;shelf.progress=item.cached||item.source==='folder'||item.source==='android'?null:0;shelf.error='';shelf.message=item.cached||item.source==='folder'||item.source==='android'?'Opening…':'Fetching…';api.update();
  try{
   const file=await resolveItem(item,p=>{if(token===launchToken){shelf.progress=p;api.update()}});
   if(disposed||token!==launchToken)return;
   shelf.fetchingId='';shelf.progress=null;shelf.message='';
   if(item.source!=='folder'&&item.source!=='android')void refreshShelf();
   if(file?.stream===true){
    if(!api.playVideoURL)throw Error('Video playback is unavailable.');
    api.playVideoURL(file.url);api.hidePanel?.();
   }else if(item.kind==='video'||mediaKind(file.name)==='video'){
    if(!api.playVideo)throw Error('Video playback is unavailable.');
    api.playVideo(file);api.hidePanel?.();
   }else {load(file);gameItemId=item.id;shelf.fetchingId=item.id;shelf.progress=null}
  }catch(e){
   if(disposed||token!==launchToken)return;
   shelf.fetchingId='';shelf.progress=null;shelf.message='';shelf.error=e.message||'Could not open this item.';
  }finally{if(token===launchToken){launching=false;api.update()}}
 }
 async function uploadSaved(saved){
  if(onlineReady&&api.onlineMedia?.upload){
   try{
    const result=await api.onlineMedia.upload(saved,{onProgress:p=>{shelf.progress=p;api.update()}});
    if(result?.localOnly)shelf.message='Video saved on this device.';
   }catch{/* Local copy stays on the shelf if online storage is unavailable. */}
  }else if(onlineReady&&api.onlineGames?.upload&&mediaKind(saved.name)==='game'){
   try{await api.onlineGames.upload([saved],{progress:text=>{shelf.message=text;api.update()}})}
   catch{}
  }
 }
 async function addFiles(files){
  const list=[...files||[]];
  if(!list.length)return null;
  shelf.busy=true;shelf.message='Adding…';api.update();
  let last=null;
  try{
   for(const file of list){
    if(/\.zip$/i.test(file.name)){
     const entries=await zipEntries(file);
     if(!entries.length)throw Error('Use NES, SNES, GB, GBC, GBA or Genesis ROM files (uncompressed).');
     for(const entry of entries){last=await remember(await unpack(file,entry));await uploadSaved(last)}
     continue;
    }
    if(isCoverName(file.name)&&shelfItems(shelf)[shelf.selected]){
     await store.setCover(shelfItems(shelf)[shelf.selected].id,file);
     shelf.covers.delete(shelfItems(shelf)[shelf.selected].id);attempted.delete(shelfItems(shelf)[shelf.selected].id);
     continue;
    }
    last=await remember(file);
    await uploadSaved(last);
   }
   shelf.message='Added to the shelf.';
   return last;
  }catch(e){shelf.error=e.message||'Could not add that file.';if(picker)picker.error=shelf.error;return null}
  finally{shelf.busy=false;shelf.progress=null;await refreshShelf()}
 }
 function openAdd(coverOnly=false){
  cancelPick();
  const p=picker={add:true,coverOnly,error:'',busy:false};
  api.update();
  const chooser=api.pickMedia||api.pickLocal||((state,done,fail)=>api.onlineGames?.choose?.(done,fail)||fail?.(Error('File picker unavailable.')));
  p.cleanup=chooser(false,files=>{
   if(picker!==p)return;
   const list=Array.isArray(files)?files:files?[files]:[];
   if(list.length){
    void addFiles(coverOnly?list.filter(f=>isCoverName(f.name)):list).then(added=>{
     if(picker!==p)return;
     if(!added&&!coverOnly){api.update();return}
     cancelPick();
     const index=added?shelfItems(shelf).findIndex(item=>item.name===added.name):-1;
     if(index>=0&&list.length===1)void launchIndex(index);
     else api.update();
    });
   }
   else if(api.immersive?.())api.update();
   else{cancelPick();api.update()}
  },e=>{if(picker===p){picker=null;shelf.error=e.message||'Could not choose a file.';api.update()}},coverOnly?'cover':'media');
 }
 function cancelPick(){const old=picker;picker=null;old?.cleanup?.()}
 function pickError(p,e){if(picker!==p)return;p.busy=false;shelf.error=e.message||'Could not read the file.';api.update()}
 async function browse(p,id){
  if(picker!==p||p.busy)return;
  p.busy=true;p.error='';api.update();
  try{
   const dir=await api.deviceFiles.list(id);
   if(picker!==p)return;
   p.dir=dir;p.page=0;p.busy=false;
   p.items=dir.entries.filter(e=>e.directory||(p.state?/\.state$/i.test(e.name):romCore(e.name)));
   api.update()
  }catch(e){pickError(p,e)}
 }
 async function readEntry(p,e){
  if(!e||p.busy)return;
  if(e.directory)return browse(p,e.id);
  if(e.size>ROM_LIMIT)return pickError(p,Error('Choose a file up to 16 MiB.'));
  p.busy=true;p.error='';api.update();
  try{
   const value=await api.deviceFiles.read(e);
   if(picker!==p)return;
   if(p.state){cancelPick();restore(value).catch(err=>update(err.message))}
   else{await remember(value,{source:'android',androidId:e.id});cancelPick();load(value);await refreshShelf()}
  }catch(error){pickError(p,error)}
 }
 function openPicker(state){
  cancelPick();
  const p=picker={state,error:'',busy:false,items:[],page:0,dir:null};
  if(api.deviceFiles)return browse(p,'');
  api.update();
  p.cleanup=api.pickLocal(state,f=>{
   if(picker!==p)return;
   if(f){
    if(p.state){cancelPick();restore(f).catch(e=>update(e.message))}
    else{void remember(f).then(()=>refreshShelf());load(f);cancelPick()}
   }else if(api.immersive()){api.update()}
   else{cancelPick();api.update()}
  },e=>pickError(p,e));
 }
 function drawPicker({txt,btn,croppedText,footer}){
  const p=picker;
  btn('module:cancel-pick','Cancel',865,88,185,54);
  if(api.deviceFiles&&p.dir){
   const id=p.dir?.id||'';
   if(id)btn('module:up','Up',28,88,110,54);
   croppedText((p.state?'Load state':'Choose ROM')+' · '+(p.dir?.name||'Files'),id?154:30,115,505,25,'#f3fffc',600);
   btn('module:refresh','Refresh',665,88,182,54);
   if(p.busy)txt('Reading…',540,328,28,'#fff',600,'center');
   else{
    const n=p.page*6;
    p.items.slice(n,n+6).forEach((e,i)=>btn('module:entry:'+(n+i),(e.directory?'Folder  /  ':'')+e.name,55,165+i*62,970,55,!e.directory));
    if(n>0)btn('module:prev','Previous',55,544,205,54);
    if(n+6<p.items.length)btn('module:next','Next',820,544,205,54);
   }
   footer(p.error||(p.state?'Choose a matching .state file.':'Uncompressed ROMs up to 16 MiB.'));
   return
  }
  txt(p.folder?'Import local game folder':p.coverOnly?'Choose cover art':'Choose games or videos',540,184,36,'#fff',650,'center');
  if(api.immersive?.()){
   txt('File upload is unavailable inside VR. Use online or saved games.',540,271,24,'#fff',550,'center');
   btn('module:cancel-pick','Back to shelf',370,324,340,68,true);
  }
  if(p.error||shelf.error)txt(p.error||shelf.error,540,532,23,'#ffd7ba',650,'center');
 }
 function restore(value){
  if(!ready||!value||!value.size||value.size>ROM_LIMIT)throw Error('Invalid state file');
  const local=runtime;release();
  return value.arrayBuffer().then(bytes=>{if(ready&&runtime===local)local.send('restore',{bytes},[bytes])})
 }
 function stopTimer(){clearTimeout(timer);timer=null;clearTimeout(firstFrameTimer);firstFrameTimer=null}
 function setPlaying(next){
  playing=next;
  // A flat screen can present the emulator directly, regardless of pointer type.
  // Immersive XR still needs its own tracked spatial game texture.
  const vr=!!api.immersive?.();
  const flat=typeof api.immersive==='function'?!vr:!!api.phoneLayout?.();
  direct=!!(next&&flat&&runtime?.presentGame?.(true,api.gameScreenRect?.()));
  if(!direct)runtime?.presentGame?.(false);
  if(next&&vr)runtime?.send('unlockAudio');
  runtime?.send('mode',vr?{playing:next,direct,immersive:true}:{playing:next,direct});
 }
 function release(){if(!api.input.release(api.owner))setPlaying(false)}
 function destroy(){gameOptions=false;stopTimer();release();runtime?.close();runtime=null;bitmap?.close?.();bitmap=null;file=null;coreReady=false;hasFrame=false;ready=false;core='';gameItemId='';lastTickAt=-Infinity;shelf.fetchingId='';shelf.progress=null}
 function update(text){status=text;api.update()}
 function load(rom){
  const type=validateROM(rom);destroy();file=rom;core=type;const vr=!!api.immersive?.();
  trace('load',{name:rom.name,core:type,immersive:vr});
  update('Loading '+rom.name+'…');let local;
  local=api.isolate('./retro-frame.html',m=>{
   if(runtime!==local||disposed)return;
   if(m.type==='hello'){
    trace('hello',{core,immersive:!!api.immersive?.()});
    local.send('init',api.immersive?.()?{file:rom,core,immersive:true}:{file:rom,core});
    if(api.immersive?.())local.send('unlockAudio');
    update('Starting '+core+' emulator…');return
   }
   if(m.type==='stage'&&!ready){trace('stage',String(m.message).slice(0,100));update(String(m.message).slice(0,100));return}
   if(m.type==='trace'){trace(String(m.event||'frame'),String(m.detail||''));return}
   if(m.type==='ready'){
    trace('core-ready',{core,immersive:!!api.immersive?.(),hasFrame});
    if(api.immersive?.()&&!hasFrame){
     if(coreReady)return;
     coreReady=true;stopTimer();
     // In immersive VR, do not mark the game running or capture input until a real
     // video frame actually arrives; start playback so the core produces frames.
     update('Waiting for first frame…');
     local.send('unlockAudio');
     local.send('mode',{playing:true,direct:false,immersive:true});
     firstFrameTimer=setTimeout(()=>{if(runtime===local&&!hasFrame){trace('first-frame-timeout',{core});destroy();shelf.error='Game started but produced no video frames.';shelf.message='';api.update()}},15000);
     return
    }
    if(ready)return;
    coreReady=true;ready=true;stopTimer();shelf.fetchingId='';shelf.progress=null;
    // The shelf activation is the play gesture. Capture only while that activity
    // is still focused; the input router waits for neutral before sending input.
    if(foreground&&!configuring&&!picker){try{capture()}catch(e){local.send('mode',{playing:false});update(e.message||'Resume game to capture controls.')}}
    else{local.send('mode',{playing:false});update('Paused')}
    return
   }
   if(m.type==='frame'){
    local.send('frameAck');
    const image=m.image;if(!image||typeof image.close!=='function'||image.width>640||image.height>480||image.width<1||image.height<1){image?.close?.();return}
    if(direct){image.close();return}
    const first=!hasFrame;hasFrame=true;
    bitmap?.close?.();bitmap=image;
    if(first){
     clearTimeout(firstFrameTimer);firstFrameTimer=null;
     trace('first-frame',{width:image.width,height:image.height,core});
     if(coreReady&&!ready){
      ready=true;shelf.fetchingId='';shelf.progress=null;
      if(foreground&&!configuring&&!picker){try{capture()}catch(e){local.send('mode',{playing:false,direct:false,immersive:true});update(e.message||'Resume game to capture controls.')}}
      else{local.send('mode',{playing:false,direct:false,immersive:true});update('Paused')}
     }
    }
    api.update();return
   }
   if(m.type==='error'){trace('error',String(m.message||'Unable to start').slice(0,160));destroy();shelf.error='Emulator: '+String(m.message||'Unable to start').slice(0,160);shelf.message='';api.update();return}
   if(m.type==='state'&&m.bytes instanceof ArrayBuffer&&m.bytes.byteLength<=ROM_LIMIT){api.download(new Blob([m.bytes]),(rom.name||'game')+'.state');update('Save state exported.')}
  });
  runtime=local;api.update();timer=setTimeout(()=>{if(runtime===local&&!ready){trace('core-timeout',{core});destroy();shelf.error='Core did not start. Check your connection and ROM, then retry.';shelf.message='';api.update()}},90000);
 }
 function capture(){
  if(!ready)throw Error('Load a ROM first');
  api.input.capture(api.owner,mask=>runtime?.send('input',{mask}),()=>{setPlaying(false);status='Paused';api.update()});
  setPlaying(true);update('Right grip or Esc to pause.');
 }
 void refreshShelf();
 return {
  phoneMedia(){
   if(picker||configuring)return null;
   const mode=playing?'playing':ready?'ready':runtime||bitmap?'loading':'shelf';
   const items=shelfItems(shelf);
   return {mode,direct,filter:shelf.filter,...shelfInfo(shelf),items,covers:shelf.covers,frame:bitmap,name:file?.name,
    selectedId:items[shelf.selected]?.id,fetchingId:shelf.fetchingId||(mode==='loading'?gameItemId:''),progress:mode==='loading'?null:shelf.progress,
    message:mode!=='shelf'?status:shelf.error||shelf.message||(shelf.busy&&!items.length?'Loading library…':!items.length?'Add '+(shelf.filter==='video'?'a video':'a game'):'')};
  },
  shelfActive(){return !picker&&!configuring&&!ready&&!bitmap},
  shelfScroll(dx){nudgeShelf(shelf,dx);api.update()},
  shelfMove(delta){moveShelf(shelf,delta);api.update();void loadCovers()},
  shelfLaunch(){return launchIndex(shelf.selected)},
  gameFrame(){return bitmap},
  gameStatus(){
   const title=file?.name?titleFromName(file.name):'';
   if(runtime){
    if(ready&&(hasFrame||direct))return {active:true,stage:playing?'running':'paused',title,message:status,error:'',hasFrame,ready,playing};
    if(coreReady&&!hasFrame)return {active:true,stage:'waiting-frame',title,message:status||'Waiting for first frame…',error:'',hasFrame:false,ready:false,playing:false};
    return {active:true,stage:'loading',title,message:status||'Loading game…',error:'',hasFrame:false,ready:false,playing:false};
   }
   if(shelf.error)return {active:false,stage:'error',title:'',message:'',error:shelf.error,hasFrame:false,ready:false,playing:false};
   return {active:false,stage:'idle',title:'',message:'',error:'',hasFrame:false,ready:false,playing:false};
  },
  tick(now){
   if(!runtime)return;
   const t=typeof now==='number'?now:performance.now();
   if(t-lastTickAt<15)return;
   lastTickAt=t;
   runtime.send('tick',{now:t});
  },
  unlockAudio(){runtime?.send('unlockAudio')},
  resizeGame(){if(playing&&direct)runtime?.presentGame?.(true,api.gameScreenRect?.())},
  action(cmd,value){
   if(cmd==='cancel-pick'){cancelPick();api.update();return}
   if(picker){
    const p=picker;
    if(cmd==='up')return browse(p,p.dir?.parent||'');
    if(cmd==='refresh')return browse(p,p.dir?.id||'');
    if(cmd.startsWith('entry:'))return readEntry(p,p.items[Number(cmd.slice(6))]);
    if(cmd==='prev'||cmd==='next'){p.page=Math.max(0,(p.page||0)+(cmd==='prev'?-1:1));api.update()}
    return
   }
   if(cmd==='choose'&&api.deviceFiles)return openPicker(false);
   if(cmd==='shelf-filter'){setShelfFilter(shelf,value);api.update();void loadCovers();return}
   if(cmd==='link-folder')return linkFolder();
   if(cmd==='unlink-folder')return (async()=>{if(folderBusy)return;refreshToken++;await store.setFolder(null);linkedFolder=null;folderItems=[];folderFiles.clear();folderArt.clear();shelf.more=false;shelf.message='Folder unlinked. Original files unchanged.';await refreshShelf()})();
   if(cmd==='shelf-search'){if(value===undefined)return api.edit?.('shelf-query','Find games',shelf.query);cmd='shelf-query'}
   if(cmd==='shelf-query'||cmd==='edit:shelf-query'){shelf.query=String(value||'').slice(0,200);setShelfPage(shelf,0);api.update();void loadCovers();return}
   if(cmd==='shelf-system'){const options=['',...shelfInfo(shelf).systems];shelf.system=value===undefined?options[(options.indexOf(shelf.system)+1)%options.length]:value;setShelfPage(shelf,0);api.update();void loadCovers();return}
   if(cmd==='shelf-next'||cmd==='shelf-prev'){setShelfPage(shelf,shelf.page+(cmd==='shelf-next'?1:-1));api.update();void loadCovers();return}
   if(cmd==='shelf-more'){shelf.more=!shelf.more;api.update();return}
   if(cmd==='cancel-launch'){launchToken++;launching=false;destroy();shelf.message='';shelf.error='';api.update();return}
   if(cmd==='shelf-add'||cmd==='choose'||cmd==='upload-online')return openAdd(false);
   if(cmd==='shelf-cover')return openAdd(true);
   if(cmd==='shelf-left'){nudgeShelf(shelf,-220);api.update();return}
   if(cmd==='shelf-right'){nudgeShelf(shelf,220);api.update();return}
   if(cmd==='shelf-id')return launchIndex(shelfItems(shelf).findIndex(item=>item.id===value));
   if(cmd.startsWith('shelf-item:'))return launchIndex(Number(cmd.slice(11)));
   if(cmd==='online-library'||cmd==='library'||cmd==='refresh-online'){shelf.error='';attempted.clear();return refreshShelf()}
   if(cmd.startsWith('online-entry:')||cmd.startsWith('saved:'))return launchIndex(Number(cmd.split(':')[1]));
   if(cmd==='controls'){if(!api.controls)return;release();configuring=true;selectedControl='';api.update();return}
   if(cmd==='controls-done'){configuring=false;selectedControl='';api.update();return}
   if(cmd.startsWith('preset:')){const name=cmd.slice(7);if(configuring&&Object.hasOwn(XR_PRESETS,name)){api.controls.set({...XR_PRESETS[name]});selectedControl='';update('Controller preset saved.')}return}
   if(cmd.startsWith('remap:')){const key=cmd.slice(6);if(configuring&&XR_CONTROLS.some(c=>c[0]===key)){selectedControl=key;api.update()}return}
   if(cmd.startsWith('bind:')){const val=Number(cmd.slice(5));if(configuring&&selectedControl&&Number.isInteger(val)&&val>=-1&&val<=15)setBinding(selectedControl,val);return}
   if(cmd==='add-files')return addFiles(Array.isArray(value)?value:[value]);
   if(cmd==='rom'){
    const incoming=value;
    if(mediaKind(incoming?.name)==='video')return remember(incoming).then(saved=>{api.playVideo?.(saved);api.hidePanel?.();return refreshShelf()});
    load(incoming);
    return remember(incoming).then(()=>refreshShelf()).catch(e=>{shelf.error=e.message;api.update()});
   }
   if(cmd==='game-options'){gameOptions=!gameOptions;api.update();return}
   if(cmd==='capture'){gameOptions=false;return playing?release():capture()}
   if(cmd==='stop'){launchToken++;launching=false;destroy();shelf.message='';shelf.error='';api.update();void refreshShelf();return}
   if(cmd==='save'){if(ready)runtime.send('save');return}
   if(cmd==='restore'){if(!ready)throw Error('Load the matching ROM first');return openPicker(true)}
   if(cmd==='state')return restore(value);
   if(cmd==='keep'&&file)return remember(file).then(()=>refreshShelf());
  },
  focus(){foreground=true},
  park(){foreground=false;cancelPick();release();configuring=false;selectedControl='';shelf.more=false;launchToken++;launching=false;shelf.message='';if(runtime&&!ready)destroy();shelf.fetchingId='';shelf.progress=null},
  close(){cancelPick();disposed=true;launchToken++;destroy();for(const bitmap of shelf.covers.values())bitmap.close?.();shelf.covers.clear()},
  phase(){return playing?'foreground':ready?'suspended':undefined},
  drawGame(ctx){
    if(!bitmap){
      ctx.save();ctx.font='600 32px system-ui';ctx.textAlign='center';ctx.strokeStyle='#10263a';ctx.lineWidth=6;
      ctx.strokeText('Starting game…',540,324);ctx.fillStyle='#fff';ctx.fillText('Starting game…',540,324);ctx.restore();return
    }
    const scale=Math.min(1076/bitmap.width,644/bitmap.height);
    const w=bitmap.width*scale,h=bitmap.height*scale;
    ctx.imageSmoothingEnabled=false;ctx.drawImage(bitmap,(1080-w)/2,(648-h)/2,w,h)
  },
  draw({txt,btn,sub,footer,roundRect,ctx,croppedText,zone}){
   if(picker){drawPicker({txt,btn,croppedText,footer});return}
   if(configuring&&api.controls){drawControls({txt,btn,sub,footer});return}
   if(ready){
    if(bitmap){const scale=Math.min(716/bitmap.width,440/bitmap.height);ctx.drawImage(bitmap,390-bitmap.width*scale/2,317-bitmap.height*scale/2,bitmap.width*scale,bitmap.height*scale)}
    else txt('Waiting for game frame…',390,310,27,'#b6d2d0',600,'center');
    croppedText(file?.name||'Game',776,113,270,22,'#e7f8f6',650);
    btn('module:capture',playing?'Release':'Resume',775,148,278,66,true);
    btn('module:game-options',gameOptions?'Less':'⋯',775,229,278,52);
    if(gameOptions){
     btn('module:save','Save state',775,292,278,52);
     btn('module:restore','Load state',775,350,278,52);
     btn('module:stop','Close game',775,408,278,52);
     btn('module:controls','Controller',775,466,278,52);
    }
    if(status)footer(status);
   }else drawShelf(runtime&&!ready?{...shelf,loading:true,message:status,fetchingId:gameItemId||shelf.fetchingId}:shelf,{txt,btn,footer,ctx:ctx||{save(){},restore(){},beginPath(){},rect(){},clip(){},fill(){},stroke(){},fillRect(){},drawImage(){},roundRect(){return this}},zone:zone||(()=>{}),croppedText:croppedText||txt});
  }
 }
}
