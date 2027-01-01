import {clampShelfScroll,coverProxyPath,fallbackLabel,hitShelfCard,mergeLibrary,scrollShelf,shelfMetrics,visibleShelfRange} from './media-catalog.js';

export function createShelfState(){
 return {items:[],filter:'',scroll:0,selected:0,busy:false,message:'',error:'',progress:null,fetchingId:'',more:false,covers:new Map()};
}

export function shelfItems(state){
 return state.filter?state.items.filter(item=>item.kind===state.filter):state.items;
}

export function setShelfFilter(state,filter){
 state.filter=filter==='game'||filter==='video'?filter:'';
 state.scroll=0;state.selected=0;state.more=false;
 return shelfItems(state);
}

export function setShelfItems(state,localItems,onlineItems,androidItems){
 const selectedId=shelfItems(state)[state.selected]?.id;
 state.items=mergeLibrary(localItems,onlineItems,androidItems);
 const view=shelfItems(state);
 state.scroll=clampShelfScroll(state.scroll,view.length);
 const retained=view.findIndex(item=>item.id===selectedId);
 state.selected=retained>=0?retained:Math.min(state.selected,Math.max(0,view.length-1));
 return view;
}

export function moveShelf(state,delta){
 const view=shelfItems(state);
 if(!view.length)return;
 state.selected=Math.max(0,Math.min(view.length-1,state.selected+delta));
 const m=shelfMetrics();
 const left=state.selected*m.stride,right=left+m.cardW;
 if(left<state.scroll)state.scroll=left;
 if(right>state.scroll+m.view)state.scroll=right-m.view;
 state.scroll=clampShelfScroll(state.scroll,view.length);
}

export function nudgeShelf(state,amount){
 state.scroll=scrollShelf(state.scroll,amount,shelfItems(state).length);
}

export function drawShelf(state,paint){
 const {txt,btn,footer,ctx,zone,croppedText}=paint;
 const view=shelfItems(state);
 txt(state.filter==='game'?'Games':state.filter==='video'?'Watch':'Library',36,42,30,'#e7f8f6',700);
 const pending=!!state.fetchingId||!!state.loading;
 if(!pending){
  if(view.length||state.busy||state.error)btn('module:shelf-add','＋',822,12,72,56);
  btn('module:shelf-more',state.more?'−':'⋯',908,12,72,56);
 }
 if(state.more&&!pending){
  if(view.length)btn('module:shelf-cover','Cover art',36,405,204,54);
  if(state.filter!=='video')btn('module:controls','Controller',250,405,214,54);
  btn('module:refresh-online','Refresh',474,405,170,54);
 }
 const note=state.error||state.message||(state.busy&&!view.length?'Loading library…':'');
 if(!view.length){
  if(!pending&&!state.busy&&!state.error)btn('module:shelf-add',state.filter==='video'?'Add a video':state.filter==='game'?'Add a game':'Add media',388,216,304,64,true);
  if(note)croppedText(note,36,state.more&&!pending?485:390,pending?780:1008,23,'#e7f8f6',600);
  if(pending)btn('module:cancel-launch','Cancel',865,368,175,54);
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
 if(note)croppedText(note,36,state.more&&!pending?485:410,pending?780:1008,23,'#e7f8f6',600);
 if(pending)btn('module:cancel-launch','Cancel',865,388,175,54);
}

export function shelfHit(state,x,y){return hitShelfCard(x,y,state.scroll,shelfItems(state).length)}
export function coverUrl(item){return item?.customCover?'':coverProxyPath(item)}
