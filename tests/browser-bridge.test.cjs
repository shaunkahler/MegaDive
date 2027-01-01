// Integration tests against the real world script, with the DOM, GL and loopback transport stubbed.
// These are not native WebView or physical-device tests.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const core=require('../dist/platform-core.js'),{createCreatorUI}=require('../dist/creator-ui.js');
const {createMediaScreen}=require('../dist/media-screen.js');
const activityCore=require('../dist/activity-core.js'),activityUI=require('../dist/activity-ui.js');
const modules=require('../dist/activity-modules.js'),input=require('../dist/input-router.js'),isolated=require('../dist/isolated-runtime.js'),widget=require('../dist/soundcloud-widget.js');
const source=fs.readFileSync(path.join(__dirname,'../dist/world.js'),'utf8').replace(/^import .*;\s*$/gm,'');
function world(native,canWrite=true,wifiController=true,startMode='address'){
  const device={network:"Wi-Fi",wifi:true,battery:74,volume:5,maxVolume:15,validated:true,canWriteSettings:canWrite,brightness:128,brightnessMode:0,screenTimeout:60000,wifiController};
  const calls=[],opens=[],draws=[];
  const no=()=>{};
  const gl=new Proxy({}, {get(_,key){return typeof key==='string'&&key===key.toUpperCase()?1:()=>({});}});
  const ctx=new Proxy({}, {get(_,key){return key==='drawImage'?(...a)=>draws.push(a):no;}});
  const els=new Map();
  const el=()=>{
    const handlers=new Map();
    return {style:{},classList:{add:no,remove:no,toggle:no},addEventListener:(type,handler)=>{const items=handlers.get(type)||[];items.push(handler);handlers.set(type,items)},fire:(type,event={})=>{for(const handler of handlers.get(type)||[])handler({preventDefault:no,...event})},setAttribute:no,clientWidth:1200,clientHeight:800,getContext:k=>k==='webgl2'?gl:ctx};
  };
  const document={body:el(),documentElement:{},getElementById:id=>{if(!els.has(id))els.set(id,el());return els.get(id)},createElement:el,addEventListener:no,hidden:false};
  const data=new Map();
  const window={addEventListener:no,open:(...a)=>opens.push(a)};
  const context=vm.createContext({
    createSpatialRuntime:()=>({switchWorld:id=>({blocks:[],bounds:21,spawn:[0,6],title:id}),setPanel:no,markBoardDirty:no,markDockDirty:no,setLoop:no,render:no,loadObjects:no,selectObject:no,toast:no}),
    ...require('../dist/radial-menu.js'),...require('../dist/lounge.js'),...require('../dist/spatial-controls.js'),...core,...activityCore,...activityUI,...modules,...input,...isolated,...widget,createMediaScreen,createPhoneMedia:()=>({render:()=>false,hide:no}),createRadioView:()=>({render:()=>false,hide:no}),createCreatorUI,AssetLibrary:class{},
    panelRayHit:()=>null,summonPose:(head,yaw,d)=>({x:head[0]-Math.sin(yaw)*d,y:head[1],z:head[2]-Math.cos(yaw)*d,yaw,visible:true}),
    TurnController:class {reset(){} update(){return 0}},turnAroundHead:no,
    WORLDS:[{id:'coast',title:'The overlook',description:'Coast'},{id:'studio',title:'The studio',description:'Studio'}],
    console,document,window,location:native?{hostname:'127.0.0.1',protocol:'http:',hash:'#md=testcap',pathname:'/',search:''}:{hostname:'example.test',protocol:'https:',hash:'',pathname:'/',search:''},history:{replaceState:no},sessionStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},URL,URLSearchParams,Math,Float32Array,Array,performance:{now:()=>10000},requestAnimationFrame:()=>1,cancelAnimationFrame:no,setInterval:no,clearTimeout:no,setTimeout:(fn)=>{fn();return 1},matchMedia:()=>({matches:false}),navigator:{},AbortSignal,
    listOnline:async()=>{throw Error('Online library unavailable.')},readOnline:async()=>{throw Error('Online library unavailable.')},uploadOnline:async()=>{throw Error('Online library unavailable.')},
    createImageBitmap:async()=>({close:no}),fetch:async(url,opts)=>{
      calls.push({url,opts});
      if(url==='/api/catalog')return {ok:true,json:async()=>({})};
      if(url==='/api/preferences')return {ok:true,json:async()=>({})};
      if(url==='/api/settings')return {ok:true,json:async()=>({...device})};
      if(url==='/api/files/mutate')return {ok:true,json:async()=>({ok:true})};
      if(url==='/api/wifi'){
        const d=JSON.parse(opts.body);if(!wifiController)return {ok:false,status:403,json:async()=>({error:'Controller unavailable'})};
        if(d.op==='radio')device.wifi=d.enabled;
        if(d.op==='results')return {ok:true,json:async()=>({networks:[{ssid:'Lab Wi-Fi',security:'wpa2',rssi:-42},{ssid:'Cafe',security:'open',rssi:-63}]})};
        return {ok:true,json:async()=>({ok:true})};
      }
      if(url.startsWith('/api/files'))return {ok:true,json:async()=>({id:'folder',parent:'',name:'Files',canCreate:canWrite,entries:[{id:'example',name:'notes.txt',mime:'text/plain',size:100,directory:false,canRename:canWrite,canDelete:canWrite,canEdit:canWrite}]})};
      if(url.startsWith('/api/preview'))return {ok:true,json:async()=>({id:'example',name:'notes.txt',mime:'text/plain',kind:'text',text:'Hello from storage',size:100,canRename:canWrite,canDelete:canWrite,canEdit:canWrite})};
      if(url==='/api/state')return {ok:true,json:async()=>({url:'https://www.google.com/',title:'Google',loading:false,error:''})};
      if(url.startsWith('/api/frame'))return {status:200,blob:async()=>new Blob(['test']),headers:{get:()=>7}};
      if(url==='/api/control'){
        const d=JSON.parse(opts.body);
        if(d.op==='volume')device.volume+=d.step;
        else if(d.op==='brightness')device.brightness+=d.step*16;
        else if(d.op==='brightnessMode')device.brightnessMode=d.mode;
        else if(d.op==='timeout')device.screenTimeout=d.ms;
        else return {ok:true,status:202};
        return {ok:true,status:200,json:async()=>({...device})};
      }
      return {ok:true,status:202};
    },Blob});
  vm.runInContext(source,context);
  if(startMode!=='activities')vm.runInContext('switchBoard('+JSON.stringify(startMode)+')',context);
  return {run:x=>vm.runInContext(x,context),calls,opens,draws};
}
test('native mode opens Google inside the same world and composites frame',async()=>{
  const w=world(true);
  w.run("clickBoard('google')");
  await w.run("commandQueue");
  await new Promise(r=>setImmediate(r));
  assert.equal(w.run("boardMode"),'page');
  assert.equal(w.opens.length,0);
  const req=w.calls.find(c=>c.url==='/api/control');
  assert.equal(req.opts.headers.Authorization,'Bearer testcap');
  assert.deepEqual(JSON.parse(req.opts.body),{op:'navigate',url:'https://www.google.com/'});
  await w.run('pollBrowser()');
  assert(w.draws.length>0);
  assert.equal(w.run('frameSeq'),7);
});
test('browser hit maps to normalized viewport; keyboard forwards text and external launch is separate',async()=>{
  const w=world(true);
  w.run("clickBoard('google')");await w.run('commandQueue');
  w.run("clickBoard('surface',{x:540,y:341});clickBoard('keyboard');clickBoard('text:a');clickBoard('enterPage');clickBoard('down')");
  await w.run('commandQueue');
  const commands=w.calls.filter(x=>x.url==='/api/control').map(x=>JSON.parse(x.opts.body));
  assert.deepEqual(commands[1],{op:'tap',x:.5,y:.5});
  assert.deepEqual(commands[2],{op:'text',text:'a'});
  assert.deepEqual(commands[3],{op:'enter'});
  assert.equal(commands[4].op,'scroll');
  w.run("clickBoard('external')");
  assert.equal(w.opens[0][0],'https://www.google.com/');
  assert.equal(w.run('boardMode'),'pageKeys');
});
test('hosted preview retains external launch without pretending to render pages',()=>{
  const w=world(false);
  w.run("clickBoard('google')");
  assert.equal(w.opens[0][0],'https://www.google.com/');
  assert.equal(w.run('boardMode'),'address');
  assert.equal(w.calls.length,0);
});

