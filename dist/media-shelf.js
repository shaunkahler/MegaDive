import {clampShelfScroll,coverProxyPath,fallbackLabel,hitShelfCard,mergeLibrary,scrollShelf,shelfMetrics,visibleShelfRange} from './media-catalog.js';

export function createShelfState(){
 return {items:[],scroll:0,selected:0,busy:false,message:'',error:'',progress:null,fetchingId:'',covers:new Map()};
}

export function setShelfItems(state,localItems,onlineItems,androidItems){
 state.items=mergeLibrary(localItems,onlineItems,androidItems);
 state.scroll=clampShelfScroll(state.scroll,state.items.length);
 state.selected=Math.min(state.selected,Math.max(0,state.items.length-1));
 return state.items;
}

export function moveShelf(state,delta){
 if(!state.items.length)return;
 state.selected=Math.max(0,Math.min(state.items.length-1,state.selected+delta));
 const m=shelfMetrics();
 const left=state.selected*m.stride,right=left+m.cardW;
 if(left<state.scroll)state.scroll=left;
 if(right>state.scroll+m.view)state.scroll=right-m.view;
 state.scroll=clampShelfScroll(state.scroll,state.items.length);
}

export function nudgeShelf(state,amount){
 state.scroll=scrollShelf(state.scroll,amount,state.items.length);
}

export function drawShelf(state,paint){
 const {txt,btn,footer,ctx,zone,croppedText}=paint;
 txt('Library',36,42,30,'#e7f8f6',700);
 btn('module:shelf-add','Add',700,74,110,48,true);
 btn('module:shelf-cover','Art',820,74,100,48);
 btn('module:controls','Pad',930,74,114,48);
 if(!state.items.length&&!state.busy){
  txt('Add a game or video',540,300,30,'#fff',650,'center');
  footer(state.error||'Games and videos share this shelf.');
  return;
 }
 const range=visibleShelfRange(state.scroll,state.items.length);
 ctx.save();ctx.beginPath();ctx.rect(range.left,128,range.view,range.cardH+36);ctx.clip();
 for(let i=range.start;i<range.end;i++){
  const item=state.items[i],x=range.left+i*range.stride-state.scroll,y=136;
  const selected=i===state.selected,cover=state.covers.get(item.id);
  ctx.fillStyle=selected?'#1d4b57':'#10263a';
  ctx.strokeStyle=selected?'#a9efe0':'#4f667a';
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
   ctx.fillStyle='#84efdb';ctx.fillRect(x+8,y+150,(range.cardW-16)*Math.max(0.08,state.progress||0),18);
  }
  zone('module:shelf-item:'+i,x,y,range.cardW,range.cardH);
 }
 ctx.restore();
 if(state.scroll>0)btn('module:shelf-left','‹',8,210,28,48);
 if(state.scroll<Math.max(0,state.items.length*range.stride-range.gap-range.view))btn('module:shelf-right','›',1044,210,28,48);
 footer(state.error||state.message||(state.busy?'Loading library…':'Select a cover to play.'));
}

export function shelfHit(state,x,y){return hitShelfCard(x,y,state.scroll,state.items.length)}
export function coverUrl(item){return item?.customCover?'':coverProxyPath(item)}
