import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createActivity} from '../dist/retro-activity.js';
import {InputRouter,XR_PRESETS,xrPad,PAD} from '../dist/input-router.js';

const require=createRequire(import.meta.url);

function createWorldHarness(){
 const core=require('../dist/platform-core.js');
 const {createCreatorUI}=require('../dist/creator-ui.js');
 const {createMediaScreen}=require('../dist/media-screen.js');
 const activityCore=require('../dist/activity-core.js');
 const activityUI=require('../dist/activity-ui.js');
 const modules=require('../dist/activity-modules.js');
 const input=require('../dist/input-router.js');
 const isolated=require('../dist/isolated-runtime.js');
 const widget=require('../dist/soundcloud-widget.js');
 const source=readFileSync(new URL('../dist/world.js',import.meta.url),'utf8').replace(/^import .*;s*$/gm,'');

 const opens=[],fullscreenCalls=[],mediaSetCalls=[],mediaClearCalls=[],dirtyCalls=[],drawTexts=[],drawImages=[];
 let sessionEnds=0,xrSession=null;
 const no=()=>{};
 const gl=new Proxy({},{get(_,k){return typeof k==='string'&&k===k.toUpperCase()?1:()=>({})}});
 const ctx=new Proxy({},{get(_,k){
  if(k==='drawImage')return (...a)=>drawImages.push(a);
  if(k==='fillText'||k==='strokeText')return (t,...rest)=>drawTexts.push(String(t));
  return no;
 }});
 const els=new Map();
 const makeEl=()=>{
  const handlers=new Map();
  return {
   style:{},hidden:true,value:'',childNodes:[{textContent:''}],textContent:'',
   classList:{add:no,remove:no,toggle:no,contains:()=>false},
   addEventListener:(t,h)=>{const a=handlers.get(t)||[];a.push(h);handlers.set(t,a)},
   removeEventListener:no,
   fire:(t,ev={})=>{for(const h of handlers.get(t)||[])h({preventDefault:no,...ev})},
   setAttribute:no,clientWidth:1200,clientHeight:800,
   getContext:k=>k==='webgl2'?gl:ctx,
   requestFullscreen:()=>{fullscreenCalls.push(1);return Promise.resolve()}
  };
 };
 const winHandlers=new Map();
 const document={
  body:makeEl(),documentElement:makeEl(),hidden:false,activeElement:null,fullscreenElement:null,
  getElementById:id=>{if(!els.has(id))els.set(id,makeEl());return els.get(id)},
  createElement:makeEl,addEventListener:no
 };
 const windowObj={
  addEventListener:(t,h)=>{const a=winHandlers.get(t)||[];a.push(h);winHandlers.set(t,a)},
  removeEventListener:no,
  fire:(t,ev={})=>{for(const h of winHandlers.get(t)||[])h(ev)},
  open:(...a)=>opens.push(a)
 };

 const xrListeners=new Map();
 const fakeSession={
  visibilityState:'visible',
  inputSources:[],
  addEventListener:(t,h)=>{const a=xrListeners.get(t)||[];a.push(h);xrListeners.set(t,a)},
  fire:(t,ev={})=>{for(const h of xrListeners.get(t)||[])h(ev)},
  requestReferenceSpace:async()=>({}),
  end:async()=>{sessionEnds++;xrSession=null}
 };
 const navigatorObj={
  xr:{
   isSessionSupported:async mode=>mode==='immersive-vr',
   requestSession:async mode=>{assert.equal(mode,'immersive-vr');xrSession=fakeSession;return fakeSession}
  }
 };

 const runtime={
  switchWorld:id=>({blocks:[],bounds:21,spawn:[0,6],title:id,televisions:[]}),
  setPanel:no,markBoardDirty:no,markDockDirty:no,setLoop:no,render:no,loadObjects:no,selectObject:no,toast:no,
  startXR:async()=>{},setSimulationFrozen:no,
  setMedia:(source,pose,kind,slot)=>{mediaSetCalls.push({source,pose,kind,slot})},
  clearMedia:slot=>{mediaClearCalls.push(slot)},
  placeMedia:no,
  markMediaDirty:slot=>{dirtyCalls.push(slot)}
 };

 const context=vm.createContext({
  createSpatialRuntime:()=>runtime,
  ...require('../dist/radial-menu.js'),...require('../dist/lounge.js'),...require('../dist/spatial-controls.js'),
  ...core,...activityCore,...activityUI,...modules,...input,...isolated,...widget,
  createMediaScreen,createPhoneMedia:()=>({render:()=>false,hide:no}),createRadioView:()=>({render:()=>false,hide:no}),
  createCreatorUI,AssetLibrary:class{},
  panelRayHit:()=>null,summonPose:(head,yaw,d)=>({x:head[0]-Math.sin(yaw)*d,y:head[1],z:head[2]-Math.cos(yaw)*d,yaw,visible:true}),
  TurnController:class{reset(){}update(){return 0}},turnAroundHead:no,
  WORLDS:[{id:'coast',title:'The overlook',description:'Coast'}],
  console,document,window:windowObj,location:{hostname:'example.test',protocol:'https:',hash:'',pathname:'/',search:''},
  history:{replaceState:no},sessionStorage:{getItem:()=>null,setItem:no},localStorage:{getItem:()=>null,setItem:no},
  URL,URLSearchParams,Math,Float32Array,Array,performance:{now:()=>10000},
  requestAnimationFrame:()=>1,cancelAnimationFrame:no,setInterval:no,clearTimeout:no,setTimeout:fn=>{fn();return 1},
  matchMedia:()=>({matches:false}),navigator:navigatorObj,AbortSignal,Blob,queueMicrotask,
  listOnline:async()=>[],readOnline:async()=>{throw Error('none')},uploadOnline:async()=>{throw Error('none')},
  createImageBitmap:async()=>({close:no}),
  fetch:async()=>({ok:false,json:async()=>({})})
 });
 vm.runInContext(source,context);
 return {
  run:x=>vm.runInContext(x,context),
  fakeSession,windowObj,document,opens,fullscreenCalls,mediaSetCalls,mediaClearCalls,dirtyCalls,drawTexts,drawImages,
  get sessionEnds(){return sessionEnds},
  get xrSession(){return xrSession}
 };
}