test('shift toggles uppercase and shifted punctuation, and is consumed on both keyboards',async()=>{
  const w=world(true);
  w.run("clickBoard('shift')");
  assert(w.run("zones.some(z=>z.id==='key:A')"));
  assert(w.run("zones.some(z=>z.id==='key:!')"));
  w.run("clickBoard('key:A')");
  assert.equal(w.run('address'),'A');
  assert.equal(w.run('shifted'),false);
  w.run("clickBoard('google');clickBoard('keyboard');clickBoard('shift')");
  assert(w.run("zones.some(z=>z.id==='text:A')"));
  w.run("clickBoard('text:A')");await w.run('commandQueue');
  assert.equal(w.run('shifted'),false);
  assert(w.calls.some(c=>c.url==='/api/control'&&JSON.parse(c.opts.body).text==='A'));
});
test('authenticated file listing and text preview, device status, volume and movement settings',async()=>{
  const w=world(true);
  w.run("switchBoard('files')");await new Promise(r=>setImmediate(r));
  assert.equal(w.run('fileState.entries[0].name'),'notes.txt');
  w.run("clickBoard('file:example')");await new Promise(r=>setImmediate(r));
  assert.equal(w.run('preview.text'),'Hello from storage');
  assert(w.calls.find(c=>c.url.startsWith('/api/preview')).opts.headers.Authorization==='Bearer testcap');
  w.run("switchBoard('settings')");await new Promise(r=>setImmediate(r));
  assert.equal(w.run('deviceState.network'),'Wi-Fi');
  w.run("clickBoard('walk:3.6');clickBoard('snap:45');clickBoard('vol:1')");await w.run('commandQueue');
  assert.equal(w.run('walkSpeed'),3.6);assert.equal(w.run('snapDegrees'),45);
  assert(w.calls.some(c=>c.url==='/api/control'&&JSON.parse(c.opts.body).op==='volume'));
});

