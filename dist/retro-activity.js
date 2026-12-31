import {PAD,XR_CONTROLS,XR_PRESETS} from './input-router.js';
export const ROM_LIMIT=16*1024*1024;
const SYSTEMS=Object.freeze({nes:'nes',sfc:'snes',smc:'snes',gb:'gb',gbc:'gbc',gba:'gba',md:'segaMD',gen:'segaMD',smd:'segaMD'});
export function romCore(name){const ext=String(name||'').split('.').pop().toLowerCase();return SYSTEMS[ext]||null}
export function validateROM(file){const core=romCore(file?.name);if(!core)throw Error('Use NES, SNES, GB, GBC, GBA or Genesis ROM files (uncompressed).');if(!Number.isSafeInteger(file.size)||file.size<1||file.size>ROM_LIMIT)throw Error('ROM must be between 1 byte and 16 MiB');return core}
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
  api.input.capture(api.owner,mask=>runtime?.send('input',{mask}),()=>{playing=false;status='Paused';runtime?.send('mode',{playing:false});api.update()});
  playing=true;runtime?.send('mode',{playing:true});update('Right grip or Esc to pause.');
 }
 return {
  action(cmd,value){
   if(cmd==='controls'){if(!api.controls)return;release();configuring=true;selectedControl='';api.update();return}
   if(cmd==='controls-done'){configuring=false;selectedControl='';api.update();return}
   if(cmd.startsWith('preset:')){const name=cmd.slice(7);if(configuring&&Object.hasOwn(XR_PRESETS,name)){api.controls.set({...XR_PRESETS[name]});selectedControl='';update('Controller preset saved.')}return}
   if(cmd.startsWith('remap:')){const key=cmd.slice(6);if(configuring&&XR_CONTROLS.some(c=>c[0]===key)){selectedControl=key;api.update()}return}
   if(cmd.startsWith('bind:')){const val=Number(cmd.slice(5));if(configuring&&selectedControl&&Number.isInteger(val)&&val>=-1&&val<=15)setBinding(selectedControl,val);return}
   if(cmd==='choose')return api.chooseROM();
   if(cmd==='rom')return load(value);
   if(cmd==='capture')return playing?release():capture();
   if(cmd==='stop'){destroy();update('Game closed. Select another ROM.');return}
   if(cmd==='save'){if(ready)runtime.send('save');return}
   if(cmd==='restore'){if(!ready)throw Error('Load the matching ROM first');return api.chooseState()}
   if(cmd==='state'){if(!ready||!value||!value.size||value.size>ROM_LIMIT)throw Error('Invalid state file');const local=runtime;release();return value.arrayBuffer().then(bytes=>{if(ready&&runtime===local)local.send('restore',{bytes},[bytes])})}
  },
  park(){release();configuring=false;selectedControl=''},close(){disposed=true;destroy()},phase(){return playing?'foreground':ready?'suspended':undefined},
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
    sub('Grip right / Esc',776,528,19);
    footer(status);
   }else{

    txt('NES · SNES · Game Boy · GBA · Genesis',540,220,26,'#b6d2d0',600,'center');
    btn('module:choose',file?'Choose another ROM':'Choose ROM file',290,280,500,84,true);
    btn('module:controls','Controller setup',290,378,500,64);
    if(file)btn('module:stop','Cancel loading',390,454,300,54);
    if(file||status!=='Select your own ROM. Cores load on demand.')footer(status);
   }
  }
 }
}
