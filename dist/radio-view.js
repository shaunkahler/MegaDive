import {ALL_STATIONS,youtubeURL} from './radio-catalog.js';
import {createOfficialRadioPlayer} from './radio-player.js';
// A centered browsing shelf and one persistent corner player. Selecting a card
// closes the shelf; browsing again never resizes or recreates the player.
export function createRadioView(root,action,{playerFactory=createOfficialRadioPlayer,doc=document,watch=false}={}){
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
 const button=(label,cmd,value,cls='')=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',()=>action(cmd,value));return b};
 const shelf=el('div','radio-shelf'),head=el('header','radio-head'),title=el('h2','',watch?'Watch':'Radio'),tools=el('div','radio-tools');
 const more=el('button','radio-more','⋯');more.type='button';more.setAttribute('aria-label','More media options');more.setAttribute('aria-expanded','false');
 const back=button('×','back');back.setAttribute('aria-label','Return to world');
 const options=el('div','radio-options');options.hidden=true;let expanded=false;
 more.addEventListener('click',()=>{expanded=!expanded;options.hidden=!expanded;more.setAttribute('aria-expanded',String(expanded))});
 tools.append(more,back);head.append(title,tools);
 const track=el('div','radio-covers');track.setAttribute('aria-label',watch?'Video channels':'Radio stations');
 const desc=el('p','radio-desc'),original=button('Original order','original'),shuffle=button('Shuffle','shuffle');
 options.append(desc,original,shuffle,watch?button('Local videos','local-videos'):button('SoundCloud','soundcloud'),button('Refresh','reload'));
 const status=el('p','radio-status');status.setAttribute('role','status');shelf.append(head,track,status,options);
 const corner=el('div','radio-corner'),playerHost=el('div','radio-player');playerHost.hidden=true;
 const dock=el('div','radio-dock-tools'),dockPrev=button('⏮︎','previous'),dockNext=button('⏭︎','next'),dockToggle=el('button','radio-dock-toggle','▶︎'),dockStatus=el('small','radio-dock-status');
 const dockOpen=el('a','radio-official','YouTube');dockOpen.target='_blank';dockOpen.rel='noopener noreferrer';dockOpen.hidden=true;
 dockPrev.setAttribute('aria-label','Previous item');dockNext.setAttribute('aria-label','Next item');
 dockToggle.type='button';let dockPlaying=false;
 dockToggle.addEventListener('click',()=>action(dockPlaying?'pause':'play'));
 dockToggle.setAttribute('aria-label','Play');
 dock.append(dockPrev,dockToggle,dockNext);corner.append(playerHost,dock,dockStatus,dockOpen);if(watch){const close=button('×','stop',undefined,'watch-stop');close.setAttribute('aria-label','Stop video');dock.append(close)}root.append(shelf,corner);
 const player=playerFactory(playerHost,e=>action('player-event',e));
 let visible=false,key='',cards=new Map(),lastEpoch=-1,lastSeq=-1,wasPlayer=false;
 function closeOptions(){expanded=false;options.hidden=true;more.setAttribute('aria-expanded','false')}
 function hide(){
  if(!visible)return;closeOptions();player.stop();root.hidden=true;root.classList.remove('radio-docked');visible=false;lastEpoch=-1;lastSeq=-1;wasPlayer=false
 }
 function render(s,{docked=false}={}){
  if(!s||(docked&&!s.current?.video_id&&!s.transportActive)){hide();return false}
  root.classList.toggle('radio-docked',docked);root.classList.toggle('radio-browsing',!docked);
  if(!visible){visible=true;root.hidden=false}
  const nowPlayer=!!(s.showPlayer&&s.current?.video_id),hasTransport=!!(s.transportActive||nowPlayer);
  shelf.hidden=docked;corner.hidden=!hasTransport;dock.hidden=!hasTransport;
  if(docked)closeOptions();
  dockPlaying=!!(s.playing||(nowPlayer&&s.command==='play'&&/^Opening/.test(s.message||'')));dockToggle.textContent=dockPlaying?'Ⅱ':'▶︎';dockToggle.setAttribute('aria-label',dockPlaying?'Pause':'Play');
  // Only exceptional states need text; do not duplicate the video title or
  // show another large player, heading, or Play screen.
  const notice=!nowPlayer?s.message||'Select Play to continue':s.message||'';
  dockStatus.textContent=notice;dockStatus.hidden=!notice;
  dockPrev.disabled=dockNext.disabled=!s.current;
  dockOpen.hidden=!(hasTransport&&s.current?.video_id&&(!nowPlayer||(!s.playing&&s.message&&!/^Opening/.test(s.message))));
  if(s.current?.video_id)dockOpen.href=youtubeURL(s.current.video_id);else dockOpen.removeAttribute('href');
  if(!docked){
   const nextKey=JSON.stringify(s.stations.map(i=>[i.id,i.name,i.available,i.count,i.artId]));
   if(nextKey!==key){
    const position=track.scrollLeft;key=nextKey;cards=new Map();track.replaceChildren();
    for(const st of s.stations){
     const b=button('', 'station',st.id,'radio-cover');
     b.setAttribute('aria-label','Play '+st.name+', '+st.available+' linked items');b.disabled=!st.available;
     const art=el('span','radio-cover-art',watch?({'skateboarding':'🛹','gaming':'🎮','live_music':'♫','chess':'♞','tech_builders':'⚙','@all':'⤨'}[st.id]||'▶'):'♫');art.style.backgroundColor=st.color+'aa';
     if(watch&&st.artId){const image=el('img');image.alt='';image.loading='lazy';image.addEventListener('error',()=>image.remove());image.src='https://i.ytimg.com/vi/'+st.artId+'/hqdefault.jpg';art.append(image)}
     b.append(art,el('strong','radio-cover-name',st.name));track.append(b);cards.set(st.id,b);
    }
    track.scrollLeft=position;
   }
   for(const [id,b] of cards){b.classList.toggle('radio-selected',id===s.selectedId);b.setAttribute('aria-pressed',String(id===s.selectedId))}
   track.hidden=!s.stations.length;
   desc.textContent=s.station?.description||'';desc.hidden=!desc.textContent;
   original.hidden=s.selectedId===ALL_STATIONS||s.mode==='original';shuffle.hidden=s.selectedId===ALL_STATIONS||s.mode!=='original';
   options.hidden=!expanded;
   status.textContent=s.loading?'Loading channels…':s.stations.length?(s.message&&!hasTransport?s.message:''):s.message||'No channels yet';
  }
  playerHost.hidden=!nowPlayer;
  if(nowPlayer){
   if(lastEpoch!==s.trackEpoch||!wasPlayer){
    lastEpoch=s.trackEpoch;lastSeq=s.sequence;player.load(s.current.video_id,s.trackEpoch);
    if(s.command==='pause')player.pause()
   }else if(lastSeq!==s.sequence){
    lastSeq=s.sequence;if(s.command==='play')player.play();else if(s.command==='pause')player.pause()
   }
  }else if(wasPlayer){player.stop();lastEpoch=-1;lastSeq=-1}
  wasPlayer=nowPlayer;return !docked
 }
 return {render,hide,destroy(){player.destroy();root.hidden=true}}
}
