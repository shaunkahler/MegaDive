// Use the official SoundCloud player, not a downloader or proxy.
export function soundcloudURL(raw){
 let u;try{u=new URL(String(raw||'').trim())}catch{throw Error('Paste a public SoundCloud track or playlist link.')}
 if(u.protocol!=='https:'||!['soundcloud.com','www.soundcloud.com','m.soundcloud.com'].includes(u.hostname)||u.username||u.password||u.port||u.pathname.split('/').filter(Boolean).length<2)throw Error('Paste a public SoundCloud track or playlist link.');
 u.hostname='soundcloud.com';u.search='';u.hash='';return u.href
}
export function createActivity(api){
 let frame=null,url='',title='',ready=false,playing=false,volume=70,status='Paste a SoundCloud track or playlist link.',visible=false,timer=null;
 function update(s){if(s)status=s;api.update()}
 function stop(){clearTimeout(timer);frame?.close();frame=null;ready=false;playing=false;visible=false;title='';update('Player closed.')}
 function send(type,data={}){if(!frame||!ready)throw Error('Load a SoundCloud link first');frame.send(type,data)}
 function load(){
  const link=soundcloudURL(url);stop();url=link;update('Loading SoundCloud player…');
  let local;local=api.soundcloud(link,volume,m=>{
   if(frame!==local)return;
   if(m.type==='ready'){clearTimeout(timer);ready=true;update('Ready. Choose Play.');return}
   if(m.type==='playing'){playing=m.playing===true;if(typeof m.title==='string')title=m.title.slice(0,120);update(playing?'Playing · continues when hidden':'Paused');return}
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
   if(cmd==='play'){send(playing?'pause':'play');update(playing?'Pausing…':'Starting…');return}
   if(cmd==='next'||cmd==='prev')return send(cmd);
   if(cmd==='volume-down'||cmd==='volume-up'){volume=Math.max(0,Math.min(100,volume+(cmd==='volume-up'?10:-10)));if(ready)send('volume',{volume});update();return}
   if(cmd==='show'){if(!frame)throw Error('Load a link first');if(api.immersive())throw Error('Exit VR to use the original SoundCloud player.');visible=!visible;frame.show(visible);update();return}
   if(cmd==='stop')return stop();
  },
  phase(){return playing?'background':undefined},
  park(){visible=false;frame?.show(false)},close(){stop()},
  draw({txt,btn,sub,footer,roundRect,croppedText}){
   sub('Public tracks or playlists · official SoundCloud player',28,110,25);
   btn('module:url',url?url.slice(0,57):'Enter SoundCloud URL',28,146,792,68);btn('module:load','Load',838,146,214,68,true);
   roundRect(28,236,1024,103,12,'#0b2532','#36525b');
   croppedText(title||'SoundCloud',49,268,982,32,'#e7f8f6',700);
   croppedText(playing?'Playing in the background':ready?'Player ready':'Choose a link to begin',49,309,982,22,'#b6d2d0',500);
   btn('module:prev','Previous',28,360,265,68);btn('module:play',playing?'Pause':'Play',307,360,466,68,true);btn('module:next','Next',787,360,265,68);
   btn('module:volume-down','–',28,453,100,58);txt('Volume '+volume+'%',257,483,24,'#e7f8f6',650,'center');btn('module:volume-up','+',390,453,100,58);
   btn('module:show',visible?'Hide player':'Original player',514,453,318,58);btn('module:stop','Stop',846,453,206,58);
   footer(status);
  }
 }
}
