// Phone-only media surface. Native scrolling and real buttons work with touch,
// keyboard and accessibility services; XR still uses the original spatial shelf.
export function createPhoneMedia(root,action){
 const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node};
 const button=(label,cmd,value,cls='')=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',()=>action(cmd,value));return b};
 const header=el('div','phone-media-head'),title=el('h2'),tools=el('div','phone-media-tools');
 const back=button('×','back'),add=button('＋','shelf-add'),more=el('button','','⋯');more.type='button';
 back.setAttribute('aria-label','Return to world');add.setAttribute('aria-label','Add media');more.setAttribute('aria-label','More options');
 let expanded=false;more.setAttribute('aria-expanded','false');
 const extra=el('div','phone-media-extra');extra.hidden=true;
 const art=button('Cover art','shelf-cover'),pad=button('Controller','controls'),refresh=button('Refresh','refresh-online');
 extra.append(art,pad,refresh);
 more.addEventListener('click',()=>{expanded=!expanded;extra.hidden=!expanded;more.setAttribute('aria-expanded',String(expanded))});
 tools.append(add,more,back);header.append(title,tools);
 const track=el('div','phone-cover-track');track.setAttribute('aria-label','Media covers');track.setAttribute('role','region');
 const status=el('p','phone-media-status');status.setAttribute('role','status');
 const game=el('canvas','phone-game-frame');game.setAttribute('aria-label','Game screen');
 const gameActions=el('div','phone-game-actions');
 const play=button('Resume','capture',undefined,'phone-accent'),save=button('Save state','save'),load=button('Load state','restore'),stop=button('Close game','stop'),cancel=button('Cancel','cancel-launch');
 const readyMore=el('button','','⋯');readyMore.type='button';readyMore.setAttribute('aria-label','Game options');
 let gameExpanded=false;const readyExtra=el('div','phone-media-extra');readyExtra.hidden=true;
 readyExtra.append(save,load,button('Controller','controls'),stop);
 readyMore.addEventListener('click',()=>{gameExpanded=!gameExpanded;readyExtra.hidden=!gameExpanded;readyMore.setAttribute('aria-expanded',String(gameExpanded))});
 gameActions.append(play,readyMore,cancel,readyExtra);
 root.append(header,track,game,status,gameActions,extra);
 let key='',filter='',cards=new Map(),lastFrame=null,visible=false;
 function hide(){if(!visible)return;visible=false;root.hidden=true;expanded=gameExpanded=false;extra.hidden=readyExtra.hidden=true;more.setAttribute('aria-expanded','false');readyMore.setAttribute('aria-expanded','false');root.classList.remove('phone-playing')}
 function updateCard(card,item,s){
  const cover=s.covers.get(item.id);
  if(cover!==card.cover){
   card.cover=cover;card.picture.hidden=!cover;card.fallback.hidden=!!cover;
   if(cover){card.picture.width=cover.width;card.picture.height=cover.height;card.picture.getContext('2d').drawImage(cover,0,0)}
  }
  card.button.classList.toggle('phone-selected',item.id===s.selectedId);
  const busy=s.fetchingId===item.id;
  card.progress.hidden=!busy;if(busy&&s.progress==null){card.progress.removeAttribute?.('value')}else card.progress.value=s.progress??0;
  // Ignore additional launches while fetching but retain scrolling and focus.
  card.button._busy=s.mode==='loading'||!!s.fetchingId;card.button.setAttribute('aria-disabled',String(card.button._busy));
 }
 function render(s){
  if(!s){hide();return false}
  if(!visible){visible=true;root.hidden=false}
  const loading=s.mode==='loading'||!!s.fetchingId,shelf=s.mode==='shelf'||s.mode==='loading',playing=s.mode==='playing',ready=s.mode==='ready';
  root.classList.toggle('phone-playing',playing);root.classList.toggle('phone-shelf',shelf);
  header.hidden=playing;track.hidden=!shelf;game.hidden=shelf||!s.frame;gameActions.hidden=playing||(!ready&&!loading);
  title.textContent=shelf?(s.filter==='video'?'Watch':s.filter==='game'?'Games':'Library'):s.name||'Game';
  add.hidden=!shelf||loading;more.hidden=!shelf||loading;art.hidden=!s.items.length;pad.hidden=s.filter==='video';back.hidden=playing;
  extra.hidden=!shelf||loading||!expanded;
  play.hidden=!ready;readyMore.hidden=!ready;readyExtra.hidden=!ready||!gameExpanded;cancel.hidden=!loading;
  status.hidden=playing;const message=s.message||'';if(status.textContent!==message)status.textContent=message;
  if(shelf){
   // Keep the exact scroll element and card DOM while artwork/progress arrives.
   // Rebuild only when catalog identity/order changes, never on every update.
   const next=JSON.stringify(s.items.map(i=>[i.id,i.title,i.system]));
   if(next!==key||filter!==s.filter){
    const oldScroll=filter===s.filter?track.scrollLeft:0;filter=s.filter;key=next;cards=new Map();track.replaceChildren();
    for(const item of s.items){
     const b=el('button','phone-cover');b.type='button';
     b.addEventListener('click',()=>{if(!b._busy)action('shelf-id',item.id)});
     b.setAttribute('aria-label','Play '+item.title);
     const picture=el('canvas','phone-cover-art'),fallback=el('div','phone-cover-fallback',item.system||'Video');
     const name=el('span','phone-cover-name',item.title),system=el('span','phone-cover-system',item.system||'Video');
     const progress=el('progress','phone-cover-progress');progress.max=1;progress.hidden=true;
     picture.hidden=true;b.append(picture,fallback,name,system,progress);track.append(b);
     cards.set(item.id,{button:b,picture,fallback,progress,cover:undefined});
    }
    track.scrollLeft=oldScroll;
   }
   for(const item of s.items)updateCard(cards.get(item.id),item,s);
  }else if(s.frame&&s.frame!==lastFrame){
   lastFrame=s.frame;game.width=s.frame.width;game.height=s.frame.height;
   const g=game.getContext('2d');g.imageSmoothingEnabled=false;g.drawImage(s.frame,0,0);
  }
  return true;
 }
 return {render,hide};
}
