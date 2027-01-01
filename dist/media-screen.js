import {fitMediaPose} from './lounge.js';
// The TV owns exactly one decoder/surface. It does not take spatial input focus.
// No embedded iframes are copied into WebGL; browser pin uses the native compositor.
export function mediaURL(raw){
 const u=new URL(String(raw).trim());
 if(u.protocol!=='https:'||u.username||u.password)throw Error('Enter a direct HTTPS video URL');
 return u.href
}
export function createMediaScreen(host){
 let kind='',video=null,objectURL='',browserCanvas=null,pose=null,message='',generation=0;
 function status(){return {kind,paused:kind==='video'?!!video?.paused:false,message}}
 const update=()=>host.update?.();
 const notify=s=>{message=s;host.notify?.(s);update()};
 function stop({clearBrowser=true}={}){
  generation++;
  if(video){video.pause();video.removeAttribute('src');video.load();video=null}
  if(objectURL){URL.revokeObjectURL(objectURL);objectURL=''}
  if(kind==='browser'&&clearBrowser)host.stopBrowser();
  kind='';browserCanvas=null;pose=null;message='';host.clear();update();
 }
 function place(){
  if(!kind){notify('Start something on this screen first.');return}
  pose=fitMediaPose(host.pose(),video?.videoWidth??browserCanvas?.width,video?.videoHeight??browserCanvas?.height);placeVisible();update()
 }
 function showCanvas(source,type){
  if(!source||(type!=='game'&&type!=='music'))throw Error('Screen unavailable');
  stop();browserCanvas=source;attach(source,type);
 }
 function placeVisible(){if(pose)host.place({...pose,visible:kind!=='browser'||!host.browserFocused()})}
 function attach(source,type){
  kind=type;pose=type==='video'?host.pose():fitMediaPose(host.pose(),source.width,source.height);host.set(source,{...pose,visible:type!=='browser'||!host.browserFocused()},type);update()
 }
 function play(src,isFile=false){
  stop();
  const v=host.createVideo(),token=generation;video=v;v.playsInline=true;v.preload='metadata';
  if(!isFile)v.crossOrigin='anonymous';
  else objectURL=src;
  v.addEventListener('error',()=>{if(generation===token&&video===v)notify('Video unavailable. Use a supported file or a CORS-enabled direct video URL.')});
  v.addEventListener('loadedmetadata',()=>{if(generation!==token||video!==v)return;if(v.videoWidth&&v.videoHeight&&pose){pose=fitMediaPose(pose,v.videoWidth,v.videoHeight);placeVisible()}update()});
  v.addEventListener('ended',()=>{if(generation===token&&video===v){message='Video ended';update()}});
  attach(v,'video');v.src=src;
  const playResult=v.play();Promise.resolve(playResult).catch(()=>{if(generation===token&&video===v)notify('Press Resume to start playback.')});
 }
 function playURL(raw){let u;try{u=mediaURL(raw)}catch{throw Error('Enter a direct HTTPS video URL (not a YouTube page).')}if(/(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(u).hostname))throw Error('Use Open YouTube with the Android companion.');play(u)}
 function playFile(file){if(!file)throw Error('Select a video file');const type=file.type||'';if(type&&!type.startsWith('video/')&&!/\.(mp4|webm|mkv|mov|m4v|ogv)$/i.test(file.name||''))throw Error('Select a video file');play(URL.createObjectURL(file),true)}
 function playStream(src){if(!src||!(src.startsWith('/')||src.startsWith('blob:')||src.startsWith('https:')))throw Error('Video unavailable.');play(src,src.startsWith('blob:'))}
 function pinBrowser(){
  if(!host.native)throw Error('Browser pin needs the Android companion.');
  if(kind==='browser'){place();return}
  stop();browserCanvas=host.createCanvas();browserCanvas.width=960;browserCanvas.height=480;
  attach(browserCanvas,'browser');drawBrowser(null);message='Pinned browser · select the screen for controls';update()
 }
 function drawBrowser(frame){
  if(kind!=='browser'||!browserCanvas)return;
  const ctx=browserCanvas.getContext('2d');
  ctx.fillStyle='#071923';ctx.fillRect(0,0,960,480);
  if(frame)ctx.drawImage(frame,0,0,960,480);
  else{ctx.fillStyle='#a9efe0';ctx.font='28px system-ui';ctx.textAlign='center';ctx.fillText('Waiting for browser…',480,240)}
  host.dirty()
 }
 function toggle(){
  if(kind==='browser'){host.openBrowser();return}
  if(!video){notify('Start a video first.');return}
  if(video.paused)Promise.resolve(video.play()).then(update).catch(()=>notify('Cannot start playback.'));
  else{video.pause();update()}
 }
 return {status,playURL,playFile,playStream,pinBrowser,drawBrowser,showCanvas,toggle,stop,recenter:place,placeVisible,
  hit(ray,hitTest){return pose&&(kind!=='browser'||!host.browserFocused())?hitTest(pose,ray):null},
  select(){if(kind==='browser')host.openBrowser();else host.openTV()},
  kind:()=>kind,worldChanged(){if(kind)place()}
 }
}