test('device settings control real bridge operations and read back status',async()=>{
  const w=world(true);
  await w.run('loadSettings()');w.run("switchBoard('settings')");
  w.run("clickBoard('bright:1');clickBoard('timeout:120000');clickBoard('brightMode:1')");await w.run('commandQueue');
  const commands=w.calls.filter(c=>c.url==='/api/control').map(c=>JSON.parse(c.opts.body));
  assert.deepEqual(commands,[{op:'brightness',step:1},{op:'timeout',ms:120000},{op:'brightnessMode',mode:1}]);
  assert.equal(w.run('deviceState.brightness'),144);assert.equal(w.run('deviceState.screenTimeout'),120000);assert.equal(w.run('deviceState.brightnessMode'),1);
  assert(!w.run("zones.some(z=>z.id==='bright:1')"));
});
test('denied display permissions remove write controls and block commands',async()=>{
  const w=world(true,false);
  await w.run("loadSettings()");w.run("switchBoard('settings')");
  assert(!w.run("zones.some(z=>z.id.startsWith('bright:')||z.id.startsWith('timeout:')||z.id.startsWith('brightMode:'))"));
  w.run("clickBoard('bright:1');clickBoard('timeout:30000')");await w.run('commandQueue');
  assert.equal(w.calls.filter(c=>c.url==='/api/control').length,0);
  w.run("clickBoard('vol:1')");await w.run('commandQueue');
  assert.equal(w.run("deviceState.volume"),6);
});
test('settings panels fit inside the world-space board without control collisions',async()=>{
  for(const allowed of [true,false]){
    const w=world(true,allowed);await w.run('loadSettings()');w.run("switchBoard('settings')");
    const zones=JSON.parse(w.run('JSON.stringify(zones)'));
    for(const [i,a] of zones.entries()){
      assert(a.x>=0&&a.y>=0&&a.x+a.w<=1080&&a.y+a.h<=648);
      for(const b of zones.slice(i+1))assert(!(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y),a.id+' overlaps '+b.id);
    }
  }
});

const settle=()=>new Promise(r=>setImmediate(r));
test('create folder and text file using world-space keyboard without native handoff',async()=>{
  const w=world(true);await w.run("loadFiles('folder')");w.run("switchBoard('files')");await settle();
  w.run("clickBoard('files-mkdir');clickBoard('editor:key:t');clickBoard('editor:key:e');clickBoard('editor:key:s');clickBoard('editor:key:t')");
  await w.run('submitEditor()');
  assert.deepEqual(JSON.parse(w.calls.find(c=>c.url==='/api/files/mutate').opts.body),{op:'mkdir',id:'folder',name:'test'});
  assert.equal(w.run('boardMode'),'files');assert.equal(w.opens.length,0);
  w.run("clickBoard('files-new');clickBoard('editor:key:a');clickBoard('editor:key:.');clickBoard('editor:key:t');clickBoard('editor:key:x');clickBoard('editor:key:t')");
  await w.run('submitEditor()');
  assert.deepEqual(JSON.parse(w.calls.filter(c=>c.url==='/api/files/mutate').at(-1).opts.body),{op:'createText',id:'folder',name:'a.txt'});
});
test('read-only files omit mutation controls',async()=>{
  const w=world(true,false);w.run("switchBoard('files')");await settle();
  assert(!w.run("zones.some(z=>z.id==='files-mkdir')"));
  w.run("clickBoard('file:example')");await settle();
  assert(!w.run("zones.some(z=>['file:rename','file:delete','file:edit'].includes(z.id))"));
});
test('text edits send prior content; delete requires an explicit confirmation screen',async()=>{
  const w=world(true);w.run("switchBoard('files')");await settle();
  w.run("clickBoard('file:example')");await settle();
  w.run("clickBoard('file:edit');clickBoard('editor:key:!')");
  await w.run('submitEditor()');
  assert.deepEqual(JSON.parse(w.calls.find(c=>c.url==='/api/files/mutate').opts.body),{op:'writeText',id:'example',expectedText:'Hello from storage',text:'Hello from storage!',confirm:true});
  w.run("clickBoard('file:example')");await settle();w.run("clickBoard('file:delete')");
  assert.equal(w.calls.filter(c=>c.url==='/api/files/mutate').length,1);
  w.run("clickBoard('editor:cancel')");assert.equal(w.calls.filter(c=>c.url==='/api/files/mutate').length,1);
  w.run("clickBoard('file:delete')");await w.run('submitEditor()');
  assert.deepEqual(JSON.parse(w.calls.filter(c=>c.url==='/api/files/mutate').at(-1).opts.body),{op:'delete',id:'example',expectedName:'notes.txt',confirm:true});
});
test('Wi-Fi scan, radio and network credential entry stay inside world',async()=>{
  const w=world(true);await w.run('loadSettings()');w.run("switchBoard('wifi')");await settle();
  assert.equal(w.run('wifiNetworks.length'),2);
  await w.run('setWifi()');
  assert.equal(w.run('deviceState.wifi'),false);
  assert.deepEqual(JSON.parse(w.calls.find(c=>c.url==='/api/wifi'&&JSON.parse(c.opts.body).op==='radio').opts.body),{op:'radio',enabled:false});
  w.run("clickBoard('wifi:network:0')");
  assert.equal(w.run('boardMode'),'editor');
  for(const c of 'password')w.run("editorInput("+JSON.stringify(c)+")");
  await w.run('submitEditor()');
  assert.equal(w.run('editor'),null);
  assert.deepEqual(JSON.parse(w.calls.find(c=>c.url==='/api/wifi'&&JSON.parse(c.opts.body).op==='connect').opts.body),{op:'connect',ssid:'Lab Wi-Fi',security:'wpa2',password:'password'});
  assert.equal(w.run('boardMode'),'wifi');
  assert.equal(w.opens.length,0);
  assert(w.calls.filter(c=>c.url==='/api/wifi').every(c=>c.opts.headers.Authorization==='Bearer testcap'));
});
test('missing optional Wi-Fi controller has no handoff or radio mutation',async()=>{
  const w=world(true,true,false);w.run("switchBoard('wifi')");await settle();
  assert(!w.run("zones.some(z=>z.id==='wifi:radio')"));
  w.run("clickBoard('wifi:radio')");await settle();
  assert.equal(w.calls.filter(c=>c.url==='/api/wifi').length,0);
  assert.equal(w.opens.length,0);
});
test('new files and editor/Wi-Fi boards have nonoverlapping controls',async()=>{
  const w=world(true);w.run("switchBoard('wifi')");await settle();
  const check=()=>{const zones=JSON.parse(w.run('JSON.stringify(zones)'));for(const [i,a] of zones.entries()){
    assert(a.x>=0&&a.y>=0&&a.x+a.w<=1080&&a.y+a.h<=648);
    for(const b of zones.slice(i+1))assert(!(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y),a.id+' overlaps '+b.id)
  }};
  check();w.run("clickBoard('wifi:network:0')");check();
  w.run("switchBoard('files')");await settle();check();
  w.run("clickBoard('file:example')");await settle();check();
  w.run("clickBoard('file:edit')");check();
});
test('floating dock opens browser without teleport and world switching retains URL',async()=>{
  const w=world(true);w.run("player.x=4;player.z=7;player.yaw=1;focusBrowser()");
  assert.equal(w.run('player.x'),4);assert.equal(w.run('player.z'),7);
  w.run("clickBoard('google')");await w.run('commandQueue');
  w.run("clickBoard('dock:worlds');clickBoard('world:studio');clickBoard('dock:browser')");
  assert.equal(w.run('worldId'),'studio');assert.equal(w.run('requestedURL'),'https://www.google.com/');assert.equal(w.run('boardMode'),'page');
  w.run("clickBoard('dock:hide')");assert.equal(w.run('panel.visible'),false);assert.equal(w.run('browserMode()'),false);
  w.run('focusBrowser()');assert.equal(w.run('panel.visible'),true);assert.equal(w.run('boardMode'),'page');
});

