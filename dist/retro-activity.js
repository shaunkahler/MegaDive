import {PAD,XR_CONTROLS,XR_PRESETS} from './input-router.js';
export const ROM_LIMIT=16*1024*1024;
const SYSTEMS=Object.freeze({nes:'nes',sfc:'snes',smc:'snes',gb:'gb',gbc:'gbc',gba:'gba',md:'segaMD',gen:'segaMD',smd:'segaMD'});
export function romCore(name){const ext=/^.+\.([a-z0-9]+)$/i.exec(String(name||''))?.[1].toLowerCase();return Object.hasOwn(SYSTEMS,ext)?SYSTEMS[ext]:null}
export function validateROM(file){const core=romCore(file?.name);if(!core)throw Error('Use NES, SNES, GB, GBC, GBA or Genesis ROM files (uncompressed).');if(!Number.isSafeInteger(file.size)||file.size<1||file.size>ROM_LIMIT)throw Error('ROM must be between 1 byte and 16 MiB');return core}
// Only explicit "Keep on device" writes a copy. Listing reads filenames only.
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
 let runtime=null,bitmap=null,file=null,core='',ready=false,playing=false,status='Select your own ROM. Cores load on demand.',timer=null,disposed=false,configuring=false,selectedControl='';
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
 // A picker belongs to the foreground activity. Closing it invalidates any
 // pending native read so it cannot replace a game after the user leaves.
 let picker=null;
 const storage=api.gameStore||(!api.deviceFiles&&typeof indexedDB!=='undefined'?gameStore:null);
 let saved=[],saving=false;
 async function listSaved(){
  if(!storage)return;
  try{saved=await storage('list');api.update()}catch{/* Browsing files still works without storage. */}
 }
 void listSaved();
 async function keepGame(){
  if(!file||!storage||saving)return;
  const current=file;saving=true;
  try{
   // Snapshot the bytes. A browser file reference may expire after the picker closes.
   const copy=new File([await current.arrayBuffer()],current.name);
   await storage('add',current.name,copy);
   await listSaved();
   if(file===current)update('Saved on this device.')
  }catch(e){if(file===current)update(e.name==='ConstraintError'?'That name is already saved.':'Could not save locally. Check browser storage.')}
  finally{saving=false;api.update()}
 }
 async function savedAction(p,cmd){
  if(p.busy)return;
  const [action,index]=cmd.split(':');
  const name=saved[Number(index)];if(!name)return;
  if(action==='forget'&&p.confirm!==name){p.confirm=name;api.update();return}
  p.busy=true;p.error='';api.update();
  try{
   if(action==='forget'){
    await storage('remove',name);await listSaved();
    if(picker!==p)return;
    p.confirm=null;p.busy=false;p.page=0;
    if(!saved.length)cancelPick();
    api.update()
   }else{
    const value=await storage('get',name);
    if(!value)throw Error('Saved copy unavailable. Choose the file again.');
    accept(p,value)
   }
  }catch(e){pickError(p,e)}
 }
 async function onlineList(p){
  p.busy=true;p.error='';api.update();
  try{const items=await api.onlineGames.list();if(picker!==p)return;p.items=Array.isArray(items)?items.filter(x=>romCore(x.name)&&x.size>0&&x.size<=ROM_LIMIT):[];p.page=0;p.busy=false;api.update()}catch(e){pickError(p,e)}
 }
 async function onlineRead(p,index){
  if(p.busy||p.selecting)return;const entry=p.items[index];if(!entry)return;
  p.busy=true;p.error='';api.update();
  try{accept(p,await api.onlineGames.read(entry))}catch(e){pickError(p,e)}
 }
 function openOnlineUpload(p){
  if(p.busy||p.selecting||!api.onlineGames.choose)return;
  p.selecting=true;p.error='';p.message='Choose games or ZIP.';api.update();
  try{
   p.cleanup=api.onlineGames.choose(files=>{
    if(picker!==p)return;
    const cleanup=p.cleanup;p.cleanup=null;cleanup?.();p.selecting=false;
    if(files?.length)void uploadOnline(p,files);
    else{p.message='';api.update()}
   },e=>{if(picker===p){p.error=e.message||'Choose files to upload.';api.update()}});
  }catch(e){p.selecting=false;pickError(p,e)}
 }
 async function uploadOnline(p,files){
  if(picker!==p||p.busy)return;
  const controller=new AbortController();
  p.cleanup=()=>controller.abort();p.busy=true;p.error='';p.message='Preparing upload…';api.update();
  try{
   const result=await api.onlineGames.upload(files,{signal:controller.signal,progress:text=>{if(picker===p){p.message=text;api.update()}}});
   if(picker!==p)return;
   p.cleanup=null;p.message=result.summary;
   await onlineList(p);
   if(picker!==p)return;
   if(result.errors?.length)p.error=result.summary+' · '+result.errors[0];
   api.update()
  }catch(e){if(picker===p){p.cleanup=null;pickError(p,e)}}
 }
 function drawOnline(p,{txt,btn,footer}){
  txt('Online library',45,117,29,'#fff',600);
  if(api.onlineGames.choose&&p.items.length)btn('module:upload-online','Upload',418,88,200,54,true);
  btn('module:refresh-online','Refresh',635,88,205,54);
  const n=p.page*5;
  p.items.slice(n,n+5).forEach((entry,i)=>btn('module:online-entry:'+(n+i),entry.name,45,165+i*72,990,60,true));
  if(n)btn('module:prev','Previous',45,545,200,54);
  if(n+5<p.items.length)btn('module:next','Next',830,545,200,54);
  if(!p.items.length&&!p.busy&&!p.selecting){
   if(api.onlineGames.choose)btn('module:upload-online','Upload games or ZIP',255,277,570,82,true);
   else txt('No online games yet',540,318,26,'#fff',600,'center');
  }
  footer(p.error||p.message||(p.busy?'Loading online games…':'Select a game to download and play.'));
 }
 function drawSaved(p,{txt,btn,footer}){
  txt('On this device',45,117,29,'#fff',600);
  const n=p.page*5;
  saved.slice(n,n+5).forEach((name,i)=>{
   const y=168+i*75;
   btn('module:saved:'+(n+i),name,45,y,756,62,true);
   btn('module:forget:'+(n+i),p.confirm===name?'Confirm':'Remove',814,y,228,62)
  });
  if(n)btn('module:prev','Previous',45,545,200,54);
  if(n+5<saved.length)btn('module:next','Next',830,545,200,54);
  footer(p.error||(p.busy?'Reading…':p.confirm?'Remove the saved copy? The original file stays on your device.':''))
 }

 function cancelPick(){
  const old=picker;picker=null;
  old?.cleanup?.();
 }
 function pickError(p,e){
  if(picker!==p)return;
  p.busy=false;p.error=e.message||'Could not read the file.';api.update()
 }
 function accept(p,value){
  if(picker!==p)return;
  try{
   if(p.state){
    if(!/\.state$/i.test(value.name))throw Error('Choose a matching .state file.');
    restore(value).catch(e=>update(e.message))
   }else load(value);
   cancelPick();api.update()
  }catch(e){pickError(p,e)}
 }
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
  try{accept(p,await api.deviceFiles.read(e))}
  catch(error){pickError(p,error)}
 }
 function openPicker(state){
  cancelPick();
  const p=picker={state,error:'',busy:false,items:[],page:0,dir:null};
  if(api.deviceFiles)return browse(p,'');
  api.update();
  // Keep the initial request on the same user gesture as the trigger.
  p.cleanup=api.pickLocal(state,f=>{
   if(picker!==p)return;
   if(f)accept(p,f);
   else if(api.immersive()){api.update()}
   else{cancelPick();api.update()}
  },e=>pickError(p,e));
 }
 function drawPicker({txt,btn,croppedText,footer}){
  const p=picker;
  const title=p.state?'Load state':'Choose ROM';
  btn('module:cancel-pick','Cancel',865,88,185,54);
  if(p.saved)return drawSaved(p,{txt,btn,footer});
  if(p.online)return drawOnline(p,{txt,btn,footer});
  if(api.deviceFiles){
   const id=p.dir?.id||'';
   if(id)btn('module:up','Up',28,88,110,54);
   croppedText(title+' · '+(p.dir?.name||'Files'),id?154:30,115,505,25,'#f3fffc',600);
   btn('module:refresh','Refresh',665,88,182,54);
   if(p.busy)txt('Reading…',540,328,28,'#fff',600,'center');
   else if(!p.items.length){
    txt(p.state?'No save states here':'No supported ROMs here',540,284,32,'#fff',650,'center');
    txt(id?'Go up to try another folder.':'Grant a folder in Android setup, then refresh.',540,348,24,'#fff',550,'center')
   }else{
    const n=p.page*6;
    p.items.slice(n,n+6).forEach((e,i)=>btn('module:entry:'+(n+i),(e.directory?'Folder  /  ':'')+e.name,55,165+i*62,970,55,!e.directory));
    if(n>0)btn('module:prev','Previous',55,544,205,54);
    if(n+6<p.items.length)btn('module:next','Next',820,544,205,54);
   }
   footer(p.error||(p.dir?.truncated?'Showing the first 500 entries.':p.state?'Choose a matching .state file.':'Uncompressed ROMs up to 16 MiB.'))
  }else{
   const xr=api.immersive();
   txt(title,540,184,36,'#fff',650,'center');
   if(xr){
    txt('If the file picker stays hidden, browse outside VR.',540,271,26,'#fff',550,'center');
    btn('module:flat-pick','Exit VR to browse',291,324,498,74,true);
    txt('Select Enter VR to return with the game loaded.',540,463,24,'#fff',550,'center')
   }
   if(p.error)txt(p.error,540,532,23,'#ffd7ba',650,'center');
  }
 }
 function restore(value){
  if(!ready||!value||!value.size||value.size>ROM_LIMIT)throw Error('Invalid state file');
  const local=runtime;release();
  return value.arrayBuffer().then(bytes=>{if(ready&&runtime===local)local.send('restore',{bytes},[bytes])})
 }
 function stopTimer(){clearTimeout(timer);timer=null}
 function release(){api.input.release(api.owner);playing=false;runtime?.send('mode',{playing:false})}
 function destroy(){stopTimer();release();runtime?.close();runtime=null;bitmap?.close?.();bitmap=null;file=null;ready=false;core=''}
 function update(text){status=text;api.update()}
 function load(rom){
  const type=validateROM(rom);destroy();file=rom;core=type;update('Loading '+rom.name+'…');let local;
  local=api.isolate('./retro-frame.html',m=>{
   if(runtime!==local||disposed)return;
   if(m.type==='hello'){local.send('init',{file:rom,core});update('Starting '+core+' emulator…');return}
   if(m.type==='stage'&&!ready){update(String(m.message).slice(0,100));return}
   if(m.type==='ready'){ready=true;stopTimer();local.send('mode',{playing:false});update('Ready. Capture controls to play.');return}
   if(m.type==='frame'){
    local.send('frameAck');
    const image=m.image;if(!image||typeof image.close!=='function'||image.width>640||image.height>480||image.width<1||image.height<1){image?.close?.();return}
    bitmap?.close?.();bitmap=image;api.update();return
   }
   if(m.type==='error'){stopTimer();release();ready=false;runtime=null;local.close();bitmap?.close?.();bitmap=null;update('Emulator: '+String(m.message||'Unable to start').slice(0,160));return}
   if(m.type==='state'&&m.bytes instanceof ArrayBuffer&&m.bytes.byteLength<=ROM_LIMIT){api.download(new Blob([m.bytes]),(rom.name||'game')+'.state');update('Save state exported.')}
  });
  runtime=local;timer=setTimeout(()=>{if(runtime===local&&!ready){destroy();update('Core did not start. Check your connection and ROM, then retry.')}},90000);
 }
 function capture(){
  if(!ready)throw Error('Load a ROM first');
  api.input.capture(api.owner,mask=>runtime?.send('input',{mask}),()=>{playing=false;status='Paused';runtime?.send('mode',{playing:false});api.update()});
  playing=true;runtime?.send('mode',{playing:true});update('Right grip or Esc to pause.');
 }
 return {
  action(cmd,value){
   if(cmd==='cancel-pick'){cancelPick();api.update();return}
   if(picker){
    const p=picker;
    if(p.online){
     if(cmd==='upload-online')return openOnlineUpload(p);
     if(cmd==='refresh-online'&&!p.busy&&!p.selecting){p.message='';return onlineList(p)}
     if(cmd==='prev'||cmd==='next'){p.page=Math.max(0,Math.min(Math.max(0,Math.ceil(p.items.length/5)-1),p.page+(cmd==='prev'?-1:1)));api.update();return}
     if(cmd.startsWith('online-entry:'))return onlineRead(p,Number(cmd.slice(13)));
     return
    }
    if(p.saved){
     if(cmd==='prev'||cmd==='next'){p.page=Math.max(0,Math.min(Math.ceil(saved.length/5)-1,p.page+(cmd==='prev'?-1:1)));p.confirm=null;api.update();return}
     if(cmd.startsWith('saved:')||cmd.startsWith('forget:'))return savedAction(p,cmd);
     return
    }
    if(cmd==='flat-pick'&&api.immersive())return api.leaveVR().then(()=>api.update()).catch(e=>pickError(p,e));
    if(cmd==='up')return browse(p,p.dir?.parent||'');
    if(cmd==='refresh')return browse(p,p.dir?.id||'');
    if(cmd.startsWith('entry:'))return readEntry(p,p.items[Number(cmd.slice(6))]);
    if(cmd==='prev'||cmd==='next'){p.page=Math.max(0,Math.min(Math.ceil(p.items.length/6)-1,p.page+(cmd==='prev'?-1:1)));api.update()}
    return
   }
   if(cmd==='online-library'&&api.onlineGames){picker={online:true,page:0,items:[],busy:false,error:''};return onlineList(picker)}
   if(cmd==='library'&&saved.length){picker={saved:true,page:0};api.update();return}
   if(cmd==='keep')return keepGame();
   if(cmd==='controls'){if(!api.controls)return;release();configuring=true;selectedControl='';api.update();return}
   if(cmd==='controls-done'){configuring=false;selectedControl='';api.update();return}
   if(cmd.startsWith('preset:')){const name=cmd.slice(7);if(configuring&&Object.hasOwn(XR_PRESETS,name)){api.controls.set({...XR_PRESETS[name]});selectedControl='';update('Controller preset saved.')}return}
   if(cmd.startsWith('remap:')){const key=cmd.slice(6);if(configuring&&XR_CONTROLS.some(c=>c[0]===key)){selectedControl=key;api.update()}return}
   if(cmd.startsWith('bind:')){const val=Number(cmd.slice(5));if(configuring&&selectedControl&&Number.isInteger(val)&&val>=-1&&val<=15)setBinding(selectedControl,val);return}
   if(cmd==='choose')return openPicker(false);
   if(cmd==='rom')return load(value);
   if(cmd==='capture')return playing?release():capture();
   if(cmd==='stop'){destroy();update('Game closed. Select another ROM.');return}
   if(cmd==='save'){if(ready)runtime.send('save');return}
   if(cmd==='restore'){if(!ready)throw Error('Load the matching ROM first');return openPicker(true)}
   if(cmd==='state')return restore(value);
  },
  park(){cancelPick();release();configuring=false;selectedControl=''},close(){cancelPick();disposed=true;destroy()},phase(){return playing?'foreground':ready?'suspended':undefined},
  drawGame(ctx){
    if(!bitmap){
      ctx.save();ctx.font='600 32px system-ui';ctx.textAlign='center';ctx.strokeStyle='#10263a';ctx.lineWidth=6;
      ctx.strokeText('Starting game…',540,324);ctx.fillStyle='#fff';ctx.fillText('Starting game…',540,324);ctx.restore();return
    }
    const scale=Math.min(1076/bitmap.width,644/bitmap.height);
    const w=bitmap.width*scale,h=bitmap.height*scale;
    ctx.imageSmoothingEnabled=false;ctx.drawImage(bitmap,(1080-w)/2,(648-h)/2,w,h)
  },
  draw({txt,btn,sub,footer,roundRect,ctx,croppedText}){
   if(picker){drawPicker({txt,btn,croppedText,footer});return}
   if(configuring&&api.controls){drawControls({txt,btn,sub,footer});return}
   if(ready||bitmap){

    if(bitmap){const scale=Math.min(716/bitmap.width,440/bitmap.height);ctx.drawImage(bitmap,390-bitmap.width*scale/2,317-bitmap.height*scale/2,bitmap.width*scale,bitmap.height*scale)}
    else txt('Waiting for game frame…',390,310,27,'#b6d2d0',600,'center');
    croppedText(file?.name||'Game',776,113,270,22,'#e7f8f6',650);
    btn('module:capture',playing?'Release':'Play game',775,148,278,66,true);
    btn('module:save','Save state',775,229,278,60);
    btn('module:restore','Load state',775,304,278,60);
    btn('module:stop','Close game',775,379,278,60);
    btn('module:controls','Controller setup',775,448,278,56);
    if(storage&&file&&!saved.includes(file.name))btn('module:keep',saving?'Saving…':'Keep on device',775,518,278,56);
    else sub('Grip right / Esc',776,528,19);
    footer(status);
   }else{

    txt('NES · SNES · Game Boy · GBA · Genesis',540,220,26,'#b6d2d0',600,'center');
    btn('module:choose',file?'Choose another ROM':'Choose ROM file',290,280,500,84,true);
    btn('module:controls','Controller setup',290,378,api.onlineGames?240:500,64);
    if(api.onlineGames)btn('module:online-library','Online library',548,378,242,64,true);
    if(file){
     btn('module:stop',runtime&&timer?'Cancel loading':'Close game',214,454,316,56);
     if(storage&&!saved.includes(file.name))btn('module:keep',saving?'Saving…':'Keep on device',540,454,326,56);
    }else if(saved.length)btn('module:library','On this device',290,456,500,64);
    if(file||status!=='Select your own ROM. Cores load on demand.')croppedText(status,80,557,920,24,'#fff',600);
   }
  }
 }
}
