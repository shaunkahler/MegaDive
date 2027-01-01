import {ALL_STATIONS,youtubeURL,isAutoPlayVerified} from './radio-catalog.js';
import {createOfficialRadioPlayer} from './radio-player.js';
// One responsive DOM surface outside immersive mode. The official player sits
// visibly inside the activity; the 3D renderer never reads/copies its pixels.
export function createRadioView(root,action,{playerFactory=createOfficialRadioPlayer,doc=document}={}){
 const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
 const button=(label,cmd,value,cls='')=>{const b=el('button',cls,label);b.type='button';b.addEventListener('click',()=>action(cmd,value));return b};
 const head=el('header','radio-head'),title=el('h2','','Radio'),tools=el('div','radio-tools');
 const stations=button('Stations','stations'),sound=button('SoundCloud','soundcloud'),refresh=button('Refresh','reload'),back=button('×','back');
 const more=el('button','radio-more','⋯');more.type='button';more.setAttribute('aria-label','More radio options');more.setAttribute('aria-expanded','false');
 back.setAttribute('aria-label','Return to world');
 let expanded=false;const options=el('div','radio-options');options.hidden=true;
 more.addEventListener('click',()=>{expanded=!expanded;options.hidden=!expanded;more.setAttribute('aria-expanded',String(expanded))});
 tools.append(stations,more,back);head.append(title,tools);
 const track=el('div','radio-covers'),details=el('div','radio-details'),stationName=el('h3'),desc=el('p','radio-desc'),currentTitle=el('strong','radio-current'),candidate=el('small','radio-candidate');
 details.append(stationName,currentTitle,candidate);
 const playerHost=el('div','radio-player');playerHost.hidden=true;
 const controls=el('div','radio-controls'),prev=button('⏮','previous'),play=button('Play','play',undefined,'radio-accent'),pause=button('Pause','pause',undefined,'radio-accent'),next=button('⏭','next'),
 original=button('Original order','original'),shuffle=button('Shuffle','shuffle'),open=el('a','radio-official','Open on YouTube');
 open.target='_blank';open.rel='noopener noreferrer';open.hidden=true;
 prev.setAttribute('aria-label','Previous track');next.setAttribute('aria-label','Next track');
 controls.append(prev,play,pause,next);options.append(desc,original,shuffle,open,sound,refresh);
 const status=el('p','radio-status');status.setAttribute('role','status');
 const dock=el('div','radio-dock-tools'),dockPrev=button('⏮︎','previous'),dockNext=button('⏭︎','next'),dockToggle=el('button','radio-dock-toggle','▶︎'),dockStatus=el('small','radio-dock-status');
 dockPrev.setAttribute('aria-label','Previous track');dockNext.setAttribute('aria-label','Next track');
 dockToggle.type='button';let dockPlaying=false;
 dockToggle.addEventListener('click',()=>action(dockPlaying?'pause':'play'));
 dockToggle.setAttribute('aria-label','Play');
 dock.append(dockPrev,dockToggle,dockNext);dock.hidden=true;dockStatus.hidden=true;
 root.append(head,track,details,playerHost,controls,status,options,dock,dockStatus);
 const player=playerFactory(playerHost,e=>action('player-event',e));
 let visible=false,key='',cards=new Map(),lastEpoch=-1,lastSeq=-1,wasPlayer=false;
 function hide(){
  if(!visible)return;expanded=false;options.hidden=true;more.setAttribute('aria-expanded','false');player.stop();root.hidden=true;root.classList.remove('radio-docked');visible=false;lastEpoch=-1;lastSeq=-1;wasPlayer=false
 }
 function render(s,{docked=false}={}){
  if(!s||(docked&&!s.current?.video_id)){hide();return false}
  root.classList.toggle('radio-docked',docked);
  if(!visible){visible=true;root.hidden=false}
  const nowPlayer=!!(s.showPlayer&&s.current?.video_id);
  root.classList.toggle('radio-browsing',!docked&&!nowPlayer);
  dock.hidden=!docked;dockPlaying=!!s.playing;
  dockToggle.textContent=dockPlaying?'Ⅱ':'▶︎';dockToggle.setAttribute('aria-label',dockPlaying?'Pause':'Play');
  dockStatus.hidden=!docked||nowPlayer;
  if(docked&&!nowPlayer)dockStatus.textContent=s.message||'Choose Play';
  title.textContent=nowPlayer?'Now playing':'Radio';
  stations.hidden=!nowPlayer;sound.hidden=nowPlayer;refresh.hidden=nowPlayer;track.hidden=nowPlayer||!s.stations.length;desc.hidden=nowPlayer;options.hidden=docked||!expanded;more.hidden=docked;
  details.hidden=!s.current&&!s.stations.length;controls.hidden=!s.current;
  if(!docked){
  const nextKey=JSON.stringify(s.stations.map(i=>[i.id,i.name,i.available,i.count]));
  if(nextKey!==key){
   const position=track.scrollLeft;key=nextKey;cards=new Map();track.replaceChildren();
   for(const st of s.stations){
    const b=button('', 'station',st.id,'radio-cover');
    b.setAttribute('aria-label','Select '+st.name+', '+st.available+' candidate tracks');
    const art=el('span','radio-cover-art','♫');art.style.backgroundColor=st.color;
    b.append(art,el('strong','radio-cover-name',st.name),el('span','radio-cover-count',st.available+' / '+st.count+' linked'));
    track.append(b);cards.set(st.id,b);
   }
   track.scrollLeft=position;
  }
  for(const [id,b] of cards){b.classList.toggle('radio-selected',id===s.selectedId);b.setAttribute('aria-pressed',String(id===s.selectedId))}
  stationName.textContent=s.station?.name||'Your stations';
  desc.textContent=s.station?.description||(s.loading?'Loading your private catalog…':'');
  currentTitle.textContent=s.current?s.current.artist+' · '+s.current.title:'No linked tracks';
  candidate.textContent=s.current&&!isAutoPlayVerified(s.current)?'Unverified source · manual play only':'';candidate.hidden=!candidate.textContent;
  play.hidden=!s.current||s.playing;pause.hidden=!s.current||!s.playing;prev.disabled=next.disabled=!s.current;
  original.hidden=shuffle.hidden=nowPlayer||s.selectedId===ALL_STATIONS;
  if(!original.hidden){original.hidden=s.mode==='original';shuffle.hidden=s.mode!=='original'}
  open.hidden=!s.current;if(s.current)open.href=youtubeURL(s.current.video_id);else open.removeAttribute('href');
  status.textContent=s.message||'';
  }
  playerHost.hidden=!nowPlayer;
  if(nowPlayer){
   if(lastEpoch!==s.trackEpoch||!wasPlayer){
    lastEpoch=s.trackEpoch;lastSeq=s.sequence;player.load(s.current.video_id,s.trackEpoch);
    // New player is initially visible and uses its own official controls if
    // autoplay is blocked. Nothing plays before the explicit activity Play.
    if(s.command==='pause')player.pause()
   }else if(lastSeq!==s.sequence){
    lastSeq=s.sequence;if(s.command==='play')player.play();else if(s.command==='pause')player.pause()
   }
  }else if(wasPlayer){player.stop();lastEpoch=-1;lastSeq=-1}
  wasPlayer=nowPlayer;return !docked
 }
 return {render,hide,destroy(){player.destroy();root.hidden=true}}
}