test('creator palette places, edits and undoes a world object via board actions',()=>{
 const w=world(false);
 w.run("creator.editMode(true);clickBoard('cw:add-menu');clickBoard('cw:add:box')");
 assert.equal(w.run('catalog.current.objects.length'),1);
 assert.equal(w.run('boardMode'),'object');
 w.run("clickBoard('cw:category:Color');clickBoard('cw:color:#e6bc79')");
 assert.equal(w.run('catalog.current.objects[0].color'),'#e6bc79');
 w.run("clickBoard('cw:undo')");
 assert.equal(w.run('catalog.current.objects[0].color'),'#70d7c2');
 w.run("clickBoard('cw:undo')");
 assert.equal(w.run('catalog.current.objects.length'),0);
});

test('creation, world, map and AI panel controls fit the board',()=>{
 const w=world(false);
 const check=(mode)=>{const zones=JSON.parse(w.run('JSON.stringify(zones)'));for(const [i,a] of zones.entries()){
  assert([a.x,a.y,a.w,a.h].every(Number.isFinite)&&a.w>0&&a.h>0&&a.x>=0&&a.y>=0&&a.x+a.w<=1080&&a.y+a.h<=648,mode+': '+a.id+' outside board');
  for(const b of zones.slice(i+1))assert(!(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y),mode+': '+JSON.stringify(a)+' overlaps '+JSON.stringify(b))
 }};
 for(const mode of ['worlds','create','objects','object','assets','command','code','history','map','explore','metrics','ai']){w.run('switchBoard('+JSON.stringify(mode)+')');check(mode)}
 w.run("clickBoard('cw:add:box')");
 for(const cat of ['Move','Rotate','Size','Color','Motion','Behavior','Object']){w.run('clickBoard("cw:category:'+cat+'")');check(cat)}
});

test('activity launcher opens a compact timer and dismissal leaves player and world unchanged',()=>{
 const w=world(false,true,true,'activities');
 assert.equal(w.run('boardMode'),'activities');assert.equal(w.run('panel.dockVisible'),false);
 const before=w.run('JSON.stringify(player)');
 w.run("clickBoard('act:open:md.timer')");
 assert.equal(w.run('boardMode'),'activity');assert.equal(w.run('panel.w'),2.85);
 w.run("clickBoard('act:minutes:1');clickBoard('act:timer-start')");
 assert(w.run('activities.active().end>0'));
 w.run("clickBoard('act:close')");
 assert.equal(w.run('panel.visible'),false);assert(w.run('activities.active()===null'));assert.equal(w.run('JSON.stringify(player)'),before);
});
test('activity surfaces, board hit zones, installation review and modal controls fit without overlaps',()=>{
 const w=world(false,true,true,'activities');
 const check=()=>{const zones=JSON.parse(w.run('JSON.stringify(zones)'));for(const [i,a] of zones.entries()){
  assert([a.x,a.y,a.w,a.h].every(Number.isFinite)&&a.w>0&&a.h>0&&a.x>=0&&a.y>=0&&a.x+a.w<=1080&&a.y+a.h<=648,JSON.stringify(a));
  for(const b of zones.slice(i+1))assert(!(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y),a.id+' overlaps '+b.id);
 }};
 check();w.run("clickBoard('act:library')");check();
 for(const id of ['md.timer','md.notes','md.prompt','md.tv']){w.run('activities.open('+JSON.stringify(id)+')');check();w.run('activities.close()')}
 w.run("activities.open('md.grid')");check()
 w.run("clickBoard('act:cell:0');clickBoard('act:cell:3');clickBoard('act:cell:1');clickBoard('act:cell:4');clickBoard('act:cell:2')");
 assert.equal(w.run('activities.active().output'),'X wins');w.run('activities.close()');
 const m=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/board.activity.json'),'utf8'));
 w.run('activities.previewInstall('+JSON.stringify(m)+')');check();w.run("clickBoard('act:review-next');clickBoard('act:install');activities.open('example.board')");check();
 w.run("clickBoard('act:cell:0');clickBoard('act:cell:5');clickBoard('act:request:move')");assert.equal(w.run('boardMode'),'activity-confirm');check();
 w.run("clickBoard('act:request-cancel');clickBoard('act:close')");assert.equal(w.run('panel.visible'),false);
});


