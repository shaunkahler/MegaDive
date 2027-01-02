import {layoutWheel,wheelHit,drawWheel,PointerOwner} from './radial-menu.js';
import {createSpatialRuntime} from './spatial-runtime.js?v=2';
import {panelRayHit,summonPose,TurnController,turnAroundHead,flatHalfHeight,screenRectFits} from './spatial-controls.js';
import {WORLDS} from './world-layout.js?v=2';
import {seatedPose,standingPose,saveStandingPose,seatedMediaPose,hitFurniture,facingSeat,fitGamePicture,frameTelevision} from './lounge.js?v=2';
import {WorldCatalog,createSDK,createObject,decodeCatalog,worldSpec,FORMAT,clampScale} from './platform-core.js';
import {AssetLibrary} from './asset-library.js';
import {createCreatorUI} from './creator-ui.js';
import {ACTIVITY_FORMAT} from './activity-core.js';
import {createActivityUI,isActivityMode} from './activity-ui.js';
import {createMediaScreen} from './media-screen.js';
import {createPhoneMedia} from './phone-media.js';
import {createRadioView} from './radio-view.js';
import {listOnline,readOnline,uploadOnline} from './library-client.js';
import {ActivityModules} from './activity-modules.js';
import {createIsolatedRuntime} from './isolated-runtime.js';
import {createSoundCloudWidget} from './soundcloud-widget.js';
import {InputRouter,KEY_PAD,XR_PRESETS,normalizeXRBindings,thumbrestTouched,xrPad,xrGameNeutral,xrWorldNeutral,standardPad,keyboardPad,touchDirectionMask} from './input-router.js?v=2';
const $=id=>document.getElementById(id),canvas=$('world');
const add=(a,b)=>a.map((v,i)=>v+b[i]), sub=(a,b)=>a.map((v,i)=>v-b[i]), mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>mul(a,1/(Math.hypot(...a)||1)), clamp=(n,a,b)=>Math.min(Math.max(n,a),b);
function mm(a,b){const r=new Float32Array(16);for(let c=0;c<4;c++)for(let y=0;y<4;y++)r[c*4+y]=a[y]*b[c*4]+a[4+y]*b[c*4+1]+a[8+y]*b[c*4+2]+a[12+y]*b[c*4+3];return r}
function model(x,y,z,sx=1,sy=1,sz=1,yaw=0){const c=Math.cos(yaw),s=Math.sin(yaw);return new Float32Array([c*sx,0,-s*sx,0,0,sy,0,0,s*sz,0,c*sz,0,x,y,z,1])}
function camera(x,y,z,yaw,pitch=0){const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);return new Float32Array([cy,0,-sy,0,sy*sp,cp,cy*sp,0,sy*cp,-sp,cy*cp,0,x,y,z,1])}
function invRigid(m){const x=m[12],y=m[13],z=m[14];return new Float32Array([m[0],m[4],m[8],0,m[1],m[5],m[9],0,m[2],m[6],m[10],0,-(m[0]*x+m[1]*y+m[2]*z),-(m[4]*x+m[5]*y+m[6]*z),-(m[8]*x+m[9]*y+m[10]*z),1])}
function perspective(fov,aspect,near=.04,far=240){const f=1/Math.tan(fov/2);return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)/(near-far),-1,0,0,2*far*near/(near-far),0])}
function pos(m){return Array.from(m.slice(12,15))}
function forward(m){return [-m[8],-m[9],-m[10]]}

const board=document.createElement('canvas');board.width=1080;board.height=648;const ctx=board.getContext('2d');
const dockBoard=document.createElement('canvas');dockBoard.width=1080;dockBoard.height=112;const dockCtx=dockBoard.getContext('2d');
let runtime;
try{runtime=createSpatialRuntime(canvas,board,dockBoard)}catch(e){$('fatal').hidden=false;throw e}
let worldId='coast';
try{if(sessionStorage.getItem('megadive-world')==='studio')worldId='studio'}catch{}
let activeWorld=runtime.switchWorld(worldId),blocks=activeWorld.blocks;
let seated=null,tvAnchor=null,localViewer=null,needsSeatAnchor=false,screenMusic=false,gameAnchor=null,watchOverlay=false,gameCanvas=null,musicCanvas=null,lastGameFrame=null,lastGameStatusKey='',flatGameRect=null,freezePose=null,worldFrozen=false;
const panel={x:0,y:1.68,z:2.9,w:3.72,h:2.232,yaw:0,visible:true};
let wheelKey='home',wheelPage=0,wheel=null,wheelKeyboard=false;
const phoneLayout=()=>!session&&matchMedia('(pointer: coarse)').matches;
const phoneMedia=createPhoneMedia($('phone-media'),(cmd,value)=>{
 if(cmd==='back'){hidePanel();return}
 try{Promise.resolve(modules.immediate(activities?.active()?.app.id==='md.video'?'md.video':'md.retro',cmd,value)).catch(e=>creatorMessage(e.message))}catch(e){creatorMessage(e.message)}
});
const radioView=createRadioView($('radio-view'),(cmd,value)=>{
 if(cmd==='back'){hidePanel();return}
 try{Promise.resolve(modules.radioCommand(cmd,value)).catch(e=>creatorMessage(e.message))}catch(e){creatorMessage(e.message)}
});
const watchView=createRadioView($('watch-view'),(cmd,value)=>{
 if(cmd==='back'){closeWatchShelf();return}
 try{Promise.resolve(modules.watchCommand(cmd,value)).catch(e=>creatorMessage(e.message))}catch(e){creatorMessage(e.message)}
},{watch:true});
function closeWatchShelf(){if(watchOverlay){watchOverlay=false;modules.park('md.watch');drawBoard();return}hidePanel()}
function renderWatchSurface(){
 if(session){watchView.hide();return false}
 const watch=modules.get('md.watch')?.module;
 const foreground=watchOverlay||panel.visible&&boardMode==='activity'&&activities?.active()?.app.id==='md.watch';
 const model=foreground?watch?.radioView?.():watch?.radioDockView?.();
 const before=$('watch-view').hidden;const browsing=watchView.render(model,{docked:!foreground});
 if(before!==$('watch-view').hidden)refreshCapturedGame();return browsing;
}
function renderRadioSurface(){
 if(session){radioView.hide();return false}
 const radio=modules.get('md.radio')?.module;
 const foreground=panel.visible&&boardMode==='activity'&&activities?.active()?.app.id==='md.radio';
 return radioView.render(foreground?radio?.radioView?.():radio?.radioDockView?.(),{docked:!foreground});
}
function activeShelf(){
 const id=activities?.active()?.app.id;
 return panel.visible&&boardMode==='activity'&&(['md.retro','md.radio','md.watch','md.video'].includes(id))&&modules.shelfActive?.(id)?id:null
}
const radialKey=mode=>mode==='activities'?wheelKey:mode==='create'?'create':mode==='object'&&catalog.selected&&catalog.current.objects.some(o=>o.id===catalog.selected)?'object':null;
const pointers=new PointerOwner();
const pickWheel=(x,y)=>wheel&&wheelHit(wheel,x,y,hover);
let dockZones=[],headPose=null,needsXRSummon=false,lastScroll=0;
const turns=new TurnController();
let address='',addressKeys=false,symbols=false,shifted=false,zones=[],hover='',session=null,refSpace=null,baseHeight=0;
// Native companion serves this exact world on an authenticated loopback origin.
let bridgeToken='';
if(location.hostname==='127.0.0.1'&&location.protocol==='http:'){
  try{const fragment=new URLSearchParams(location.hash.slice(1));bridgeToken=fragment.get('md')||sessionStorage.getItem('megadive-bridge')||'';
    if(bridgeToken){sessionStorage.setItem('megadive-bridge',bridgeToken);if(location.hash)history.replaceState(null,'',location.pathname+location.search)}
  }catch{}
}
const spatial=!!bridgeToken;
const CATALOG_KEY='megadive-catalog-v1';
let savedCatalog=null;try{savedCatalog=decodeCatalog(localStorage.getItem(CATALOG_KEY))}catch{}
let catalog;
try{catalog=new WorldCatalog(savedCatalog)}catch{catalog=new WorldCatalog(null)}
if(!savedCatalog&&catalog.world(worldId))catalog.state.active=worldId;
let catalogReady=false,catalogRevision=0,saveTimer=null,saveQueue=Promise.resolve(),nativeSaved=false,latestCatalog='',catalogError='',sceneBase=worldId;
const assetStore=new AssetLibrary({native:spatial,headers:()=>bridgeHeaders()});
let navigation=null,grab=null,pendingMovement={x:0,z:0},fallbackVY=0,jumpHeld=false,flightBoost=false,notice='',noticeUntil=0,lastPoseSave=performance.now(),poseSignature='',faceState=new Map(),grabSuppress=new Map();
let creator,activities;

let walkSpeed=2.6,snapDegrees=30,turnMode="click",gameBindings={...XR_PRESETS.accessible},prefRevision=0,prefQueue=Promise.resolve();
try{gameBindings=normalizeXRBindings(JSON.parse(localStorage.getItem("megadive-game-bindings")||"null"))||gameBindings}catch{}
try{const pref=JSON.parse(sessionStorage.getItem('megadive-motion')||'{}');if([1.8,2.6,3.6].includes(pref.walkSpeed))walkSpeed=pref.walkSpeed;if([15,30,45].includes(pref.snapDegrees))snapDegrees=pref.snapDegrees;if(["click","rest","snap","smooth"].includes(pref.turnMode))turnMode=pref.turnMode}catch{}
let boardMode='activities',browserState={url:'',title:'',loading:false,error:''},browserFrame=null,frameSeq=0,
    bridgeError='',fetchingFrame=false,lastState=0,commandQueue=Promise.resolve(),frameRect=null,requestedURL='';
