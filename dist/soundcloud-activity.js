// Use the official SoundCloud player, not a downloader or proxy.
export function soundcloudURL(raw){
 let u;try{u=new URL(String(raw||'').trim())}catch{throw Error('Paste a public SoundCloud track or playlist link.')}
 if(u.protocol!=='https:'||!['soundcloud.com','www.soundcloud.com','m.soundcloud.com'].includes(u.hostname)||u.username||u.password||u.port||u.pathname.split('/').filter(Boolean).length<2)throw Error('Paste a public SoundCloud track or playlist link.');
 u.hostname='soundcloud.com';u.search='';u.hash='';return u.href
}
export function createActivity(api){
 let frame=null,url='',title='',ready=false,playing=false,volume=70,status='Paste a SoundCloud track or playlist link.',visible=false,timer=null,tuck=false,extras=false;
 function update(s){if(s)status=s;api.update()}
 function stop(){tuck=false;extras=false;clearTimeout(timer);frame?.close();frame=null;ready=false;playing=false;visible=false;title='';update('Player closed.')}
 function send(type,data={}){if(!frame||!ready)throw Error('Load a SoundCloud link first');frame.send(type,data)}
 function load(){
  const link=soundcloudURL(url);stop();url=link;update('Loading SoundCloud player…');
  let local;local=api.soundcloud(link,volume,m=>{
   if(frame!==local)return;
   if(m.type==='ready'){clearTimeout(timer);ready=true;update('Ready. Choose Play.');return}
   if(m.type==='playing'){playing=m.playing===true;if(typeof m.title==='string')title=m.title.slice(0,120);update(playing?'Playing':'Paused');if(playing&&tuck&&!visible)api.parkAudio?.();tuck=false;return}
   if(m.type==='title'){title=String(m.title||'').slice(0,120);update();return}
   if(m.type==='error'){clearTimeout(timer);playing=false;update(String(m.message||'SoundCloud could not play this link').slice(0,180))}
  });frame=local;
  timer=setTimeout(()=>{if(frame===local&&!ready)update('Player did not become ready. Check the link, connection or player restrictions.')},25000)
 }
 return {
  action(cmd,value){
   if(cmd==='url'){api.edit('url','SoundCloud track / playlist URL',url);return}
   if(cmd==='edit:url'){url=String(value).slice(0,2000);update();return}
   if(cmd==='load')return load();
   if(cmd==='extras'){extras=!extras;update();return}
   if(cmd==='play'){tuck=!playing;send(playing?'pause':'play');update(playing?'Pausing…':'Starting…');return}
   if(cmd==='next'||cmd==='prev')return send(cmd);
   if(cmd==='volume-down'||cmd==='volume-up'){volume=Math.max(0,Math.min(100,volume+(cmd==='volume-up'?10:-10)));if(ready)send('volume',{volume});update();return}
   if(cmd==='show'){if(!frame)throw Error('Load a link first');if(api.immersive())throw Error('Exit VR to use the original SoundCloud player.');visible=!visible;frame.show(visible);update();return}
   if(cmd==='stop')return stop();
  },
  phase(){return playing?'background':undefined},
  nowPlaying(){return {title:title||'SoundCloud',playing,ready}},
  park(){tuck=false;extras=false;visible=false;frame?.show(false)},close(){stop()},
  draw({txt,btn,sub,footer,roundRect,croppedText}){
   if(ready){
    txt((title||'SoundCloud').slice(0,44),540,181,32,'#fff',700,'center');
    btn('module:prev','Previous',183,230,202,72);btn('module:play',playing?'Pause':'Play',398,230,284,72,true);btn('module:next','Next',695,230,202,72);
    btn('module:volume-down','−',187,323,80,60);txt(volume+'%',344,353,25,'#fff',650,'center');btn('module:volume-up','+',423,323,80,60);
    btn('module:extras',extras?'Less':'More',516,323,185,60);btn('module:stop','Stop',714,323,183,60)
   }
   if(!ready||extras){
    const y=ready?422:244;
    btn('module:url',url?url.slice(0,49):'Enter track or playlist URL',97,y,705,70);btn('module:load','Load',815,y,168,70,true);
    if(frame&&!api.immersive())btn('module:show',visible?'Hide player':'Original player',390,y+84,300,56)
   }
   if(!ready&&frame||status==='Starting…'||status==='Pausing…'||status.includes('unavailable'))footer(status);else footer('')
  }
 }
}
