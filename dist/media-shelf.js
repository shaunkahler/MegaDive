import {clampShelfScroll,coverProxyPath,fallbackLabel,hitShelfCard,mergeLibrary,scrollShelf,shelfMetrics,visibleShelfRange} from './media-catalog.js';

export function createShelfState(){
 return {items:[],filter:'',query:'',system:'',page:0,folderLabel:'Link game folder',scroll:0,selected:0,busy:false,message:'',error:'',progress:null,fetchingId:'',more:false,covers:new Map()};
}

export const PAGE_SIZE=18;
export function filteredItems(state){
 const query=(state.query||'').trim().toLowerCase();
 return state.items.filter(item=>(!state.filter||item.kind===state.filter)&&(!state.system||item.system===state.system)&&(!query||(item.title+' '+item.system+' '+(item.folderPath||'')).toLowerCase().includes(query)));
}
export function shelfItems(state){return filteredItems(state).slice(state.page*PAGE_SIZE,(state.page+1)*PAGE_SIZE)}
export function shelfInfo(state){
 const count=filteredItems(state).length;
 return {count,page:state.page,pages:Math.max(1,Math.ceil(count/PAGE_SIZE)),query:state.query,system:state.system,systems:[...new Set(state.items.filter(i=>!state.filter||i.kind===state.filter).map(i=>i.system))].sort(),compact:state.items.length>48,folderLabel:state.folderLabel,linked:state.linked};
}
export function setShelfPage(state,page){
 state.page=Math.min(shelfInfo(state).pages-1,Math.max(0,Number(page)||0));state.scroll=0;state.selected=0;
}
export function setShelfFilter(state,filter){
 state.filter=filter==='game'||filter==='video'?filter:'';state.query='';state.system='';
 setShelfPage(state,0);state.more=false;
 return shelfItems(state);
}
export function setShelfItems(state,localItems,onlineItems,androidItems){
 const selectedId=shelfItems(state)[state.selected]?.id;
 state.items=mergeLibrary(localItems,onlineItems,androidItems);
 const all=filteredItems(state),index=all.findIndex(item=>item.id===selectedId);
 if(index>=0){state.page=Math.floor(index/PAGE_SIZE);state.selected=index%PAGE_SIZE}
 else{state.page=Math.min(state.page,shelfInfo(state).pages-1);state.selected=Math.min(state.selected,Math.max(0,shelfItems(state).length-1))}
 state.scroll=clampShelfScroll(state.scroll,shelfItems(state).length);
 return shelfItems(state);
}
export function moveShelf(state,delta){
 const all=filteredItems(state);if(!all.length)return;
 const index=Math.max(0,Math.min(all.length-1,state.page*PAGE_SIZE+state.selected+delta));
 if(Math.floor(index/PAGE_SIZE)!==state.page)setShelfPage(state,Math.floor(index/PAGE_SIZE));
 state.selected=index%PAGE_SIZE;
 const m=shelfMetrics(),left=state.selected*m.stride,right=left+m.cardW;
 if(left<state.scroll)state.scroll=left;
 if(right>state.scroll+m.view)state.scroll=right-m.view;
 state.scroll=clampShelfScroll(state.scroll,shelfItems(state).length);
}
export function nudgeShelf(state,amount){
 state.scroll=scrollShelf(state.scroll,amount,shelfItems(state).length);
}