function bridgeHeaders(){return {Authorization:'Bearer '+bridgeToken}}
let deviceState=null,settingsMessage='',settingsFetchError='',devicePending=0,fileState={id:'',parent:'',name:'Files',entries:[]},filePage=0,fileBusy=false,fileError='',preview=null,previewImage=null,previewPage=0,fileRequest=0;
const FILES_PER_PAGE=7;
let wifiNetworks=[],wifiPage=0,wifiMessage='',wifiBusy=false,editor=null,editorError='',editorBusy=false,editPosition=0;
const browserMode=()=>panel.visible&&(boardMode==='page'||boardMode==='pageKeys');
function saveMotion(){
  const settings={world:worldId,walkSpeed,snapDegrees,turnMode,gameBindings};prefRevision++;
  try{sessionStorage.setItem('megadive-motion',JSON.stringify(settings));localStorage.setItem('megadive-game-bindings',JSON.stringify(gameBindings))}catch{}
  if(spatial)prefQueue=prefQueue.catch(()=>{}).then(()=>bridgePost('/api/preferences',settings)).catch(e=>{settingsMessage='Preferences not saved: '+e.message;if(boardMode==='settings')drawBoard()});
}
async function restorePreferences(){
  if(!spatial)return;
  const revision=prefRevision;
  try{
    const p=await bridgeGet('/api/preferences');
    if(revision!==prefRevision)return;
    if([1.8,2.6,3.6].includes(p.walkSpeed))walkSpeed=p.walkSpeed;
    if([15,30,45].includes(p.snapDegrees))snapDegrees=p.snapDegrees;
    if(['click','rest','snap','smooth'].includes(p.turnMode))turnMode=p.turnMode;
    if(normalizeXRBindings(p.gameBindings))gameBindings=normalizeXRBindings(p.gameBindings);
    if(!nativeSaved&&catalogRevision===0&&catalog.world(p.world)&&p.world!==worldId)activateWorld(p.world,false);
    drawBoard();
  }catch{}
}
function persistCatalog(serialized,reason){
  catalogRevision++;latestCatalog=serialized;
  try{localStorage.setItem(CATALOG_KEY,serialized)}catch(e){catalogError='Local browser storage full.'}
  if(spatial){
    clearTimeout(saveTimer);saveTimer=setTimeout(flushCatalog,350);
  }
  if(!catalogReady)return;
  if(!['Position','Settings','Asset tags','Import model','Add experience','Remove experience','Storage','Activities'].includes(reason))syncWorld();
  if(reason!=='Position')drawBoard();
}
function flushCatalog(){
  if(!spatial||!latestCatalog)return;const body=latestCatalog;
  saveQueue=saveQueue.catch(()=>{}).then(async()=>{const r=await fetch('/api/catalog',{method:'POST',headers:{...bridgeHeaders(),'Content-Type':'application/json'},body,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Native world save failed');catalogError=''}).catch(e=>{catalogError=e.message;creatorMessage(catalogError);drawBoard()});
}
async function restoreCatalog(){
  if(!spatial)return;
  const rev=catalogRevision;
  try{const saved=await bridgeGet('/api/catalog');if(saved.version===1&&rev===catalogRevision){catalog.restore(saved);nativeSaved=true;syncWorld(true);drawBoard()}}catch(e){catalogError='Native catalog unavailable: '+e.message;creatorMessage(catalogError);drawBoard()}
  await restorePreferences();
}
function syncWorld(force=false){
 if(!catalogReady)return;const doc=catalog.current,changed=force||worldId!==doc.id||sceneBase!==doc.base;
 if(changed){clearSeat();tvAnchor=null;gameAnchor=null;worldId=doc.id;sceneBase=doc.base;activeWorld=runtime.switchWorld(doc.base);blocks=activeWorld.blocks;activeWorld.spawn=[doc.spawn[0],doc.spawn[2]];const p=catalog.state.poses[doc.id];player={x:p?.x??doc.spawn[0],y:0,z:p?.z??doc.spawn[2],yaw:p?.yaw??0,pitch:p?.pitch??0};const d=Math.hypot(player.x,player.z);if(d>activeWorld.bounds){player.x*=activeWorld.bounds/d;player.z*=activeWorld.bounds/d}headPose=null;needsXRSummon=!!session;creator?.worldChanged();grab=null;fallbackVY=0;pendingMovement={x:0,z:0};}
 activeWorld.title=doc.title;activeWorld.spawn=[doc.spawn[0],doc.spawn[2]];
 runtime.loadObjects?.(doc,id=>assetStore.load(id));runtime.selectObject?.(creator?.state.editing?catalog.selected:'');
 if(changed){media.worldChanged();gameMedia.worldChanged();if(panel.visible&&!session)summonPanel()}
}
function creatorMessage(msg){notice=msg;noticeUntil=performance.now()+5000;const h=session&&headPose?headPose.position:[player.x,(player.y||0)+1.68,player.z];runtime.toast?.(msg,h,session&&headPose?headPose.heading:player.yaw);const e=$('platform-status');if(e)e.textContent=msg}
function pickImport(){if(spatial){switchBoard('files');creatorMessage('Choose a model, world or activity JSON file and select Import.')}else $('import-file').click()}
const ROM_EXT=/\.(nes|sfc|smc|gb|gbc|gba|md|gen|smd)$/i;
async function importRetroFile(file,state=false){
 activities.open('md.retro');await modules.action('md.retro',state?'state':'rom',file)
}
async function importBytes(bytes,name){
 if(ROM_EXT.test(name)||/\.state$/i.test(name)){await importRetroFile(new File([bytes],name),/\.state$/i.test(name));return}
  if(/\.glb$/i.test(name)){const a=await assetStore.put(bytes,name);catalog.asset(a);switchBoard('assets');creatorMessage('Imported '+a.name);return}
  if(/\.json$/i.test(name)){const value=JSON.parse(new TextDecoder().decode(bytes));if(value.format===ACTIVITY_FORMAT){activities.previewInstall(value);return}if(value.format!==FORMAT)throw Error('Choose a MegaDive world or activity JSON');catalog.importWorld(value);switchBoard('worlds');creatorMessage('Imported '+catalog.current.title);return}
  if(/\.html?$/i.test(name)){await openHTMLLab(new TextDecoder().decode(bytes),name);return}
  throw Error('Choose a GLB, MegaDive world/activity JSON, or standalone HTML file');
}
async function importAuthorized(){try{if(!preview)throw Error('Select a file');const r=await fetch('/api/import-file?id='+encodeURIComponent(preview.id),{headers:bridgeHeaders(),signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error((await r.json()).error||'Import failed');await importBytes(await r.arrayBuffer(),preview.name)}catch(e){creatorMessage(e.message)}}
function downloadWorld(doc){const blob=new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),el=document.createElement('a');el.href=url;el.download=doc.title.replace(/[^a-zA-Z0-9_-]+/g,'-')+'.megadive.json';document.body.appendChild(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);creatorMessage('Export requested')}
function requestNavigation(kind,value){navigation={kind,value};summonPanel('confirmnav')}
function acceptNavigation(){const n=navigation;navigation=null;if(!n)return;if(n.kind==='world'){activateWorld(n.value);switchBoard('worlds')}else if(n.kind==='browser'){summonPanel('address');navigateInWorld(n.value)}else openBrowser(n.value)}
function worldPlacement(kind){const h=session&&headPose?headPose.position:[player.x,1.68+(player.y||0),player.z],yaw=session&&headPose?headPose.heading:player.yaw;const y=kind==='portal'?1.3:kind==='vehicle'?.45:kind==='platform'?.18:kind==='light'?2.2:kind==='jetpack'?.8:.5;return [clamp(h[0]-Math.sin(yaw)*2.8,-activeWorld.bounds+1,activeWorld.bounds-1),y,clamp(h[2]-Math.cos(yaw)*2.8,-activeWorld.bounds+1,activeWorld.bounds-1)]}
async function aiRequest(data,signal){const r=await fetch('/api/ai',{method:'POST',headers:{...bridgeHeaders(),'Content-Type':'application/json'},body:JSON.stringify(data),signal});const value=await r.json();if(!r.ok)throw Error(value.error||'Local generation failed');return value}
async function askLocal(prompt,signal){const r=await fetch('/api/ai',{method:'POST',headers:{...bridgeHeaders(),'Content-Type':'application/json'},body:JSON.stringify({mode:'chat',port:catalog.state.settings.aiPort,model:catalog.state.settings.aiModel,prompt}),signal});const v=await r.json();if(!r.ok)throw Error(v.error||'Local AI request failed');return v}
async function openHTMLLab(source,name){
 if(session){creatorMessage('Exit VR to preview standalone HTML in the isolated 2D lab.');return}
 if(!spatial){creatorMessage('HTML lab requires the local APK; import a JSON world in the hosted preview.');return}
 if(source.length>240000)throw Error('HTML lab limit is 240 KB');
 const result=await bridgePost('/api/html-lab',{source});
 const lab=$('html-lab'),frame=$('html-lab-frame');$('html-lab-title').textContent=name;frame.src='/lab/'+result.id;lab.hidden=false;keys.clear();
}
catalog.onChange=persistCatalog;
creator=createCreatorUI(catalog,{
 native:spatial,draw:()=>drawBoard(),open:m=>switchBoard(m),hide:()=>hidePanel(),recenter:()=>summonPanel(),edit:(...args)=>beginEditor(...args),notify:creatorMessage,
 select:id=>runtime.selectObject?.(id),placement:worldPlacement,pose:()=>player,map:()=>runtime.map?.()||{bounds:activeWorld.bounds,blocks,objects:[]},metrics:()=>runtime.metrics?.()||{},
 createWorld:(title,base)=>{storePose();return catalog.create(title,base)},openWorld:id=>activateWorld(id),reloadWorld:()=>syncWorld(),home:()=>{reset();summonPanel()},
 importFile:pickImport,download:downloadWorld,requestNavigation,ai:aiRequest,browser:()=>focusBrowser(),jump:()=>jumpPlayer(),
 modeChanged:on=>{document.body.classList.toggle('editing',on);runtime.selectObject?.(on?catalog.selected:'')},
 hideObject:id=>runtime.hideObject?.(id),showObject:id=>runtime.showObject?.(id),spinObject:id=>runtime.spinObject?.(id),
 mount:o=>{if(seated)standSeat();player.x=o.position[0];player.z=o.position[2];player.y=.4;hidePanel()},dismount:()=>{player.y=0}
});
const media=createMediaScreen({
 native:spatial,createVideo:()=>document.createElement('video'),createCanvas:()=>document.createElement('canvas'),
 pose:()=>{const head=session&&headPose?headPose.position:[player.x,1.68+(player.y||0),player.z],yaw=session&&headPose?headPose.heading:player.yaw;
  if(tvAnchor&&tvAnchor!==gameAnchor)return {...tvAnchor.pose};if(seated&&tvAnchor!==gameAnchor)return seatedMediaPose(head,yaw);
  const angle=yaw-.63,p=summonPose(head,angle,4.6);return {...p,y:head[1]+.18,w:3.2,h:1.6,dockVisible:false}},
 set:(source,pose,kind)=>runtime.setMedia?.(source,pose,kind),clear:()=>runtime.clearMedia?.(),place:p=>runtime.placeMedia?.(p),dirty:()=>runtime.markMediaDirty?.(),
 browserFocused:browserMode,openBrowser:()=>focusBrowser(),openTV:()=>openScreenChoices(),
 stopBrowser:()=>{bridgeCommand('clear');requestedURL='';address='';releaseBrowserFrame();browserState={url:'',title:'',loading:false,error:''};if(browserMode())switchBoard('address')},
 notify:creatorMessage,update:()=>{if(activities?.active()?.app.id==='md.tv')drawBoard()}
});
// The game texture has its own resource slot, never replacing the TV video.
const gameMedia=createMediaScreen({
 createCanvas:()=>document.createElement('canvas'),pose:()=>{if(gameAnchor)return {...gameAnchor.pose};const h=session&&headPose?headPose.position:[player.x,1.68+(player.y||0),player.z],yaw=session&&headPose?headPose.heading:player.yaw;return seated?seatedMediaPose(h,yaw):{...summonPose(h,yaw,4.6),w:3.2,h:2.4,dockVisible:false}},
 set:(source,pose,kind)=>runtime.setMedia?.(source,pose,kind,'game'),clear:()=>runtime.clearMedia?.('game'),place:p=>runtime.placeMedia?.(p,'game'),dirty:()=>runtime.markMediaDirty?.('game'),browserFocused:()=>false,openTV:()=>openLibrary('game'),notify:creatorMessage
});
function openYouTubeURL(url){if(!spatial)throw Error('YouTube needs the Android companion');summonPanel('address');navigateInWorld(url)}
const mediaHost={status:media.status,playURL:raw=>{let url;try{url=new URL(raw)}catch{}if(url?.protocol==='https:'&&!url.username&&!url.password&&['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(url.hostname))return openYouTubeURL(url.href);media.playURL(raw);hidePanel()},chooseFile:()=>{$('video-file').click()},toggle:media.toggle,stop:media.stop,recenter:()=>{tvAnchor=null;media.recenter()},
 youtube:topic=>openYouTubeURL(topic?'https://www.youtube.com/results?search_query='+encodeURIComponent(topic):'https://www.youtube.com/'),
 browser:()=>focusBrowser()};
const gameKeys=new Set(),heldKeys=new Set();let touchMask=0;
const touchPointers=new Map(),directionPointers=new Set();
const touchButtons={up:4,down:5,left:6,right:7,b:0,a:8,y:1,x:9,start:3,select:2,l:10,r:11};
function setTouchPointer(id,mask){
 if(mask)touchPointers.set(id,mask);else touchPointers.delete(id);
 touchMask=0;for(const value of touchPointers.values())touchMask|=value;
 for(const [name,index] of Object.entries(touchButtons))$('retro-'+name).classList.toggle('retro-pressed',!!(touchMask&(1<<index)));
}
const gameInput=new InputRouter(owner=>{
  keys.clear();gameKeys.clear();touchPointers.clear();directionPointers.clear();touchMask=0;releaseStick();turns.reset();faceState.clear();endGrab(true);pendingMovement={x:0,z:0};fallbackVY=0;flightBoost=false;
  document.body.classList.toggle('game-focus',!!owner);$('retro-pad').hidden=!owner||!!session;$('retro-release').hidden=!owner||!!session;
  document.body.classList.toggle('flat-retro-focus',owner==='md.retro'&&!session);
  // The selected screen (or direct flat iframe) is the only game picture.
  // Keep the logical activity open, but clear its floating board.
  runtime.setPanel({...panel,visible:panel.visible&&owner!=='md.retro'});
  for(const name of ['up','down','left','right','a','b','x','y','l','r','start','select'])$('retro-'+name).classList.remove('retro-pressed');
  runtime.setSimulationFrozen?.(!!owner);
  if(owner==='md.retro'&&seated&&!gameAnchor)gameAnchor=facingSeat(seated,activeWorld.televisions).television||null;
  $('game-watch').hidden=owner!=='md.retro'||!!session;
  if(!owner&&watchOverlay){watchOverlay=false;modules.park('md.watch')}
  if(owner==='md.retro'&&!session)freezeWorldBackdrop();
  else clearWorldBackdrop();
  if(owner){hover='';runtime.setFurnitureCue?.(null);$('platform-status').textContent=''}
  drawBoard()
});
function freezeCanvas(){
 let freeze=$('world-freeze');
 if(!freeze){freeze=document.createElement('canvas');freeze.id='world-freeze';document.body.appendChild(freeze)}
 return freeze;
}
function freezeWorldBackdrop(){
 if(session)return;
 if(!freezePose)freezePose={...player};
 const viewW=canvas.clientWidth||1,viewH=canvas.clientHeight||1,viewport=canvas.getBoundingClientRect?.();
 const originX=viewport?.left||0,originY=viewport?.top||0;
 const box=el=>{const r=el?.getBoundingClientRect?.();return r&&r.width>0&&r.height>0?{left:r.left-originX,top:r.top-originY,width:r.width,height:r.height}:null};
 const groups=[box($('retro-direction')),box($('retro-buttons'))].filter(Boolean);
 const limit=groups.length?Math.min(...groups.map(r=>r.top)):(viewW<viewH ? .628*viewH-.16*viewW : .66*viewH);
 const blockers=[$('retro-release'),$('game-watch'),...(document.querySelectorAll?.('#radio-view:not([hidden]) .radio-corner:not([hidden]),#watch-view:not([hidden]) .radio-corner:not([hidden]),#radio-view:not([hidden]) .radio-dock-tools:not([hidden]),#watch-view:not([hidden]) .radio-dock-tools:not([hidden])')||[$('radio-view'),$('watch-view')])].map(box).filter(Boolean);
 const pose=gameAnchor?.pose,area=fitGamePicture(viewW,viewH,limit,blockers,pose?.w>0&&pose?.h>0?pose.w/pose.h:4/3);
 const framed=pose&&area?frameTelevision(pose,area,viewW,viewH):null;
 // This capture-only camera is separate from the saved seated/standing pose.
 // The same projected CRT rectangle is used by the live emulator.
 try{if(gameMedia.kind())gameMedia.stop();lastGameFrame=null;runtime.setFurnitureCue?.(null)}catch{}
 try{runtime.render(framed?.player||freezePose,0,false,[],performance.now(),framed?.viewOffset||null)}catch{}
 try{
  const freeze=freezeCanvas(),src=canvas;
  freeze.width=src.width||src.clientWidth||1;freeze.height=src.height||src.clientHeight||1;
  freeze.getContext?.('2d')?.drawImage?.(src,0,0);
 }catch{}
 worldFrozen=true;document.body.classList.add('world-frozen');
 const rect=framed?.rect||area;
 flatGameRect=screenRectFits(rect,viewW,viewH)?{...rect,left:rect.left+originX,top:rect.top+originY}:null;
}
function clearWorldBackdrop(){
 if(freezePose){player=freezePose;freezePose=null}
 worldFrozen=false;flatGameRect=null;document.body.classList.remove('world-frozen');
}
function downloadLocal(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name.replace(/[^a-zA-Z0-9._-]/g,'_');document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000)}
function pickLocal(state,done,fail){
 if(session){queueMicrotask(()=>done(null));return ()=>{}}
 const input=$('retro-input'),label=$('retro-select-label'),picker=$('retro-picker');
 label.textContent=state?'Choose .state file':'Browse device files';
 input.value='';picker.hidden=false;
 const change=()=>{
  const file=input.files?.[0];
  input.value='';
  done(file)
 };
 const cancel=()=>done(null);
 input.addEventListener('change',change);
 input.addEventListener('cancel',cancel);
 try{
  if(typeof input.showPicker==='function')input.showPicker();
  else input.click()
 }catch(error){
  // The real input is still reachable with a fresh tap outside immersive VR.
  fail(Error(session?'This browser needs a tap outside VR.':'Tap Browse to open your file picker.'))
 }
 return ()=>{
  input.removeEventListener('change',change);
  input.removeEventListener('cancel',cancel);
  input.value='';picker.hidden=true
 }
}
function pickOnlineFiles(done,fail){
 if(session){
  // Never exit immersive VR for a native file chooser; keep the user in-world.
  queueMicrotask(()=>fail(Error('File upload is unavailable inside VR. Choose a saved or online game from the shelf.')));
  return ()=>{}
 }
 const picker=$('online-picker'),input=$('online-input'),cancel=$('online-picker-cancel');
 input.value='';picker.hidden=false;
 let active=true;
 const finish=files=>{if(active)done(files)};
 const onChange=()=>{const files=Array.from(input.files||[]);input.value='';finish(files)};
 const onCancel=()=>finish([]);
 input.addEventListener('change',onChange);input.addEventListener('cancel',onCancel);cancel.addEventListener('click',onCancel);
 try{if(typeof input.showPicker==='function')input.showPicker();else input.click()}catch{ /* The visible input accepts a fresh tap. */ }
 return ()=>{active=false;input.removeEventListener('change',onChange);input.removeEventListener('cancel',onCancel);cancel.removeEventListener('click',onCancel);input.value='';picker.hidden=true}
}
function pickMedia(state,done,fail,mode='media'){
 if(session){
  // Never exit immersive VR for a native file chooser; let the shelf show its in-world notice.
  queueMicrotask(()=>done([]));
  return ()=>{}
 }
 const input=$('media-input'),picker=$('online-picker'),label=$('online-select'),cancel=$('online-picker-cancel');
 input.webkitdirectory=mode==='folder';
 input.accept=mode==='folder'?'':mode==='cover'?'image/png,image/jpeg,image/webp,image/gif,.png,.jpg,.jpeg,.webp,.gif':'.nes,.sfc,.smc,.gb,.gbc,.gba,.md,.gen,.smd,.zip,.mp4,.webm,.mkv,.mov,.m4v,.ogv,video/*';
 label.childNodes[0].textContent=mode==='folder'?'Import local game folder':mode==='cover'?'Choose cover art':'Choose games or videos';
 input.value='';picker.hidden=false;
 let active=true;
 const finish=files=>{if(active)done(files)};
 const onChange=()=>{const files=Array.from(input.files||[]);input.value='';finish(files)};
 const onCancel=()=>finish([]);
 input.addEventListener('change',onChange);input.addEventListener('cancel',onCancel);cancel.addEventListener('click',onCancel);
 try{if(typeof input.showPicker==='function')input.showPicker();else input.click()}catch{}
 return ()=>{active=false;input.removeEventListener('change',onChange);input.removeEventListener('cancel',onCancel);cancel.removeEventListener('click',onCancel);input.value='';input.webkitdirectory=false;picker.hidden=true}
}
const deviceFiles=spatial?{
 list:(id,offset=0)=>bridgeGet('/api/files?id='+encodeURIComponent(id)+'&offset='+offset),
 async readCover(id){const obj=await bridgeGet('/api/preview?id='+encodeURIComponent(id));return obj.kind==='image'?new Blob([Uint8Array.from(atob(obj.image),x=>x.charCodeAt(0))],{type:'image/jpeg'}):null},
 async read(entry){
  const res=await fetch('/api/import-file?id='+encodeURIComponent(entry.id),{headers:bridgeHeaders(),cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!res.ok)throw Error((await res.json()).error||'Could not read file.');
  return new File([await res.arrayBuffer()],entry.name)
 }
}:null;
const modules=new ActivityModules({
 isolate:createIsolatedRuntime,soundcloud:createSoundCloudWidget,parkAudio:()=>{if(boardMode==='activity'&&activities.active()?.app.id==='md.soundcloud')hidePanel()},input:gameInput,immersive:()=>!!session,phoneLayout,
 stopRadioPlayer:()=>radioView.hide(),stopWatchPlayer:()=>watchView.hide(),hideWatchPanel:closeWatchShelf,openOfficialWatch:url=>openBrowser(url),
 openLocalVideos:()=>{if(watchOverlay)closeWatchShelf();activities.open('md.video')},
 openOfficialRadio:url=>openBrowser(url),
 openSoundCloud:()=>{screenMusic=!!tvAnchor;activities.open('md.soundcloud');syncScreenSurface()},
 radioPlayStart:()=>{screenMusic=false;if(media.kind()==='music')media.stop();if(modules.get('md.soundcloud'))activities.close('md.soundcloud')},
 controls:{get:()=>({...gameBindings}),set:raw=>{const next=normalizeXRBindings(raw);if(!next)throw Error('Invalid controller mapping');if(gameInput.owner)throw Error('Release game controls before remapping');gameBindings=next;saveMotion()}},
 update:id=>{if(panel.visible&&boardMode==='activity'||id==='md.radio'||id==='md.watch')drawBoard()},
 edit:(key,label,value)=>beginEditor('activityField',{appId:activities.active().app.id,key,label,max:2000},value),
 deviceFiles,pickLocal,pickMedia,chooseDirectory:typeof window.showDirectoryPicker==='function'?()=>window.showDirectoryPicker({id:'megadive-games',mode:'read'}):null,
 persistLibrary:()=>navigator.storage?.persist?.(),leaveVR:()=>session.end(),
 onlineMedia:!spatial?{
  list:()=>listOnline(),
  read:(entry,options)=>readOnline(entry,options),
  upload:(file,options)=>uploadOnline(file,options)
 }:null,
 onlineGames:!spatial?{
  choose:pickOnlineFiles,
  async upload(files,options){const {uploadGameFiles}=await import('./rom-upload.js');return uploadGameFiles(files,options)},
  async list(){const r=await fetch('/api/media/games',{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('Online library unavailable.');return (await r.json()).items},
  async read(entry){const r=await fetch('/api/media/games/'+entry.id+'?etag='+encodeURIComponent(entry.etag),{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('Could not download game. Refresh the library.');const bytes=await r.arrayBuffer();if(bytes.byteLength!==entry.size||bytes.byteLength>16*1024*1024)throw Error('Unexpected game size.');return new File([bytes],entry.name)}
 }:null,
 gameScreenRect:()=>flatGameRect,
 playVideo:file=>{screenMusic=false;media.playFile(file);hidePanel()},
 playVideoURL:url=>{screenMusic=false;media.playStream(url);hidePanel()},
 videoURL:entry=>'/api/media/items/'+encodeURIComponent(entry.onlineId||entry.id)+(entry.etag?'?etag='+encodeURIComponent(entry.etag):''),
 hidePanel:()=>hidePanel(),
 download:downloadLocal
});
activities=createActivityUI(catalog,{media:mediaHost,modules,
 native:spatial,draw:()=>drawBoard(),summon:mode=>summonPanel(mode),hide:()=>hidePanel(),notify:creatorMessage,
 edit:(...args)=>beginEditor(...args),import:pickImport,ask:askLocal,fetch:(url,opts)=>fetch(url,opts),example:async()=>{const r=await fetch('./github-stars.activity.json',{credentials:'omit',cache:'no-store'});if(!r.ok)throw Error('Example unavailable');return r.json()},
 system:mode=>{if(mode==='browser')focusBrowser();else if(mode==='create'){creator.editMode(true);summonPanel('create')}else summonPanel(mode)}
});
const megadive=createSDK(catalog,{activitiesList:()=>activities.registry.list().map(a=>({id:a.id,name:a.name,description:a.description})),openActivity:id=>activities.open(id),closeActivity:id=>{activities.close(id);if(!id||!activities.active())hidePanel()},parkActivity:()=>hidePanel(),runningActivities:()=>activities.running(),reviewActivity:m=>activities.previewInstall(m),createWorld:(title,base)=>{storePose();return catalog.create(title,base)},openWorld:activateWorld,pose:()=>player,home:()=>reset(),jump:jumpPlayer,openBrowser:u=>requestNavigation('browser',u),openExperience:u=>requestNavigation('experience',u),placeAsset:id=>creator.placeAsset(id),openFiles:()=>summonPanel('files'),openSettings:()=>summonPanel('settings'),deviceStatus:()=>spatial?bridgeGet('/api/settings'):Promise.resolve({available:false}),openBrowserPanel:()=>focusBrowser()});
// Expose only to the trusted shell. Imported documents are isolated and never receive this object.
if(typeof window!=='undefined')Object.defineProperty(window,'megadive',{value:megadive,writable:false,configurable:false});
function typedRows(){
  if(symbols)return ['!@#$%^&*()','-_=+[]{}<>','?~|;,'+String.fromCharCode(34,39),'0123456789'];
  return shifted?['!@#$%^&*()','QWERTYUIOP','ASDFGHJKL','ZXCVBNM?/:']:['1234567890','qwertyuiop','asdfghjkl','zxcvbnm./:'];
}
async function bridgeGet(path){
  if(!spatial)throw Error('Open MegaDive from its Android companion.');
  const res=await fetch(path,{headers:bridgeHeaders(),cache:'no-store',signal:AbortSignal.timeout(12000)});
  const obj=await res.json();if(!res.ok)throw Error(obj.error||'Request failed ('+res.status+')');return obj;
}
async function loadSettings(){
  if(!spatial)return;
  try{const state=await bridgeGet('/api/settings');if(!devicePending)deviceState=state;settingsFetchError=''}catch(e){settingsFetchError=e.message}
  if(boardMode==='settings'||boardMode==='wifi')drawBoard();
}
function closePreview(){previewImage?.close?.();previewImage=null;preview=null;previewPage=0}
async function loadFiles(id=''){
  if(!spatial){fileError='File access requires the Android companion.';drawBoard();return}
  let request=++fileRequest;closePreview();fileBusy=true;fileError='';drawBoard();
  try{
    const data=await bridgeGet('/api/files?id='+encodeURIComponent(id));if(request!==fileRequest)return;
    fileState=data;filePage=0;
  }catch(e){if(request===fileRequest)fileError=e.message}
  finally{if(request===fileRequest){fileBusy=false;if(boardMode==='files')drawBoard()}}
}
async function loadPreview(entry){
  let request=++fileRequest;fileBusy=true;fileError='';closePreview();drawBoard();
  try{
    const obj=await bridgeGet('/api/preview?id='+encodeURIComponent(entry.id));if(request!==fileRequest)return;
    if(obj.kind==='image'){
      const raw=Uint8Array.from(atob(obj.image),x=>x.charCodeAt(0));const bitmap=await createImageBitmap(new Blob([raw],{type:'image/jpeg'}));
      if(request!==fileRequest){bitmap.close();return}previewImage=bitmap;
    }
    preview=obj;previewPage=0;
  }catch(e){if(request===fileRequest)fileError=e.message}
  finally{if(request===fileRequest){fileBusy=false;if(boardMode==='files')drawBoard()}}
}
function fileSize(n){return n<0?'':n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'}
function clippedLabel(s,n=42){s=String(s);return s.length>n?s.slice(0,n-1)+'…':s}
function wrappedLines(value,width=73){return String(value||'').replace(/\r/g,'').split('\n').flatMap(line=>line.length?line.match(new RegExp('.{1,'+width+'}','gu'))||['']:[''])}
function switchBoard(mode){if(boardMode==='editor'&&editorBusy)return;if(gameInput.owner&&mode!=='activity')gameInput.release();const wasWheel=!!radialKey(boardMode);const wasActivity=isActivityMode(boardMode)||(boardMode==='editor'&&isActivityMode(editor?.returnMode));if(wasActivity&&!isActivityMode(mode)&&mode!=='editor')activities.park();if(boardMode==='editor'){editor=null;editorError='';editPosition=0}addressKeys=false;if(mode==='activities'){wheelKey='home';wheelPage=0}hover='';wheelKeyboard=false;boardMode=mode;media.placeVisible();shifted=false;symbols=false;fileRequest++;fileBusy=false;drawBoard();if(panel.visible&&wasWheel!==!!radialKey(mode)&&!session)summonPanel();if(mode==='files')loadFiles(fileState.id||'');if(mode==='settings'){settingsMessage='';loadSettings()}if(mode==='wifi'){loadSettings();wifiMessage='';loadWifi()}}
setInterval(()=>{if(panel.visible&&(boardMode==='settings'||boardMode==='wifi')&&(!document.hidden||session))loadSettings()},2000);

function bridgeCommand(op,args={}){
  if(!spatial)return;
  commandQueue=commandQueue.catch(()=>{}).then(async()=>{
    const r=await fetch('/api/control',{method:'POST',headers:{...bridgeHeaders(),'Content-Type':'application/json'},body:JSON.stringify({op,...args}),cache:'no-store',signal:AbortSignal.timeout(3500)});
    if(!r.ok)throw Error('Renderer rejected command ('+r.status+')');
    bridgeError='';lastState=0;
  }).catch(e=>{bridgeError=e.message;drawBoard()});
}
function deviceCommand(op,args={}){
  if(!spatial)return;
  if(op!=='volume'&&!deviceState?.canWriteSettings){settingsMessage='Grant display controls in permission setup.';drawBoard();return}
  devicePending++;
  commandQueue=commandQueue.catch(()=>{}).then(async()=>{
    const r=await fetch('/api/control',{method:'POST',headers:{...bridgeHeaders(),'Content-Type':'application/json'},body:JSON.stringify({op,...args}),cache:'no-store',signal:AbortSignal.timeout(3500)});
    const state=await r.json();
    if(!r.ok)throw Error(state.error||'Device rejected setting ('+r.status+')');
    deviceState=state;settingsMessage='';settingsFetchError='';
  }).catch(e=>{settingsMessage=e.message}).finally(()=>{devicePending--;if(boardMode==='settings')drawBoard()});
}
async function bridgePost(path,data){
  if(!spatial)throw Error('Open MegaDive from its Android companion.');
  const r=await fetch(path,{method:'POST',headers:{...bridgeHeaders(),'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(16000)});
  const value=await r.json();if(!r.ok)throw Error(value.error||'Request failed ('+r.status+')');return value;
}
async function loadWifi(scan=false){
  if(!spatial||wifiBusy)return;wifiBusy=true;wifiMessage=scan?'Requesting scan…':'Reading nearby networks…';if(boardMode==='wifi')drawBoard();
  try{
    if(!deviceState?.wifiController)await loadSettings();
    if(!deviceState?.wifiController){wifiMessage='Start the optional ADB controller during setup.';wifiNetworks=[];return}
    if(scan){await bridgePost('/api/wifi',{op:'scan'});await new Promise(r=>setTimeout(r,1600))}
    wifiNetworks=(await bridgePost('/api/wifi',{op:'results'})).networks||[];wifiPage=0;wifiMessage=wifiNetworks.length?'Select a network to connect.':'No scan results yet. Try Scan.';
  }catch(e){wifiMessage=e.message}
  finally{wifiBusy=false;if(boardMode==='wifi')drawBoard()}
}
async function setWifi(){
  if(wifiBusy||!deviceState?.wifiController)return;wifiBusy=true;wifiMessage='Changing Wi-Fi…';drawBoard();
  try{await bridgePost('/api/wifi',{op:'radio',enabled:!deviceState.wifi});await loadSettings();wifiMessage='Radio request accepted. Reading device status…';}
  catch(e){wifiMessage=e.message}
  finally{wifiBusy=false;if(boardMode==='wifi')drawBoard()}
}
function beginEditor(kind,data={},initial=''){
  editor={kind,data,value:initial,returnMode:boardMode};editorError='';editorBusy=false;editPosition=initial.length;shifted=false;symbols=false;boardMode='editor';if(panel.visible&&wheel)summonPanel();else drawBoard();
}
function cancelEditor(){
  const mode=editor?.returnMode||'files';editor=null;editorBusy=false;editorError='';shifted=false;symbols=false;boardMode=mode;if(radialKey(mode)&&panel.visible)summonPanel();else drawBoard();
}
async function submitEditor(){
  if(!editor||editorBusy)return;const e=editor;editorBusy=true;editorError='';drawBoard();
  try{
    if(e.kind==='activityURL'){cancelEditor();void activities.installURL(e.value)}
    else if(activities.editorSubmit(e)){cancelEditor();creatorMessage('Saved')}
    else if(creator.editorSubmit(e)){cancelEditor();if(e.kind==='worldCreate'||e.kind==='worldDelete')switchBoard('worlds');creatorMessage('Saved');}
    else if(e.kind==='wifiConnect'){
      const password=e.value;e.value='';editPosition=0;
      await bridgePost('/api/wifi',{op:'connect',ssid:e.data.ssid,security:e.data.security,password});
      cancelEditor();wifiMessage='Connection requested. Check network status.';await loadSettings();
    }else{
      const args={op:e.kind,...e.data};
      if(e.kind==='writeText'){args.text=e.value;args.confirm=true}
      else if(e.kind==='delete')args.confirm=true;
      else args.name=e.value;
      await bridgePost('/api/files/mutate',args);
      const folder=fileState.id;cancelEditor();await loadFiles(folder);
    }
  }catch(err){if(editor===e){editorError=err.message;editorBusy=false}}
  if(boardMode==='editor'||boardMode==='wifi')drawBoard();
}
function editorInput(c){
  if(!editor||editorBusy)return;
  const max=['activityField','activityURL'].includes(editor.kind)?(editor.data.max||2000):editor.kind==='worldSource'?180000:editor.kind==='writeText'?8192:editor.kind==='aiPrompt'?2000:editor.kind==='bookmark'||editor.kind==='behavior'?2048:editor.kind==='wifiConnect'?63:128;
  if(editor.value.length+c.length<=max){editor.value=editor.value.slice(0,editPosition)+c+editor.value.slice(editPosition);editPosition+=c.length}
  if(shifted)shifted=false;drawBoard();
}
function releaseBrowserFrame(){browserFrame?.close?.();browserFrame=null}
function navigateInWorld(raw){
  if(!spatial){openBrowser(raw);return}
  const url=validURL(raw);
  if(new URL(url).protocol!=='https:'){bridgeError='In-world browsing requires HTTPS. Use External for HTTP.';drawBoard();return}
  requestedURL=url;address=url;boardMode='page';media.placeVisible();releaseBrowserFrame();browserState={url,title:'',loading:true,error:''};bridgeError='';lastState=0;drawBoard();
  bridgeCommand('navigate',{url});pollBrowser();
}
async function pollBrowser(){
  if(!spatial||gameInput.owner==='md.retro'||(!browserMode()&&media.kind()!=='browser')||(!session&&document.hidden)||fetchingFrame)return;
  fetchingFrame=true;
  try{
    const now=performance.now();
    if(now-lastState>500){
      const st=await fetch('/api/state',{headers:bridgeHeaders(),cache:'no-store',signal:AbortSignal.timeout(3000)});
      if(!st.ok)throw Error('Renderer not connected ('+st.status+')');
      browserState=await st.json();lastState=now;
    }
    const image=await fetch('/api/frame?after='+frameSeq,{headers:bridgeHeaders(),cache:'no-store',signal:AbortSignal.timeout(3000)});
    if(image.status===200){
      const bitmap=await createImageBitmap(await image.blob());
      releaseBrowserFrame();browserFrame=bitmap;frameSeq=Number(image.headers.get('X-Frame-Seq'))||0;if(media.kind()==='browser')media.drawBrowser(bitmap);
    }else if(image.status!==204)throw Error('Renderer not connected ('+image.status+')');
    bridgeError='';if(browserMode())drawBoard();
  }catch(e){bridgeError='Companion disconnected. Reopen MegaDive from its app.';if(browserMode())drawBoard()}
  finally{fetchingFrame=false}
}
setInterval(pollBrowser,125);
function currentBrowserURL(){return browserState.url&&browserState.url.startsWith('https://')?browserState.url:requestedURL||address}
function shortURL(url){try{let u=new URL(url);return u.host+(u.pathname==='/'?'':u.pathname)}catch{return url||'Browser'}}
function croppedText(value,x,y,w,size,color,weight){

  ctx.save();ctx.beginPath();ctx.rect(x,y-25,w,50);ctx.clip();txt(value,x,y,size,color,weight);ctx.restore()
}

function roundRect(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke()}}
function txt(str,x,y,size=28,color='#e6f5f4',weight=500,align='left'){ctx.font=weight+' '+size+'px system-ui';ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';ctx.save();ctx.strokeStyle='#071927';ctx.lineWidth=3.5;ctx.lineJoin='round';ctx.shadowColor='#081423';ctx.shadowBlur=4;ctx.strokeText(str,x,y);ctx.shadowBlur=0;ctx.fillText(str,x,y);ctx.restore()}
function button(id,label,x,y,w,h,go=false){
  zones.push({id,x,y,w,h});const active=hover===id,bright=active||go;
  roundRect(x,y,w,h,Math.min(18,h/2),active?'#e4fff9':go?'#84efdb':'#10263a',active?'#fff':go?null:'#4f667a');
  ctx.save();ctx.beginPath();ctx.rect(x+3,y,w-6,h);ctx.clip();
  ctx.font='600 24px system-ui';ctx.fillStyle=bright?'#232531':'#f0f5fc';
  ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillText(label,x+w/2,y+h/2,w-14);ctx.restore()
}
function panelStyle(mode=boardMode){
  const radial=!!radialKey(mode);
  if(!panel.visible){phoneMedia.hide();renderRadioSurface();renderWatchSurface()}
  document.body.classList.toggle('wheel-open',radial&&panel.visible);
  document.body.classList.toggle('panel-open',panel.visible);
  const toggle=$('activities-button');if(toggle)toggle.textContent=panel.visible?(radial?'Close':'Menu'):'Menu';
  const activeMode=mode==='editor'&&isActivityMode(editor?.returnMode)?editor.returnMode:mode;
  let w=3.72;
  if(activeMode==='activities')w=3.35;
  if(activeMode==='activity')w=activities?.active()?.app?.surface?.layout==='board'||activities?.active()?.app?.id==='md.grid'?3.45:2.85;
  if(activeMode==='activity'&&['md.retro','md.radio','md.watch','md.video'].includes(activities?.active()?.app.id))w=3.25;
  if(mode==='editor')w=3.72;
  if(radial)w=2.15;
  const dockVisible=false;
  if(panel.w!==w||panel.dockVisible!==dockVisible||panel.radial!==radial){panel.radial=radial;panel.w=w;panel.h=w*.6;panel.dockVisible=dockVisible;runtime.setPanel(panel)}
}
function announceChoice(label=''){
  const live=$('menu-focus');
  if(live.textContent!==label)live.textContent=label
}
function drawBoard(){
  panelStyle();
  zones=[];frameRect=null;ctx.clearRect(0,0,1080,648);
  const radioShelf=renderRadioSurface(),watchShelf=renderWatchSurface();
  if(radioShelf||watchShelf){phoneMedia.hide();wheel=null;hover='';runtime.markBoardDirty();return}
  const flatView=!session&&(phoneLayout()||gameInput.owner==='md.retro')&&panel.visible&&boardMode==='activity'&&['md.retro','md.video'].includes(activities?.active()?.app.id)
    ?modules.get(activities.active().app.id)?.module?.phoneMedia?.():null;
  const directFlatGame=!!(flatView?.mode==='playing'&&flatView.direct);
  if(directFlatGame){phoneMedia.hide();wheel=null;hover='';runtime.setPanel({...panel,visible:false});return}
  if(phoneMedia.render(flatView)){wheel=null;hover='';runtime.markBoardDirty();return}
  const key=panel.visible?radialKey(boardMode):null;
  if(!key)announceChoice();
  if(!panel.visible){wheel=null;return}
  if(key){
    wheel=layoutWheel(key,{registry:activities.registry,running:activities.running(),editing:creator.state.editing,native:spatial,page:wheelPage,seated:!!seated,screenMove:!!media.kind(),screenStop:!!media.kind(),radioTransport:!session?modules.radioTransport():null});
    announceChoice(hover==='wheel:back'?'Back':wheel.items.find(t=>t.id===hover)?.label);
    drawWheel(ctx,wheel,hover);runtime.markBoardDirty();return
  }
  wheel=null;
  ctx.save();ctx.beginPath();ctx.roundRect(0,0,1080,648,30);ctx.clip();
  // Transparent pixels are empty space. There is no shared window, title bar
  // or dock behind the active object. Only its actual content is painted.
  if(gameInput.owner==='md.retro'&&boardMode==='activity'){
    // In immersive mode the single spatial game surface remains live.
    // Do not place a duplicate head-facing picture or activity menu over it.
    runtime.setPanel({...panel,visible:false});
    ctx.restore();runtime.markBoardDirty();return
  }
  if(activities.draw(boardMode,{txt,button,roundRect,croppedText,ctx,zone:(id,x,y,w,h)=>zones.push({id,x,y,w,h})})){
    // Lightweight activity surfaces.
  }else if(creator.draw(boardMode,{txt,button,roundRect,croppedText,ctx})){
    // Shared world/creator panels are drawn by the platform layer.
  }else if(boardMode==='confirmnav'&&navigation){
    txt('Open experience',30,40,32,'#a9efe0',750);txt(navigation.kind==='world'?'Travel to another world?':'Open this destination?',540,220,30,'#e7f8f6',700,'center');
    croppedText(navigation.value,65,290,945,25,'#b6d2d0',600);button('nav-cancel','Cancel',28,415,502,76);button('nav-accept','Continue',550,415,502,76,true);
  }else if(boardMode==='worlds'){
    txt('Worlds',30,40,32,'#a9efe0',750);
    WORLDS.forEach((w,i)=>{const y=110+i*205;roundRect(28,y,1024,182,15,'#0b2532','#45646b');txt(w.title,54,y+39,33,'#e7f8f6',750);txt(w.description,54,y+84,24,'#b6d2d0',500);button('world:'+w.id,w.id===worldId?'Current world':'Enter world',54,y+111,285,52,w.id===worldId)});
    txt('Your browser stays open when you change worlds.',30,604,23,'#b6d2d0',500);
  }else if(boardMode==='settings'){
    txt('Settings',30,40,32,'#a9efe0',750);

    if(spatial){
      const d=deviceState,allowed=d?.canWriteSettings,manual=d?.brightnessMode===0;
      roundRect(28,96,500,76,12,'#0b2532','#45646b');txt('Internet',45,117,19,'#b6d2d0',600);txt(d?d.network+' · '+(d.validated?'online':'not verified'):'Checking…',45,151,24,'#e7f8f6',700);
      roundRect(552,96,500,76,12,'#0b2532','#45646b');txt('Wi-Fi / battery',569,117,19,'#b6d2d0',600);txt(d?(d.wifi?'Wi-Fi on':'Wi-Fi off')+' · '+(d.battery>=0&&d.battery<=100?d.battery+'%':'–'):'Checking…',569,151,24,'#e7f8f6',700);
      txt('Media volume',30,204,24,'#e7f8f6',650);
      button('vol:-1','−',400,182,100,45);txt(d?d.volume+' / '+d.maxVolume:'–',570,204,22,'#d9ecea',650,'center');button('vol:1','+',640,182,100,45);
      txt('Display brightness',30,259,24,'#e7f8f6',650);
      if(allowed){
        if(manual){button('bright:-1','−',400,237,100,45);txt(d?Math.round(d.brightness*100/255)+'%':'–',570,259,22,'#d9ecea',650,'center');button('bright:1','+',640,237,100,45)}
        else txt('Adaptive',570,259,22,'#d9ecea',650,'center');
        button('brightMode:0','Manual',752,237,142,45,manual);button('brightMode:1','Auto',906,237,146,45,!manual);
      }else txt('Allow display permission during setup',400,259,22,'#b6d2d0',500);
      txt('Screen timeout',30,314,24,'#e7f8f6',650);
      if(allowed){
        [[30000,'30 s'],[60000,'1 min'],[120000,'2 min']].forEach(([v,l],i)=>button('timeout:'+v,l,400+218*i,292,206,45,d.screenTimeout===v));
        if(![30000,60000,120000].includes(d.screenTimeout))txt('Current: '+Math.round(d.screenTimeout/1000)+' s',30,343,16,'#b6d2d0',500);
      }else txt('Requires display permission',400,314,21,'#b6d2d0',500);
    } else button('wheel-action:controllers','Game controls',30,119,306,60);
    txt('MOVEMENT',30,368,20,'#a9efe0',750);
    txt('Walk speed',30,407,24,'#e7f8f6',650);
    [[1.8,'Slow'],[2.6,'Normal'],[3.6,'Fast']].forEach(([v,l],i)=>button('walk:'+v,l,400+218*i,385,206,44,walkSpeed===v));
    txt('Turn angle',30,457,24,'#e7f8f6',650);
    [15,30,45].forEach((v,i)=>button('snap:'+v,v+'°',400+218*i,435,206,44,snapDegrees===v));
    txt('Turn input',30,507,24,'#e7f8f6',650);
    [['rest','Thumb rest'],['click','Stick click'],['snap','Snap stick'],['smooth','Smooth']].forEach(([v,l],i)=>button('turn:'+v,l,304+190*i,485,178,44,turnMode===v));
    if(spatial){
      button('mode:wifi','Internet / Wi-Fi',28,540,500,48,true);txt('Bluetooth: unavailable',552,564,22,'#b6d2d0',500);
      croppedText(settingsMessage||settingsFetchError||(devicePending?'Applying setting…':'Device actions stay in Homeworld.'),28,609,1024,20,settingsMessage||settingsFetchError?'#ffc5b9':'#b6d2d0',500);
    }
  }else if(boardMode==='wifi'){
    txt('Internet / Wi-Fi',30,40,32,'#a9efe0',750);button('mode:settings','Settings',850,15,202,52);
    const d=deviceState;
    txt(d?d.network+' · '+(d.wifi?'Wi-Fi on':'Wi-Fi off'):'Checking device…',30,118,24,'#e7f8f6',650);
    if(d?.wifiController){
      button('wifi:radio',d.wifi?'Turn Wi-Fi off':'Turn Wi-Fi on',28,149,316,53,true);
      button('wifi:scan','Scan',359,149,200,53);button('wifi:refresh','Refresh',574,149,220,53);
      wifiNetworks.slice(wifiPage*6,wifiPage*6+6).forEach((n,i)=>{
        let j=wifiPage*6+i,y=219+i*55;
        if(n.security!=='unsupported')button('wifi:network:'+j,clippedLabel(n.ssid,40),28,y,700,48);
        else txt(clippedLabel(n.ssid,40),45,y+24,23,'#8ba8ad',500);
        txt(n.security.toUpperCase()+' · '+n.rssi+' dBm',748,y+24,20,'#b6d2d0',500);
      });
      if(wifiNetworks.length>6){button('wifi:prev','Previous',28,562,180,51);button('wifi:next','Next',872,562,180,51);txt((wifiPage+1)+' / '+Math.ceil(wifiNetworks.length/6),540,587,21,'#d9ecea',600,'center')}
    }else{
      txt('Direct Wi-Fi needs the optional ADB controller.',28,260,27,'#e7f8f6',650);
      txt('Authorize it during setup on your own device.',28,304,22,'#b6d2d0',500);
      button('wifi:refresh','Check controller',28,379,350,57);
    }
    croppedText(wifiMessage,28,634,1024,18,'#b6d2d0',500);
  }else if(boardMode==='editor'&&editor){
    const e=editor;
    const titles={mkdir:'New folder',createText:'New text file',rename:'Rename',delete:'Delete file',writeText:'Edit text',wifiConnect:'Connect to Wi-Fi',worldCreate:'Create local world',worldRename:'Rename world',worldDelete:'Delete world',objectRename:'Rename object',objectDelete:'Delete object',behavior:'Object interaction',worldSource:'Edit world JSON',assetFilter:'Filter models',assetTags:'Asset tags',bookmark:'Add WebXR URL',command:'Local command',aiPrompt:'Describe world',aiPort:'Local model port',aiModel:'Local model name',activityField:editor.data.label||'Activity input',activityURL:'Manifest HTTPS URL'};
    txt(titles[e.kind]||'Edit',30,40,32,'#a9efe0',750);
    if(!editorBusy)button('editor:cancel','Cancel',650,15,184,52);
    button('editor:save',editorBusy?'Working…':['delete','worldDelete','objectDelete'].includes(e.kind)?'Delete':e.kind==='wifiConnect'?'Connect':'Save',850,15,202,52,true);
    if(['delete','worldDelete','objectDelete'].includes(e.kind)){
      txt(e.kind==='objectDelete'?'Delete this object?':e.kind==='worldDelete'?'Delete this saved world?':'Permanently delete this file?',540,221,32,'#ffc5b9',650,'center');croppedText(e.data.expectedName,60,281,956,27,'#e7f8f6',600);
      txt(e.kind==='objectDelete'?'Undo can restore this object.':'This action cannot be undone from MegaDive.',540,354,24,'#d9ecea',500,'center');
    }else{
      let password=e.kind==='wifiConnect',needsPassword=password&&['wpa2','wpa3'].includes(e.data.security);
      if(password)croppedText(e.data.ssid+' · '+e.data.security.toUpperCase(),28,113,1000,25,'#e7f8f6',650);
      if(!password||needsPassword){
        const val=password?'•'.repeat(e.value.length):['writeText','worldSource','activityField'].includes(e.kind)?e.value.slice(Math.max(0,editPosition-105),Math.min(e.value.length,editPosition+35)):e.value;
        roundRect(28,146,1024,88,12,'#081e29','#476f7b');
        if(['writeText','worldSource','activityField'].includes(e.kind))wrappedLines(val,70).slice(-3).forEach((l,i)=>croppedText(l,44,162+i*25,992,20,'#e7f8f6',500));
        else croppedText(val||(password?'Enter Wi-Fi password':'Enter name'),44,190,995,29,val?'#e7f8f6':'#9db6c0',500);
        typedRows().forEach((row,i)=>{let start=(1080-row.length*99)/2;[...row].forEach((c,j)=>button('editor:key:'+c,c,start+j*99,250+i*62,90,54))});
        button('shift',shifted?'Shift ✓':'Shift',28,508,126,54,shifted);button('symbols',symbols?'ABC':'Symbols',164,508,135,54,symbols);
        button('editor:key: ','Space',309,508,284,54);button('editor:back','Delete',603,508,153,54);
        if(['writeText','worldSource','activityField'].includes(e.kind)){button('editor:left','◀',766,508,86,54);button('editor:right','▶',862,508,86,54);button('editor:key:\n','Enter',958,508,94,54)}
        else button('editor:clear','Clear',766,508,286,54);
        if(['writeText','worldSource','activityField'].includes(e.kind))txt('Cursor: '+editPosition+' · Use physical keyboard or import larger source files.',30,587,18,'#b6d2d0',500);
      }else txt('Connect to this network without a password?',540,280,28,'#e7f8f6',650,'center');
    }
    croppedText(editorError,28,634,1024,18,'#ffc5b9',600);
  }else if(boardMode==='files'){
    txt('Files',30,40,32,'#a9efe0',750);

    if(preview){
      button('file-close','Back',28,98,110,56);croppedText(clippedLabel(preview.name,30),154,128,427,26,'#e7f8f6',650);
      if(preview.canRename)button('file:rename','Rename',584,98,148,56);
      if(preview.canDelete)button('file:delete','Delete',742,98,145,56);
      if(preview.canEdit&&preview.kind==='text'&&!preview.truncated&&preview.text.length<=8192)button('file:edit','Edit',897,98,155,56,true);
      if(/\.(glb|json|html?|state)$/i.test(preview.name)||ROM_EXT.test(preview.name)){button('file-import','Import into MegaDive',315,578,450,52,true);}
      if(preview.kind==='image'&&previewImage){
        const sc=Math.min(1000/previewImage.width,414/previewImage.height);
        ctx.drawImage(previewImage,(1080-previewImage.width*sc)/2,168,previewImage.width*sc,previewImage.height*sc);
        txt(preview.pages?'PDF · First page of '+preview.pages:fileSize(preview.size),540,611,20,'#b6d2d0',500,'center')
      }else if(preview.kind==='text'){
        const lines=wrappedLines(preview.text),start=previewPage*14;ctx.fillStyle='#081e29';ctx.fillRect(28,166,1024,399);
        lines.slice(start,start+14).forEach((l,i)=>croppedText(l,42,185+i*26,1000,19,'#dcefed',500));
        button('preview-prev','Previous',28,579,200,52);button('preview-next','Next',852,579,200,52);
        txt((previewPage+1)+' / '+Math.max(1,Math.ceil(lines.length/14))+(preview.truncated?' · First 16 KB only':''),540,/\.(glb|json|html?)$/i.test(preview.name)?566:605,20,'#b6d2d0',600,'center');
      }else{txt(preview.mime,540,280,26,'#e7f8f6',650,'center');txt(fileSize(preview.size),540,327,23,'#b6d2d0',500,'center');txt('Preview unavailable for this file type.',540,395,24,'#b6d2d0',500,'center')}
    }else{
      button('files-up','Up',28,98,90,56);croppedText(fileState.name,129,128,280,25,'#e7f8f6',650);
      button('files-refresh','Refresh',420,98,145,56);
      if(fileState.canCreate){button('files-mkdir','New folder',578,98,224,56,true);button('files-new','New text',815,98,237,56,true)}
      if(fileBusy)txt('Reading files…',540,340,28,'#d9ecea',600,'center');
      else if(!fileState.entries.length)txt(fileState.id?'This folder is empty.':'Choose folders during initial setup.',540,335,26,'#d9ecea',600,'center');
      else{
        fileState.entries.slice(filePage*FILES_PER_PAGE,(filePage+1)*FILES_PER_PAGE).forEach((e,i)=>{
          const y=166+i*56;button('file:'+e.id,(e.directory?'[Folder]  ':'')+clippedLabel(e.name,40),28,y,735,50);
          if(e.directory&&e.canRename)button('folder-rename:'+e.id,'Rename',778,y,274,50);
          else txt(e.directory?'Folder':fileSize(e.size),1028,y+25,20,'#b6d2d0',500,'right');
        });
        button('files-prev','Previous',28,565,202,56);button('files-next','Next',852,565,200,56);
        txt((filePage+1)+' / '+Math.max(1,Math.ceil(fileState.entries.length/FILES_PER_PAGE))+(fileState.truncated?' · First 500 entries':''),540,593,20,'#b6d2d0',600,'center');
      }
      if(fileError)croppedText(fileError,28,635,1024,18,'#ffc5b9',600);
    }
  }else if(boardMode==='address'){
    const y=addressKeys?105:249;
    if(requestedURL&&spatial)button('resume','Page',28,y-70,128,52);
    if(spatial)button('external','External',852,y-70,200,52);
    if(addressKeys)button('address-keys','Hide keys',448,y-70,184,52);
    zones.push({id:'address-keys-field',x:28,y,w:866,h:68});
    roundRect(28,y,866,68,16,'#081e29',addressKeys||hover==='address-keys-field'?'#84efdb':'#476f7b');
    croppedText(address||'Search or enter a website',46,y+34,832,28,address?'#f4fcf9':'#c6d8e2',500);
    button('go',spatial?'Open':'Open tab',910,y,142,68,true);
    [['google','Google'],['youtube','YouTube'],['github','GitHub'],['wiki','Wikipedia']].forEach(([id,l],i)=>button(id,l,28+i*258,y+87,244,54));
    if(addressKeys){
      typedRows().forEach((row,i)=>{let start=(1080-row.length*99)/2;[...row].forEach((c,j)=>button('key:'+c,c,start+j*99,270+i*65,90,56))});
      button('shift',shifted?'Shift ✓':'Shift',28,536,142,64,shifted);button('symbols',symbols?'ABC':'Symbols',180,536,147,64,symbols);
      button('clear','Clear',337,536,124,64);button('space','Space',471,536,355,64);button('delete','Delete',836,536,216,64);
    }
    if(spatial&&bridgeError)croppedText(bridgeError,28,addressKeys?628:y+181,1024,21,'#ffdad0',600);
  }else{
    const keysOpen=boardMode==='pageKeys';
    button('back','‹',13,10,58,58);button('forward','›',80,10,58,58);button('reload','↻',147,10,58,58);
    button('address','Address',214,10,126,58);button('keyboard',keysOpen?'Page':'Keys',350,10,104,58);
    button('up','▲',464,10,64,58);button('down','▼',538,10,64,58);
    croppedText(shortURL(currentBrowserURL()),616,39,291,22,'#d9ecea',600);
    button('external','External',919,10,148,58);
    frameRect=keysOpen?{x:326,y:80,w:428,h:214}:{x:18,y:80,w:1044,h:522};
    ctx.fillStyle='#081e29';ctx.fillRect(frameRect.x,frameRect.y,frameRect.w,frameRect.h);
    if(browserFrame) ctx.drawImage(browserFrame,frameRect.x,frameRect.y,frameRect.w,frameRect.h);
    else txt(browserState.loading?'Loading website…':'Waiting for browser frame…',frameRect.x+frameRect.w/2,frameRect.y+frameRect.h/2,keysOpen?18:28,'#d1e6e8',600,'center');
    zones.push({id:'surface',x:frameRect.x,y:frameRect.y,w:frameRect.w,h:frameRect.h});
    if(keysOpen){
      typedRows().forEach((row,i)=>{let start=(1080-row.length*99)/2;[...row].forEach((c,j)=>button('text:'+c,c,start+j*99,303+i*55,90,48))});
      button('shift',shifted?'Shift ✓':'Shift',28,524,140,58,shifted);button('symbols',symbols?'ABC':'Symbols',178,524,147,58,symbols);
      button('text: ','Space',335,524,322,58);button('deletePage','Delete',667,524,175,58);button('enterPage','Enter',852,524,200,58,true);
    }
    const status=bridgeError||browserState.error||(browserState.loading?'Loading…':browserState.title||'Live browser · Tap links · Scroll');
    croppedText(status,22,625,720,20,bridgeError?'#ffb3a6':'#d1e6e8',500);
    if(spatial)button('pin-tv',media.kind()==='browser'?'TV pinned':'Pin TV',760,607,146,37,true);button('mode:settings','Settings',915,607,143,37);
  }
  ctx.restore();runtime.markBoardDirty();
}

drawBoard();
function validURL(raw){let v=raw.trim();if(!v)return'https://www.google.com/';if(/^[a-z][a-z\d+.-]*:/i.test(v)&&!/^https?:\/\//i.test(v)){if(!/^\b[^\s]+:\d+$/.test(v))return'https://www.google.com/search?q='+encodeURIComponent(v)}
try{const p=new URL(/^https?:\/\//i.test(v)?v:(!/\s/.test(v)&&v.includes('.')?'https://'+v:''));if(['http:','https:'].includes(p.protocol)&&p.hostname)return p.href}catch{}
return'https://www.google.com/search?q='+encodeURIComponent(v)}
function storePose(){
 if(!catalogReady)return;
 const saved=saveStandingPose(seated,player),serial=JSON.stringify([worldId,saved.x.toFixed(2),saved.z.toFixed(2),saved.yaw.toFixed(3),saved.pitch.toFixed(3)]);
 if(serial!==poseSignature){poseSignature=serial;catalog.setPose(saved)}
 try{sessionStorage.setItem('megadive-home',JSON.stringify({x:saved.x,z:saved.z,yaw:saved.yaw,pitch:saved.pitch}))}catch{}
}
let navigating=false,launchURL='';
const launch=$('launch'),launchLink=$('launch-link'),launchSame=$('launch-same'),launchStatus=$('launch-status');
function showLaunch(url,message){
  launchURL=url;launchLink.href=url;launchSame.href=url;
  $('launch-host').textContent=new URL(url).hostname;
  launchStatus.textContent=message;launch.hidden=false;
}
function closeLaunch(){launch.hidden=true;navigating=false}
$('launch-close').addEventListener('click',closeLaunch);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(boardMode==='files'&&!preview)loadFiles(fileState.id||'');if(boardMode==='settings')loadSettings()}});
$('launch-copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(launchURL);launchStatus.textContent='Link copied. Paste it into your browser.'}
  catch{launchStatus.textContent='Copy this address: '+launchURL}
});
function openBrowser(raw){
  if(navigating)return;
  storePose();const url=validURL(raw);
  if(session){
    navigating=true;
    // A fresh user gesture after ending immersive mode avoids losing popup activation.
    showLaunch(url,'Select Open website to continue in your browser.');
    session.end().catch(()=>{launchStatus.textContent='Exit VR, then select Open website.'}).finally(()=>{navigating=false});
    return;
  }
  showLaunch(url,'Opening a new tab. If it does not appear, tap Open website or Open here.');
  // Invoke within the original pointer/keyboard gesture, not an asynchronous callback.
  // Leave the explicit link visible for in-app browsers that block scripted popups.
  try{window.open(url,'_blank','noopener,noreferrer')}catch{launchStatus.textContent='Tap Open website to launch the page.'}
}
function hitPanel(ray){return panelRayHit(panel,ray)}
function zone(h){if(h&&wheel&&!h.dock){const id=pickWheel(h.x,h.y);return id?{id}:null}return h&&(h.dock?dockZones:zones).find(z=>h.x>=z.x&&h.x<z.x+z.w&&h.y>=z.y&&h.y<z.y+z.h)}
function clickBoard(id,hit){
  if(!id)return;
  if(id.startsWith('wheel:')){
    let key=id.slice(6);hover='';wheelKeyboard=false;
    if(key==='close'){hidePanel();return}
    if(key==='back'){
      if(boardMode==='object'){creator.action('cw:objects');return}
      if(boardMode==='create'){activities.launcher();return}
      key=['pins','running','installed','settings','files','demos'].includes(wheelKey)?'apps':wheelKey==='worlds'?'world':'home'
    }
    wheelPage=0;wheelKey=key;drawBoard();return
  }
  if(id.startsWith('wheel-page:')){wheelPage=Math.max(0,wheelPage+(id.endsWith('next')?1:-1));hover='';drawBoard();return}
  if(id==='wheel-action:home'){reset();hidePanel();return}
  if(id==='wheel-action:stand'){standSeat();return}
  if(id.startsWith('wheel-action:radio-')){const cmd=id.slice('wheel-action:radio-'.length);try{modules.radioCommand(cmd);if(cmd==='stop'){wheelKey='home';drawBoard()}else hidePanel()}catch(e){creatorMessage(e.message)}return}
  if(id==='wheel-action:video'){activities.open('md.video');void modules.action('md.video','shelf-add').catch(e=>creatorMessage(e.message));return}
  if(id==='wheel-action:games'||id==='wheel-action:screen-games'){openLibrary('game');return}
  if(id==='wheel-action:watch'||id==='wheel-action:screen-watch'){activities.open('md.watch');return}
  if(id==='wheel-action:screen-music'){screenMusic=false;activities.open('md.radio');return}
  if(id==='wheel-action:screen-move'){if(media.kind())media.recenter();hidePanel();return}
  if(id==='wheel-action:screen-stop'){screenMusic=false;media.stop();hidePanel();return}
  if(id==='wheel-action:youtube'){mediaHost.youtube('');return}
  if(id==='wheel-action:controllers'){
    if(activities.action('act:open:md.retro')&&activities.active()?.app.id==='md.retro')
      void modules.action('md.retro','controls').catch(e=>creatorMessage(e.message));
    return
  }
  if(activities.action(id))return;
  if(creator.action(id))return;
  if(id==='file-import'){importAuthorized();return}
  if(id==='nav-cancel'){navigation=null;hidePanel();return}
  if(id==='nav-accept'){acceptNavigation();return}
  if(id.startsWith('dock:')){
    const action=id.slice(5);
    if(action==='hide')hidePanel();
    else if(action==='activities')activities.launcher();
    else if(action==='center')summonPanel();
    else switchBoard(action==='browser'?(requestedURL&&spatial?'page':'address'):action);
    if(action==='browser')pollBrowser();return;
  }
  if(id.startsWith('world:')){activateWorld(id.slice(6));hidePanel();return}
  if(id.startsWith('turn:')){turnMode=id.slice(5);turns.reset();saveMotion();drawBoard();return}
  if(id.startsWith('mode:')){switchBoard(id.slice(5));return}
  if(id==='resume'){switchBoard('page');pollBrowser();return}
  if(id==='pin-tv'){try{media.pinBrowser();media.drawBrowser(browserFrame);hidePanel();creatorMessage('TV pinned. Open an activity or select the TV for browser controls.')}catch(e){creatorMessage(e.message)}return}
  if(id==='address-keys'||id==='address-keys-field'){addressKeys=id==='address-keys-field';shifted=false;symbols=false;keys.clear();drawBoard();return}
  if(id==='shift'){if(boardMode==='address')addressKeys=true;shifted=!shifted;drawBoard();return}
  if(id==='symbols'){symbols=!symbols;shifted=false;drawBoard();return}
  if(id.startsWith('walk:')){walkSpeed=Number(id.slice(5));saveMotion();drawBoard();return}
  if(id.startsWith('snap:')){snapDegrees=Number(id.slice(5));saveMotion();drawBoard();return}
  if(id.startsWith('vol:')){deviceCommand('volume',{step:Number(id.slice(4))});return}
  if(id.startsWith('bright:')){deviceCommand('brightness',{step:Number(id.slice(7))});return}
  if(id.startsWith('brightMode:')){deviceCommand('brightnessMode',{mode:Number(id.slice(11))});return}
  if(id.startsWith('timeout:')){deviceCommand('timeout',{ms:Number(id.slice(8))});return}
  if(id==='wifi:radio'){setWifi();return}
  if(id==='wifi:scan'||id==='wifi:refresh'){loadWifi(id==='wifi:scan');return}
  if(id==='wifi:prev'||id==='wifi:next'){wifiPage=clamp(wifiPage+(id==='wifi:next'?1:-1),0,Math.max(0,Math.ceil(wifiNetworks.length/6)-1));drawBoard();return}
  if(id.startsWith('wifi:network:')){const n=wifiNetworks[Number(id.slice(13))];if(n&&n.security!=='unsupported')beginEditor('wifiConnect',{ssid:n.ssid,security:n.security});return}
  if(id==='files-mkdir'&&fileState.canCreate){beginEditor('mkdir',{id:fileState.id});return}
  if(id==='files-new'&&fileState.canCreate){beginEditor('createText',{id:fileState.id});return}
  if(id.startsWith('folder-rename:')){const e=fileState.entries.find(x=>x.id===id.slice(14));if(e?.canRename)beginEditor('rename',{id:e.id,expectedName:e.name},e.name);return}
  if(id==='file:rename'&&preview?.canRename){beginEditor('rename',{id:preview.id,expectedName:preview.name},preview.name);return}
  if(id==='file:delete'&&preview?.canDelete){beginEditor('delete',{id:preview.id,expectedName:preview.name});return}
  if(id==='file:edit'&&preview?.canEdit&&preview.kind==='text'&&!preview.truncated){beginEditor('writeText',{id:preview.id,expectedText:preview.text},preview.text);return}
  if(id==='editor:cancel'&&!editorBusy){cancelEditor();return}
  if(id==='editor:save'){submitEditor();return}
  if(id.startsWith('editor:key:')){editorInput(id.slice(11));return}
  if(id==='editor:back'&&editor&&!editorBusy&&editPosition>0){editor.value=editor.value.slice(0,editPosition-1)+editor.value.slice(editPosition);editPosition--;drawBoard();return}
  if(id==='editor:clear'&&editor&&!editorBusy){editor.value='';editPosition=0;drawBoard();return}
  if((id==='editor:left'||id==='editor:right')&&editor&&!editorBusy){editPosition=clamp(editPosition+(id==='editor:left'?-1:1),0,editor.value.length);drawBoard();return}
  if(id==='files-up'){loadFiles(fileState.parent||'');return}
  if(id==='files-refresh'){loadFiles(fileState.id||'');return}
  if(id==='files-prev'||id==='files-next'){filePage=clamp(filePage+(id==='files-next'?1:-1),0,Math.max(0,Math.ceil(fileState.entries.length/FILES_PER_PAGE)-1));drawBoard();return}
  if(id==='file-close'){closePreview();drawBoard();return}
  if(id==='preview-prev'||id==='preview-next'){previewPage=clamp(previewPage+(id==='preview-next'?1:-1),0,Math.max(0,Math.ceil(wrappedLines(preview?.text).length/14)-1));drawBoard();return}
  if(id.startsWith('file:')){const e=fileState.entries.find(e=>e.id===id.slice(5));if(e){if(e.directory)loadFiles(e.id);else loadPreview(e)}return}
  const favorites={google:'https://www.google.com/',youtube:'https://www.youtube.com/',github:'https://github.com/',wiki:'https://en.wikipedia.org/'};
  if(id==='external'){openBrowser(boardMode==='address'?address:currentBrowserURL());return}
  if(id==='go'){navigateInWorld(address);return}
  if(favorites[id]){navigateInWorld(favorites[id]);return}
  if(id==='address'){addressKeys=true;address=currentBrowserURL();boardMode='address';symbols=false;shifted=false;drawBoard();return}
  if(id==='keyboard'){boardMode=boardMode==='pageKeys'?'page':'pageKeys';symbols=false;shifted=false;drawBoard();return}
  if(id==='surface'&&hit&&frameRect){
    bridgeCommand('tap',{x:clamp((hit.x-frameRect.x)/frameRect.w,0,1),y:clamp((hit.y-frameRect.y)/frameRect.h,0,1)});return
  }
  if(['back','forward','reload'].includes(id)){bridgeCommand(id);return}
  if(id==='up'||id==='down'){bridgeCommand('scroll',{dy:id==='up'?-320:320,x:.5,y:.5});return}
  if(id.startsWith('text:')){let c=id.slice(5);bridgeCommand('text',{text:shifted?c.toUpperCase():c});if(shifted){shifted=false;drawBoard()}return}
  if(id==='deletePage'){bridgeCommand('delete');return}
  if(id==='enterPage'){bridgeCommand('enter');return}
  if(id.startsWith('key:')){address=(address+(shifted?id.slice(4).toUpperCase():id.slice(4))).slice(0,2048);shifted=false}
  if(id==='space')address=(address+' ').slice(0,2048);
  if(id==='clear')address='';
  if(id==='delete')address=address.slice(0,-1);
  
  drawBoard()
}
let player={x:activeWorld.spawn[0],y:0,z:activeWorld.spawn[1],yaw:0,pitch:0};
function seatUI(){document.body.classList.toggle('seated',!!seated);const button=$('jump-button');button.textContent=seated?'Stand':'Jump';button.setAttribute('aria-label',seated?'Stand up':'Jump or jetpack boost')}
function clearSeat(){seated=null;needsSeatAnchor=false;runtime.setFurnitureCue?.(null);seatUI()}
function clearMovement(){pendingMovement={x:0,z:0};fallbackVY=0;flightBoost=false;keys.clear();releaseStick();turns.reset()}
function sitAt(seat){
 if(gameInput.owner||creator.state.editing||creator.state.mounted||creator.state.equipped||session&&!localViewer)return false;
 if(seated?.id===seat.id){standSeat();return true}
 hidePanel();seated=seat;tvAnchor=null;const facing=facingSeat(seat,activeWorld.televisions);player=seatedPose(facing,session?localViewer:undefined,session?baseHeight:0);clearMovement();seatUI();
 if(session)headPose={position:seat.eye.slice(),heading:facing.yaw};
 creatorMessage('Seated · Menu → Stand up');storePose();return true;
}
function standSeat(){
 if(!seated||gameInput.owner)return false;
 const seat=seated;player=standingPose(seat,player,session?localViewer??undefined:undefined);clearSeat();tvAnchor=null;clearMovement();hidePanel();
 if(session&&localViewer)headPose={position:[seat.stand[0],localViewer.position[1]+baseHeight,seat.stand[2]],heading:player.yaw+localViewer.heading};
 creatorMessage('Standing');storePose();return true;
}
function furnitureChoice(ray){
 if(creator.state.editing||creator.state.mounted||creator.state.equipped)return null;
 const target=hitFurniture(activeWorld,ray);if(!target)return null;
 const object=runtime.hitObject?.(ray,target.t);return object&&object.t<target.t?null:target;
}
function selectFurniture(hit){
 if(hit.kind==='seat')return sitAt(hit.target);
 openScreenChoices(hit.target);return true;
}
function openScreenChoices(target){
 if(target)tvAnchor=target;
 if(!panel.visible||boardMode!=='activities')summonPanel('activities');
 else switchBoard('activities');
 wheelKey='screen';hover='';wheelKeyboard=false;drawBoard();
}
function openLibrary(filter){
 if(filter==='video'){activities.open('md.watch');return}
 if(tvAnchor&&gameAnchor!==tvAnchor){gameAnchor=tvAnchor;if(gameMedia.kind())gameMedia.recenter()}
 activities.open('md.retro');
 void modules.action('md.retro','shelf-filter',filter).catch(e=>creatorMessage(e.message));
}
function screenCanvas(kind,width,height){
 let canvas=kind==='game'?gameCanvas:musicCanvas;
 if(!canvas){canvas=document.createElement('canvas');if(kind==='game')gameCanvas=canvas;else musicCanvas=canvas}
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
 return canvas;
}
function paintGame(bitmap){
 const canvas=screenCanvas('game',Math.max(1,bitmap.width||320),Math.max(1,bitmap.height||240));
 const paint=canvas.getContext?.('2d');
 if(paint){paint.imageSmoothingEnabled=false;paint.fillStyle='#000';paint.fillRect?.(0,0,canvas.width,canvas.height);paint.drawImage?.(bitmap,0,0)}
 return canvas;
}
function paintMusic(now){
 const canvas=screenCanvas('music',960,540),paint=canvas.getContext?.('2d');
 if(!paint)return canvas;
 const t=performance.now()/1000,playing=!!now?.playing;
 paint.fillStyle='#071923';paint.fillRect?.(0,0,960,540);
 for(let i=0;i<16;i++){
  const h=36+Math.abs(Math.sin(t*(playing?2.4:0.6)+i*.55))*(playing?190:48);
  paint.fillStyle=playing?'#84e2ff':'#45646b';paint.fillRect?.(78+i*52,430-h,30,h);
 }
 paint.fillStyle='#e7f8f6';paint.font='600 36px system-ui';paint.textAlign='center';paint.fillText?.((now?.title||'SoundCloud').slice(0,42),480,78);
 paint.fillStyle='#a9efe0';paint.font='500 22px system-ui';paint.fillText?.(playing?'Playing':'Now playing',480,118);
 return canvas;
}
function presentCanvas(canvas,kind){
 const surface=kind==='game'?gameMedia:media;
 if(surface.kind()!==kind){if(surface.kind()==='video'||surface.kind()==='browser')surface.stop();surface.showCanvas(canvas,kind)}
 else runtime.markMediaDirty?.(kind==='game'?'game':'default');
}
function paintGameStatus(st){
 const canvas=screenCanvas('game',640,480),paint=canvas.getContext?.('2d');
 if(!paint)return canvas;
 paint.fillStyle='#071923';paint.fillRect?.(0,0,640,480);
 paint.strokeStyle=st.stage==='error'?'#f39c7d':'#5d8a8a';paint.lineWidth=4;paint.strokeRect?.(12,12,616,456);
 paint.textAlign='center';
 if(st.title){paint.fillStyle='#a9efe0';paint.font='600 26px system-ui';paint.fillText?.(st.title.slice(0,36),320,168)}
 const headline=st.stage==='error'?'Could not start game':st.stage==='waiting-frame'?'Waiting for first frame…':'Starting game…';
 paint.fillStyle=st.stage==='error'?'#ffd7ba':'#e7f8f6';paint.font='700 32px system-ui';paint.fillText?.(headline,320,232);
 const detail=String(st.error||st.message||'').slice(0,120);
 if(detail){
  paint.fillStyle='#cce5e2';paint.font='500 20px system-ui';
  const words=detail.split(/\s+/);const lines=[];let cur='';
  for(const w of words){const next=cur?cur+' '+w:w;if(next.length>42&&cur){lines.push(cur);cur=w}else cur=next}
  if(cur)lines.push(cur);
  lines.slice(0,3).forEach((line,i)=>paint.fillText?.(line,320,284+i*28));
 }
 return canvas;
}
function syncScreenSurface(){
 const frame=modules.gameFrame?.('md.retro');
 if(frame){lastGameStatusKey='';if(frame!==lastGameFrame||gameMedia.kind()!=='game'){lastGameFrame=frame;presentCanvas(paintGame(frame),'game')}}
 else{
  lastGameFrame=null;
  const st=modules.gameStatus?.('md.retro');
  const showStatus=st&&(st.stage==='loading'||st.stage==='waiting-frame'||(st.stage==='error'&&session));
  if(showStatus){
   const key=st.stage+'|'+st.title+'|'+st.message+'|'+st.error;
   if(key!==lastGameStatusKey||gameMedia.kind()!=='game'){lastGameStatusKey=key;presentCanvas(paintGameStatus(st),'game')}
  }else{lastGameStatusKey='';if(gameMedia.kind())gameMedia.stop()}
 }
 if(!screenMusic){if(media.kind()==='music')media.stop();return}
 const now=modules.nowPlaying?.('md.soundcloud');
 if(!now){screenMusic=false;if(media.kind()==='music')media.stop();return}
 presentCanvas(paintMusic(now),'music');
}

function reset(){gameInput.release();clearSeat();tvAnchor=null;player={x:activeWorld.spawn[0],y:0,z:activeWorld.spawn[1],yaw:0,pitch:0};fallbackVY=0;pendingMovement={x:0,z:0};storePose()}
function move(dx,dz){pendingMovement.x+=dx;pendingMovement.z+=dz}
function jumpPlayer(){if(gameInput.owner||creator.state.mounted)return;if(seated){standSeat();return}if(!runtime.jump?.(!!creator.state.equipped)&&(player.y<.02||creator.state.equipped))fallbackVY=creator.state.equipped?3.8:4.2}
function advancePlayer(dt){
 const dx=pendingMovement.x,dz=pendingMovement.z;pendingMovement={x:0,z:0};
 if(seated){fallbackVY=0;runtime.seatedStep?.(dt);return}
 const mounted=!!creator.state.mounted,flying=!!creator.state.equipped;
 const p=runtime.physicsStep?.(player,dx,dz,dt,{flying,boost:flightBoost,mounted:false});
 if(p){player.x=p.x;player.y=p.y;player.z=p.z}
 else{
   const nx=player.x+dx,nz=player.z+dz;
   if(!blocks.some(b=>Math.hypot(nx-b[0],nz-b[1])<b[2]+.17)){player.x=nx;player.z=nz}
   fallbackVY=flying&&flightBoost?Math.min(3.8,fallbackVY+7*dt):Math.max(-12,fallbackVY-9.81*dt);
   player.y=clamp((player.y||0)+fallbackVY*dt,0,12);if(player.y===0&&fallbackVY<0)fallbackVY=0
 }
 const d=Math.hypot(player.x,player.z);if(d>activeWorld.bounds){player.x*=activeWorld.bounds/d;player.z*=activeWorld.bounds/d}
 if(mounted){const o=catalog.current.objects.find(x=>x.id===creator.state.mounted);if(o)runtime.previewTransform?.(o.id,{position:[player.x,o.position[1],player.z],rotation:[0,player.yaw,0]})}
}
function locomotion(x,y,yaw,dt,speed=walkSpeed){if(seated)return;let l=Math.hypot(x,y);if(l<.18)return;if(panel.visible&&wheel)hidePanel();let k=clamp((l-.18)/.82,0,1)/l*dt*speed;move((Math.cos(yaw)*x+Math.sin(yaw)*y)*k,(-Math.sin(yaw)*x+Math.cos(yaw)*y)*k)}

const keys=new Set();
let stickX=0,stickY=0,stickId=null,drag=null,focusPanel=false,mouseRay=null;
const joystick=$('joystick'),stick=$('stick');
function releaseStick(){stickId=null;stickX=stickY=0;stick.style.transform='translate(0px,0px)'}
function updateStick(e){const rect=joystick.getBoundingClientRect(),radius=rect.width*.36;let x=(e.clientX-rect.left-rect.width*.5)/radius,y=(e.clientY-rect.top-rect.height*.5)/radius;const len=Math.hypot(x,y);if(len>1){x/=len;y/=len}stickX=x;stickY=y;stick.style.transform='translate('+x*radius+'px,'+y*radius+'px)'}
joystick.addEventListener('pointerdown',e=>{if(stickId!==null)return;e.preventDefault();stickId=e.pointerId;joystick.setPointerCapture(e.pointerId);updateStick(e)});
joystick.addEventListener('pointermove',e=>{if(e.pointerId===stickId)updateStick(e)});
for(const event of ['pointerup','pointercancel','lostpointercapture'])joystick.addEventListener(event,e=>{if(e.pointerId===stickId)releaseStick()});
function summonPanel(mode){
  panelStyle(mode||boardMode);
  const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight),f=flatHalfHeight(canvas.clientWidth,canvas.clientHeight);
  const radial=!!radialKey(mode||boardMode);
  const diameter=Math.min(404,Math.max(263,canvas.clientHeight*.43),canvas.clientHeight*.72,canvas.clientWidth*.83);
  const distance=radial?(session?2.32:panel.h*canvas.clientHeight*516/648/(2*f*Math.max(1,diameter))):session?2.8:Math.max(3.45,panel.w/(2*f*aspect*.87),(panel.h+.45)/(2*f*.66));
  const head=session&&headPose?headPose.position:[player.x,1.68+(player.y||0),player.z];
  const heading=session&&headPose?headPose.heading:player.yaw;
  Object.assign(panel,summonPose(head,heading,distance));if(!session&&!radial&&!['md.retro','md.radio','md.watch','md.video'].includes(activities?.active()?.app.id))panel.y+=.13;runtime.setPanel(panel);
  if(mode)switchBoard(mode);else{media.placeVisible();drawBoard()}
  if(radial){pointers.reset();wheelKeyboard=false}
  if(!session){player.pitch=0;keys.clear();releaseStick();focusPanel=true;document.body.classList.add('scene-focus')}
  if(browserMode())pollBrowser();
}
function focusBrowser(){summonPanel(requestedURL&&spatial?'page':'address')}
function hidePanel(){announceChoice();gameInput.release();if(isActivityMode(boardMode)||(boardMode==='editor'&&isActivityMode(editor?.returnMode))){activities.park();editor=null;editorBusy=false;boardMode='activities';panelStyle()}panel.visible=false;runtime.setPanel(panel);media.placeVisible();leaveFocus();hover='';wheel=null;wheelKeyboard=false;panelStyle()}
function activateWorld(id,persist=true){
 if(!catalog.world(id))return;if(id===worldId){if(id==='relay'){creator.worldChanged();syncWorld(true);reset()}return}
 storePose();catalog.switch(id);if(persist)saveMotion();
 if(panel.visible)summonPanel();drawBoard()
}
function cycleTab(){const modes=['activities','browser','worlds','create','explore','map','files','settings'],current=['address','page','pageKeys'].includes(boardMode)?'browser':boardMode==='wifi'?'settings':boardMode;
  const next=modes[(modes.indexOf(current)+1)%modes.length];summonPanel(next==='browser'?(requestedURL&&spatial?'page':'address'):next)}
function leaveFocus(){focusPanel=false;document.body.classList.remove('scene-focus')}
function selectRay(ray){if(gameInput.owner||gameInput.returnGate)return false;const hit=hitPanel(ray),mediaHit=media.hit(ray,panelRayHit);if(mediaHit&&!hit){media.select();return true}if(!hit&&gameMedia.hit(ray,panelRayHit)){gameMedia.select();return true}const item=zone(hit);if(item){clickBoard(item.id,hit);return true}if(panel.visible&&wheel){if(!session)hidePanel();return true}if(hit)return true;const furniture=furnitureChoice(ray);if(furniture)return selectFurniture(furniture);const obj=runtime.hitObject?.(ray,40);if(obj){if(creator.state.editing&&catalog.selected!==obj.id){creator.select(obj.id);summonPanel('object');return true}const used=creator.useObject(obj);if(creator.state.editing&&used)summonPanel('object');return used}if(creator.state.equipped&&!creator.state.editing)jumpPlayer();return false}
function beginGrab(ray,side){
 if(!creator.state.editing||wheel||hitPanel(ray))return false;const h=runtime.hitObject?.(ray,20),o=catalog.current.objects.find(o=>o.id===catalog.selected);
 if(grab&&side!==grab.side){grab.second=side;grab.twoStart=null;return true}
 if(!h||!o||h.id!==o.id||o.frozen)return false;
 grab={id:o.id,side,depth:h.t,original:JSON.parse(JSON.stringify(o)),last:JSON.parse(JSON.stringify(o)),offset:o.position.map((n,i)=>n-h.point[i]),startRay:ray,second:null,twoStart:null};
 return true;
}
function updateGrab(rays,depthDelta=0){
 if(!grab)return;const ray=rays.get(grab.side);if(!ray)return;
 if(grab.second&&rays.get(grab.second)){const b=rays.get(grab.second),d=Math.hypot(...ray.o.map((v,i)=>v-b.o[i]));if(!grab.twoStart)grab.twoStart=Math.max(.08,d);grab.last.scale=clampScale(grab.original.scale.map(n=>n*clamp(d/grab.twoStart,.1,10)))}
 else{grab.depth=clamp(grab.depth+depthDelta,.6,18);grab.last.position=ray.o.map((n,i)=>clamp(n+ray.d[i]*grab.depth+grab.offset[i],-100,100))}
 runtime.previewTransform?.(grab.id,{position:grab.last.position,scale:grab.last.scale})
}
function endGrab(cancel=false){if(!grab)return;const g=grab;grab=null;if(cancel){runtime.previewTransform?.(g.id,g.original);return}
 if(JSON.stringify(g.original.position)!==JSON.stringify(g.last.position)||JSON.stringify(g.original.scale)!==JSON.stringify(g.last.scale))catalog.update(g.id,{position:g.last.position,scale:g.last.scale},'Grab / scale '+g.original.name)}

window.addEventListener('keydown',e=>{
  let k=e.key.toLowerCase();if(e.target.closest?.('#launch,#html-lab,#online-picker')||e.target.closest?.('#retro-picker,#radio-view')&&e.key!=='Escape')return;heldKeys.add(k);
  if(gameInput.returnGate&&!gameInput.owner){e.preventDefault();return}
  if(gameInput.owner){if(k==='escape'||k==='q'){e.preventDefault();hidePanel();return}e.preventDefault();if(Object.hasOwn(KEY_PAD,k))gameKeys.add(k);return}
  if(boardMode==='editor'&&editor&&!editorBusy){if((e.ctrlKey||e.metaKey)&&k==='v')return;if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();editorInput(e.key);return}if(k==='backspace'){e.preventDefault();clickBoard('editor:back');return}if(k==='escape'){cancelEditor();return}if(k==='enter'&&['worldSource','writeText','activityField'].includes(editor.kind)){e.preventDefault();editorInput('\n');return}}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(panel.visible&&boardMode==='address'&&addressKeys&&!e.target.closest?.('button,a')){
    if(e.key.length===1){e.preventDefault();clickBoard('key:'+e.key);return}
    if(['backspace','escape','enter'].includes(k)){e.preventDefault();clickBoard(k==='escape'?'address-keys':k==='enter'?'go':'delete');return}
  }
  if(panel.visible&&wheel&&!e.target.closest?.('button,a')){
    if(['arrowleft','arrowright','arrowup','arrowdown'].includes(k)){
      e.preventDefault();const list=wheel.items,index=list.findIndex(t=>t.id===hover),direction=['arrowright','arrowdown'].includes(k)?1:-1;
      hover=list[index<0?(direction>0?0:list.length-1):(index+direction+list.length)%list.length].id;
      wheelKeyboard=true;drawBoard();return
    }
    if(k==='enter'&&hover){e.preventDefault();if(!e.repeat)clickBoard(hover);return}
    if(k==='escape'||k==='backspace'){e.preventDefault();if(!e.repeat)clickBoard(wheel.hub);return}
  }
  if(['w','a','s','d','e','r','arrowleft','arrowright','arrowup','arrowdown','shift','enter',' ','tab','escape','[',']','f1','c','q'].includes(k)){e.preventDefault();keys.add(k)}
  if(e.repeat)return;
  if(k==='e')focusBrowser();
  if(k==='q'){if(panel.visible&&wheel)hidePanel();else activities.launcher()}
  if(k==='tab'){if(panel.visible&&wheel){const i=wheel.items.findIndex(e=>e.id===hover);hover=wheel.items[(i+1)%wheel.items.length].id;wheelKeyboard=true;drawBoard()}else activities.launcher()}
  if(k==='escape'){endGrab(true);hidePanel()}
  if(k==='f1'||k==='c'){creator.editMode(!creator.state.editing);if(creator.state.editing)summonPanel('create')}
  if(k===' ')jumpPlayer();
  if(k==='['||k===']'){leaveFocus();player.yaw+=(k==='['?1:-1)*snapDegrees*Math.PI/180}
  if(k==='r'){leaveFocus();reset();summonPanel()}
  if((k==='arrowleft'||k==='arrowright')&&activeShelf()){modules.shelfMove(activeShelf(),k==='arrowright'?1:-1);return}
  if(k==='enter'&&!wheel&&!e.target.closest?.('#launch,button,a')){
    if(activeShelf()){void modules.shelfLaunch(activeShelf());return}
    selectRay(desktopRay(canvas.clientWidth/2,canvas.clientHeight/2))
  }
});window.addEventListener('keyup',e=>{keys.delete(e.key.toLowerCase());gameKeys.delete(e.key.toLowerCase());heldKeys.delete(e.key.toLowerCase())});
window.addEventListener('blur',()=>{keys.clear();gameKeys.clear();heldKeys.clear();touchPointers.clear();directionPointers.clear();touchMask=0;releaseStick();endGrab(true);
 // Moving focus into either official player is not leaving the game session.
 setTimeout(()=>{if(session&&session.visibilityState==='visible'){gameInput.sample(0,true);return}if(!document.hidden&&(document.activeElement?.closest?.('#watch-view .radio-player iframe,#radio-view .radio-player iframe')||document.activeElement?.classList?.contains?.('module-frame'))){gameInput.sample(0,true);return}gameInput.release()},0)
});
// Keep each touch independent, so sliding a direction does not release a
// simultaneous jump/action. Capture the whole D-pad, not individual arrows.
const directionPad=$('retro-direction');
directionPad.addEventListener('pointerdown',e=>{
 if(!gameInput.owner)return;e.preventDefault();directionPointers.add(e.pointerId);
 directionPad.setPointerCapture?.(e.pointerId);
 setTouchPointer(e.pointerId,touchDirectionMask(e.clientX,e.clientY,directionPad.getBoundingClientRect()));
});
directionPad.addEventListener('pointermove',e=>{
 if(gameInput.owner&&directionPointers.has(e.pointerId))setTouchPointer(e.pointerId,touchDirectionMask(e.clientX,e.clientY,directionPad.getBoundingClientRect()));
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])directionPad.addEventListener(event,e=>{directionPointers.delete(e.pointerId);setTouchPointer(e.pointerId,0)});
for(const [name,index] of Object.entries(touchButtons)){
 if(index>=4&&index<=7)continue;
 const el=$('retro-'+name);
 el.addEventListener('pointerdown',e=>{if(!gameInput.owner)return;e.preventDefault();el.setPointerCapture?.(e.pointerId);setTouchPointer(e.pointerId,1<<index)});
 for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,e=>setTouchPointer(e.pointerId,0));
}
$('retro-release').addEventListener('click',()=>hidePanel());
$('game-watch').addEventListener('click',()=>{if(gameInput.owner!=='md.retro'||session)return;if(watchOverlay){closeWatchShelf();return}watchOverlay=true;modules.open('md.watch');drawBoard()});
$('phone-video-toggle').addEventListener('click',()=>media.toggle());
$('video-file').addEventListener('change',e=>{const file=e.target.files?.[0];if(file){activities.open('md.video');void modules.action('md.video','rom',file).catch(err=>creatorMessage(err.message))}e.target.value=''});
$('activities-button').addEventListener('click',()=>{canvas.focus?.({preventScroll:true});if(panel.visible&&wheel)hidePanel();else activities.launcher()});
$('jump-button').addEventListener('pointerdown',e=>{e.preventDefault();flightBoost=true;jumpPlayer()});$('jump-button').addEventListener('pointerup',()=>flightBoost=false);$('jump-button').addEventListener('pointercancel',()=>flightBoost=false);
$('import-file').addEventListener('change',async e=>{const file=e.target.files?.[0];if(file)try{await importBytes(await file.arrayBuffer(),file.name)}catch(err){creatorMessage(err.message)}e.target.value=''});
$('html-lab-close').addEventListener('click',()=>{$('html-lab-frame').src='about:blank';$('html-lab').hidden=true});
window.addEventListener('paste',e=>{
  if(panel.visible&&boardMode==='address'&&addressKeys){e.preventDefault();address=(address+(e.clipboardData?.getData('text')||'').trim()).slice(0,2048);drawBoard();return}
  if(boardMode==='editor'&&editor&&!editorBusy){e.preventDefault();editorInput(e.clipboardData?.getData('text')||'')}});

$('select').addEventListener('click',()=>selectRay(desktopRay(canvas.clientWidth/2,canvas.clientHeight/2)));
canvas.addEventListener('pointerdown',e=>{
  if(drag||gameInput.owner||gameInput.returnGate)return;canvas.setPointerCapture(e.pointerId);
  const ray=desktopRay(e.clientX,e.clientY),hit=hitPanel(ray);
  if(wheel&&panel.visible){wheelKeyboard=false;mouseRay=[e.clientX,e.clientY];updateHover([ray]);drag={menu:true,id:e.pointerId};return}
  const target=zone(hit),touch=e.pointerType==='touch'||e.pointerType==='pen';
  const grabbing=beginGrab(ray,'mouse');
  drag={grabbing,id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,d:0,dy:0,
   touch,ui:touch&&!!hit&&!grabbing,mode:boardMode,target:target?.id,web:target?.id==='surface',hit};
});
canvas.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'){wheelKeyboard=false;mouseRay=[e.clientX,e.clientY]}
  if(!drag||drag.id!==e.pointerId)return;
  if(drag.menu){mouseRay=[e.clientX,e.clientY];updateHover([desktopRay(...mouseRay)]);return}
  let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.d=drag.touch?Math.max(drag.d,Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)):drag.d+Math.abs(dx)+Math.abs(dy);drag.dy+=dy;drag.x=e.clientX;drag.y=e.clientY;if(drag.grabbing){updateGrab(new Map([['mouse',desktopRay(e.clientX,e.clientY)]]));return}if(drag.web||drag.ui)return;
  if(drag.d>(drag.touch?12:6)&&!gameInput.owner){if(wheel&&panel.visible)hidePanel();leaveFocus();player.yaw-=dx*.003;player.pitch=clamp(player.pitch-dy*.003,-1.15,1.15)}
});
canvas.addEventListener('pointerup',e=>{
  if(drag&&drag.id===e.pointerId){
    if(drag.menu){
      if(e.pointerType!=='mouse')mouseRay=null;
      if(wheel&&panel.visible)selectRay(desktopRay(e.clientX,e.clientY))
    }else if(drag.grabbing)endGrab();
    else if(drag.d<=(drag.touch?12:6)){
     if(drag.ui&&drag.target&&panel.visible&&drag.mode===boardMode&&zones.some(z=>z.id===drag.target))clickBoard(drag.target,drag.hit);
     else selectRay(desktopRay(e.clientX,e.clientY))
    }
    else if(drag.web&&frameRect)bridgeCommand('scroll',{dy:Math.round(clamp(-drag.dy*2,-600,600)),x:clamp((drag.hit.x-frameRect.x)/frameRect.w,0,1),y:clamp((drag.hit.y-frameRect.y)/frameRect.h,0,1)});
    drag=null
  }
});
canvas.addEventListener('wheel',e=>{
  if(activeShelf()){e.preventDefault();modules.shelfScroll(activeShelf(),e.deltaX||e.deltaY);return}
  const h=hitPanel(desktopRay(e.clientX,e.clientY));if(zone(h)?.id==='surface'&&frameRect){e.preventDefault();bridgeCommand('scroll',{dy:Math.round(clamp(e.deltaY,-600,600)),x:clamp((h.x-frameRect.x)/frameRect.w,0,1),y:clamp((h.y-frameRect.y)/frameRect.h,0,1)})}
},{passive:false});
for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(drag?.id===e.pointerId){endGrab(true);drag=null;mouseRay=null}});
canvas.addEventListener('pointerleave',()=>{mouseRay=null});
let pendingGameResize=false;
function refreshCapturedGame(){
 if(gameInput.owner==='md.retro'&&!session){
  if(pendingGameResize)return;pendingGameResize=true;
  requestAnimationFrame(()=>{pendingGameResize=false;if(gameInput.owner!=='md.retro'||session)return;
   // One recomposed still after rotation/fullscreen, not continuous renders.
   freezeWorldBackdrop();modules.get('md.retro')?.module?.resizeGame?.();
  });return true
 }
 return false
}
window.addEventListener('resize',()=>{if(!refreshCapturedGame()&&focusPanel&&!session)summonPanel()});
// Recompose once when the dock or viewport changes size, never on every frame.
if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(()=>refreshCapturedGame());observer.observe(canvas);observer.observe($('radio-view'));observer.observe($('watch-view'));}
function desktopRay(x,y){const m=camera(player.x,1.68+(player.y||0),player.z,player.yaw,player.pitch),f=flatHalfHeight(canvas.clientWidth,canvas.clientHeight),a=canvas.clientWidth/canvas.clientHeight;const xx=(x/canvas.clientWidth*2-1)*f*a,yy=(1-y/canvas.clientHeight*2)*f;return{o:pos(m),d:norm([m[0]*xx+m[4]*yy-m[8],m[1]*xx+m[5]*yy-m[9],m[2]*xx+m[6]*yy-m[10]])}}
let last=0;let entering=false;
function playerTransform(){return model(player.x,baseHeight+(player.y||0),player.z,1,1,1,player.yaw)}
function rayFrom(frame,source){try{let p=frame.getPose(source.targetRaySpace,refSpace);if(!p)return null;let a=mm(playerTransform(),p.transform.matrix);return{o:pos(a),d:norm(forward(a)),side:source.handedness}}catch{return null}}
function getStick(input){let a=input?.gamepad?.axes||[];return a.length>=4?[a[2]||0,a[3]||0]:[a[0]||0,a[1]||0]}
function updateHead(frame){const pose=frame?.getViewerPose(refSpace);if(!pose)return null;localViewer={position:pos(pose.transform.matrix),heading:Math.atan2(-forward(pose.transform.matrix)[0],-forward(pose.transform.matrix)[2])};if(needsSeatAnchor&&seated){player=seatedPose(seated,localViewer,baseHeight);needsSeatAnchor=false}const cam=mm(playerTransform(),pose.transform.matrix);headPose={position:pos(cam),heading:Math.atan2(-forward(cam)[0],-forward(cam)[2])};return pose}
function updateHover(rays){
 let furniture=null;if(!panel.visible)furniture=rays.map(furnitureChoice).filter(Boolean).sort((a,b)=>a.t-b.t)[0]||null;
 runtime.setFurnitureCue?.(furniture,furniture?.kind==='seat'?(seated?.id===furniture.target.id?'Stand up':'Sit'):'Screen');
 if(!panel.visible)return;
 let next='';
 if(session&&wheel){
   const samples=rays.map(r=>{const hit=hitPanel(r);return hit&&{side:r.side,x:hit.x,y:hit.y}}).filter(Boolean);
   const target=pointers.choose(samples);
   if(target)next=pickWheel(target.x,target.y)||''
 }else next=rays.map(r=>zone(hitPanel(r))).find(Boolean)?.id||'';
 if(next!==hover){hover=next;drawBoard()}
}
function syncPhoneVideo(){
 const b=$('phone-video-toggle'),visible=phoneLayout()&&!panel.visible&&media.kind()==='video';
 b.hidden=!visible;
 if(visible){const label=media.status().paused?'Resume video':'Pause video';if(b.textContent!==label)b.textContent=label}
}
let lastGameMaintenance=-Infinity;
function gameMaintenance(t){
  // Keep logical background timers working without per-frame DOM/pose work.
  if(t<lastGameMaintenance||t-lastGameMaintenance>=500){lastGameMaintenance=t;periodic(t)}
}
function frameLoop(t,frame){
  const dt=last?Math.min(Math.max((t-last)/1000,0),.05):0;last=t;
  const retroGame=gameInput.owner==='md.retro',flatGame=retroGame&&!session;
  // Non-immersive gameplay presents directly. Do not draw the 3D world,
  // copy TV textures, run simulation, or refresh non-game UI every frame.
  // Keep input polling at display cadence, and never suspend headset tracking.
  if(flatGame)$('phone-video-toggle').hidden=true;
  else{syncPhoneVideo();syncScreenSurface()}
  if(session&&frame){
    modules.tickGame?.('md.retro',t);
    const pose=updateHead(frame);if(!pose)return;
    if(needsXRSummon){needsXRSummon=false;if(panel.visible)summonPanel()}
    const inputs=Array.from(session.inputSources),l=inputs.find(i=>i.handedness==='left'),r=inputs.find(i=>i.handedness==='right');
    const neutral=gameInput.owner?xrGameNeutral(l,r,gameBindings):xrWorldNeutral(l,r,turnMode);
    if(gameInput.owner||!gameInput.worldReady(neutral)){
      gameInput.sample(xrPad(l,r,gameBindings),neutral);runtime.render(player,baseHeight,true,[],t);if(retroGame)gameMaintenance(t);else periodic(t);return
    }
    const [lx,ly]=getStick(l),[rx]=getStick(r);
    const lr=l&&rayFrom(frame,l),h=lr&&hitPanel(lr);
    const shelfOpen=activeShelf();
    if(shelfOpen&&Math.abs(lx)>.22){
      if(t-lastScroll>70){modules.shelfScroll(shelfOpen,lx*56);lastScroll=t}
    }else if(Math.abs(ly)>.2&&Math.abs(ly)>Math.abs(lx)&&zone(h)?.id==='surface'&&frameRect&&!l.gamepad?.buttons[0]?.pressed){
      if(t-lastScroll>150){bridgeCommand('scroll',{dy:Math.round(ly*220),x:clamp((h.x-frameRect.x)/frameRect.w,0,1),y:clamp((h.y-frameRect.y)/frameRect.h,0,1)});lastScroll=t}
    }else if(!grab)locomotion(lx,ly,headPose.heading,dt,creator.state.mounted?walkSpeed*2.2:walkSpeed);
    const mapped=new Map(inputs.map(i=>[i.handedness,rayFrom(frame,i)]).filter(v=>v[1]));
    if(grab)updateGrab(mapped,-getStick(inputs.find(i=>i.handedness===grab.side))[1]*dt*2);
    flightBoost=!!(creator.state.equipped&&(l?.gamepad?.buttons[0]?.pressed||r?.gamepad?.buttons[0]?.pressed));
    for(const input of inputs){const face=!!input.gamepad?.buttons[5]?.pressed,jump=!!input.gamepad?.buttons[4]?.pressed,key=input.handedness,old=faceState.get(key)||{face:true,jump:true};if(face&&!old.face){creator.editMode(!creator.state.editing);if(creator.state.editing)summonPanel('create')}if(jump&&!old.jump)jumpPlayer();faceState.set(key,{face,jump})}
    advancePlayer(dt);
    const delta=turns.update({mode:turnMode==='rest'?'click':turnMode,axis:rx,leftClick:turnMode==='rest'?thumbrestTouched(l):!!l?.gamepad?.buttons[3]?.pressed,rightClick:turnMode==='rest'?thumbrestTouched(r):!!r?.gamepad?.buttons[3]?.pressed,degrees:snapDegrees,dt});
    if(delta&&!grab)turnAroundHead(player,delta,pos(pose.transform.matrix));
    updateHead(frame);
    const rays=inputs.map(input=>rayFrom(frame,input)).filter(Boolean);updateHover(rays);runtime.render(player,baseHeight,true,wheel&&panel.visible?rays.filter(r=>r.side===pointers.side):rays,t);periodic(t);return;
  }
  if(session)return;
  const pads=Array.from(navigator.getGamepads?.()||[]).filter(Boolean);
  const pad=pads.find(p=>p.mapping==='standard');
  const desktopMask=keyboardPad(gameKeys)|standardPad(pad)|touchMask;
  const desktopNeutral=desktopMask===0&&heldKeys.size===0&&keys.size===0;
  if(gameInput.owner||!gameInput.worldReady(desktopNeutral)){
    gameInput.sample(desktopMask,desktopNeutral);
    if(flatGame)gameMaintenance(t);else{runtime.render(player,0,false,[],t);periodic(t)}return
  }
  let x=clamp((keys.has('d')?1:0)-(keys.has('a')?1:0)+stickX,-1,1),y=clamp((keys.has('s')?1:0)-(keys.has('w')?1:0)+stickY,-1,1);
  if(!seated&&Math.hypot(x,y)>.18)leaveFocus();if(!grab)locomotion(x,y,player.yaw,dt,creator.state.mounted?walkSpeed*2.2:keys.has('shift')?walkSpeed*1.9:walkSpeed);flightBoost=!!(creator.state.equipped&&keys.has(' '));advancePlayer(dt);
  if(keys.has('arrowleft'))player.yaw+=dt*1.5;if(keys.has('arrowright'))player.yaw-=dt*1.5;if(keys.has('arrowup'))player.pitch=clamp(player.pitch+dt,-1.15,1.15);if(keys.has('arrowdown'))player.pitch=clamp(player.pitch-dt,-1.15,1.15);
  const center=desktopRay(canvas.clientWidth/2,canvas.clientHeight/2),furniture=!panel.visible&&furnitureChoice(center),target=zone(hitPanel(center))||(furniture?{id:furniture.kind==='seat'?(seated?.id===furniture.target.id?'Stand up':'Sit'):'Screen'}:null);if(!wheelKeyboard)updateHover(mouseRay?[desktopRay(...mouseRay)]:wheel?[]:[center]);canvas.style.cursor=hover&&panel.visible||(!panel.visible&&mouseRay&&furnitureChoice(desktopRay(...mouseRay)))?'pointer':'';runtime.render(player,0,false,[],t);periodic(t);
  $('prompt').textContent=target?'Select · '+(target.id.startsWith('key:')?target.id.slice(4):target.id.startsWith('act:')?'activity':target.id):'';$('prompt').classList.toggle('visible',!!target&&!focusPanel&&!wheel);$('select').classList.toggle('targeted',!!target);$('reticle').classList.toggle('active',!!target);$('area').textContent=activeWorld.title;
}
function periodic(t){
 activities.tick(panel.visible?boardMode:'hidden');
 if(t-lastPoseSave>5000){lastPoseSave=t;storePose()}
 const status=$('platform-status');if(status&&noticeUntil<performance.now()&&status.textContent)status.textContent='';
 const m=$('metrics-overlay');if(m){m.hidden=!catalog.state.settings.metrics;if(!m.hidden){const v=runtime.metrics?.()||{};m.textContent=Math.round(v.fps||0)+' fps · '+(v.drawCalls||0)+' draws · '+(v.physics||'Starting')}}
 if(['map','metrics'].includes(boardMode)&&panel.visible&&Math.floor(t/500)!==Math.floor((t-17)/500))drawBoard();
}
catalogReady=true;syncWorld(true);summonPanel();runtime.setLoop(frameLoop);restoreCatalog();
async function enterVR(){
  if(session||entering)return;entering=true;let started=null;
  try{
    if(!navigator.xr)throw Error('WebXR unavailable');started=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor','bounded-floor']});let type='local-floor';
    try{refSpace=await started.requestReferenceSpace(type);baseHeight=0}catch{type='local';refSpace=await started.requestReferenceSpace(type);baseHeight=1.65}
    gameInput.release();session=started;phoneMedia.hide();modules.get('md.radio')?.module?.action('stop');radioView.hide();modules.get('md.watch')?.module?.action('stop');watchView.hide();needsSeatAnchor=!!seated;
    started.addEventListener('end',()=>{gameInput.release();session=null;refSpace=null;headPose=null;localViewer=null;needsSeatAnchor=false;if(seated)player=seatedPose(seated);last=0;hover='';endGrab(true);faceState.clear();document.body.classList.remove('immersive');if(panel.visible)summonPanel();storePose()});
    started.addEventListener('selectstart',e=>{if(gameInput.owner||gameInput.returnGate)return;const ray=rayFrom(e.frame,e.inputSource);if(wheel&&panel.visible){pointers.pressed=e.inputSource.handedness;if(ray)updateHover([ray])}grabSuppress.delete(e.inputSource.handedness);if(ray&&beginGrab(ray,e.inputSource.handedness))grabSuppress.set(e.inputSource.handedness,performance.now()+60000)});
    started.addEventListener('selectend',e=>{pointers.pressed=null;if(gameInput.owner||gameInput.returnGate)return;if(grab&&(grab.side===e.inputSource.handedness||grab.second===e.inputSource.handedness)){const sides=[grab.side,grab.second];endGrab();for(const side of sides)if(side)grabSuppress.set(side,performance.now()+250)}});
    started.addEventListener('select',e=>{modules.unlockGameAudio?.('md.retro');if(gameInput.owner||gameInput.returnGate)return;if((grabSuppress.get(e.inputSource.handedness)||0)>performance.now())return;updateHead(e.frame);const ray=rayFrom(e.frame,e.inputSource);if(ray){if(wheel&&panel.visible){pointers.side=ray.side;updateHover([ray])}selectRay(ray)}});
    started.addEventListener('squeeze',e=>{if(gameInput.owner){if(e.inputSource.handedness==='right')hidePanel();return}if(gameInput.returnGate)return;if(grab){endGrab(true);return}if(creator.releaseEquipment())return;updateHead(e.frame);const mode=e.inputSource.handedness==='left'?(creator.state.editing?'command':'settings'):'activities';const same=mode==='activities'?!!wheel:['command','create'].includes(mode)?boardMode===mode:mode==='settings'?(boardMode==='settings'||boardMode==='wifi'):['address','page','pageKeys'].includes(boardMode);
      if(panel.visible&&same)hidePanel();else if(mode==='activities')activities.launcher();else summonPanel(mode)});
    started.addEventListener('visibilitychange',()=>{if(started.visibilityState==='visible')return;gameInput.release();turns.reset();endGrab(true);faceState.clear()});
    await runtime.startXR(started,type,refSpace);document.body.classList.add('immersive');last=0;turns.reset();needsXRSummon=true;
  }catch(e){console.warn('WebXR start failed',e);if(started)try{await started.end()}catch{}session=null;document.body.classList.remove('immersive');$('support').textContent='Could not start VR. Try Quest Browser.'}
  finally{entering=false}
}
// A browser tab cannot enter fullscreen without transient user activation.
// Try once on the first deliberate mobile interaction, keeping native XR separate.
let canXR=false,autoFullscreenAttempted=false;
function requestFlatFullscreen(report=false){
 const root=document.documentElement;
 if(session||document.fullscreenElement||!root.requestFullscreen)return false;
 try{
  const p=root.requestFullscreen({navigationUI:'hide'});
  p?.catch?.(()=>{if(report)$('support').textContent='Fullscreen unavailable in this browser'});
  return true;
 }catch{if(report)$('support').textContent='Fullscreen unavailable in this browser';return false}
}
function toggleFullscreen(){
 autoFullscreenAttempted=true;
 if(document.fullscreenElement){document.exitFullscreen?.().catch(()=>{});return}
 requestFlatFullscreen(true);
}
function startMobileFullscreen(e){
 if(autoFullscreenAttempted||session||entering||spatial||!matchMedia('(pointer: coarse)').matches)return;
 if(e?.isTrusted===false||e?.target?.closest?.('#vr,#fullscreen,#retro-picker,#online-picker,#html-lab,#launch,a,input,textarea,select'))return;
 if(navigator.userActivation?.isActive===false)return;
 autoFullscreenAttempted=true;requestFlatFullscreen();
}
function updateFullscreenControl(){
 const b=$('fullscreen');b.hidden=typeof document.documentElement.requestFullscreen!=='function';
 b.textContent=document.fullscreenElement?'Exit full screen':'Full screen';
}
async function probeXR(){
 let supported=false;try{supported=!!navigator.xr&&await navigator.xr.isSessionSupported('immersive-vr')}catch{}
 canXR=supported;$('vr').hidden=!supported;$('vr').disabled=!supported;
}
$('vr').addEventListener('click',()=>{if(canXR)enterVR()});
$('fullscreen').addEventListener('click',toggleFullscreen);
document.addEventListener('pointerup',startMobileFullscreen,true);
document.addEventListener('click',startMobileFullscreen,true);
document.addEventListener('fullscreenchange',updateFullscreenControl);
updateFullscreenControl();void probeXR();
// WebXR capability is independent from Fullscreen API support and permissions.
// A phone reporting immersive-vr still gets flat fullscreen on its first tap.
if(navigator.userActivation?.isActive)startMobileFullscreen();
navigator.xr?.addEventListener?.('devicechange',()=>{void probeXR()});
window.addEventListener('pagehide',()=>{gameInput.release();storePose();flushCatalog()});
window.addEventListener('pageshow',()=>{navigating=false;last=0;releaseStick();keys.clear();if(spatial)pollBrowser()});