test('pin native compositor beside a game and keep polling browser frames',async()=>{
 const w=world(true);
 w.run("clickBoard('youtube')");await w.run('commandQueue');await new Promise(r=>setImmediate(r));await w.run('pollBrowser()');
 w.run("clickBoard('pin-tv');activities.open('md.grid');clickBoard('act:cell:0')");
 assert.equal(w.run('media.kind()'),'browser');assert.equal(w.run('activities.active().cells[0]'),'X');
 await new Promise(r=>setImmediate(r));const count=w.calls.filter(c=>c.url.startsWith('/api/frame')).length;
 await w.run('pollBrowser()');assert(w.calls.filter(c=>c.url.startsWith('/api/frame')).length>count);
 w.run("clickBoard('act:park');activities.open('md.grid')");assert.equal(w.run('activities.active().cells[0]'),'X');
 w.run("activities.open('md.tv');clickBoard('act:tv:stop')");await w.run('commandQueue');
 assert.equal(w.run('media.kind()'),'');assert(w.calls.some(c=>c.url==='/api/control'&&JSON.parse(c.opts.body).op==='clear'));
});

test('captured input freezes desktop world locomotion and restores after neutral',()=>{
 const w=world(false);
 w.run("switchBoard('activities');gameInput.capture('md.retro',()=>{});gameKeys.add('w');keys.add('w');last=1000");
 const before=w.run('JSON.stringify(player)');
 w.run('frameLoop(1050,null)');assert.equal(w.run('JSON.stringify(player)'),before);
 w.run("gameInput.release();heldKeys.add('w');keys.add('w');frameLoop(1100,null)");
 assert.equal(w.run('JSON.stringify(player)'),before);assert.equal(w.run('gameInput.returnGate'),true);
 w.run('heldKeys.clear();keys.clear();frameLoop(1150,null)');assert.equal(w.run('gameInput.returnGate'),false);
});

test('thumb-rest world turn setting and game mapping persist through distinct preferences',async()=>{
 const w=world(true);
 assert.equal(w.run('gameBindings.leftClick'),3);assert.equal(w.run('gameBindings.rightClick'),-1);
 w.run("clickBoard('turn:rest');saveMotion()");await w.run('prefQueue');
 const request=w.calls.filter(c=>c.url==='/api/preferences'&&c.opts?.method==='POST').at(-1);
 const saved=JSON.parse(request.opts.body);
 assert.equal(saved.turnMode,'rest');assert.equal(saved.gameBindings.leftClick,3);assert.equal(saved.gameBindings.rightClick,-1);
 assert.equal(w.run("JSON.parse(localStorage.getItem('megadive-game-bindings')).leftClick"),3);
});

test('directional menus open activities, hide irrelevant options and resume sessions',()=>{
 const w=world(false,true,true,'activities');
 assert.equal(w.run('zone({x:555,y:-600}).id'),'act:open:md.radio');
 w.run("clickBoard('wheel-action:games')");
 assert.equal(w.run('activities.active().app.id'),'md.retro');
 w.run("activities.launcher()");
 assert.equal(w.run('wheel.key'),'home');
 w.run("clickBoard('wheel:apps');clickBoard('act:open:md.timer')");
 assert.equal(w.run('wheel'),null);
 assert(w.run("zones.some(z=>z.id==='act:minutes:5')"));
 w.run("clickBoard('act:timer-start')");
 assert(!w.run("zones.some(z=>z.id.startsWith('act:minutes:'))"));
 w.run("activities.launcher();clickBoard('wheel:apps');clickBoard('wheel:running')");
 assert(w.run("wheel.items.some(t=>t.id==='act:open:md.timer')"));
 w.run("locomotion(1,0,0,.01)");
 assert.equal(w.run('panel.visible'),false);
 assert.equal(w.run('wheel'),null);
});

test('browser opens with shortcuts and defers the keyboard until field selection',()=>{
 const w=world(false,true,true,'activities');
 w.run("clickBoard('act:open:md.browser')");
 assert(w.run("zones.some(z=>z.id==='address-keys-field')"));
 assert(!w.run("zones.some(z=>z.id==='shift')"));
 w.run("clickBoard('address-keys-field')");
 assert(w.run("zones.some(z=>z.id==='shift')"));
 w.run("clickBoard('shift');clickBoard('key:a');clickBoard('address-keys')");
 assert.equal(w.run('address'),'A');
 assert(!w.run("zones.some(z=>z.id==='shift')"));
});


