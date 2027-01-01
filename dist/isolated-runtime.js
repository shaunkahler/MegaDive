// Remote vendor scripts never execute in the privileged MegaDive shell.
// The opaque sandbox cannot access parent DOM, cookies, storage or native bridge.
import {loadEmulatorAsset} from './emulator-cache.js';
export function createIsolatedRuntime(path,onMessage,doc=document,win=window){
 const frame=doc.createElement('iframe');frame.className='module-frame';frame.title='Isolated activity runtime';
 frame.setAttribute('sandbox','allow-scripts');frame.setAttribute('allow',"autoplay; camera 'none'; microphone 'none'; geolocation 'none'; xr-spatial-tracking 'none'; clipboard-read 'none'; clipboard-write 'none'; payment 'none'");
 frame.referrerPolicy='no-referrer';let closed=false;
 function receive(e){
  if(closed||e.source!==frame.contentWindow||e.origin!=='null'||e.data?.protocol!=='md-module-v1')return;
  if(e.data.type==='asset'){void replyAsset(e.data);return}
  onMessage(e.data)
 }
 async function replyAsset(message){
  const id=message.id,url=String(message.url||'');
  try{
   const bytes=await loadEmulatorAsset(url);
   if(!closed)frame.contentWindow?.postMessage({protocol:'md-module-v1',type:'asset',id,ok:true,bytes},'*',[bytes]);
  }catch{
   if(!closed)frame.contentWindow?.postMessage({protocol:'md-module-v1',type:'asset',id,ok:false},'*');
  }
 }
 win.addEventListener('message',receive);frame.src=path;doc.body.appendChild(frame);
 return {send(type,data={},transfer=[]){if(!closed)frame.contentWindow?.postMessage({protocol:'md-module-v1',type,...data},'*',transfer)},
 close(){if(closed)return;closed=true;win.removeEventListener('message',receive);frame.remove()},
 show(visible){frame.classList.toggle('module-frame-visible',!!visible)},
 presentGame(visible,rect){
  if(closed)return false;
  frame.classList.toggle('module-frame-phone-game',!!visible);
  frame.classList.toggle('module-frame-tv-game',!!(visible&&rect));
  if(visible&&rect){
   frame.style.left=rect.left+'px';frame.style.top=rect.top+'px';frame.style.width=rect.width+'px';frame.style.height=rect.height+'px';
  }else{
   frame.style.left=frame.style.top=frame.style.width=frame.style.height='';
  }
  return !!visible
 },frame}
}