export function drawShelf(state,paint){
 const {txt,btn,footer,ctx,zone,croppedText}=paint;
 const view=shelfItems(state),info=shelfInfo(state);
 txt(state.filter==='game'?'Games':state.filter==='video'?'Watch':'Library',36,42,30,'#e7f8f6',700);
 const pending=!!state.fetchingId||!!state.loading;
 if(!pending){
  if(view.length||state.busy||state.error)btn('module:shelf-add','＋',822,12,72,56);
  btn('module:shelf-more',state.more?'−':'⋯',908,12,72,56);
 }
 if(state.more&&!pending){
  if(view.length)btn('module:shelf-cover','Cover art',36,458,174,48);
  if(state.filter!=='video')btn('module:controls','Controller',220,458,180,48);
  btn('module:refresh-online','Refresh',410,458,140,48);
  btn('module:link-folder',state.folderLabel,560,458,300,48);
  if(info.linked)btn('module:unlink-folder','Unlink',870,458,170,48);
 }
 const note=state.error||state.message||(state.busy&&!view.length?'Loading library…':'');
 if(!pending&&(info.count>PAGE_SIZE||info.query||info.system||info.compact)){
  btn('module:shelf-search',info.query?'Find: '+info.query.slice(0,20):'Find',36,76,245,44);
  btn('module:shelf-system',info.system||'All systems',294,76,235,44);
  if(info.pages>1){btn('module:shelf-prev','‹',600,76,58,44);txt((info.page+1)+' / '+info.pages+' · '+info.count,772,104,19,'#e7f8f6',600,'center');btn('module:shelf-next','›',900,76,58,44)}
 }
 if(!view.length){
  if(!pending&&!state.busy&&!state.error&&!info.query&&!info.system){btn('module:shelf-add',state.filter==='video'?'Add a video':state.filter==='game'?'Add a game':'Add media',185,216,290,64,true);if(state.filter!=='video')btn('module:link-folder',state.folderLabel,490,216,405,64)}
  if(note)croppedText(note,36,state.more&&!pending?545:390,pending?780:1008,23,'#e7f8f6',600);
  if(pending)btn('module:cancel-launch','Cancel',865,368,175,54);
  return;
 }
 if(info.compact){
  view.forEach((item,i)=>{
   const x=36+(i%3)*338,y=135+Math.floor(i/3)*49,cover=state.covers.get(item.id);
   ctx.fillStyle=i===state.selected?'#142d3bb0':'#10263a55';ctx.beginPath();ctx.roundRect(x,y,328,45,7);ctx.fill();
   if(cover)ctx.drawImage(cover,x+4,y+3,39,39);
   croppedText(item.title,x+(cover?49:9),y+19,cover?270:311,16,'#f3fffc',650);
   txt(item.system,x+(cover?49:9),y+37,12,'#b6d2d0',500);
   if(!pending)zone('module:shelf-item:'+i,x,y,328,45);
  });
  if(note)croppedText(note,36,state.more?545:440,1008,21,'#e7f8f6',600);
  if(pending)btn('module:cancel-launch','Cancel',865,458,175,54);
  return;
 }
 const range=visibleShelfRange(state.scroll,view.length);
 ctx.save();ctx.beginPath();ctx.rect(range.left,128,range.view,range.cardH+36);ctx.clip();
 for(let i=range.start;i<range.end;i++){
  const item=view[i],x=range.left+i*range.stride-state.scroll,y=136;
  const selected=i===state.selected,cover=state.covers.get(item.id);
  ctx.fillStyle=selected?'#142d3bc2':'#10263a66';
  ctx.strokeStyle=selected?'#a9efe0':'#d6f0f43b';
  ctx.lineWidth=selected?4:2;
  ctx.beginPath();ctx.roundRect(x,y,range.cardW,range.cardH,16);ctx.fill();ctx.stroke();
  if(cover){
   ctx.save();ctx.beginPath();ctx.roundRect(x+8,y+8,range.cardW-16,168,12);ctx.clip();
   ctx.drawImage(cover,x+8,y+8,range.cardW-16,168);ctx.restore();
  }else{
   const label=fallbackLabel(item);
   ctx.fillStyle=item.kind==='video'?'#243b55':'#1a3344';
   ctx.beginPath();ctx.roundRect(x+8,y+8,range.cardW-16,168,12);ctx.fill();
   croppedText(label.title,x+16,y+78,range.cardW-32,20,'#f3fffc',700);
   txt(label.system,x+range.cardW/2,y+112,16,'#a9efe0',600,'center');
  }
  if(cover){
   croppedText(item.title,x+12,y+198,range.cardW-24,16,'#f3fffc',650);
   txt(item.kind==='video'?'Video':item.system,x+range.cardW/2,y+220,14,'#b6d2d0',500,'center');
  }
  if(state.fetchingId===item.id){
   ctx.fillStyle='#071927cc';ctx.fillRect(x+8,y+150,range.cardW-16,18);
   ctx.fillStyle='#84efdb';ctx.fillRect(x+8,y+150,(range.cardW-16)*(state.progress==null ? .25 : Math.max(.04,Math.min(1,state.progress))),6);
  }
  const hitX=Math.max(range.left,x),hitEnd=Math.min(range.left+range.view,x+range.cardW);
  if(hitEnd>hitX&&!pending)zone('module:shelf-item:'+i,hitX,y,hitEnd-hitX,range.cardH);
 }
 ctx.restore();
 if(state.scroll>0)btn('module:shelf-left','‹',8,210,28,48);
 if(state.scroll<Math.max(0,view.length*range.stride-range.gap-range.view))btn('module:shelf-right','›',1044,210,28,48);
 if(note)croppedText(note,36,state.more&&!pending?545:410,pending?780:1008,23,'#e7f8f6',600);
 if(pending)btn('module:cancel-launch','Cancel',865,388,175,54);
}

export function shelfHit(state,x,y){return hitShelfCard(x,y,state.scroll,shelfItems(state).length)}
export function coverUrl(item){return item?.customCover?'':coverProxyPath(item)}
