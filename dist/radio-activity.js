import {ALL_STATIONS,RadioQueue,loadRadioCatalog,playableIds,youtubeURL,isAutoPlayVerified} from './radio-catalog.js';
import {clampShelfScroll,scrollShelf,shelfMetrics,visibleShelfRange} from './media-catalog.js';
const SAVE='megadive-radio-queue-v1';
const COLORS=['#275567','#65516e','#553f64','#27685f','#754754','#314e78','#6c5739','#46506f'];
function color(id){let n=0;for(const c of id)n=(n*31+c.charCodeAt(0))>>>0;return COLORS[n%COLORS.length]}
export function createActivity(api){
 let catalog=null,queue=null,selected=ALL_STATIONS,loading=false,closed=false,foreground=false,scroll=0,message='',playing=false,showPlayer=false,transportActive=false,command='stop',sequence=0,trackEpoch=0;
 let loadToken=0,more=false;
 function save(){try{(api.storage||globalThis.localStorage)?.setItem(SAVE,JSON.stringify(queue?.snapshot()))}catch{}}
 function update(note){if(note!==undefined)message=note;api.update()}
 const stationCards=()=>{
  if(!catalog)return [];
  const all=Object.keys(catalog.tracks);
  const cards=[{id:ALL_STATIONS,name:'Shuffle everything',description:'A balanced mix from every station.',count:all.length,available:all.filter(id=>catalog.tracks[id]?.video_id).length}];
  for(const s of catalog.stations)cards.push({...s,count:s.track_ids.length,available:playableIds(catalog,s).length});
  return cards.map(s=>({...s,color:color(s.id)}))
 };
 async function load(){
  if(loading||closed)return;
  loading=true;const token=++loadToken;update('Loading your private stations…');
  try{
   const data=await (api.loadRadio||loadRadioCatalog)();if(closed||token!==loadToken)return;
   catalog=data;queue=new RadioQueue(catalog,api.random||Math.random);
   let restored=false;try{const raw=JSON.parse((api.storage||globalThis.localStorage)?.getItem(SAVE)||'null');if(queue.restore(raw)){selected=queue.stationId;restored=true}}catch{}
   if(!restored){selected=ALL_STATIONS;queue.select(selected)}
   const cards=stationCards(),index=cards.findIndex(x=>x.id===selected),m=shelfMetrics();
   scroll=clampShelfScroll(index*m.stride,cards.length);
   update(catalog.stations.length?'':'Your private station catalog is empty.')
  }catch(e){if(!closed&&token===loadToken)update(String(e.message||e))}
  finally{if(!closed&&token===loadToken){loading=false;api.update()}}
 }
 function stopPlayer(keepTransport=false){command='stop';sequence++;showPlayer=false;playing=false;if(!keepTransport)transportActive=false;api.stopRadioPlayer?.()}
 function choose(id,mode='shuffle'){
  if(!queue)return;
  stopPlayer();selected=id;const t=queue.select(id,mode);save();
  update(t?'':'No source matches yet for this station.')
 }
 function play(){
  const t=queue?.current();if(!t){update('No source matches yet for this station.');return}
  api.radioPlayStart?.();
  if(api.immersive?.()){
   stopPlayer();api.openOfficialRadio?.(youtubeURL(t.video_id));update('Continue on the official YouTube page after leaving VR.');return
  }
  transportActive=true;if(!showPlayer){showPlayer=true;trackEpoch++}
  command='play';sequence++;update('Opening official player…')
 }
 function advance(delta=1){
  if(!queue)return;
  const t=delta<0?queue.previous():queue.next();save();
  if(!t){stopPlayer();update('No usable candidates remain in this station.');return}
  const continuePlaying=showPlayer&&command==='play';trackEpoch++;playing=false;
  // Skip/ended may move the cursor to a candidate, but may never start it.
  if(showPlayer&&!isAutoPlayVerified(t)){stopPlayer(true);update('Next source is unverified. Choose Play to review it.');return}
  command=showPlayer?(continuePlaying?'play':'pause'):'stop';sequence++;
  update(showPlayer?'Opening verified track…':'Ready. Choose Play.')
 }
 function playerEvent(e){
  if((!foreground&&!transportActive)||!showPlayer||e?.epoch!==trackEpoch)return;
  if(e.type==='playing'){command='play';playing=true;update('Playing via YouTube.');return}
  if(e.type==='paused'){command='pause';playing=false;update('Paused.');return}
  if(e.type==='ended'){playing=false;advance();return}
  if(e.type==='blocked'){playing=false;update('Tap Play in the official player to start.');return}
  if(e.type==='error'){
   playing=false;queue.reject(queue.current()?.id);update('This candidate cannot play here. Skip it or open YouTube.');return
  }
  if(e.type==='interrupted'){stopPlayer(true);update('Playback stopped when the player was no longer visible.');return}
  if(e.type==='api-unavailable'){playing=false;update('Use the official player controls or open YouTube.');return}
 }
 function model(docked=false){const stations=docked?[]:stationCards();return {loading,stations,selectedId:selected,station:stations.find(s=>s.id===selected),current:queue?.current()||null,mode:queue?.mode||'shuffle',showPlayer,transportActive,command,sequence,trackEpoch,message,playing}}
 return {
  focus(){foreground=true;if(!catalog)void load()},
  park(){foreground=false;more=false;save()},
  phase(){return showPlayer&&playing?'background':'suspended'},
  transport(){return transportActive&&queue?.current()?{playing,active:true}:null},
  backgroundAction(cmd,value){if(!transportActive||!['play','pause','next','previous','stop','player-event'].includes(cmd))return false;return this.action(cmd,value)},
  close(){closed=true;loadToken++;foreground=false;stopPlayer();save()},
  action(cmd,value){
   if(cmd==='radio-more'){more=!more;return update()}
   if(cmd==='reload'){stopPlayer();catalog=null;return load()}
   if(cmd==='soundcloud'){stopPlayer();return api.openSoundCloud?.()}
   if(cmd==='player-event')return playerEvent(value);
   if(cmd==='stations'){stopPlayer();update('Choose a station, then Play.');return}
   if(cmd==='station')return choose(value);
   if(cmd.startsWith('station:'))return choose(stationCards()[Number(cmd.slice(8))]?.id||ALL_STATIONS);
   if(cmd==='shelf-left'||cmd==='shelf-right'){scroll=scrollShelf(scroll,cmd==='shelf-left'?-400:400,stationCards().length);return update()}
   if(cmd==='original'||cmd==='shuffle')return choose(selected,cmd);
   if(cmd==='play')return play();
   if(cmd==='pause'){command='pause';sequence++;playing=false;return update('Paused.')}
   if(cmd==='next'||cmd==='previous')return advance(cmd==='next'?1:-1)
   if(cmd==='stop'){stopPlayer();return update('Player closed.')}
   if(cmd==='open'&&queue?.current())return api.openOfficialRadio?.(youtubeURL(queue.current().video_id))
  },
  shelfActive(){return !!catalog&&!showPlayer},
  shelfScroll(dx){scroll=scrollShelf(scroll,dx,stationCards().length);update()},
  shelfMove(delta){const cards=stationCards();if(!cards.length)return;const i=Math.max(0,Math.min(cards.length-1,cards.findIndex(s=>s.id===selected)+delta));choose(cards[i].id);const m=shelfMetrics();const x=i*m.stride;if(x<scroll)scroll=x;else if(x+m.cardW>scroll+m.view)scroll=x+m.cardW-m.view;scroll=clampShelfScroll(scroll,cards.length);update()},
  shelfLaunch(){if(queue?.current())play()},
  radioView:()=>model(),
  radioDockView:()=>transportActive&&queue?.current()?model(true):null,
  draw({txt,btn,footer,ctx,zone,croppedText}){
   txt('Radio',36,42,30,'#e7f8f6',700);
   btn('module:radio-more',more?'−':'⋯',908,12,72,56);
   const cards=stationCards(),range=visibleShelfRange(scroll,cards.length),y=138;
   if(!cards.length){txt(loading?'Loading stations…':message||'No stations yet',540,240,25,'#fff',650,'center');if(more&&!loading){btn('module:reload','Refresh',36,310,180,54);btn('module:soundcloud','SoundCloud',232,310,204,54)}return}
   ctx.save();ctx.beginPath();ctx.rect(range.left,128,range.view,range.cardH+32);ctx.clip();
   for(let i=range.start;i<range.end;i++){
    const s=cards[i],x=range.left+i*range.stride-scroll;
    ctx.fillStyle=s.color;ctx.strokeStyle=s.id===selected?'#a9efe0':'#647d88';ctx.lineWidth=s.id===selected?4:2;
    ctx.beginPath();ctx.roundRect(x,y,range.cardW,range.cardH,16);ctx.fill();ctx.stroke();
    txt('♫',x+range.cardW/2,y+64,48,'#f5ffff',700,'center');
    croppedText(s.name,x+12,y+147,range.cardW-24,19,'#fff',700);
    txt(s.available+' linked',x+range.cardW/2,y+198,16,'#e7f8f6',600,'center');
    const left=Math.max(range.left,x),right=Math.min(range.left+range.view,x+range.cardW);
    if(right>left)zone('module:station:'+i,left,y,right-left,range.cardH);
   }
   ctx.restore();
   if(scroll>0)btn('module:shelf-left','‹',8,210,28,48);
   if(scroll<Math.max(0,cards.length*range.stride-range.gap-range.view))btn('module:shelf-right','›',1044,210,28,48);
   const t=queue?.current(),s=stationCards().find(s=>s.id===selected);
   croppedText(s?.name||'Radio',36,413,1010,24,'#e7f8f6',700);
   croppedText(t?t.artist+' · '+t.title:'No linked track in this station',36,453,1010,22,'#b6d2d0',600);
   if(t){
    btn('module:previous','⏮',36,480,88,56);btn('module:play',api.immersive?.()?'Open YouTube':'Play',140,480,204,56,true);btn('module:next','⏭',360,480,88,56);
    if(!isAutoPlayVerified(t))croppedText('Unverified · manual play',470,508,570,19,'#e7f8f6',600);
   }
   if(more){
    if(selected!==ALL_STATIONS)btn('module:'+(queue?.mode==='original'?'shuffle':'original'),queue?.mode==='original'?'Shuffle':'Original order',36,553,208,51);
    btn('module:soundcloud','SoundCloud',260,553,204,51);btn('module:reload','Refresh',480,553,154,51);
   }
   if(message)footer(message)
  }
 }
}
