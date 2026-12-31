import {ActivitySessions} from './activity-sessions.js';
import {ACTIVITY_FORMAT,ActivityRegistry,manifestSpec,initialInputs,requestSpec,executeRequest,selectionValue,fetchManifest} from './activity-core.js';
const modes=new Set(['activities','activity','activity-library','activity-install','activity-confirm','activity-remove','activity-running']);
export const isActivityMode=mode=>modes.has(mode);
const cut=(v,n)=>{const s=String(v??'');return s.length>n?s.slice(0,n-1)+'…':s};
const symbols={timer:'◷',ai:'✦',note:'≡',web:'◎',world:'◉',create:'＋',board:'▦',files:'▤',settings:'⚙',play:'▷',map:'◇',app:'◆',music:'♫',chat:'◌',chart:'▥'};
const ROUTES={'md.browser':'browser','md.worlds':'worlds','md.create':'create','md.files':'files','md.settings':'settings','md.explore':'explore','md.map':'map'};
const wrap=(value,width)=>{const result=[];for(const p of String(value??'').split('\n')){let line='';for(const word of p.split(/\s+/)){if(!word)continue;let w=word;while(w.length>width){if(line){result.push(line);line=''}result.push(w.slice(0,width));w=w.slice(width)}if(line&&line.length+w.length+1>width){result.push(line);line=''}line+=(line?' ':'')+w}result.push(line)}return result};
function wins(c){return [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].some(row=>c[row[0]]&&row.every(i=>c[i]===c[row[0]]))}
export function createActivityUI(catalog,host){
 const registry=new ActivityRegistry(()=>catalog.state.activities,s=>catalog.setActivities(s));
 const sessions=new ActivitySessions(4);
 let active=null,pending=null,removeId='',request=null,abort=null,serial=0,libraryPage=0,reviewPage=0,message='',lastTick=-1;
 function note(s){message=String(s);host.notify?.(message);host.draw()}
 function clearFocus(){
  host.modules?.park(active?.app.id);
  serial++;abort?.abort();abort=null;
  if(active?.busy){active.busy=false;active.output='Request stopped when activity lost focus.'}
  sessions.park();active=null;request=null;pending=null;removeId='';message='';lastTick=-1
 }
 function close(id=active?.app.id){
  if(!id||id===active?.app.id)clearFocus();
  if(id==='md.tv')host.media?.stop();if(id){host.modules?.close(id);sessions.close(id)}
 }
 function park(){clearFocus()}
 function running(){
  const list=sessions.list(),m=host.media?.status();
  if(m?.kind){const current=list.find(x=>x.id==='md.tv');if(current){if(current.phase!=='foreground')current.phase=m.paused?'suspended':'background'}else list.push({id:'md.tv',name:'TV screen',phase:m.paused?'suspended':'background'})}
  for(const app of list){const phase=host.modules?.phase(app.id);if(phase&&app.phase!=='foreground')app.phase=phase}
  return list
 }
 function launcher(){park();host.summon('activities')}
 function open(id){
  const app=registry.get(id);if(!app)throw Error('Activity unavailable');
  if(!ROUTES[id]&&!sessions.canOpen(id))throw Error('Close a running activity first (limit 4)');
  park();if(ROUTES[id]){host.system(ROUTES[id]);return true}
  active=sessions.open(id,()=>{
   const state={app,fields:app.surface?initialInputs(app):{},output:'',cells:app.surface?.board?.initial.slice()||[],selected:[],busy:false,page:0,seconds:300,end:0,remaining:300,turn:'X',done:false,module:null,moduleLoading:false};
   if(id==='md.notes')state.fields.note=registry.state.note;
   if(id==='md.prompt')state.fields.prompt='';
   if(id==='md.tv')state.fields.url='';
   if(id==='md.grid')state.cells=Array(9).fill('');
   return state
  });
  if(host.modules?.has(id))host.modules.open(id);
  if(id==='md.arcade'&&!active.module&&!active.moduleLoading)loadArcade(active);
  host.summon('activity');return true
 }
 async function loadArcade(local){
  local.moduleLoading=true;
  try{
   const {createCircuit}=await import('./arcade-circuit.js');
   if(sessions.get(local.app.id)===local)local.module=createCircuit()
  }catch(e){local.output='Arcade module unavailable: '+e.message}
  finally{local.moduleLoading=false;if(active===local)host.draw()}
 }
 function previewInstall(raw){const m=manifestSpec(raw);park();pending=m;reviewPage=0;host.summon('activity-install')}
 async function installURL(raw){
  abort?.abort();const token=++serial,controller=new AbortController();abort=controller;const timeout=setTimeout(()=>controller.abort(),15000);
  note('Fetching manifest…');
  try{const manifest=await fetchManifest(raw,host.fetch,controller.signal);if(token===serial)previewInstall(manifest)}
  catch(e){if(token===serial)note(e.name==='AbortError'?'Manifest download stopped or timed out.':e.message)}
  finally{clearTimeout(timeout);if(abort===controller)abort=null}
 }
 function editorSubmit(e){
  if(e.kind!=='activityField')return false;
  if(!active||active.app.id!==e.data.appId)throw Error('Activity closed');
  if(host.modules?.has(active.app.id)){const r=host.modules.immediate(active.app.id,'edit:'+e.data.key,e.value);Promise.resolve(r).catch(err=>note(err.message));return true}
  const key=e.data.key,field=active.app.surface?.fields.find(f=>f.id===key);
  const max=field?.maxLength??2000;if(typeof e.value!=='string'||e.value.length>max)throw Error('Input too long');
  if(!field&&!['note','prompt','url'].includes(key))throw Error('Unknown activity input');
  active.fields[key]=e.value;
  if(active.app.id==='md.notes')registry.saveNote(e.value);
  return true
 }
 async function perform(req){
  if(!active||active.busy)return;const local=active,token=serial;
  local.busy=true;local.output='Contacting service…';local.page=0;request=null;
  const controller=new AbortController();abort=controller;const timeout=setTimeout(()=>controller.abort(),15000);
  host.draw();
  try{const result=await executeRequest(local.app,req,host.fetch,controller.signal);if(active!==local||token!==serial)return;local.output=result.output;local.page=0;if(result.cells){local.cells=result.cells;local.selected=[]}}
  catch(e){if(active===local&&token===serial)local.output=e.name==='AbortError'?'Request stopped or timed out.':'Could not reach service: '+e.message}
  finally{clearTimeout(timeout);if(active===local&&token===serial){local.busy=false;if(abort===controller)abort=null;host.draw()}}
 }
 async function ask(){
  if(!active||active.busy)return;const local=active,prompt=(local.fields.prompt||'').trim();if(!prompt){note('Enter a prompt first');return}
  if(!host.native){note('Local AI requires the Android APK.');return}
  if(!catalog.state.settings.aiPort){note('Configure your local AI model first.');return}
  const token=serial,c=new AbortController();abort=c;local.busy=true;local.output='Thinking…';local.page=0;host.draw();
  try{const response=await host.ask(prompt,c.signal);if(token===serial&&active===local){local.output=String(response.answer||'No response').slice(0,10000);local.page=0}}
  catch(e){if(token===serial&&active===local)local.output=e.name==='AbortError'?'Request stopped.':e.message}
  finally{if(active===local&&token===serial){local.busy=false;if(abort===c)abort=null;host.draw()}}
 }
 function timerText(){if(!active)return '00:00';const s=active.end?Math.max(0,Math.ceil((active.end-Date.now())/1000)):active.remaining;return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
 function tick(mode){
  const now=Date.now();let redraw=false;
  for(const local of sessions.values()){
   if(local.app.id!=='md.timer'||!local.end)continue;
   const sec=Math.max(0,Math.ceil((local.end-now)/1000));
   if(sec===0){local.end=0;local.remaining=0;local.output='Time is up';host.notify?.('Timer complete')}
   if(local===active&&mode==='activity'&&sec!==lastTick){lastTick=sec;redraw=true}
  }
  if(redraw)host.draw()
 }
 function action(id){
  if(!id.startsWith('act:'))return false;const a=id.slice(4);
  try{
   if(a==='launcher'){launcher();return true}
   if(a==='close'){close();host.hide();return true}
   if(a==='park'){park();host.hide();return true}
   if(a==='running'){park();host.summon('activity-running');return true}
   if(a.startsWith('stop:')){close(a.slice(5));host.draw();return true}
   if(a==='library'){park();host.summon('activity-library');return true}
   if(a==='import'){host.import();return true}
   if(a==='example'){const token=serial;host.example().then(m=>{if(token===serial)previewInstall(m)}).catch(e=>{if(token===serial)note(e.message)});return true}
   if(a==='import-url'){host.edit('activityURL',{max:240,label:'Manifest HTTPS URL'},'https://');return true}
   if(a==='prev'||a==='next'){libraryPage+=a==='next'?1:-1;host.draw();return true}
   if(a.startsWith('open:')){open(a.slice(5));return true}
   if(a.startsWith('pin:')){registry.pin(a.slice(4));host.draw();return true}
   if(a.startsWith('remove:')){removeId=a.slice(7);if(registry.state.installed.some(x=>x.id===removeId))host.summon('activity-remove');return true}
   if(a==='confirm-remove'){if(removeId){sessions.close(removeId);registry.remove(removeId);removeId='';host.summon('activity-library');note('Activity removed')}return true}
   if(a==='review-next'){if(pending)reviewPage=Math.min(pending.endpoints.length-1,reviewPage+1);host.draw();return true}
   if(a==='review-prev'){reviewPage=Math.max(0,reviewPage-1);host.draw();return true}
   if(a==='install'){if(!pending||reviewPage!==pending.endpoints.length-1)throw Error('Review all endpoints first');sessions.close(pending.id);const app=registry.install(pending);pending=null;host.summon('activity-library');note('Installed '+app.name);return true}
   if(!active)return true;
   if(a.startsWith('module:')&&host.modules?.has(active.app.id)){const r=host.modules.immediate(active.app.id,a.slice(7));Promise.resolve(r).catch(e=>note(e.message));return true}
   if(a.startsWith('tv:')&&active.app.id==='md.tv'){
    const op=a.slice(3);
    if(op==='url')host.edit('activityField',{appId:active.app.id,key:'url',label:'Video HTTPS URL',max:2000},active.fields.url||'');
    else if(op==='play')host.media?.playURL(active.fields.url);
    else if(op==='file')host.media?.chooseFile();
    else if(op==='toggle')host.media?.toggle();
    else if(op==='stop')host.media?.stop();
    else if(op==='place')host.media?.recenter();
    else if(op==='youtube')host.media?.youtube();
    else if(op==='skate')host.media?.youtube('skateboarding');
    else if(op==='retro')host.media?.youtube('retro gaming');
    else if(op==='browser')host.media?.browser();
    host.draw();return true
   }
   if(a.startsWith('field:')){const key=a.slice(6),field=active.app.surface?.fields.find(f=>f.id===key);if(field?.type==='choice'){const options=field.options,i=options.findIndex(o=>o.value===active.fields[key]);active.fields[key]=options[(i+1)%options.length].value;host.draw()}else host.edit('activityField',{appId:active.app.id,key,label:field?.label??(key==='note'?'Note':'Prompt'),max:field?.maxLength??2000},active.fields[key]||'');return true}
   if(a.startsWith('minutes:')&&active.app.id==='md.timer'){const m=Number(a.slice(8));if([1,5,10,25].includes(m)){active.seconds=active.remaining=m*60;active.end=0;active.output='';message='';host.draw()}return true}
   if(a==='timer-start'&&active.app.id==='md.timer'){if(active.end){active.remaining=Math.max(0,Math.ceil((active.end-Date.now())/1000));active.end=0}else{if(!active.remaining)active.remaining=active.seconds;active.end=Date.now()+active.remaining*1000;lastTick=-1}active.output='';message='';host.draw();return true}
   if(a==='timer-reset'&&active.app.id==='md.timer'){active.end=0;active.remaining=active.seconds;message='';host.draw();return true}
   if(a==='ask'&&active.app.id==='md.prompt'){void ask();return true}
   if(a==='configure-ai'&&active.app.id==='md.prompt'){host.system('ai');return true}
   if(a==='cancel-request'){abort?.abort();return true}
   if(a==='output-prev'||a==='output-next'){active.page=Math.max(0,active.page+(a==='output-next'?1:-1));host.draw();return true}
   if(a==='clear-note'&&active.app.id==='md.notes'){registry.saveNote('');active.fields.note='';host.draw();return true}
   if(a==='arcade-retry'&&active.app.id==='md.arcade'){if(active.module)active.module.reset();else if(!active.moduleLoading)void loadArcade(active);host.draw();return true}
   if(a==='reset-grid'&&active.app.id==='md.grid'){active.cells=Array(9).fill('');active.turn='X';active.done=false;active.output='';host.draw();return true}
   if(a.startsWith('cell:')){
    const i=Number(a.slice(5));if(active.app.id==='md.arcade'){if(active.module?.move(i))host.draw();return true}if(!Number.isInteger(i)||i<0||i>=active.cells.length||active.busy)return true;
    if(active.app.id==='md.grid'){if(active.done||active.cells[i])return true;active.cells[i]=active.turn;if(wins(active.cells)){active.output=active.turn+' wins';active.done=true}else if(active.cells.every(Boolean)){active.output='Draw';active.done=true}else active.turn=active.turn==='X'?'O':'X'}
    else if(active.app.surface?.board){const b=active.app.surface.board;if(b.select==='cell')active.selected=[i];else if(active.selected.length!==1)active.selected=[i];else if(active.selected[0]===i)active.selected=[];else active.selected.push(i)}
    host.draw();return true
   }
   if(a.startsWith('request:')&&!active.busy){const req=requestSpec(active.app,a.slice(8),active.fields,active.selected);if(req.endpoint.method==='POST'){request=req;host.summon('activity-confirm')}else void perform(req);return true}
   if(a==='request-cancel'){request=null;host.summon('activity');return true}
   if(a==='request-send'&&request){const req=request;request=null;host.summon('activity');void perform(req);return true}
  }catch(e){note(e.message)}return true
 }
 function draw(mode,p){
  if(!modes.has(mode))return false;const {txt,button,roundRect,croppedText,ctx,zone}=p;
  const btn=(id,label,x,y,w,h,accent=false)=>button('act:'+id,label,x,y,w,h,accent);
  const sub=(s,x,y,size=22)=>croppedText(s,x,y,1050-x,size,'#b6d2d0',500);
  const head=(title,back='launcher')=>{croppedText(title,30,40,735,33,'#a9efe0',750);btn(back,back==='close'?'Done':'Back',884,15,167,52)};
  const footer=(s='')=>croppedText(message||s,28,627,1024,20,'#b6d2d0',500);
  function output(value,x,y,w,h,chars,lineH=29){
   roundRect(x,y,w,h,15,'#081f2a','#365560');const lines=wrap(value||'—',chars),count=Math.max(1,Math.floor((h-22)/lineH)),max=Math.max(0,Math.ceil(lines.length/count)-1);
   if(active)active.page=Math.min(active.page,max);const page=active?.page||0;
   lines.slice(page*count,page*count+count).forEach((line,i)=>croppedText(line,x+17,y+18+i*lineH,w-34,23,'#e6f5f2',500));
   if(max>0){btn('output-prev','‹',x+w-117,y+h+6,52,37);btn('output-next','›',x+w-59,y+h+6,52,37);txt((page+1)+' / '+(max+1),x+16,y+h+24,17,'#9db8bf')}
  }
  function field(f,x,y,w,h=57){
   const v=active.fields[f.id]??'';txt(f.label,x,y-15,20,'#b6d2d0',600);const label=f.type==='choice'?f.options.find(o=>o.value===v)?.label:v;
   btn('field:'+f.id,cut(label||'Enter text',Math.floor(w/15))+(f.type==='choice'?'  ↻':''),x,y,w,h);
  }
  function boardCells(rows,cols,cells,selected){
   const sz=Math.floor(Math.min(494/cols,494/rows)),w=sz*cols,h=sz*rows,x=32+(494-w)/2,y=97+(494-h)/2;
   roundRect(x-6,y-6,w+12,h+12,10,'#264b58','#567a83');
   for(let i=0;i<rows*cols;i++){
    const xx=x+(i%cols)*sz,yy=y+Math.floor(i/cols)*sz,chosen=selected.includes(i),dark=(Math.floor(i/cols)+i%cols)%2;
    ctx.fillStyle=chosen?'#e3b76d':dark?'#547d79':'#b9d8cc';ctx.fillRect(xx,yy,sz,sz);
    if(cells[i])txt(cut(cells[i],6),xx+sz/2,yy+sz/2,Math.min(42,sz*.55),chosen||!dark?'#102c35':'#f1fff6',750,'center');
    zone('act:cell:'+i,xx,yy,sz,sz)
   }
  }
  if(mode==='activities'){
   head('Activities','close');btn('running','Running · '+running().length,640,15,230,52);
   const pins=registry.state.pinned.map(id=>registry.get(id)).filter(Boolean);
   const center=[540,344],rx=335,ry=184;
   for(let i=0;i<6;i++){
    const app=pins[i],a=-Math.PI/2+i*Math.PI/3,x=Math.round(center[0]+Math.cos(a)*rx-112),y=Math.round(center[1]+Math.sin(a)*ry-44);
    if(app){roundRect(x,y,224,88,22,'#234654','#52787f');txt(symbols[app.icon]||symbols.app,x+37,y+44,36,'#a9efe0',700,'center');croppedText(cut(app.name,18),x+62,y+44,153,23,'#e7f8f6',700);zone('act:open:'+app.id,x,y,224,88)}
    else{btn('library','Add shortcut',x,y,224,88)}
   }
   roundRect(412,281,256,126,42,'#a9efe0','#d3fff0');txt('All apps',540,329,32,'#163c49',750,'center');txt('Manage shortcuts',540,369,19,'#315c60',600,'center');zone('act:library',412,281,256,126);
   footer('Choose an activity. Running restores your suspended apps.');
  }else if(mode==='activity-running'){
   head('Running activities');
   const entries=running();
   if(!entries.length)txt('No active sessions',540,300,32,'#b6d2d0',650,'center');
   entries.forEach((app,i)=>{const y=95+i*96;roundRect(28,y,1024,86,14,'#0b2532','#36525b');txt(app.name,50,y+28,29,'#e7f8f6',700);sub(app.phase,50,y+59,19);btn('open:'+app.id,'Resume',650,y+13,190,60,true);btn('stop:'+app.id,'Close',852,y+13,184,60)});
   footer('Timers run in the background. Other sessions resume where you left them.');
  }else if(mode==='activity-library'){
   head('All activities');btn('import-url','Install URL',472,15,195,52,true);btn('import','Import file',677,15,195,52);
   const all=registry.list(),max=Math.max(0,Math.ceil(all.length/6)-1);libraryPage=Math.max(0,Math.min(max,libraryPage));
   all.slice(6*libraryPage,6*libraryPage+6).forEach((app,i)=>{const y=97+i*76,pinned=registry.state.pinned.includes(app.id);roundRect(28,y,1024,66,12,'#0b2532','#36525b');txt(symbols[app.icon]||symbols.app,63,y+33,30,'#a9efe0',700,'center');croppedText(app.name,100,y+20,430,25,'#e7f8f6',700);croppedText(app.description||app.id,100,y+47,440,17,'#b6d2d0',500);btn('open:'+app.id,'Open',555,y+7,148,52);btn('pin:'+app.id,pinned?'Unpin':'Pin',714,y+7,148,52,pinned);if(app.format===ACTIVITY_FORMAT)btn('remove:'+app.id,'Remove',873,y+7,165,52)});
   btn('prev','Previous',28,565,190,46);btn('next','Next',862,565,190,46);btn('example','API example',370,565,340,46);footer('Page '+(libraryPage+1)+' / '+(max+1)+' · Pin up to six shortcuts.');
  }else if(mode==='activity-install'){
   head('Review activity','library');if(!pending)return true;
   txt(pending.name,30,115,32,'#e7f8f6',700);sub(pending.id+' · '+pending.version,30,158);sub(pending.description,30,195);
   const e=pending.endpoints[reviewPage];
   txt('HTTPS endpoint '+(reviewPage+1)+' / '+pending.endpoints.length,30,237,25,'#a9efe0',700);
   const urlLines=wrap(e.method+'  '+e.url,70).slice(0,5);
   urlLines.forEach((line,i)=>croppedText(line,30,272+i*27,1024,22,'#d2e7e5',500));
   const keys=[...new Set(pending.surface.actions.filter(a=>a.endpoint===e.id).flatMap(a=>a.input))];
   croppedText('Sends only: '+(keys.join(', ')||'no entered fields'),30,420,1024,23,'#d2e7e5',600);
   sub('No native bridge, files, location, or world-edit permissions.',30,468,21);
   btn(reviewPage?'review-prev':'library',reviewPage?'Previous endpoint':'Cancel',28,538,500,65);
   if(reviewPage<pending.endpoints.length-1)btn('review-next','Review next endpoint',550,538,502,65,true);
   else btn('install',registry.get(pending.id)?'Replace activity':'Install activity',550,538,502,65,true);
   footer('You control each request. Review the destination before installing.');
  }else if(mode==='activity-remove'){
   head('Remove activity','library');txt('Remove '+(registry.get(removeId)?.name||'activity')+'?',540,260,30,'#e7f8f6',650,'center');sub('Reinstall its manifest to restore access.',30,330);
   btn('library','Cancel',28,480,502,72);btn('confirm-remove','Remove',550,480,502,72,true)
  }else if(mode==='activity-confirm'){
   head('Send request','request-cancel');if(!active||!request)return true;
   txt(active.app.name+' · '+request.action.label,30,120,30,'#e7f8f6',700);
   for(const [i,line] of wrap(request.endpoint.method+' '+request.endpoint.url,78).slice(0,4).entries())croppedText(line,30,164+i*25,1024,22,'#b6d2d0',600);
   Object.entries(request.payload).forEach(([key,val],i)=>croppedText(key+': '+cut(val,75),30,285+i*36,1024,23,'#d9eeee',500));
   btn('request-cancel','Cancel',28,505,502,70);btn('request-send','Send to service',550,505,502,70,true);footer('This request goes to the activity developer’s service.');
  }else if(mode==='activity'){
   if(!active){head('Activity unavailable');btn('launcher','Open launcher',350,260,380,75,true);return true}
   const app=active.app;head(app.surface?.title||app.name,'close');btn('park','Hide',706,15,165,52);
   if(host.modules?.has(app.id)){host.modules.draw(app.id,{txt,btn,sub,footer,roundRect,ctx,croppedText,output});return true}
   if(app.id==='md.timer'){
    txt(timerText(),540,242,126,'#e7f8f6',650,'center');
    [1,5,10,25].forEach((n,i)=>btn('minutes:'+n,n+' min',28+i*258,355,244,66,active.seconds===n*60));
    btn('timer-start',active.end?'Pause':'Start',28,458,655,90,true);btn('timer-reset','Reset',700,458,352,90);footer(active.output||'Hide keeps the timer running. Done closes it.');
   }else if(app.id==='md.notes'){
    output(active.fields.note||'Your private note',28,107,1024,370,73,31);
    btn('field:note','Edit note',28,544,730,64,true);btn('clear-note','Clear',775,544,277,64);footer('Saved locally · No network access.');
   }else if(app.id==='md.prompt'){
    btn('field:prompt',cut(active.fields.prompt||'What would you like to ask?',65),28,106,1024,79);
    output(active.output||'Answer appears here.',28,205,1024,272,76,29);
    btn('ask',active.busy?'Thinking…':'Ask local AI',28,544,640,62,true);btn(active.busy?'cancel-request':'configure-ai',active.busy?'Stop':'Configure',684,544,368,62);
    footer(host.native?(catalog.state.settings.aiPort?'Local model · '+catalog.state.settings.aiModel:'Configure your local model'):'Requires the Android APK and a local model server.');
   }else if(app.id==='md.tv'){
    const tv=host.media?.status()||{kind:'',message:'TV unavailable'};
    sub(tv.kind?'Screen: '+tv.kind:'Play a local video or direct HTTPS video.',28,112,25);
    btn('tv:url',cut(active.fields.url||(host.native?'Enter video or YouTube link':'Enter direct video URL'),56),28,156,770,66);
    btn('tv:play','Play',816,156,236,66,true);
    btn('tv:file','Choose video file',28,245,502,64);
    btn('tv:place','Move screen here',550,245,502,64);
    if(host.native){btn('tv:skate','Skateboarding',28,329,325,64);btn('tv:retro','Retro gaming',365,329,325,64);btn('tv:youtube','YouTube',702,329,350,64)}
    else sub('YouTube spatial playback requires the native browser.',28,365,23);
    btn('tv:toggle',tv.kind==='browser'?'Browser controls':tv.paused?'Resume':'Pause',28,450,502,70);btn('tv:stop','Stop screen',550,450,502,70);
    footer(tv.message||'Hide to keep your screen playing while you use other activities.');
   }else if(app.id==='md.arcade'){
    if(!active.module){txt(active.moduleLoading?'Loading arcade module…':active.output||'Module unavailable',540,280,30,'#e7f8f6',650,'center');if(!active.moduleLoading)btn('arcade-retry','Retry',380,400,320,70,true)}
    else{const g=active.module.snapshot();boardCells(g.rows,g.cols,g.cells,[]);txt(g.done?'Circuit complete!':'Circuit Run',804,160,34,'#a9efe0',700,'center');sub('Collect all ✦, then reach ◎.',555,217,24);sub('Tap an adjacent tile to move.',555,257,23);sub('Charges remaining: '+g.left,555,311,25);sub('Moves: '+g.moves,555,352,25);btn('arcade-retry','New run',555,460,485,80,true)}
    footer('Hide suspends this game; resume from Running.');
   }else if(app.id==='md.grid'){
    boardCells(3,3,active.cells,[]);txt(active.output||active.turn+' to move',804,222,36,'#a9efe0',750,'center');sub('Two players · offline',565,273,23);btn('reset-grid','New game',565,380,487,80,true);footer('Hide suspends the game. Done ends it.');
   }else if(app.surface?.layout==='board'){
    const s=app.surface,b=s.board;boardCells(b.rows,b.cols,active.cells,active.selected);
    let y=113; if(s.fields[0]){field(s.fields[0],555,130,497);y=206}
    sub(active.selected.length?active.selected.map(i=>selectionValue(b,i)).join(' → '):b.select==='move'?'Select source and destination':'Select a cell',555,y,22);
    output(active.output||s.description||'Choose an action.',555,y+28,497,Math.min(130,358-(y+28)),34,26);
    s.actions.forEach((a,i)=>btn('request:'+a.id,active.busy?'Working…':a.label,555,397+i*64,497,54,i===0));
    footer(active.busy?'Request in progress · Done cancels it.':app.endpoints.length===1?new URL(app.endpoints[0].url).hostname:'Uses declared HTTPS endpoints');
   }else if(app.surface?.layout==='card'){
    const s=app.surface;sub(s.description,30,107,22);
    let y=148;s.fields.forEach(f=>{field(f,28,y,1024,54);y+=76});
    const outputY=y+6,outputH=Math.max(84,478-outputY);
    const value=active.output||'Ready';
    if(s.display==='metric'&&!active.busy&&/^-?\d+(?:\.\d+)?$/.test(value)&&value.length<=18){
     const metric=Number(value).toLocaleString('en-US',{maximumFractionDigits:6});roundRect(28,outputY,1024,outputH,15,'#081f2a','#365560');
     txt(metric,540,outputY+outputH/2,Math.min(104,outputH*.65,840/Math.max(1,metric.length)*1.65),'#a9efe0',700,'center')
    }else output(value,28,outputY,1024,outputH,76,25);
    const n=s.actions.length,w=Math.floor((1024-(n-1)*12)/n);s.actions.forEach((a,i)=>btn('request:'+a.id,active.busy?'Working…':a.label,28+i*(w+12),541,w,61,i===0));
    footer(active.busy?'Request in progress · Done cancels it.':app.endpoints.length===1?new URL(app.endpoints[0].url).hostname:'Uses declared HTTPS endpoints');
   }
  }
  return true
 }
 return {registry,open,close,park,running,launcher,previewInstall,installURL,draw,action,editorSubmit,tick,active:()=>active,pending:()=>pending};
}