test('VR game pickers and actions never call session.end(), window.open(), or requestFullscreen()',async()=>{
 const h=createWorldHarness();
 await h.run('enterVR()');
 assert.equal(h.run('!!session'),true);

 // 1. pickOnlineFiles in VR stays in VR and reports in-world error
 let onlineErr=null;
 h.run('pickOnlineFiles(()=>{},e=>{globalThis.__oe=e})');
 await new Promise(r=>setImmediate(r));
 onlineErr=h.run('globalThis.__oe');
 assert.match(onlineErr.message,/unavailable inside VR/i);
 assert.equal(h.sessionEnds,0);

 // 2. pickMedia in VR stays in VR and calls done([])
 h.run('pickMedia(false,f=>{globalThis.__pm=f},()=>{})');
 await new Promise(r=>setImmediate(r));
 assert.equal(h.run('Array.isArray(globalThis.__pm)&&globalThis.__pm.length===0'),true);
 assert.equal(h.sessionEnds,0);

 // 3. pickLocal in VR stays in VR and calls done(null) without touching native file chooser
 h.run('pickLocal(false,f=>{globalThis.__pl=f},()=>{})');
 await new Promise(r=>setImmediate(r));
 assert.equal(h.run('globalThis.__pl'),null);
 assert.equal(h.sessionEnds,0);

 // 4. requestFlatFullscreen in VR is blocked
 assert.equal(h.run('requestFlatFullscreen(false)'),false);
 assert.equal(h.fullscreenCalls.length,0);
 assert.equal(h.opens.length,0);
 assert.equal(h.sessionEnds,0);

 // 5. retro-activity link-folder in VR stays in VR
 let left=0;
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){},immersive:()=>true,leaveVR:async()=>{left++},chooseDirectory:async()=>{throw Error('should not call')}});
 await game.action('link-folder');
 assert.equal(left,0);
 game.close();
});

