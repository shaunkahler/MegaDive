export const ROM_LIMIT=16*1024*1024;
const SYSTEMS=Object.freeze({nes:'nes',sfc:'snes',smc:'snes',gb:'gb',gbc:'gbc',gba:'gba',md:'segaMD',gen:'segaMD',smd:'segaMD'});
export function romCore(name){const ext=String(name||'').split('.').pop().toLowerCase();return SYSTEMS[ext]||null}
export function validateROM(file){const core=romCore(file?.name);if(!core)throw Error('Use NES, SNES, GB, GBC, GBA or Genesis ROM files (uncompressed).');if(!Number.isSafeInteger(file.size)||file.size<1||file.size>ROM_LIMIT)throw Error('ROM must be between 1 byte and 16 MiB');return core}
export function createActivity(api){
 let runtime=null,bitmap=null,file=null,core='',ready=false,playing=false,status='Select your own ROM. Cores load on demand.',timer=null,disposed=false;
 function stopTimer(){clearTimeout(timer);timer=null}
 function release(){api.input.release(api.owner);playing=false;runtime?.send('mode',{playing:false})}
 function destroy(){stopTimer();release();runtime?.close();runtime=null;bitmap?.close?.();bitmap=null;file=null;ready=false;core=''}
 function update(text){status=text;api.update()}
 function load(rom){
  const type=validateROM(rom);destroy();file=rom;core=type;update('Loading emulator…');let local;
  local=api.isolate('./retro-frame.html',m=>{
   if(runtime!==local||disposed)return;
   if(m.type==='hello'){local.send('init',{file:rom,core});return}
   if(m.type==='ready'){ready=true;stopTimer();local.send('mode',{playing:false});update('Ready. Capture controls to play.');return}
   if(m.type==='frame'){
    local.send('frameAck');
    const image=m.image;if(!image||typeof image.close!=='function'||image.width>640||image.height>480||image.width<1||image.height<1){image?.close?.();return}
    bitmap?.close?.();bitmap=image;api.update();return
   }
   if(m.type==='error'){stopTimer();release();ready=false;update('Emulator: '+String(m.message||'Unable to start').slice(0,160));return}
   if(m.type==='state'&&m.bytes instanceof ArrayBuffer&&m.bytes.byteLength<=ROM_LIMIT){api.download(new Blob([m.bytes]),(rom.name||'game')+'.state');update('Save state exported.')}
  });
  runtime=local;timer=setTimeout(()=>{if(runtime===local&&!ready){destroy();update('Core did not start. Check your connection and ROM, then retry.')}},90000);
 }
 function capture(){
  if(!ready)throw Error('Load a ROM first');
  api.input.capture(api.owner,mask=>runtime?.send('input',{mask}),()=>{playing=false;runtime?.send('mode',{playing:false});api.update()});
  playing=true;runtime?.send('mode',{playing:true});update('Game controls active · right grip / Escape to return.');
 }
 return {
  action(cmd,value){
   if(cmd==='choose')return api.chooseROM();
   if(cmd==='rom')return load(value);
   if(cmd==='capture')return playing?release():capture();
   if(cmd==='stop'){destroy();update('Game closed. Select another ROM.');return}
   if(cmd==='save'){if(ready)runtime.send('save');return}
   if(cmd==='restore'){if(!ready)throw Error('Load the matching ROM first');return api.chooseState()}
   if(cmd==='state'){if(!ready||!value||!value.size||value.size>ROM_LIMIT)throw Error('Invalid state file');const local=runtime;release();return value.arrayBuffer().then(bytes=>{if(ready&&runtime===local)local.send('restore',{bytes},[bytes])})}
  },
  park(){release()},close(){disposed=true;destroy()},phase(){return playing?'foreground':ready?'suspended':undefined},
  draw({txt,btn,sub,footer,roundRect,ctx,croppedText}){
   if(ready||bitmap){
    roundRect(25,90,730,454,12,'#071923','#345561');
    if(bitmap){const scale=Math.min(716/bitmap.width,440/bitmap.height);ctx.drawImage(bitmap,390-bitmap.width*scale/2,317-bitmap.height*scale/2,bitmap.width*scale,bitmap.height*scale)}
    else txt('Waiting for game frame…',390,310,27,'#b6d2d0',600,'center');
    croppedText(file?.name||'Game',776,113,270,22,'#e7f8f6',650);
    btn('module:capture',playing?'Release':'Play game',775,148,278,66,true);
    btn('module:save','Save state',775,229,278,60);
    btn('module:restore','Load state',775,304,278,60);
    btn('module:stop','Close game',775,379,278,60);
    sub('Grip right / Esc',776,485,19);
    footer(status);
   }else{
    txt('Retro game library',540,158,40,'#e7f8f6',750,'center');
    txt('NES · SNES · Game Boy · GBA · Genesis',540,220,26,'#b6d2d0',600,'center');
    btn('module:choose',file?'Choose another ROM':'Choose ROM file',290,280,500,84,true);
    if(file)btn('module:stop','Cancel loading',390,380,300,65);
    sub('Uses Libretro cores. No games or BIOS are bundled.',95,500,25);footer(status);
   }
  }
 }
}
