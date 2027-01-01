// World-space menu. Drawing and picking share the same polar coordinates.
const TAU=2*Math.PI, CX=540,CY=324, RADIUS=208,DEAD=86,BACK=49;
const colors=['#ffce74','#ffa0b8','#84e2ff','#c5acff','#8df2be','#ffb693','#a6baff','#e3efff','#f6dfb3'];
const item=(label,icon,id)=>({label,icon,id});
const group=(label,icon,key)=>item(label,icon,'wheel:'+key);
const app=(label,icon,key)=>item(label,icon,'act:open:md.'+key);
const root=[item('Music','music','act:open:md.radio'),item('Games','game','wheel-action:games'),item('Watch','tv','wheel-action:watch'),group('World','world','world'),group('More','apps','apps')];
const titles={home:'Menu',radio:'Music',games:'Games',media:'Media',files:'Files',worlds:'Worlds',world:'World',create:'Create',settings:'Settings',apps:'More',demos:'Demos',screen:'Screen',pins:'Pinned',running:'Running',installed:'Installed',object:'Object'};
const iconMap={timer:'timer',ai:'spark',note:'note',web:'globe',world:'world',create:'cube',board:'grid',files:'folder',settings:'gear',play:'game',map:'map',music:'music',app:'apps',chat:'chat',chart:'bars'};
function appItem(entry){return item(entry.name,iconMap[entry.icon]||'apps','act:open:'+entry.id)}
export function menuItems(key,{registry,running=[],editing=false,native=false,page=0,seated=false,screenMove=false,screenStop=false,radioTransport=null}={}){
 const list=registry?.list()||[],get=id=>registry?.get(id),pins=registry?.state.pinned||[];
 const library=item('Manage apps','list','act:library'),settings=app('Preferences','gear','settings');
 switch(key){
 case 'radio':return radioTransport?[item(radioTransport.playing?'Pause':'Play',radioTransport.playing?'pause':'play','wheel-action:radio-'+(radioTransport.playing?'pause':'play')),item('Skip','skip','wheel-action:radio-next'),item('Previous','previous','wheel-action:radio-previous'),item('Open radio','list','act:open:md.radio'),item('Stop','close','wheel-action:radio-stop')]:[app('Stations','music','radio')];
 case 'games':return [item('Library','game','wheel-action:games')];
 case 'media':return [item('Watch','tv','wheel-action:watch')];
 case 'screen':{
  const items=[item('Music','music','wheel-action:screen-music'),item('Games','game','wheel-action:screen-games'),item('Watch','tv','wheel-action:screen-watch')];
  if(screenMove)items.push(item('Move here','tv','wheel-action:screen-move'));
  if(screenStop)items.push(item('Stop','close','wheel-action:screen-stop'));
  return items;
 }
 case 'demos':return [app('Circuit Run','bolt','arcade'),item('Orb relay','orbit','cw:relay'),app('Three in a row','grid','grid'),app('Explore','compass','explore')];
 case 'files':return [...(native?[app('Browse files','folder','files')]:[]),item('Import','import','cw:import'),item('Models','cube','cw:assets'),app('Notes','note','notes'),item('Export world','world','cw:export-world')];
 case 'world':return [app('My worlds','world','worlds'),app('Create','cube','create'),app('Map','map','map'),item('Return home','home','wheel-action:home')];
 case 'worlds':return [app('My worlds','world','worlds'),app('Map','map','map'),item('Return home','home','wheel-action:home')];
 case 'object':return ['Move','Rotate','Size','Color','Motion','Behavior','Object'].map((label,i)=>item(label,['compass','history','cube','spark','orbit','bolt','layers'][i],'cw:category:'+label));
 case 'create':return [item('Add shapes','plus','cw:add-menu'),item('Objects','layers','cw:objects'),item('Models','cube','cw:assets'),item('Commands','mic','cw:command'),item(editing?'Exit edit mode':'Edit mode','edit',editing?'cw:living':'cw:edit'),item('History','history','cw:history'),item('World code','code','cw:code'),item('Local AI','spark','cw:ai')];
 case 'settings':return [settings,item('Controllers','game','wheel-action:controllers'),item('Performance','bars','cw:metrics'),item('Local AI','spark','cw:ai'),...(native?[item('Wi-Fi','wifi','mode:wifi')]:[])];
 case 'apps':return [app('Browser','globe','browser'),app('Ask AI','spark','prompt'),group('Files','folder','files'),group('Settings','gear','settings'),app('Timer','timer','timer'),group('Demos','orbit','demos'),app('Video link','film','tv'),app('SoundCloud','music','soundcloud'),...(native?[item('YouTube','play','wheel-action:youtube')]:[]),group('Pinned','star','pins'),...(running.length?[group('Running','layers','running')]:[]),...(list.some(a=>!a.id.startsWith('md.'))?[group('Installed','apps','installed')]:[]),library,item('Install URL','link','act:import-url'),item('Import file','import','act:import')];
 case 'pins':return [...pins.map(get).filter(Boolean).map(appItem),library];
 case 'running':return [...running.map(a=>get(a.id)).filter(Boolean).map(appItem),item('Manage','list','act:running')];
 case 'installed':{
  const a=list.filter(e=>!e.id.startsWith('md.')),start=page*6;
  return [...a.slice(start,start+6).map(appItem),...(start?[item('Previous','back','wheel-page:prev')]:[]),...(a.length>start+6?[item('More','more','wheel-page:next')]:[])]
 }
 default:{const items=radioTransport?[group('Music','music','radio'),...root.slice(1)]:root;return seated?[...items,item('Stand up','stand','wheel-action:stand')]:items}
 }
}
export function layoutWheel(key,state){
 const items=menuItems(key,state),step=TAU/Math.max(items.length,1);
 return {key,title:titles[key],step,items:items.map((e,i)=>{
  const angle=i*step-Math.PI/2;
  return {...e,angle,x:CX+Math.cos(angle)*RADIUS,y:CY+Math.sin(angle)*RADIUS,color:colors[i%colors.length]}
 }),hub:key==='home'?'wheel:close':'wheel:back'}
}
// The plane is projected past the visible artwork. There are no gaps between
// angular targets. Hysteresis applies equally to highlighting and activation.
export function wheelHit(layout,x,y,previous=''){
 const dx=x-CX,dy=y-CY,r=Math.hypot(dx,dy);
 if(!Number.isFinite(r)||!layout.items.length)return null;
 if(r<DEAD)return layout.key!=='home'&&r<=BACK?layout.hub:null;
 const theta=Math.atan2(dy,dx),{step,items}=layout;
 const current=previous&&items.find(t=>t.id===previous);
 if(current){
  const offset=Math.abs(Math.atan2(Math.sin(theta-current.angle),Math.cos(theta-current.angle)));
  if(offset<=step*.56)return current.id
 }
 return items[Math.round(((theta+Math.PI/2+TAU)%TAU)/step)%items.length].id
}
// A second tracked controller often rests over the menu. Follow the hand
// that actually moved, and always give a fresh trigger press priority.
export class PointerOwner{
 constructor(){this.reset()}
 reset(){this.side=null;this.last=new Map();this.pressed=null}
 choose(samples){
  let best=null,score=0;
  for(const {side,x,y} of samples){
   const old=this.last.get(side),delta=old?Math.hypot(x-old.x,y-old.y):0;
   if(!old||delta>9)this.last.set(side,{x,y});
   if(delta>Math.max(score,9)){best=side;score=delta}
  }
  const has=s=>samples.some(t=>t.side===s);
  for(const side of this.last.keys())if(!has(side))this.last.delete(side);
  const aimed=samples.filter(t=>Math.hypot(t.x-CX,t.y-CY)>=DEAD);
  const first=aimed.find(t=>t.side==='right')||aimed[0]||samples[0];
  this.side=has(this.pressed)?this.pressed:best??(has(this.side)?this.side:first?.side??null);
  return samples.find(t=>t.side===this.side)||null
 }
}
// Original single-stroke pictograms, all paths use a 48-unit drawing grid.
function icon(c,name,x,y,size,color){
 c.save();c.translate(x,y);c.scale(size/48,size/48);c.translate(-24,-24);c.strokeStyle=c.fillStyle=color;c.lineWidth=3.1;c.lineCap='round';c.lineJoin='round';
 const line=(...v)=>{c.beginPath();c.moveTo(v[0],v[1]);for(let i=2;i<v.length;i+=2)c.lineTo(v[i],v[i+1]);c.stroke()};
 const circle=(a,b,r,fill=false)=>{c.beginPath();c.arc(a,b,r,0,TAU);if(fill)c.fill();else c.stroke()};
 const rect=(a,b,w,h,r=3)=>{c.beginPath();c.roundRect(a,b,w,h,r);c.stroke()};
 const arc=(a,b,r,s,t)=>{c.beginPath();c.arc(a,b,r,s,t);c.stroke()};
 switch(name){
 case 'game':c.beginPath();c.moveTo(16,11);c.lineTo(32,11);c.bezierCurveTo(40,11,43,23,44,33);c.bezierCurveTo(45,42,37,41,30,32);c.lineTo(18,32);c.bezierCurveTo(11,41,3,42,4,33);c.bezierCurveTo(5,23,8,11,16,11);c.stroke();line(11,22,21,22);line(16,17,16,27);circle(30,24,2,true);circle(36,19,2,true);break;
 case 'globe':circle(24,24,19);c.beginPath();c.ellipse(24,24,8,19,0,0,TAU);c.stroke();line(5,24,43,24);break;
 case 'world':circle(24,24,15);c.beginPath();c.ellipse(24,24,23,6,-.46,0,TAU);c.stroke();circle(39,6,2.5,true);break;
 case 'music':line(15,34,15,12,39,6,39,29);line(15,20,39,14);for(const [a,b] of [[10,35],[34,30]]){c.beginPath();c.ellipse(a,b,5.8,4.6,-.35,0,TAU);c.fill()}break;
 case 'tools':rect(5,13,38,27,6);line(16,13,16,8,32,8,32,13);line(6,24,42,24);line(17,22,17,27);line(31,22,31,27);break;
 case 'cube':line(24,4,42,14,42,34,24,44,6,34,6,14,24,4);line(6,14,24,24,42,14);line(24,24,24,44);break;
 case 'gear':circle(24,24,6);c.beginPath();for(let i=0;i<=32;i++){const a=(i-.5)*TAU/32,r=i%4<2?20:15;c.lineTo(24+Math.cos(a)*r,24+Math.sin(a)*r)}c.closePath();c.stroke();break;
 case 'apps':for(const a of [6,27])for(const b of [6,27])rect(a,b,15,15,4);break;
 case 'grid':rect(6,6,36,36);for(const a of [18,30]){line(a,6,a,42);line(6,a,42,a)}break;
 case 'pause':line(16,10,16,38);line(32,10,32,38);break;
 case 'skip':line(10,10,30,24,10,38,10,10);line(35,10,35,38);break;
 case 'previous':line(38,10,18,24,38,38,38,10);line(13,10,13,38);break;
 case 'play':case 'tv':case 'film':rect(4,9,40,27,5);line(20,16,31,22,20,29,20,16);if(name==='tv')line(15,42,33,42);break;
 case 'star':case 'spark':{const n=name==='star'?5:4;c.beginPath();for(let i=0;i<=2*n;i++){let a=i*Math.PI/n-Math.PI/2,r=i%2?(n===5?10:7):21;c.lineTo(24+Math.cos(a)*r,24+Math.sin(a)*r)}c.closePath();c.stroke();break}
 case 'wave':case 'bars':[7,14,21,28,35,42].forEach((v,i)=>{const h=[5,12,18,9,15,7][i];line(v,24-h,v,24+h)});break;
 case 'layers':line(4,16,24,5,44,16,24,26,4,16);line(4,24,24,34,44,24);line(4,32,24,42,44,32);break;
 case 'bolt':line(28,4,8,27,22,27,19,44,40,19,26,19,28,4);break;
 case 'stand':circle(24,8,4);line(24,13,24,28,12,43);line(24,28,36,43);line(14,21,24,16,34,21);break;
 case 'home':line(4,22,24,5,44,22);line(10,18,10,41,20,41,20,29,28,29,28,41,38,41,38,18);break;
 case 'timer':circle(24,27,16);line(19,4,29,4);line(24,11,24,4);line(24,27,31,19);break;
 case 'folder':line(5,39,5,9,19,9,24,15,43,15,43,39,5,39);break;
 case 'map':line(5,11,17,6,31,11,43,6,43,37,31,42,17,37,5,42,5,11);line(17,6,17,37);line(31,11,31,42);break;
 case 'mic':rect(17,4,14,26,7);arc(24,23,14,0,Math.PI);line(24,37,24,44);break;
 case 'note':case 'list':case 'chat':rect(8,5,32,38,5);line(15,15,33,15);line(15,24,33,24);line(15,33,26,33);break;
 case 'import':line(24,5,24,31);line(15,22,24,31,33,22);line(6,31,6,41,42,41,42,31);break;
 case 'edit':line(6,42,10,30,34,6,42,14,18,38,6,42);line(28,12,36,20);break;
 case 'orbit':circle(24,24,17);circle(24,24,7);circle(37,11,4,true);break;
 case 'compass':circle(24,24,19);line(15,34,20,20,34,14,28,28,15,34);break;
 case 'code':line(15,13,4,24,15,35);line(33,13,44,24,33,35);line(28,6,20,42);break;
 case 'link':c.rotate(-.72);c.translate(-22,10);rect(5,15,24,17,8);rect(22,15,24,17,8);break;
 case 'back':case 'history':arc(24,24,16,3.55,8.8);line(6,9,9,19,20,17);if(name==='history')line(24,14,24,24,30,27);break;
 case 'wifi':for(const r of [12,21,30])arc(24,39,r,3.97,5.45);circle(24,39,2,true);break;
 case 'plus':line(24,6,24,42);line(6,24,42,24);break;
 case 'close':line(13,13,35,35);line(35,13,13,35);break;
 default:for(const i of [10,24,38])circle(i,24,3,true)
 }
 c.restore()
}
function disc(c,x,y,r,ink,hot){
 c.save();c.translate(x,y);c.beginPath();c.arc(0,0,r,0,TAU);
 c.shadowColor=hot?'#06244390':'#08192c66';c.shadowBlur=hot?16:9;c.shadowOffsetY=5;
 c.fillStyle=hot?ink:'#10263a';c.fill();c.shadowColor='transparent';
 c.strokeStyle=hot?'#ffffff':'#547085';c.lineWidth=hot?3:1.6;c.stroke();c.restore()
}
export function drawWheel(c,layout,hover){
 c.save();
 const selected=layout.items.find(e=>e.id===hover);
 for(const e of layout.items){
  const on=e===selected,r=on?56:46;
  disc(c,e.x,e.y,r,e.color,on);
  icon(c,e.icon,e.x,e.y,on?55:47,on?'#10263a':e.color)
 }
 if(layout.key!=='home'){
  const active=hover===layout.hub;
  disc(c,CX,CY,36,'#ddf9f5',active);
  icon(c,'back',CX,CY,38,active?'#10263a':'#edffff')
 }
 if(selected||hover===layout.hub){
  const name=selected?.label||'Back',y=layout.key==='home'?CY:CY+68;
  c.font='650 29px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
  c.shadowColor='#061b30';c.shadowBlur=7;c.shadowOffsetY=2;c.lineJoin='round';
  c.strokeStyle='#0c1f33';c.lineWidth=5;c.strokeText(name,CX,y,246);
  c.fillStyle='#fff';c.fillText(name,CX,y,246)
 }
 c.restore()
}