test('VR game launch paints in-world TV status during loading/waiting/error and only renders & captures after first real frame',async()=>{
 const h=createWorldHarness();
 await h.run('enterVR()');

 // Wire a fake retro module into modules so world.js syncScreenSurface + frameLoop + select run end-to-end
 let recv=null;const sent=[];
 const input=h.run('gameInput');
 const retroMod=createActivity({
  owner:'md.retro',input,immersive:()=>h.run('!!session'),phoneLayout:()=>false,update(){},
  isolate(path,cb){recv=cb;return {send:(type,data)=>sent.push({type,data}),close(){}}}
 });
 h.run('modules.entries.set("md.retro",{foreground:true,module:null,error:"",closed:false})');
 h.run('modules.entries.get("md.retro")').module=retroMod;

 // Launch ROM in VR
 const rom=new File(['romdata'],'SuperTest.nes');
 retroMod.action('rom',rom);
 assert.equal(retroMod.gameStatus().stage,'loading');
 h.run('syncScreenSurface()');
 assert.equal(h.run('gameMedia.kind()'),'game');
 assert(h.drawTexts.some(t=>/Starting game/i.test(t)));

 // Boot hello -> sends init with immersive:true and unlockAudio
 recv({type:'hello'});
 assert(sent.some(m=>m.type==='init'&&m.data.immersive===true));
 assert(sent.some(m=>m.type==='unlockAudio'));

 // Core ready -> waits for first real frame (NOT running yet, NOT captured yet)
 recv({type:'ready'});
 assert.equal(retroMod.gameStatus().stage,'waiting-frame');
 assert.equal(input.owner,null);
 h.drawTexts.length=0;
 h.run('syncScreenSurface()');
 assert(h.drawTexts.some(t=>/Waiting for first frame/i.test(t)));

 // XR frameLoop sends tick to retro-frame
 const ticksBefore=sent.filter(m=>m.type==='tick').length;
 h.run('frameLoop(10020,{getViewerPose:()=>({transform:{matrix:[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,1.6,0,1]}})})');
 const ticksAfter=sent.filter(m=>m.type==='tick').length;
 assert.equal(ticksAfter,ticksBefore+1);

 // First real frame arrives -> marks running, captures controller input, renders to TV CanvasTexture
 const img={width:256,height:240,close(){}};
 recv({type:'frame',image:img});
 assert.equal(retroMod.gameStatus().stage,'running');
 assert.equal(input.owner,'md.retro');
 h.drawImages.length=0;
 h.run('syncScreenSurface()');
 assert(h.drawImages.length>=1);
 assert.equal(h.run('gameMedia.kind()'),'game');

 // XR select triggers unlockAudio
 const unlocksBefore=sent.filter(m=>m.type==='unlockAudio').length;
 h.fakeSession.fire('select',{inputSource:{handedness:'right'},frame:{getViewerPose:()=>null}});
 assert.equal(sent.filter(m=>m.type==='unlockAudio').length,unlocksBefore+1);

 // Controller input routing (right-stick-free preset)
 input.sample(0,true); // arm
 const leftCtrl={gamepad:{axes:[0,0,-1,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}};
 const rightCtrl={gamepad:{axes:[0,0,0,0],buttons:Array.from({length:6},(_,i)=>({pressed:i===4,value:i===4?1:0}))}};
 const mask=xrPad(leftCtrl,rightCtrl,XR_PRESETS.accessible);
 assert(mask&(1<<PAD.LEFT));
 assert(mask&(1<<XR_PRESETS.accessible.rightA));
 input.sample(mask,false);
 assert(sent.some(m=>m.type==='input'&&m.data.mask===mask));

 // window.blur while XR session is visible must NOT release game focus
 h.windowObj.fire('blur');
 assert.equal(input.owner,'md.retro');

 // XR visibilitychange to 'visible' must NOT release game focus
 h.fakeSession.visibilityState='visible';
 h.fakeSession.fire('visibilitychange');
 assert.equal(input.owner,'md.retro');

 // Right grip releases game focus cleanly
 h.fakeSession.fire('squeeze',{inputSource:{handedness:'right'}});
 assert.equal(input.owner,null);

 // Emulator error in VR paints error message on the TV
 recv({type:'error',message:'Core failed to load'});
 assert.equal(retroMod.gameStatus().stage,'error');
 h.drawTexts.length=0;
 h.run('syncScreenSurface()');
 assert(h.drawTexts.some(t=>/Could not start game/i.test(t)));
 assert(h.drawTexts.some(t=>/Core failed to load/i.test(t)));

 retroMod.close();
});

test('retro-frame.html drives rAF via XR ticks, preserves WebGL drawingBuffer, resumes AudioContext, and auto-clicks start button',async()=>{
 const html=readFileSync(new URL('../dist/retro-frame.html',import.meta.url),'utf8');
 const [,script]=html.match(/<script>([\s\S]+?)<\/script>/);

 const posted=[],listeners=new Map(),createdContexts=[],glOptions=[];
 let nativeRafCalls=0,startButtonClicked=0,playCalls=0,bitmapCalls=0;
 let now=100;

 class FakeAudioContext{
  constructor(){this.state='suspended';this.resumes=0;createdContexts.push(this)}
  resume(){this.resumes++;this.state='running';return Promise.resolve()}
 }
 class FakeCanvas{
  constructor(){this.width=256;this.height=240;this.classList={contains:()=>false}}
  getContext(type,opts){
   if(/^webgl/i.test(type)){glOptions.push(opts);return {}}
   return {drawImage(){}}
  }
 }
 class FakeScript{set src(v){this._src=v}get src(){return this._src}}
 Object.defineProperty(FakeScript.prototype,'src',{configurable:true,enumerable:true,get(){return this._src},set(v){this._src=v}});

 const fakeStartBtn={className:'ejs_start_button',click(){startButtonClicked++}};
 const parentObj={postMessage:(msg)=>posted.push(msg)};
 const fakeWin={
  parent:parentObj,
  location:{href:'https://example.test/retro-frame.html'},
  navigator:{},
  performance:{now:()=>now},
  AudioContext:FakeAudioContext,
  HTMLCanvasElement:FakeCanvas,
  HTMLScriptElement:FakeScript,
  XMLHttpRequest:class{open(){}send(){}},
  fetch:async()=>new Response(new Uint8Array(1)),
  URL:Object.assign(class extends URL{}, {createObjectURL:()=>'blob:rom',revokeObjectURL(){}}),
  Blob,Response,Event,TextDecoder,Uint8Array,Map,Set,Array,Object,Number,String,Error,Promise,
  requestAnimationFrame:()=>{nativeRafCalls++;return 1},
  cancelAnimationFrame:()=>{},
  setInterval:()=>1,clearInterval:()=>{},setTimeout:()=>1,clearTimeout:()=>{},
  addEventListener:(t,h)=>{const a=listeners.get(t)||[];a.push(h);listeners.set(t,a)},
  createImageBitmap:async()=>({width:256,height:240,close(){bitmapCalls++}}),
  document:{
   head:{appendChild(){}},
   createElement:tag=>tag==='canvas'?new FakeCanvas():new FakeScript(),
   querySelector:sel=>sel.includes('ejs_start_button')?fakeStartBtn:new FakeCanvas()
  }
 };
 fakeWin.window=fakeWin;fakeWin.globalThis=fakeWin;
 vm.runInNewContext(script,fakeWin);

 assert.equal(posted[0].type,'hello');

 // 1. WebGL preserveDrawingBuffer is forced true even WITHOUT .ejs_canvas class
 const c=new FakeCanvas();
 c.getContext('webgl2',{alpha:false});
 assert.equal(glOptions[0].preserveDrawingBuffer,true);

 // 2. Send init with immersive:true
 const dispatch=data=>{for(const h of listeners.get('message')||[])h({source:parentObj,origin:'https://example.test',data:{protocol:'md-module-v1',...data}})};
 dispatch({type:'init',file:new Blob(['abc']),core:'nes',immersive:true});

 // 3. EJS_ready auto-clicks invisible .ejs_start_button
 fakeWin.EJS_ready();
 assert.equal(startButtonClicked,1);

 // 4. Emulator creates a suspended AudioContext and queues a rAF loop
 const ac=new fakeWin.AudioContext();
 assert.equal(ac.state,'suspended');
 let rafTicks=0;
 fakeWin.requestAnimationFrame(()=>{rafTicks++;fakeWin.requestAnimationFrame(()=>{rafTicks++})});
 // Native window.requestAnimationFrame was NOT called in immersive mode
 assert.equal(nativeRafCalls,0);

 // 5. XR tick messages drive the queued rAF callbacks
 dispatch({type:'tick',now:120});
 assert.equal(rafTicks,1);
 dispatch({type:'tick',now:125}); // throttled (<14ms)
 assert.equal(rafTicks,1);
 dispatch({type:'tick',now:140});
 assert.equal(rafTicks,2);

 // 6. unlockAudio resumes suspended AudioContext
 dispatch({type:'unlockAudio'});
 assert.equal(ac.state,'running');
 assert.equal(ac.resumes,1);

 // 7. EJS_onGameStart + mode playing + XR tick posts frames even with native rAF dead
 fakeWin.EJS_emulator={
  canvas:new FakeCanvas(),
  gameManager:{simulateInput(){}},
  play(){playCalls++},
  pause(){}
 };
 fakeWin.EJS_onGameStart();
 await new Promise(r=>setImmediate(r));
 dispatch({type:'frameAck'});
 dispatch({type:'mode',playing:true,direct:false,immersive:true});
 assert.equal(playCalls,1);
 now=200;
 dispatch({type:'tick',now:200});
 await new Promise(r=>setImmediate(r));
 const frames=posted.filter(m=>m.type==='frame');
 assert(frames.length>=2,'expected frames to keep flowing via XR ticks');
});
