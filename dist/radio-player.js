// Official YouTube IFrame Player API, loaded only after an intentional play.
// The player stays at least 200x200 and is destroyed whenever its surface hides.
import {VIDEO_ID} from './radio-catalog.js';
let apiPromise;
function loadAPI(win=window,doc=document){
 if(win.YT?.Player)return Promise.resolve(win.YT);
 if(apiPromise)return apiPromise;
 apiPromise=new Promise((resolve,reject)=>{
  const before=win.onYouTubeIframeAPIReady;
  let settled=false;
  const finish=(err)=>{if(settled)return;settled=true;clearTimeout(timer);err?reject(err):resolve(win.YT)};
  win.onYouTubeIframeAPIReady=()=>{try{before?.()}finally{win.YT?.Player?finish():finish(Error('Player API unavailable'))}};
  const script=doc.createElement('script');script.src='https://www.youtube.com/iframe_api';script.async=true;
  script.onerror=()=>finish(Error('Player API unavailable'));doc.head.append(script);
  const timer=setTimeout(()=>finish(Error('Player API timed out')),12000);
 }).catch(e=>{apiPromise=undefined;throw e});
 return apiPromise
}
export function youtubeEmbedURL(id,origin){
 if(!VIDEO_ID.test(id||''))throw Error('Invalid YouTube candidate');
 const url=new URL('https://www.youtube.com/embed/'+id);
 url.searchParams.set('enablejsapi','1');url.searchParams.set('controls','1');url.searchParams.set('playsinline','1');
 if(/^https?:\/\//.test(origin||''))url.searchParams.set('origin',origin);
 // The activity requests play only in the visible official iframe after a
 // station selection or while advancing that user's already-started station.
 return url.href
}
export function createOfficialRadioPlayer(host,emit,{win=window,doc=document,apiLoader=loadAPI,startupTimeoutMs=20000}={}){
 let token=0,player=null,frame=null,epoch=0,ready=false,desired='pause',observer=null,startupTimer=null;
 const clearStartup=()=>{clearTimeout(startupTimer);startupTimer=null};
 const visible=()=>{
  if(!frame||doc.hidden||host.hidden)return false;
  const r=frame.getBoundingClientRect();
  const w=Math.max(0,Math.min(r.right,win.innerWidth||doc.documentElement.clientWidth)-Math.max(0,r.left)),h=Math.max(0,Math.min(r.bottom,win.innerHeight||doc.documentElement.clientHeight)-Math.max(0,r.top));
  return r.width>=200&&r.height>=200&&w*h>r.width*r.height*.5
 };
 const event=type=>emit({type,epoch});
 function stop(){
  token++;clearStartup();desired='pause';ready=false;observer?.disconnect();observer=null;
  try{player?.destroy()}catch{}player=null;frame=null;host.replaceChildren()
 }
 function pause(){clearStartup();desired='pause';try{if(ready)player?.pauseVideo()}catch{}}
 function play(){
  desired='play';
  if(!visible())return;
  try{if(ready){
   clearStartup();const mine=token;
   startupTimer=setTimeout(()=>{if(mine!==token||desired!=='play')return;startupTimer=null;desired='pause';event('error')},startupTimeoutMs);
   player?.playVideo()
  }}catch{clearStartup();event('error')}
 }
 function interrupt(){if(!frame)return;stop();event('interrupted')}
 function load(id,newEpoch){
  if(!VIDEO_ID.test(id||''))return false;
  stop();epoch=newEpoch;desired='play';const mine=token;
  frame=doc.createElement('iframe');frame.title='Official YouTube player';frame.src=youtubeEmbedURL(id,win.location.origin);frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';host.append(frame);
  if(win.IntersectionObserver){observer=new win.IntersectionObserver(entries=>{
   // Never leave a playing official video out of the viewport. The player
   // cannot be disguised as a texture, audio-only stream, or hidden widget.
   if(mine===token&&entries.some(e=>!e.isIntersecting||e.intersectionRatio<=0.5))interrupt()
  },{threshold:[0,0.5]});observer.observe(frame)}
  void apiLoader(win,doc).then(YT=>{
   if(mine!==token||!frame)return;
   player=new YT.Player(frame,{events:{
    onReady:()=>{if(mine!==token)return;ready=true;if(desired==='play'&&visible())play();else pause()},
    onStateChange:e=>{if(mine!==token)return;if(e.data===1){clearStartup();if(!visible()){interrupt();return}desired='play';event('playing')}else if(e.data===2){clearStartup();event('paused')}else if(e.data===0&&visible()&&desired!=='pause'){clearStartup();event('ended')}},
    onError:()=>{if(mine===token){clearStartup();desired='pause';event('error')}},
    onAutoplayBlocked:()=>{if(mine===token){clearStartup();event('blocked')}}
   }})
  }).catch(()=>{if(mine===token)event('api-unavailable')});
  return true
 }
 const onVisibility=()=>{if(doc.hidden)interrupt()};doc.addEventListener('visibilitychange',onVisibility);
 const onPageHide=()=>interrupt();win.addEventListener('pagehide',onPageHide);
 return {load,play,pause,stop,destroy(){stop();doc.removeEventListener('visibilitychange',onVisibility);win.removeEventListener('pagehide',onPageHide)}}
}