test('seating via the world ray anchors the player, keeps activities available, and restores movement from clear floor',()=>{
 const w=world(false,true,true,'activities');
 w.run(`hidePanel();activeWorld.seats=[{id:'demo-seat',label:'Couch',eye:[2,1.26,1],stand:[2,0,-.2],center:[2,.7,1],yaw:0,half:[.48,.38,.45],cue:[2,1.2,1]}];activeWorld.televisions=[];`);
 assert.equal(w.run("selectRay({o:[2,1.5,-.5],d:[0,-.4705882353,.8823529412]})"),true);
 assert.equal(w.run('seated.id'),'demo-seat');assert.equal(w.run('player.x'),2);assert(Math.abs(w.run('player.y')-(1.26-1.68))<1e-6);
 const before=w.run('JSON.stringify(player)');w.run('locomotion(1,1,0,1);advancePlayer(.05)');assert.equal(w.run('JSON.stringify(player)'),before);
 w.run("activities.open('md.retro')");assert.equal(w.run('seated.id'),'demo-seat');assert.equal(w.run('activities.active().app.id'),'md.retro');
 w.run("hidePanel();activities.launcher();clickBoard('wheel-action:stand')");assert.equal(w.run('seated'),null);assert.equal(w.run('player.x'),2);assert.equal(w.run('player.z'),-.2);assert.equal(w.run('player.y'),0);
});

test('a fixed TV target opens the screen choices without moving the player',()=>{
 const w=world(false,true,true,'activities');
 w.run(`hidePanel();activeWorld.seats=[];activeWorld.televisions=[{id:'demo-tv',label:'Lounge TV',center:[0,1.25,2],yaw:0,half:[1,.55,.4],cue:[0,2,2],pose:{x:0,y:1.25,z:2.42,yaw:0,w:1.58,h:.74,frameWidth:1.58,frameHeight:.74,visible:true}}];`);
 const before=w.run('JSON.stringify(player)');assert.equal(w.run("selectRay({o:[0,1.25,6],d:[0,0,-1]})"),true);
 assert.equal(w.run('wheelKey'),'screen');assert.equal(w.run('tvAnchor.id'),'demo-tv');assert.equal(w.run('activities.active()'),null);assert.equal(w.run('JSON.stringify(player)'),before);
 assert.deepEqual(w.run('wheel.items.map(item=>item.label)'),['Music','Games','Watch']);
 w.run(`hidePanel();activeWorld.seats=[{id:'demo-seat',label:'Couch',eye:[0,1.26,5],stand:[0,0,6],center:[0,.7,5],yaw:0,half:[.48,.38,.45],cue:[0,1.2,5]}];sitAt(activeWorld.seats[0]);hidePanel();`);
 assert.equal(w.run("selectRay({o:[0,1.26,5],d:[0,0,-1]})"),true);
 assert.equal(w.run('wheelKey'),'screen');assert.equal(w.run('tvAnchor.id'),'demo-tv');
 assert.deepEqual(w.run('wheel.items.map(item=>item.label)'),['Music','Games','Watch']);
});

test('flat gameplay on touch and desktop skips world draw and screen copying with live input',()=>{
 const w=world(false);
 w.run("matchMedia=()=>({matches:true});globalThis.renderCount=0;globalThis.copyCount=0;globalThis.masks=[];runtime.render=()=>renderCount++;syncScreenSurface=()=>copyCount++;gameInput.capture('md.retro',v=>masks.push(v));last=1000");
 assert.equal(w.run('renderCount'),1);
 w.run("frameLoop(1016,null);touchMask=16;frameLoop(1032,null)");
 assert.equal(w.run('renderCount'),1);assert.equal(w.run('copyCount'),0);assert.equal(w.run('masks.at(-1)'),16);
 w.run("touchMask=0;gameInput.release();frameLoop(1048,null)");
 assert.equal(w.run('renderCount'),2);assert.equal(w.run('copyCount'),1);
 w.run("matchMedia=()=>({matches:false});gameInput.capture('md.retro',()=>{});frameLoop(1064,null)");
 assert.equal(w.run('renderCount'),3);assert.equal(w.run('copyCount'),1);
 w.run('gameInput.release();frameLoop(1080,null)');
 assert.equal(w.run('renderCount'),4);assert.equal(w.run('copyCount'),2);
});

test('XR game capture freezes simulation while rendering tracked frames and resumes on release',()=>{
 const w=world(false);
 w.run("globalThis.freezeEvents=[];globalThis.xrDraws=[];runtime.setSimulationFrozen=v=>freezeEvents.push(v);runtime.render=(p,h,xr)=>xrDraws.push(xr);session={inputSources:[]};refSpace={};gameInput.capture('md.retro',()=>{});last=1000");
 const before=w.run('JSON.stringify(player)');
 w.run("globalThis.xrFrame={getViewerPose:()=>({transform:{matrix:new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,1.7,0,1])}})};frameLoop(1016,xrFrame);frameLoop(1032,xrFrame)");
 assert.equal(w.run('JSON.stringify(player)'),before);
 assert.equal(w.run('xrDraws.length'),2);assert(w.run('xrDraws.every(Boolean)'));
 assert.equal(w.run('headPose.position[1]').toFixed(1),'1.7');
 assert.equal(w.run('freezeEvents.at(-1)'),true);
 w.run('gameInput.release()');assert.equal(w.run('freezeEvents.at(-1)'),false);
});

