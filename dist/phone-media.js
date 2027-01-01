// Phone-only media surface. Native scrolling and real buttons work with touch,
// keyboard and accessibility services; XR still uses the original spatial shelf.
export function createPhoneMedia(root,action){
 const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node};
 const button=(label,cmd,value,cls='')=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',()=>action(cmd,value));return b};
 const header=el('div','phone-media-head'),title=el('h2'),tools=el('div','phone-media-tools');
 const back=button('Back','back'),add=button('Add','shelf-add',undefined,'phone-accent'),art=button('Art','shelf-cover');
 tools.append(add,art,back);header.append(title,tools);
 const track=el('div','phone-cover-track');track.setAttribute('aria-label','Media covers');track.setAttribute('role','region');
 const status=el('p','phone-media-status');status.setAttribute('role','status');
 const game=el('canvas','phone-game-frame');game.setAttribute('aria-label','Game screen');
 const gameActions=el('div','phone-game-actions');
 const play=button('Play game','capture',undefined,'phone-accent'),save=button('Save state','save'),load=button('Load state','restore'),stop=button('Close game','stop');
 gameActions.append(play,save,load,stop);
 root.append(header,track,game,status,gameActions);
 let key='',filter='',cards=new Map(),lastFrame=null,visible=false;
 function hide(){if(!visible)return;visible=false;root.hidden=true;root.classList.remove('phone-playing')}
 function updateCard(card,item,s){
  const cover=s.covers.get(item.id);
  if(cover!==card.cover){
   card.cover=cover;card.picture.hidden=!cover;card.fallback.hidden=!!cover;
   if(cover){card.picture.width=cover.width;card.picture.height=cover.height;card.picture.getContext('2d').drawImage(cover,0,0)}
  }
  card.button.classList.toggle('phone-selected',item.id===s.selectedId);
  const busy=s.fetchingId===item.id;
  card.progress.hidden=!busy;card.progress.value=s.progress??.08;
  // Ignore additional launches while fetching but retain scrolling and focus.
  card.button.setAttribute('aria-disabled',s.fetchingId?'true':'false');
 }
 function render(s){
  if(!s){hide();return false}
  if(!visible){visible=true;root.hidden=false}
  const shelf=s.mode==='shelf',playing=s.mode==='playing',ready=s.mode==='ready';
  root.classList.toggle('phone-playing',playing);
  header.hidden=playing;track.hidden=!shelf;game.hidden=shelf||!s.frame;gameActions.hidden=shelf||playing;
  title.textContent=shelf?(s.filter==='video'?'Watch':s.filter==='game'?'Games':'Library'):s.name||'Game';
  add.hidden=!shelf;art.hidden=!shelf||!s.items.length;back.hidden=playing;
  play.hidden=!ready;save.hidden=!ready;load.hidden=!ready;stop.hidden=shelf;
  status.hidden=playing;const message=s.message||'';if(status.textContent!==message)status.textContent=message;
  if(shelf){
   // Keep the exact scroll element and card DOM while artwork/progress arrives.
   // Rebuild only when catalog identity/order changes, never on every update.
   const next=JSON.stringify(s.items.map(i=>[i.id,i.title,i.system]));
   if(next!==key||filter!==s.filter){
    const oldScroll=filter===s.filter?track.scrollLeft:0;filter=s.filter;key=next;cards=new Map();track.replaceChildren();
    for(const item of s.items){
     const b=button('', 'shelf-id',item.id,'phone-cover');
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
