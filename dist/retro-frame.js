// Pinned EmulatorJS 4.2.3 with Libretro cores. This script runs ONLY in an
// opaque sandbox, with no parent/native capabilities and no persistence.
(()=>{
 const PROTOCOL='md-module-v1',CDN='https://cdn.emulatorjs.org/4.2.3/data/',MAX=16*1024*1024;
 // No same-origin scripting. EJS 4.2.3 reads the storage accessor before its
 // disable flag; prevent SecurityError in opaque sandbox and keep it ephemeral.
 try{Object.defineProperty(window,'localStorage',{value:null,configurable:true})}catch{}
 try{Object.defineProperty(window,'indexedDB',{value:null,configurable:true})}catch{}
 // EJS 4.2.3 unconditionally mounts IDBFS even with databases disabled.
 // Its explicitly exported manager is patched to use the default in-memory FS.
 let managerClass;
 Object.defineProperty(window,'EJS_GameManager',{configurable:true,get(){return managerClass},set(C){
  managerClass=C;C.prototype.mountFileSystems=async function(){this.mkdir('/data');this.mkdir('/data/saves')}
 }});
 // Only the shell's routed controller input is accepted.
 try{Object.defineProperty(navigator,'getGamepads',{value:()=>[],configurable:true})}catch{}
 // Canvas frame copying requires a stable drawing buffer between renders.
 const getContext=HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext=function(type,options){return getContext.call(this,type,this.classList.contains('ejs_canvas')&&/^webgl/.test(type)?{...options,preserveDrawingBuffer:true}:options)};
 let initialized=false,ready=false,playing=false,previous=0,busy=false,frameTimer,romURL='';
 const send=(type,data={},transfer=[])=>parent.postMessage({protocol:PROTOCOL,type,...data},'*',transfer);
 const error=e=>send('error',{message:String(e?.message||e||'Emulator failed').slice(0,160)});
 function apply(mask){
  const manager=window.EJS_emulator?.gameManager;if(!ready||!manager?.simulateInput)return;
  mask=Number(mask)&0xffff;const delta=mask^previous;
  for(let i=0;i<16;i++)if(delta&(1<<i))manager.simulateInput(0,i,(mask&(1<<i))?1:0);
  previous=mask
 }
 function play(next){
  if(!ready)return;if(!next)apply(0);
  playing=!!next;if(playing)window.EJS_emulator.play();else window.EJS_emulator.pause()
 }
 const copy=document.createElement('canvas'),ctx=copy.getContext('2d');
 async function frame(){
  if(!ready||busy)return;
  const source=window.EJS_emulator?.canvas;if(!source?.width||!source?.height)return;
  busy=true;try{
   const scale=Math.min(1,640/source.width,480/source.height),w=Math.max(1,Math.round(source.width*scale)),h=Math.max(1,Math.round(source.height*scale));
   if(copy.width!==w||copy.height!==h){copy.width=w;copy.height=h}
   ctx.drawImage(source,0,0,w,h);
   const image=await createImageBitmap(copy);send('frame',{image},[image]);return
  }catch(e){busy=false;error(e)}
 }
 function init(file,core){
  if(initialized||!(file instanceof Blob)||file.size<1||file.size>MAX||!['nes','snes','gb','gbc','gba','segaMD'].includes(core))return;
  initialized=true;romURL=URL.createObjectURL(file);
  Object.assign(window,{EJS_player:'#game',EJS_core:core,EJS_pathtodata:CDN,EJS_gameUrl:romURL,EJS_gameName:String(file.name||'local-game').replace(/[^a-zA-Z0-9._-]/g,'_'),EJS_startOnLoaded:true,EJS_threads:false,EJS_disableDatabases:true,EJS_disableLocalStorage:true,EJS_AdUrl:'',EJS_onGameStart(){ready=true;play(false);send('ready');void frame();frameTimer=setInterval(()=>{if(playing)void frame()},40)}});
  const script=document.createElement('script');script.src=CDN+'loader.js';script.onerror=()=>error('Core loader unavailable');document.head.appendChild(script)
 }
 addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==new URL(location.href).origin||e.data?.protocol!==PROTOCOL)return;
  const m=e.data;
  try{
   if(m.type==='init')init(m.file,m.core);
   if(m.type==='frameAck')busy=false;
   if(m.type==='mode')play(m.playing===true);
   if(m.type==='input'&&playing)apply(m.mask);
   if(m.type==='save'&&ready){const a=window.EJS_emulator.gameManager.getState();if(a?.byteLength>0&&a.byteLength<=MAX){const bytes=new Uint8Array(a).buffer;send('state',{bytes},[bytes])}}
   if(m.type==='restore'&&ready&&m.bytes instanceof ArrayBuffer&&m.bytes.byteLength<=MAX){play(false);window.EJS_emulator.gameManager.loadState(new Uint8Array(m.bytes));void frame()}
  }catch(err){error(err)}
 });
 addEventListener('error',e=>error(e.error||e.message));addEventListener('unhandledrejection',e=>error(e.reason));
 addEventListener('pagehide',()=>{clearInterval(frameTimer);if(romURL)URL.revokeObjectURL(romURL)});
 send('hello')
})()