test('first mobile gesture requests fullscreen once, without stealing XR or file-picker actions',()=>{
 const w=world(false);
 w.run("matchMedia=()=>({matches:true});globalThis.requests=0;document.documentElement.requestFullscreen=()=>{requests++;return Promise.resolve()};navigator.userActivation={isActive:true}");
 w.run("startMobileFullscreen({isTrusted:false});startMobileFullscreen({isTrusted:true,target:{closest:()=>true}});canXR=true");
 assert.equal(w.run('requests'),0);
 w.run("startMobileFullscreen({isTrusted:true});startMobileFullscreen({isTrusted:true})");
 assert.equal(w.run('requests'),1);
});
test('a captured XR game hides the duplicate physical panel and Back to world clears the activity',()=>{
 const w=world(false,true,true,'activities');
 w.run("globalThis.panelUpdates=[];runtime.setPanel=p=>panelUpdates.push({...p});session={inputSources:[]};activities.open('md.retro');gameInput.capture('md.retro',()=>{});drawBoard()");
 assert.equal(w.run('panel.visible'),true);assert.equal(w.run('panelUpdates.at(-1).visible'),false);
 w.run('hidePanel()');assert.equal(w.run('gameInput.owner'),null);assert.equal(w.run('panel.visible'),false);
 assert.equal(w.run('activities.active()'),null);assert.equal(w.run('panelUpdates.at(-1).visible'),false);
});

test('fullscreen stays independent of immersive VR support and XR permission errors',async()=>{
 const w=world(false);
 w.run("document.documentElement.requestFullscreen=()=>Promise.resolve();navigator.xr={isSessionSupported:async()=>true};updateFullscreenControl()");
 await w.run('probeXR()');
 assert.equal(w.run("$('vr').hidden"),false);assert.equal(w.run("$('fullscreen').hidden"),false);
 assert.equal(w.run("$('fullscreen').textContent"),'Full screen');
 w.run("document.fullscreenElement={};updateFullscreenControl()");assert.equal(w.run("$('fullscreen').textContent"),'Exit full screen');
 w.run("navigator.xr={isSessionSupported:async()=>{throw Error('Permission denied')}}");
 await w.run('probeXR()');assert.equal(w.run("$('vr').hidden"),true);assert.equal(w.run("$('fullscreen').hidden"),false);
});

test('a playing radio stays docked with the same track and playback state through flat game capture and release',()=>{
 const w=world(false);
 w.run(`globalThis.radioModel={current:{id:'test-track'},showPlayer:true,playing:true,trackEpoch:7,command:'play'};
 globalThis.radioFrames=[];globalThis.radioCommands=[];
 radioView.render=(model,{docked}={})=>{if(model)radioFrames.push({model,docked});return false};
 modules.entries.set('md.radio',{foreground:false,module:{radioDockView:()=>radioModel,transport:()=>null,backgroundAction:cmd=>radioCommands.push(cmd),action:cmd=>radioCommands.push(cmd)}});
 hidePanel();gameInput.capture('md.retro',()=>{});frameLoop(1016,null);frameLoop(1032,null);
 `);
 assert.equal(w.run('gameInput.owner'),'md.retro');
 assert.equal(w.run('worldFrozen'),true);
 assert.equal(w.run('radioCommands.length'),0);
 assert(w.run('radioFrames.length>0 && radioFrames.every(r=>r.docked&&r.model===radioModel&&r.model.playing)'));
 w.run("modules.radioCommand('next');hidePanel();frameLoop(1048,null)");
 assert.equal(w.run('gameInput.owner'),null);
 assert.equal(w.run('worldFrozen'),false);
 assert.equal(w.run('radioCommands.join(",")'),'next');
 assert(w.run('radioFrames.every(r=>r.model.trackEpoch===7&&r.docked)'));
});

test('flat game overlays never reserve a band or column in the frozen world viewport',()=>{
 const css=fs.readFileSync(path.join(__dirname,'../dist/style.css'),'utf8');
 const rule=selector=>css.split(selector+'{')[1].split('}')[0];
 const world=rule('body.flat-retro-focus #world,body.flat-retro-focus #world-freeze');
 assert.match(world,/top:0;width:100vw;height:100dvh/);
 assert.doesNotMatch(world,/--retro-picture/);
 const pad=rule('#retro-pad');
 assert.match(pad,/background:transparent;pointer-events:none/);
 assert.match(rule('#retro-pad button,#retro-release'),/pointer-events:auto;background:rgb\(16 38 58 \/ \.38\)/);
 const radio=rule('#radio-view.radio-docked');
 assert.match(radio,/background:transparent/);
 assert.match(rule('#radio-view.radio-docked .radio-player iframe'),/width:200px;height:200px/);
});

