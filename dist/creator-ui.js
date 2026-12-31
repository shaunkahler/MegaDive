import {COLORS,SHAPES,resolveLocalCommand,createObject,clampScale,worldSpec} from './platform-core.js';
const CREATOR_MODES=new Set(['worlds','create','objects','object','transform','assets','command','code','history','map','explore','metrics','ai','candidate']);
const cut=(x,n)=>String(x??'').length>n?String(x).slice(0,n-1)+'…':String(x??'');
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const categories=['Move','Rotate','Size','Color','Motion','Behavior','Object','Back'];
export function createCreatorUI(catalog,host){
 const state={editing:false,page:0,assetPage:0,worldPage:0,bookmarkPage:0,category:'Move',message:'',zoom:1,aiBusy:false,proposal:null,command:'',assetFilter:'',worldBase:'blank',voice:null,voiceStatus:'',relay:new Set(),mounted:'',equipped:'',score:0};
 const selected=()=>catalog.current.objects.find(o=>o.id===catalog.selected);
 const note=(s)=>{state.message=String(s);host.notify?.(state.message);host.draw()};
 const run=(f)=>{try{const p=f();if(p?.catch)p.catch(e=>note(e.message));}catch(e){note(e.message)}};
 const switchTo=mode=>{host.open(mode);host.draw()};
 function editMode(on){if(state.mounted||state.equipped)releaseEquipment();state.editing=on;if(!on)host.hide();else switchTo('create');host.modeChanged(on)}
 function select(id,open=false){const o=catalog.select(id);host.select(id);if(o&&open)switchTo('object');return o}
 function add(kind,extra={}){const p=host.placement(kind);const o=catalog.add(createObject(kind,p,extra));select(o.id);state.editing=true;host.modeChanged(true);note('Placed '+o.name);return o}
 function placeAsset(id){const a=catalog.state.assets.find(a=>a.id===id);if(!a)throw Error('Model unavailable');return add('model',{assetId:id,name:a.name.replace(/\.glb$/i,'').slice(0,64)})}
 function update(patch,label){const o=selected();if(!o)throw Error('Select an object');if(o.frozen&&['position','rotation','scale'].some(k=>k in patch))throw Error('Unfreeze the object first');catalog.update(o.id,patch,label);host.select(o.id)}
 function command(raw){
  state.command=raw;const op=resolveLocalCommand(raw,selected(),catalog.state.assets);
  if(!op){note('Not a local command. Use Local AI to generate a world.');return false}
  switch(op.op){
   case 'add':add(op.kind);break;case 'asset':placeAsset(op.asset.id);break;
   case 'update':update(op.patch,'Voice / command edit');break;case 'duplicate':select(catalog.duplicate(catalog.selected).id);break;
   case 'undo':catalog.undo();break;case 'redo':catalog.undo(true);break;case 'home':host.home();break;
   case 'browser':host.browser();break;case 'jump':host.jump();break;case 'living':editMode(false);break;case 'create':editMode(true);break;
   default:switchTo(op.op);
  }
  note('Executed: '+raw);return true;
 }
 function worldChanged(){state.relay.clear();state.score=0;state.mounted='';state.equipped='';state.page=0;state.proposal=null;host.select('')}
 function useObject(hit){
  const o=catalog.current.objects.find(n=>n.id===hit?.id);if(!o)return false;
  if(state.editing){select(o.id,true);return true}
  if(hit.t>3.5){note('Move closer to use '+o.name);return false}
  switch(o.behavior.type){
   case 'collect':
    if(!state.relay.has(o.id)){state.relay.add(o.id);state.score++;host.hideObject(o.id);note('Relay '+state.score+' / '+catalog.current.objects.filter(n=>n.behavior.type==='collect').length)}
    return true;
   case 'spin':host.spinObject(o.id);return true;
   case 'browser':host.requestNavigation('browser',o.behavior.url);return true;
   case 'world':host.requestNavigation('world',o.behavior.worldId);return true;
   case 'message':note(o.behavior.text);return true;
   case 'mount':state.mounted=o.id;host.mount(o);note('Mounted '+o.name+' · Grip to dismount');return true;
   case 'equip':state.equipped=o.id;host.hideObject(o.id);note('Jetpack equipped · Jump/trigger to boost · Grip to release');return true;
  }return false;
 }
 function releaseEquipment(){
  if(state.mounted){state.mounted='';host.dismount();note('Dismounted');return true}
  if(state.equipped){host.showObject(state.equipped);state.equipped='';note('Equipment released');return true}return false;
 }
 function voice(){
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Speech){note('Speech recognition unavailable here. Use the keyboard.');return}
  if(state.voice){state.voice.stop();return}
  const speech=new Speech();state.voice=speech;state.voiceStatus='Listening…';speech.lang='en-US';speech.interimResults=false;speech.maxAlternatives=1;
  speech.onresult=e=>{const transcript=e.results[0][0].transcript;state.command=transcript;state.voiceStatus='Review transcript';host.draw()};
  speech.onerror=e=>{state.voiceStatus='Voice: '+e.error;host.draw()};
  speech.onend=()=>{state.voice=null;if(state.voiceStatus==='Listening…')state.voiceStatus='Stopped';host.draw()};
  try{speech.start()}catch(e){state.voice=null;note(e.message)}host.draw();
 }
 function draw(mode,p){
  if(!CREATOR_MODES.has(mode))return false;
  const {txt,button,roundRect,croppedText,ctx}=p;
  const top=(title,right='')=>{txt(title,30,40,32,'#a9efe0',750);if(right)button('cw:'+right,'Back',875,15,176,52)};
  const footer=(text='')=>croppedText(state.message||text,28,628,1024,20,'#b6d2d0',500);
  const sub=(s,x,y,sz=21)=>txt(s,x,y,sz,'#b6d2d0',500);
  const btn=(id,l,x,y,w=200,h=52,go=false)=>button('cw:'+id,l,x,y,w,h,go);
  const tiles=(items,y=110,cols=3,h=75)=>items.forEach(([id,label,active],i)=>btn(id,label,28+i%cols*(1036/cols),y+Math.floor(i/cols)*(h+13),1036/cols-12,h,active));
  if(mode==='worlds'){
   top('Worlds');btn('new-world','New world',630,15,218,52,true);btn('import','Import',860,15,192,52);
   const list=catalog.list(),max=Math.max(0,Math.ceil(list.length/4)-1);state.worldPage=clamp(state.worldPage,0,max);
   list.slice(state.worldPage*4,state.worldPage*4+4).forEach((w,i)=>{const y=105+i*104;roundRect(28,y,1024,94,12,'#0b2532','#45646b');
    const colors={coast:'#7b9b75',studio:'#849a9f',blank:'#658b83',relay:'#376f83'};roundRect(40,y+10,116,74,8,colors[w.base]||'#658b83');
    ctx.fillStyle='#d1e8dc';for(let j=0;j<Math.min(10,w.count);j++)ctx.fillRect(46+(j%5)*20,y+22+Math.floor(j/5)*27,9,9);
    croppedText(w.title,174,y+29,540,28,'#e7f8f6',700);sub(w.base+' · '+w.count+' objects · revision '+w.revision,174,y+64,19);
    button('world:'+w.id,w.id===catalog.current.id?'Current':'Enter',823,y+20,213,54,w.id===catalog.current.id)
   });
   btn('world-prev','Previous',28,537,166,52);btn('world-next','Next',205,537,166,52);
   btn('rename-world','Rename',390,537,205,52);btn('export-world','Export JSON',607,537,238,52);btn('delete-world','Delete',857,537,195,52);
   footer('Private local worlds · '+(state.worldPage+1)+' / '+(max+1));
  }else if(mode==='create'){
   top(state.editing?'Create mode':'Living mode');btn(state.editing?'living':'edit',state.editing?'Living mode':'Edit mode',820,15,232,52,true);
   sub(catalog.current.title+' · '+catalog.current.objects.length+' editable objects',30,117,23);
   tiles([['objects','Scene objects'],['add-menu','Build shapes'],['assets','Model library'],['command','Voice / commands'],['code','World source'],['history','Undo / history'],['map','Map'],['ai','Local AI'],['metrics','Performance']],158,3,105);
   footer('Select an object with a trigger; grab again to move it.');
  }else if(mode==='objects'){
   top('Scene objects','create');btn('add-menu','Add',680,15,180,52,true);
   const list=catalog.current.objects,max=Math.max(0,Math.ceil(list.length/7)-1);state.page=clamp(state.page,0,max);
   if(!list.length){txt('Your creation space is empty.',540,275,29,'#d8e9e7',600,'center');btn('add-menu','Add an object',388,333,304,70,true)}
   list.slice(state.page*7,state.page*7+7).forEach((o,i)=>{const y=101+i*62;btn('select:'+o.id,cut(o.name,40),28,y,718,52,catalog.selected===o.id);roundRect(765,y+12,27,27,5,o.color);sub((o.frozen?'Frozen · ':'')+o.kind,814,y+27,21)});
   btn('objects-prev','Previous',28,548,205,54);btn('objects-next','Next',847,548,205,54);txt((state.page+1)+' / '+(max+1),540,574,24,'#b6d2d0',600,'center');footer();
  }else if(mode==='object'){
   const o=selected();top(o?cut(o.name,43):'Build object','objects');
   if(!o){sub('Choose a primitive or interactive prop.',30,111,23);tiles(SHAPES.filter(k=>k!=='model').map(k=>['add:'+k,k[0].toUpperCase()+k.slice(1)]),150,3,84)}
   else{
    txt(o.frozen?'Frozen':o.kind+' · '+o.behavior.type,540,120,24,'#b6d2d0',600,'center');
    const cx=540,cy=350,rx=354,ry=184;
    categories.forEach((cat,i)=>{const a=-Math.PI/2+i*Math.PI/4;btn('category:'+cat,cat,Math.round(cx+rx*Math.cos(a)-116),Math.round(cy+ry*Math.sin(a)-35),232,70,cat==='Object')});
    roundRect(396,277,288,146,20,'#162e39','#6b9297');roundRect(514,293,52,42,8,o.color);txt(cut(o.name,19),540,363,24,'#e7f8f6',700,'center');txt(o.scale.map(v=>v.toFixed(1)).join(' × ')+' m',540,395,19,'#b6d2d0',500,'center');
   }footer();
  }else if(mode==='transform'){
   const o=selected();top(state.category,'object');if(!o){sub('Select an object first.',30,165);return true}
   const cat=state.category;sub(cut(o.name,45),30,117,24);
   if(cat==='Move')tiles([['move:-1:0:0','Left'],['move:0:1:0','Up'],['move:1:0:0','Right'],['move:0:0:-1','Forward'],['move:0:-1:0','Down'],['move:0:0:1','Back'],['grab','Grab in world',true]],166,3,84);
   if(cat==='Rotate')tiles([['rotate:0:-1','X −45°'],['rotate:1:-1','Y −45°'],['rotate:2:-1','Z −45°'],['rotate:0:1','X +45°'],['rotate:1:1','Y +45°'],['rotate:2:1','Z +45°'],['rot-reset','Reset rotation']],166,3,84);
   if(cat==='Size')tiles([['scale:0.8','Smaller'],['scale:1.25','Larger'],['scale:2','Double'],['scale:0.5','Half'],['grab','Two-hand scale',true]],166,3,84);
   if(cat==='Color')COLORS.forEach((c,i)=>{let x=28+i%4*258,y=167+Math.floor(i/4)*126;roundRect(x,y,244,111,12,c);btn('color:'+c,c,x+10,y+52,224,49,o.color===c)});
   if(cat==='Motion')tiles([['spin',o.spin?'Stop spin':'Spin',o.spin],['dynamic',o.dynamic?'Make static':'Enable gravity',o.dynamic],['solid',o.solid?'Disable collision':'Enable collision',o.solid],['freeze',o.frozen?'Unfreeze':'Freeze',o.frozen]],166,2,95);
   if(cat==='Behavior')tiles([['behavior:none','No action'],['behavior:spin','Toggle spin'],['behavior:browser','Open website'],['behavior:world','World portal'],['behavior:message','Show message'],['behavior:mount','Mount vehicle'],['behavior:equip','Equip jetpack'],['behavior:collect','Collect orb']],166,3,84);
   if(cat==='Object')tiles([['rename-object','Rename'],['duplicate','Duplicate'],['freeze',o.frozen?'Unfreeze':'Freeze'],['delete-object','Delete object'],['add-menu','Build more']],166,2,95);
   footer('Edits autosave; Undo restores the previous revision.');
  }else if(mode==='assets'){
   top('Model library','create');btn('import','Import GLB',598,15,260,52,true);btn('asset-filter','Filter',28,97,212,52);sub(state.assetFilter||'Local GLB models · names and tags',255,123,22);
   const list=catalog.state.assets.filter(a=>(a.name+' '+a.tags).toLowerCase().includes(state.assetFilter.toLowerCase())),max=Math.max(0,Math.ceil(list.length/5)-1);state.assetPage=clamp(state.assetPage,0,max);
   if(!list.length)txt('Import a self-contained GLB from your files.',540,290,27,'#d8e9e7',600,'center');
   list.slice(state.assetPage*5,state.assetPage*5+5).forEach((a,i)=>{const y=165+i*72;btn('place-asset:'+a.id,cut(a.name,41),28,y,650,62);btn('asset-tag:'+a.id,'Tags',690,y,155,62);sub((a.size/1048576).toFixed(1)+' MB',868,y+31,20)});
   btn('asset-prev','Previous',28,541,196,52);btn('asset-next','Next',856,541,196,52);footer('Models cached locally. Use only assets you have rights to.');
  }else if(mode==='command'){
   top('Voice & commands','create');
   roundRect(28,112,1024,106,12,'#081e29','#476f7b');croppedText(state.command||'Add a sphere, move it left, open browser…',48,160,974,26,'#e7f8f6',600);
   btn('type-command','Type command',28,232,317,70);btn('voice',state.voice?'Stop voice':'Dictate',357,232,316,70);btn('execute','Execute',685,232,367,70,true);
   sub(state.voiceStatus||'Voice availability depends on the browser and may use its speech service.',30,341,21);
   tiles([['quick:add a box','Add a box'],['quick:undo','Undo'],['quick:show my library','Model library'],['quick:make it bigger','Make bigger'],['quick:open browser','Open browser'],['quick:go home','Go home']],399,3,70);footer();
  }else if(mode==='code'){
   top('World source','create');sub('Portable MegaDive JSON · no privileged JavaScript',30,112,24);
   roundRect(28,154,1024,333,12,'#081e29','#476f7b');const lines=JSON.stringify(catalog.current,null,2).split('\n').slice(0,12);
   lines.forEach((l,i)=>croppedText(l,46,175+i*25,988,20,'#c7e7de',500));
   btn('edit-source','Edit JSON',28,506,320,66,true);btn('export-world','Export',365,506,320,66);btn('import','Import',702,506,350,66);
   footer('Import standalone HTML via the isolated 2D lab; immersive worlds use this format.');
  }else if(mode==='history'){
   top('World history','create');btn('undo','Undo',28,103,500,64,true);btn('redo','Redo',550,103,502,64);
   const entries=(catalog.state.history[catalog.current.id]||[]).slice().reverse();
   if(!entries.length)txt('No saved edits yet.',540,308,26,'#d8e9e7',600,'center');entries.slice(0,7).forEach((e,i)=>{roundRect(28,190+i*55,1024,48,8,'#0b2532','#36525b');txt(cut(e.label,62),48,214+i*55,23,'#e7f8f6',600);txt('rev '+e.world.revision,1028,214+i*55,19,'#b6d2d0',500,'right')});footer('12 recent revisions per world, saved locally.');
  }else if(mode==='map'){
   top('World map');btn('home','Home',750,15,142,52);btn('recenter','Center',904,15,148,52);
   const data=host.map(),pose=host.pose(),cx=540,cy=340,extent=(data.bounds||20)/state.zoom,sc=215/extent;
   roundRect(200,99,680,480,12,'#0b2532','#476f7b');ctx.save();ctx.beginPath();ctx.roundRect(201,100,678,478,12);ctx.clip();
   const x=n=>cx+(n-(state.zoom>1?pose.x:0))*sc,z=n=>cy+(n-(state.zoom>1?pose.z:0))*sc;
   ctx.fillStyle='#5e8279';ctx.beginPath();ctx.arc(x(0),z(0),data.bounds*sc,0,Math.PI*2);ctx.fill();
   for(const b of data.blocks||[]){ctx.fillStyle='#35524e';ctx.beginPath();ctx.arc(x(b[0]),z(b[1]),Math.max(2,b[2]*sc),0,Math.PI*2);ctx.fill()}
   for(const o of data.objects||[]){ctx.fillStyle=o.color;ctx.fillRect(x(o.position[0])-o.scale[0]*sc/2,z(o.position[2])-o.scale[2]*sc/2,Math.max(4,o.scale[0]*sc),Math.max(4,o.scale[2]*sc))}
   ctx.fillStyle='#e3ffff';ctx.beginPath();ctx.arc(x(pose.x),z(pose.z),7,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#e3ffff';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(x(pose.x),z(pose.z));ctx.lineTo(x(pose.x)-Math.sin(pose.yaw)*21,z(pose.z)-Math.cos(pose.yaw)*21);ctx.stroke();ctx.restore();
   btn('zoom-in','+',28,111,150,76);btn('zoom-out','−',28,199,150,76);sub('N',926,127,28);sub('↑',926,164,31);sub('5 m',925,535,23);ctx.fillStyle='#a9efe0';ctx.fillRect(908,555,Math.min(145,sc*5),4);footer(catalog.current.title+' · player position');
  }else if(mode==='explore'){
   top('Explore');btn('bookmark','Add URL',820,15,232,52,true);
   roundRect(28,101,1024,143,14,'#173b45','#45646b');txt('Orb relay',48,137,32,'#a9efe0',750);sub('Built-in offline game · approach an orb and select it.',48,180,22);btn('relay','Play',788,149,244,64,true);
   sub('Saved experiences',30,280,24);
   const list=catalog.state.bookmarks,max=Math.max(0,Math.ceil(list.length/4)-1);state.bookmarkPage=clamp(state.bookmarkPage,0,max);
   if(!list.length){sub('Add an HTTPS WebXR experience to your collection.',30,365,25)}
   list.slice(state.bookmarkPage*4,state.bookmarkPage*4+4).forEach((b,i)=>{let y=310+i*51;btn('launch:'+b.id,cut(b.name,50),28,y,815,45);btn('remove-bookmark:'+b.id,'Remove',855,y,197,45)});
   btn('bookmark-prev','Previous',28,537,190,52);btn('bookmark-next','Next',862,537,190,52);
   footer('Independent WebXR sites open in a separate browser experience.');
  }else if(mode==='metrics'){
   top('Performance','create');const m=host.metrics();
   [['Frame rate',Math.round(m.fps||0)+' fps'],['Draw calls',String(m.drawCalls||0)],['Rendered triangles',String(m.triangles||0)],['Editable objects',String(m.objects||0)],['Physics',m.physics||'Starting']].forEach(([k,v],i)=>{roundRect(28,103+i*85,1024,72,12,'#0b2532','#36525b');txt(k,48,139+i*85,25,'#b6d2d0',600);txt(v,1018,139+i*85,28,'#e7f8f6',750,'right')});
   btn('metrics-toggle',catalog.state.settings.metrics?'Hide overlay':'Show overlay',28,540,1024,55,true);footer('Renderer counters are sampled, not GPU timing.');
  }else if(mode==='ai'){
   top('Local AI','create');sub(host.native?'Connect to your own on-device OpenAI-compatible model server.':'Local AI transport requires the APK.',30,115,24);
   btn('ai-port',catalog.state.settings.aiPort?'Port '+catalog.state.settings.aiPort:'Configure port',28,160,348,70);btn('ai-model',cut(catalog.state.settings.aiModel||'Model',24),390,160,662,70);
   roundRect(28,260,1024,124,12,'#081e29','#476f7b');croppedText(state.command||'Describe the environment or changes you want.',48,320,974,25,'#d9ecea',600);
   btn('type-ai','Describe world',28,408,490,75,true);btn('ai-generate',state.aiBusy?'Generating…':'Generate proposal',534,408,518,75,true);
   sub('Scene + prompt go only to 127.0.0.1.',30,534,21);
   if(state.aiBusy)btn('ai-cancel','Cancel review',800,540,252,52);
   footer('No model or provider account is bundled.');
  }else if(mode==='candidate'){
   top('Review proposed world','ai');if(!state.proposal){sub('No candidate available.',30,160);return true}
   const w=state.proposal.world;txt(w.title,30,140,32,'#a9efe0',700);sub(w.base+' · '+w.objects.length+' objects',30,190,25);
   w.objects.slice(0,7).forEach((o,i)=>{roundRect(28,225+i*42,1024,37,7,'#0b2532');txt(o.name,48,243+i*42,20,'#dcefed',500);txt(o.kind,1028,243+i*42,19,'#b6d2d0',500,'right')});
   btn('ai-discard','Discard',28,550,502,59);btn('ai-apply','Apply to world',550,550,502,59,true);footer('Validated scene data · apply only if the original revision is unchanged.');
  }
  return true;
 }
 let aiAbort=null;
 async function generate(){
  if(state.aiBusy)return;
  if(!host.native)throw Error('Local AI requires the Android companion');
  const {aiPort,aiModel}=catalog.state.settings;if(!aiPort)throw Error('Configure your local server port first');if(!state.command.trim())throw Error('Describe your world first');
  const id=catalog.current.id,revision=catalog.current.revision,controller=new AbortController();aiAbort=controller;state.aiBusy=true;state.message='Generating proposal…';host.draw();
  try{const data=await host.ai({port:aiPort,model:aiModel,prompt:state.command,world:catalog.current},controller.signal);if(controller.signal.aborted)return;
   const w=worldSpec({...data.world,id,revision});state.proposal={id,revision,world:w};state.message='';switchTo('candidate');
  }catch(e){if(!controller.signal.aborted)note(e.message)}finally{if(aiAbort===controller){aiAbort=null;state.aiBusy=false;host.draw()}}
 }
 function action(id){
  if(!id.startsWith('cw:'))return false;const a=id.slice(3);
  run(()=>{
   let o=selected();
   if(a==='create'||a==='objects'||a==='object'||a==='assets'||a==='command'||a==='code'||a==='history'||a==='map'||a==='explore'||a==='metrics'||a==='ai'){switchTo(a);return}
   if(a==='edit'){editMode(true);return}if(a==='living'){editMode(false);return}
   if(a==='add-menu'){catalog.select('');host.select('');state.editing=true;host.modeChanged(true);switchTo('object');return}
   if(a.startsWith('select:')){state.editing=true;host.modeChanged(true);select(a.slice(7),true);return}
   if(a.startsWith('add:')){add(a.slice(4));switchTo('object');return}
   if(a.startsWith('category:')){const cat=a.slice(9);if(cat==='Back'){switchTo('objects');return}state.category=cat;switchTo('transform');return}
   if(a==='new-world'){host.edit('worldCreate',{},'New world');return}
   if(a==='rename-world'){host.edit('worldRename',{},catalog.current.title);return}
   if(a==='delete-world'){if(['coast','studio','relay'].includes(catalog.current.id))throw Error('Built-in worlds cannot be removed');host.edit('worldDelete',{expectedName:catalog.current.title},'');return}
   if(a==='export-world'){host.download(catalog.current);return}
   if(a==='import'){host.importFile();return}
   if(a==='world-prev'||a==='world-next'){state.worldPage+=a==='world-next'?1:-1;host.draw();return}
   if(a==='objects-prev'||a==='objects-next'){state.page+=a==='objects-next'?1:-1;host.draw();return}
   if(a==='asset-prev'||a==='asset-next'){state.assetPage+=a==='asset-next'?1:-1;host.draw();return}
   if(a==='bookmark-prev'||a==='bookmark-next'){state.bookmarkPage+=a==='bookmark-next'?1:-1;host.draw();return}
   if(a==='asset-filter'){host.edit('assetFilter',{},state.assetFilter);return}
   if(a.startsWith('place-asset:')){placeAsset(a.slice(12));switchTo('object');return}
   if(a.startsWith('asset-tag:')){const id=a.slice(10),asset=catalog.state.assets.find(x=>x.id===id);host.edit('assetTags',{id},asset?.tags||'');return}
   if(a==='undo'||a==='redo'){note(catalog.undo(a==='redo')?'Revision restored':'Nothing to '+a);return}
   if(a==='home'){host.home();return}if(a==='recenter'){host.recenter();return}
   if(a==='zoom-in'||a==='zoom-out'){state.zoom=clamp(state.zoom*(a==='zoom-in'?1.4:1/1.4),1,5);host.draw();return}
   if(a==='relay'){host.openWorld('relay');state.editing=false;host.modeChanged(false);host.hide();note('Orb relay · collect six orbs');return}
   if(a==='bookmark'){host.edit('bookmark',{},'https://');return}
   if(a.startsWith('launch:')){const b=catalog.state.bookmarks.find(x=>x.id===a.slice(7));if(b)host.requestNavigation('experience',b.url);return}
   if(a.startsWith('remove-bookmark:')){catalog.unbookmark(a.slice(16));return}
   if(a==='type-command'||a==='type-ai'){host.edit(a==='type-ai'?'aiPrompt':'command',{},state.command);return}
   if(a==='voice'){voice();return}
   if(a==='execute'){command(state.command);return}if(a.startsWith('quick:')){command(a.slice(6));return}
   if(a==='edit-source'){host.edit('worldSource',{},JSON.stringify(catalog.current,null,2));return}
   if(a==='metrics-toggle'){catalog.setting('metrics',!catalog.state.settings.metrics);host.draw();return}
   if(a==='ai-port'){host.edit('aiPort',{},String(catalog.state.settings.aiPort||8080));return}
   if(a==='ai-model'){host.edit('aiModel',{},catalog.state.settings.aiModel);return}
   if(a==='ai-generate'){return generate()}
   if(a==='ai-cancel'){aiAbort?.abort();aiAbort=null;state.aiBusy=false;note('Proposal cancelled; local server may finish its current request.');return}
   if(a==='ai-discard'){state.proposal=null;switchTo('ai');return}
   if(a==='ai-apply'){const p=state.proposal;if(!p||p.id!==catalog.current.id||p.revision!==catalog.current.revision)throw Error('World changed; generate a fresh proposal');catalog.replaceWorld(p.world);state.proposal=null;state.editing=true;host.modeChanged(true);switchTo('create');note('AI proposal accepted');return}
   if(!o)throw Error('Select an object first');
   if(a.startsWith('move:')){const v=a.slice(5).split(':').map(Number);update({position:o.position.map((n,i)=>clamp(n+v[i]*.3,-100,100))},'Move '+o.name)}
   else if(a.startsWith('rotate:')){const [axis,d]=a.slice(7).split(':').map(Number);const r=o.rotation.slice();r[axis]=(r[axis]+d*Math.PI/4)%(2*Math.PI);update({rotation:r},'Rotate '+o.name)}
   else if(a==='rot-reset')update({rotation:[0,0,0]},'Reset rotation');
   else if(a.startsWith('scale:'))update({scale:clampScale(o.scale.map(n=>n*Number(a.slice(6))))},'Resize '+o.name);
   else if(a.startsWith('color:'))update({color:a.slice(6)},'Color '+o.name);
   else if(a==='spin')update({spin:!o.spin},'Toggle spin');
   else if(a==='dynamic')update({dynamic:!o.dynamic,frozen:false,solid:true},'Physics '+o.name);
   else if(a==='solid')update({solid:!o.solid},'Collision '+o.name);
   else if(a==='freeze')update({frozen:!o.frozen,dynamic:false},'Freeze '+o.name);
   else if(a==='duplicate'){select(catalog.duplicate(o.id).id);switchTo('object')}
   else if(a==='rename-object')host.edit('objectRename',{id:o.id},o.name);
   else if(a==='delete-object')host.edit('objectDelete',{id:o.id,expectedName:o.name},'');
   else if(a==='grab'){host.hide();note('Press and hold the selected object to grab; use both triggers to scale.')}
   else if(a.startsWith('behavior:')){
    const type=a.slice(9);
    if(['browser','world','message'].includes(type))host.edit('behavior',{id:o.id,type},type==='browser'?'https://':type==='world'?catalog.current.id:'Hello');
    else update({behavior:{type}},'Interaction '+o.name)
   }
   host.draw();
  });return true;
 }
 function editorSubmit(e){
  switch(e.kind){
   case 'worldCreate':host.createWorld(e.value,state.worldBase);break;
   case 'worldRename':catalog.rename(e.value);break;
   case 'worldDelete':catalog.removeWorld(catalog.current.id);host.reloadWorld();break;
   case 'objectRename':catalog.update(e.data.id,{name:e.value},'Rename object');break;
   case 'objectDelete':catalog.remove(e.data.id);break;
   case 'behavior':{let {type,id}=e.data;const behavior={type};if(type==='browser')behavior.url=e.value;else if(type==='world'){const target=catalog.list().find(w=>w.id===e.value||w.title.toLowerCase()===e.value.toLowerCase());if(!target)throw Error('Enter an existing world name');behavior.worldId=target.id}else behavior.text=e.value;catalog.update(id,{behavior},'Set interaction');break}
   case 'worldSource':catalog.replaceWorld(JSON.parse(e.value));break;
   case 'assetFilter':state.assetFilter=e.value;state.assetPage=0;break;
   case 'assetTags':catalog.tag(e.data.id,e.value);break;
   case 'bookmark':{const u=new URL(e.value);catalog.bookmark(u.hostname,e.value);break}
   case 'command':case 'aiPrompt':state.command=e.value;break;
   case 'aiPort':{const p=Number(e.value);if(!Number.isInteger(p)||p<1024||p>65535)throw Error('Port must be 1024–65535');catalog.setting('aiPort',p);break}
   case 'aiModel':if(!e.value.trim())throw Error('Enter a model name');catalog.setting('aiModel',e.value.trim());break;
   default:return false;
  }return true;
 }
 return {state,draw,action,editorSubmit,command,select,useObject,releaseEquipment,worldChanged,placeAsset,editMode,notify:note};
}
