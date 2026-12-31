// The official cross-origin embed is controlled via its widget message wire
// format, without loading remote scripts in the MegaDive shell. The wire format
// is not a separately versioned API; source/origin checks are mandatory.
export const WIDGET_ORIGIN='https://w.soundcloud.com';
export function createSoundCloudWidget(link,volume,onMessage,doc=document,win=window){
 const url=new URL(WIDGET_ORIGIN+'/player/');
 for(const [key,value] of Object.entries({url:link,auto_play:'false',visual:'false',hide_related:'true',show_comments:'false',show_reposts:'false',show_teaser:'false'}))url.searchParams.set(key,value);
 const frame=doc.createElement('iframe');frame.title='SoundCloud player';frame.className='module-frame';
 // Unlike the same-origin emulator helper, this frame has a distinct HTTPS origin.
 frame.setAttribute('sandbox','allow-scripts allow-same-origin');
 frame.setAttribute('allow',"autoplay; encrypted-media; camera 'none'; microphone 'none'; geolocation 'none'; xr-spatial-tracking 'none'; payment 'none'");
 frame.referrerPolicy='no-referrer';let ready=false,closed=false;
 function post(method,value){if(!closed)frame.contentWindow?.postMessage(JSON.stringify(value===undefined?{method}:{method,value}),WIDGET_ORIGIN)}
 function receive(e){
  if(closed||e.origin!==WIDGET_ORIGIN||e.source!==frame.contentWindow)return;
  let m;try{m=typeof e.data==='string'?JSON.parse(e.data):e.data}catch{return}
  if(m?.method==='ready'&&!ready){ready=true;for(const name of ['play','pause','finish','error','playProgress'])post('addEventListener',name);post('setVolume',volume);post('getCurrentSound');onMessage({type:'ready'});return}
  if(!ready)return;
  if(m.method==='play'||m.method==='pause'||m.method==='finish'){onMessage({type:'playing',playing:m.method==='play'});if(m.method==='play')post('getCurrentSound')}
  if(m.method==='getCurrentSound'&&typeof m.value?.title==='string')onMessage({type:'title',title:m.value.title});
  if(m.method==='error')onMessage({type:'error',message:'SoundCloud reports this content unavailable.'});
 }
 win.addEventListener('message',receive);frame.src=url.href;doc.body.appendChild(frame);
 return {send(type,data={}){if(!ready||closed)return;if(['play','pause','next','prev'].includes(type))post(type);else if(type==='volume'&&Number.isFinite(data.volume))post('setVolume',Math.max(0,Math.min(100,data.volume)))},show(v){frame.classList.toggle('module-frame-visible',!!v)},close(){if(closed)return;closed=true;win.removeEventListener('message',receive);frame.remove()}}
}