test('compact D-pad rolls through eight directions and keeps simultaneous action touches',()=>{
 const w=world(false);
 w.run("gameInput.capture('md.retro',()=>{});directionPad.getBoundingClientRect=()=>({left:0,top:0,width:100,height:100})");
 const fire=(id,type,pointerId,x,y)=>w.run(`$('${id}').fire('${type}',{pointerId:${pointerId},clientX:${x},clientY:${y}})`);
 fire('retro-direction','pointerdown',1,50,12);
 assert.equal(w.run('touchMask'),1<<4);
 fire('retro-b','pointerdown',2,0,0);
 assert.equal(w.run('touchMask'),(1<<4)|1);
 fire('retro-direction','pointermove',1,88,12);
 assert.equal(w.run('touchMask'),(1<<4)|(1<<7)|1);
 fire('retro-direction','pointermove',1,88,50);
 assert.equal(w.run('touchMask'),(1<<7)|1);
 fire('retro-direction','pointermove',1,50,50);
 assert.equal(w.run('touchMask'),1);
 fire('retro-direction','pointermove',1,12,88);
 assert.equal(w.run('touchMask'),(1<<6)|(1<<5)|1);
 fire('retro-direction','pointercancel',1,0,0);
 assert.equal(w.run('touchMask'),1);
 fire('retro-b','lostpointercapture',2,0,0);
 assert.equal(w.run('touchMask'),0);
 // A finger held on the gamepad when the activity exits must not leak into the world.
 fire('retro-direction','pointerdown',3,50,88);
 assert.equal(w.run('touchMask'),1<<5);
 assert.equal(w.run("$('retro-release').hidden"),false);
 w.run("$('retro-release').fire('click')");
 assert.equal(w.run('gameInput.owner'),null);
 assert.equal(w.run('touchMask'),0);
 assert.equal(w.run('directionPointers.size'),0);
 assert.equal(w.run("$('retro-release').hidden"),true);
});

test('return is separated from the compact controller and the right-side radio',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../dist/index.html'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'../dist/style.css'),'utf8');
 assert.match(html,/<button id="retro-release"[^>]*hidden>Return to world<\/button>\s*<div id="retro-pad"/);
 assert.match(css,/#retro-release\{position:fixed;top:max\(8px,env\(safe-area-inset-top\)\);left:max\(8px,env\(safe-area-inset-left\)\)/);
 assert.match(css,/radio-docked:not\(\[hidden\]\)\) #retro-release\{max-width: min\(150px,max\(1px,calc\(100vw - 216px/);
 assert.match(css,/--retro-row:62\.8%;--retro-system-row:75\.1%/);
 assert.match(css,/\.retro-buttons\{left:78\.3%\}/);
 assert.match(css,/\.retro-direction\{left:21\.5%/);
 assert.match(css,/--retro-key:clamp\(30px,11\.6vw,64px\)/);
});

test('game capture aligns the selected TV to the safe picture while preserving the centered seat pose',()=>{
 const w=world(false);
 w.run(`canvas.clientWidth=360;canvas.clientHeight=780;
 activeWorld.seats=[{id:'middle',label:'Couch',eye:[0,1.26,3],stand:[0,0,2],center:[0,.74,3],yaw:0,half:[1,.36,.49],cue:[0,1.23,3]}];
 activeWorld.televisions=[{id:'tv',center:[0,1.22,0],pose:{x:-.11,y:1.26,z:.4,yaw:0,w:1.58,h:.74}}];
 sitAt(activeWorld.seats[0]);hidePanel();
 $('retro-direction').getBoundingClientRect=()=>({left:22,top:432,width:114,height:114});
 $('retro-buttons').getBoundingClientRect=()=>({left:224,top:432,width:114,height:114});
 $('retro-release').getBoundingClientRect=()=>({left:8,top:26,width:116,height:40});
 $('radio-view').getBoundingClientRect=()=>({left:157,top:26,width:200,height:242});
 globalThis.view=null;globalThis.drawsForGame=0;runtime.render=(...a)=>{view=a;drawsForGame++};globalThis.before=JSON.stringify(player);
 gameInput.capture('md.retro',()=>{});`);
 assert.equal(w.run('gameAnchor.id'),'tv');
 assert.equal(w.run('JSON.stringify(player)'),w.run('before'));
 assert.equal(w.run('view[0].x'),-.11);
 assert(Math.abs(w.run('view[0].y')+1.68-1.26)<1e-6);
 assert.equal(w.run('view[0].pitch'),0);
 assert(w.run('flatGameRect.top>=268&&flatGameRect.top+flatGameRect.height<432'));
 w.run('frameLoop(1016,null);frameLoop(1032,null)');assert.equal(w.run('drawsForGame'),1);
 w.run('gameInput.release()');assert.equal(w.run('JSON.stringify(player)'),w.run('before'));
});

test('Watch opens its own module while game controls remain captured and Radio stays parked',()=>{
 const w=world(false);
 w.run(`globalThis.watchEvents=[];globalThis.radioState={current:{id:'song'},playing:true,trackEpoch:7};globalThis.radioCalls=[];
 modules.entries.set('md.radio',{foreground:false,module:{radioDockView:()=>radioState,transport:()=>null,backgroundAction:cmd=>radioCalls.push(cmd)}});
 modules.entries.set('md.watch',{foreground:false,module:{focus:()=>watchEvents.push('focus'),park:()=>watchEvents.push('park'),radioView:()=>({stations:[]}),radioDockView:()=>null,draw(){}}});
 hidePanel();gameInput.capture('md.retro',()=>{});$('game-watch').fire('click');`);
 assert.equal(w.run('gameInput.owner'),'md.retro');assert.equal(w.run('watchOverlay'),true);assert(w.run('modules.get("md.watch").foreground'));
 w.run('closeWatchShelf()');assert.equal(w.run('gameInput.owner'),'md.retro');assert.equal(w.run('watchOverlay'),false);assert.deepEqual(w.run('Array.from(watchEvents)').join(','),'focus,park');assert.equal(w.run('radioCalls.length'),0);
 w.run('gameInput.release();clickBoard("wheel-action:watch")');assert.equal(w.run('activities.active().app.id'),'md.watch');
});
