// Allowlisted, trusted activity adapters. Installed third-party JSON manifests cannot
// request executable modules, sandbox access or controller capture.
const loaders=Object.freeze({
 'md.retro':()=>import('./retro-activity.js'),
 'md.soundcloud':()=>import('./soundcloud-activity.js'),
 'md.radio':()=>import('./radio-activity.js'),
 'md.watch':()=>import('./watch-activity.js'),
 'md.video':()=>import('./video-activity.js')
});
export class ActivityModules {
 constructor(host,load=loaders){this.host=host;this.loaders=load;this.entries=new Map()}
 has(id){return Object.hasOwn(this.loaders,id)}
 get(id){return this.entries.get(id)}
 open(id){
  if(!this.has(id))return false;
  let entry=this.get(id);if(entry){entry.foreground=true;entry.module?.focus?.();return true}
  entry={foreground:true,module:null,error:'',closed:false};this.entries.set(id,entry);
  entry.ready=Promise.resolve().then(()=>this.loaders[id]()).then(({createActivity})=>{
   if(entry.closed)return;
   const api={...this.host,owner:id,update:()=>{if(!entry.closed&&(entry.foreground||id==='md.radio'||id==='md.watch'))this.host.update(id)}};
   entry.module=createActivity(api);if(entry.foreground)entry.module.focus?.();else entry.module.park?.();api.update();
  }).catch(e=>{if(!entry.closed){entry.error=String(e.message||e);if(entry.foreground)this.host.update()}});
  return true
 }
 park(id){const e=this.get(id);if(e){e.foreground=false;e.module?.park?.()}}
 close(id){const e=this.get(id);if(e){e.closed=true;this.entries.delete(id);e.module?.close?.()}}
 async action(id,command,value){
  const entry=this.get(id);if(!entry)throw Error('Open the activity first');
  await entry.ready;if(entry.closed||this.get(id)!==entry)return;
  if(!entry.module)throw Error(entry.error||'Module unavailable');
  if(!entry.foreground)throw Error('Focus the activity first');
  return entry.module.action(command,value)
 }
 // The caller can perform a user-gesture-sensitive action immediately after load.
 immediate(id,command,value){
  const e=this.get(id);if(e?.module&&e.foreground)return e.module.action(command,value);
  return this.action(id,command,value)
 }
 watchCommand(command,value){const e=this.get('md.watch');if(!e?.module)return false;if(e.foreground)return e.module.action(command,value);return e.module.backgroundAction?.(command,value)??false}
 radioTransport(){return this.get('md.radio')?.module?.transport?.()||null}
 radioCommand(command,value){const e=this.get('md.radio');if(!e?.module)return false;if(e.foreground)return e.module.action(command,value);return e.module.backgroundAction?.(command,value)??false}
 phase(id){return this.get(id)?.module?.phase?.()}
 draw(id,p){const e=this.get(id);if(e?.module)e.module.draw(p);else{
  p.txt(e?.error?'Module unavailable':'Opening…',540,280,25,'#e7f8f6',650,'center');
  if(e?.error)p.footer(e.error);
 }}
 shelfActive(id){return !!this.get(id)?.module?.shelfActive?.()}
 shelfScroll(id,dx){this.get(id)?.module?.shelfScroll?.(dx)}
 shelfMove(id,delta){this.get(id)?.module?.shelfMove?.(delta)}
 shelfLaunch(id){return this.get(id)?.module?.shelfLaunch?.()}
 nowPlaying(id){return this.get(id)?.module?.nowPlaying?.()}
 gameFrame(id){return this.get(id)?.module?.gameFrame?.()||null}
 gameStatus(id){return this.get(id)?.module?.gameStatus?.()||null}
 tickGame(id,now){this.get(id)?.module?.tick?.(now)}
 unlockGameAudio(id){this.get(id)?.module?.unlockAudio?.()}
}
