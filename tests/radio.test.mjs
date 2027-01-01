import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_STATIONS,normalizeRadioCatalog,RadioQueue,balancedQueue,loadRadioCatalog,playableIds,youtubeURL,isAutoPlayVerified} from '../dist/radio-catalog.js';
import {createActivity} from '../dist/radio-activity.js';
import {createOfficialRadioPlayer,youtubeEmbedURL} from '../dist/radio-player.js';
import {createRadioView} from '../dist/radio-view.js';
import {ActivityModules} from '../dist/activity-modules.js';
import {handleMedia} from '../worker/media.js';

const input={schema_version:1,stations:[
 {id:'quiet',name:'Quiet',description:'Night',track_ids:['a','b','c'],original_track_ids:['b','c','a','b']},
 {id:'drive',name:'Drive',description:'Fast',track_ids:['a','d','e','f']},
 {id:'empty',name:'Empty',track_ids:['c']}
],tracks:{
 a:{title:'A',artist:'AA',video_id:'AbCdEfGhIj1'},b:{title:'B',artist:'BB',video_id:'AbCdEfGhIj2'},c:{title:'C',artist:'CC'},
 d:{title:'D',artist:'DD',video_id:'AbCdEfGhIj4'},e:{title:'E',artist:'EE',video_id:'AbCdEfGhIj5'},f:{title:'F',artist:'FF',video_id:'AbCdEfGhIj6'}
}};
const cat=()=>normalizeRadioCatalog(input),rng=()=>.7;
test('radio preserves unresolved records and original order, validates all IDs',()=>{
 const c=cat();assert.equal(Object.keys(c.tracks).length,6);
 assert.equal(c.tracks.c.video_id,null);
 assert.deepEqual(playableIds(c,c.stations[0]),['a','b']);
 assert.deepEqual(playableIds(c,c.stations[0],'original'),['b','a','b']);
 assert.throws(()=>normalizeRadioCatalog({...input,tracks:{...input.tracks,a:{...input.tracks.a,video_id:'https://example.test'}}}));
 assert.throws(()=>normalizeRadioCatalog({...input,stations:[{id:'one',name:'bad',track_ids:['no-such-track']}]}));
 assert.throws(()=>youtubeURL('https://example.test'));
 assert.equal(youtubeURL('AbCdEfGhIj1'),'https://www.youtube.com/watch?v=AbCdEfGhIj1');
});
test('station shuffle exhausts before reusing tracks; failed candidates skip without loops',()=>{
 const q=new RadioQueue(cat(),rng);
 const first=q.select('quiet'),second=q.next();assert.notEqual(first.id,second.id);
 const repeated=q.next();assert.notEqual(second.id,repeated.id);
 q.reject('a');q.reject('b');assert.equal(q.next(),null);assert.equal(q.current(),null);
 const empty=q.select('empty');assert.equal(empty,null);assert.equal(q.next(),null)
});
test('balanced all-mode avoids overlap repeats; small station gets a selection in first round',()=>{
 const c=cat(),ids=balancedQueue(c,rng);
 assert.equal(ids.length,5);assert.equal(new Set(ids).size,5);
 assert(ids.slice(0,2).some(id=>c.stations[0].track_ids.includes(id)));
 assert(ids.slice(0,2).some(id=>c.stations[1].track_ids.includes(id)));
 const q=new RadioQueue(c,rng);q.select(ALL_STATIONS,'original');assert.equal(q.mode,'shuffle')
});
test('original order preserves duplicate entries; next/previous and private local state restore',()=>{
 const c=cat(),q=new RadioQueue(c,rng);assert.equal(q.select('quiet','original').id,'b');
 assert.equal(q.next().id,'a');assert.equal(q.previous().id,'b');
 q.next();q.next();assert.equal(q.current().id,'b');
 const state=q.snapshot(),restored=new RadioQueue(c,rng);assert(restored.restore(state));assert.deepEqual(restored.snapshot(),state);
 assert(!restored.restore({...state,bag:['c']}))
});
test('radio catalog only loads on same origin; missing catalog is empty',async()=>{
 let got;
 assert.deepEqual((await loadRadioCatalog(async (url,options)=>{got={url,options};return new Response('',{status:404})})).stations,[]);
 assert.equal(got.url,'/api/media/radio');assert.equal(got.options.credentials,'same-origin');assert.equal(got.options.cache,'no-store');
 await assert.rejects(()=>loadRadioCatalog(async()=>new Response('',{status:403})),/unavailable/);
});
test('station selection starts in the corner and all linked tracks advance without a prompt',async()=>{
 let started=0,stopped=0,parked=0;const values=new Map(),activity=createActivity({
  update(){},loadRadio:async()=>cat(),random:rng,radioPlayStart(){started++},stopRadioPlayer(){stopped++},hidePanel(){parked++;activity.park()},
  storage:{getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)}
 });
 activity.focus();await new Promise(r=>setImmediate(r));
 activity.action('station','quiet');
 assert.equal(started,1);assert.equal(parked,1);assert(activity.radioDockView().showPlayer);
 const id=activity.radioDockView().current.id;
 const epoch=activity.radioView().trackEpoch;
 activity.action('player-event',{type:'playing',epoch});assert(activity.radioView().playing);
 activity.action('pause');assert.equal(activity.radioView().command,'pause');
 activity.action('play');activity.action('player-event',{type:'ended',epoch});assert.notEqual(activity.radioView().current.id,id);assert.equal(activity.radioView().showPlayer,true);assert.equal(activity.radioView().command,'play');assert(!/unverified/i.test(activity.radioView().message));
 activity.action('player-event',{type:'playing',epoch});assert(!activity.radioView().playing,'stale event ignored');
 activity.park();assert(activity.radioView().showPlayer);activity.close();assert(stopped>0);assert(values.size)
});
test('parked radio retains its track and responds to scoped transport commands',async()=>{
 const verified={verified_current_availability:true,verified_embedding:true,verified_recording_version:true,verified_rightsholder:true};
 const c=normalizeRadioCatalog({...input,tracks:{...input.tracks,a:{...input.tracks.a,...verified},b:{...input.tracks.b,...verified}}});
 let stops=0,updates=0,other=0;const modules=new ActivityModules({update:id=>{if(id==='md.radio')updates++},loadRadio:async()=>c,random:rng,stopRadioPlayer:()=>stops++},{
  'md.radio':async()=>({createActivity}),'md.other':async()=>({createActivity:()=>({action:()=>other++})})
 });
 modules.open('md.radio');await modules.get('md.radio').ready;await new Promise(r=>setImmediate(r));
 await modules.action('md.radio','station','quiet');await modules.action('md.radio','original');await modules.action('md.radio','play');
 const a=modules.get('md.radio').module,s=a.radioView();modules.radioCommand('player-event',{type:'playing',epoch:s.trackEpoch});
 const prior=stops;modules.park('md.radio');assert.equal(stops,prior);assert.equal(a.radioDockView().trackEpoch,s.trackEpoch);
 assert.deepEqual(modules.radioTransport(),{playing:true,active:true});
 modules.open('md.other');await modules.get('md.other').ready;modules.park('md.other');
 await assert.rejects(modules.action('md.other','anything'),/Focus/);assert.equal(other,0);
 const before=updates;modules.radioCommand('pause');assert(updates>before);assert.equal(a.radioDockView().command,'pause');
 modules.radioCommand('next');assert.equal(a.radioDockView().command,'play');assert.equal(a.radioDockView().current.id,'a');
 modules.radioCommand('previous');assert.equal(a.radioDockView().current.id,'b');
 modules.radioCommand('play');const epoch=a.radioDockView().trackEpoch;
 modules.radioCommand('player-event',{type:'playing',epoch});assert(modules.radioTransport().playing);
 assert.equal(modules.radioCommand('station','drive'),false);
 modules.radioCommand('stop');assert.equal(a.radioDockView(),null);assert.equal(modules.radioTransport(),null);
 modules.radioCommand('player-event',{type:'playing',epoch});assert.equal(a.radioView().playing,false);
 modules.close('md.radio');assert.equal(modules.radioTransport(),null);
});
test('minimize and restore keep one visible player instance and its playback position',()=>{
 function node(){const classes=new Set();return {children:[],style:{},classList:{toggle(k,v){v?classes.add(k):classes.delete(k)},remove:k=>classes.delete(k),contains:k=>classes.has(k)},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},addEventListener(){},setAttribute(){},removeAttribute(){}}}
 const root=node(),calls=[];
 const view=createRadioView(root,()=>{},{doc:{createElement:node},playerFactory:()=>({load:(...args)=>calls.push(['load',...args]),play:()=>calls.push(['play']),pause:()=>calls.push(['pause']),stop:()=>calls.push(['stop'])})});
 const model={stations:[],current:cat().tracks.a,showPlayer:true,playing:true,command:'play',sequence:1,trackEpoch:2};
 assert(view.render(model));assert.equal(root.children[0].className,'radio-shelf');assert.equal(root.children[1].className,'radio-corner');assert(!view.render(model,{docked:true}));assert(root.children[0].hidden);assert(!root.children[1].hidden);assert(root.classList.contains('radio-docked'));assert(!root.hidden);
 assert(view.render(model));assert(!root.children[0].hidden);assert(!root.children[1].hidden);assert(!root.classList.contains('radio-docked'));assert.deepEqual(calls,[['load','AbCdEfGhIj1',2]]);
 view.render({...model,command:'pause',sequence:2},{docked:true});assert.deepEqual(calls.at(-1),['pause']);
 view.render(null);assert.deepEqual(calls.at(-1),['stop']);assert(root.hidden);
});
test('corner transport dispatches previous, play/pause and next without interrupting the iframe',()=>{
 function node(){const classes=new Set();return {children:[],style:{},attrs:{},handlers:{},classList:{toggle(k,v){v?classes.add(k):classes.delete(k)},remove:k=>classes.delete(k)},append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},addEventListener(k,v){this.handlers[k]=v},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}}}
 const calls=[],transport=[],root=node();
 const view=createRadioView(root,(...args)=>transport.push(args[0]),{doc:{createElement:node},playerFactory:()=>({load:()=>calls.push('load'),pause:()=>calls.push('pause'),play:()=>calls.push('play'),stop:()=>calls.push('stop')})});
 const model={stations:[],current:cat().tracks.a,showPlayer:true,transportActive:true,playing:true,command:'play',sequence:1,trackEpoch:1};
 view.render(model,{docked:true});
 const buttons=root.children.find(n=>n.className==='radio-corner').children.find(n=>n.className==='radio-dock-tools'),[prev,toggle,next]=buttons.children;
 assert.equal(buttons.hidden,false);assert.equal(toggle.attrs['aria-label'],'Pause');
 prev.handlers.click();toggle.handlers.click();next.handlers.click();
 assert.deepEqual(transport,['previous','pause','next']);
 view.render({...model,playing:false,command:'pause',sequence:2},{docked:true});assert.equal(toggle.attrs['aria-label'],'Play');toggle.handlers.click();assert.equal(transport.at(-1),'play');
 assert.deepEqual(calls,['load','pause']);
 view.render({...model,showPlayer:false,playing:false,command:'stop',sequence:3},{docked:true});assert.equal(buttons.hidden,false);assert.equal(toggle.attrs['aria-label'],'Play');assert.deepEqual(calls,['load','pause','stop']);
});
test('all-mode includes unassigned linked tracks without changing station definitions',()=>{
 const c=normalizeRadioCatalog({...input,tracks:{...input.tracks,g:{title:'G',artist:'GG',video_id:'AbCdEfGhIj7'},h:{title:'H',artist:'HH'}}});
 const q=new RadioQueue(c,rng);q.select(ALL_STATIONS);
 assert.equal(c.stations.length,3);assert(q.eligible().includes('g'));assert(!q.eligible().includes('h'));
 assert(balancedQueue(c,rng).includes('g'));assert.equal(new Set(balancedQueue(c,rng)).size,6);
});
test('verification metadata never gates linked tracks or automatic advance',async()=>{
 const verification={verified_current_availability:true,verified_embedding:true,verified_recording_version:true,verified_rightsholder:true};
 const c=normalizeRadioCatalog({...input,tracks:{...input.tracks,a:{...input.tracks.a,...verification},b:{...input.tracks.b,...verification,verified_embedding:'true'}}});
 assert(isAutoPlayVerified(c.tracks.a));assert(!isAutoPlayVerified(c.tracks.b));assert(!isAutoPlayVerified(c.tracks.c));
 const a=createActivity({update(){},loadRadio:async()=>c,random:rng});
 a.focus();await new Promise(r=>setImmediate(r));a.action('station','quiet');a.action('original');
 assert.equal(a.radioView().current.id,'b');a.action('play');assert(a.radioView().showPlayer);
 a.action('player-event',{type:'ended',epoch:a.radioView().trackEpoch});
 assert.equal(a.radioView().current.id,'a');assert(a.radioView().showPlayer);assert.equal(a.radioView().command,'play');
 a.action('player-event',{type:'ended',epoch:a.radioView().trackEpoch});
 assert.equal(a.radioView().current.id,'b');assert(a.radioView().showPlayer);assert.equal(a.radioView().command,'play');assert(!/unverified/i.test(a.radioView().message));a.close();
});
test('immersive station selection uses the official page, never a hidden/texture player',async()=>{
 let url,started=0;const a=createActivity({update(){},loadRadio:async()=>cat(),immersive:()=>true,radioPlayStart(){started++},openOfficialRadio:u=>url=u,random:rng});
 a.focus();await new Promise(r=>setImmediate(r));a.action('station','quiet');
 assert.equal(started,1);assert(url.startsWith('https://www.youtube.com/watch?v='));assert(!a.radioView().showPlayer);
});
test('player keeps native controls, validated origin, and no initial autoplay parameter',()=>{
 const url=new URL(youtubeEmbedURL('AbCdEfGhIj1','https://example.test'));
 assert.equal(url.hostname,'www.youtube.com');assert.equal(url.pathname,'/embed/AbCdEfGhIj1');
 assert.equal(url.searchParams.get('origin'),'https://example.test');
 assert.equal(url.searchParams.get('controls'),'1');assert.equal(url.searchParams.get('enablejsapi'),'1');assert.equal(url.searchParams.get('autoplay'),null)
});
test('official player lifecycle checks visibility and ignores stale callbacks',async()=>{
 let hooks,played=0,paused=0,destroyed=0,events=[];
 const node=()=>({getBoundingClientRect:()=>({width:400,height:225,left:0,right:400,top:0,bottom:225})});
 const host={hidden:false,append(n){this.n=n},replaceChildren(){this.n=null}};
 const doc={hidden:false,createElement:node,addEventListener(){},removeEventListener(){},documentElement:{clientWidth:800,clientHeight:600}};
 const win={location:{origin:'https://example.test'},innerWidth:800,innerHeight:600,addEventListener(){},removeEventListener(){}};
 const api=createOfficialRadioPlayer(host,e=>events.push(e),{win,doc,apiLoader:async()=>({Player:class {
  constructor(frame,opts){hooks=opts.events}playVideo(){played++}pauseVideo(){paused++}destroy(){destroyed++}
 }})});
 api.load('AbCdEfGhIj1',3);await new Promise(r=>setImmediate(r));hooks.onReady();assert.equal(played,1);
 hooks.onStateChange({data:1});assert.deepEqual(events.at(-1),{type:'playing',epoch:3});
 api.pause();assert.equal(paused,1);hooks.onStateChange({data:0});assert.equal(events.length,1);
 const stale=hooks;api.stop();stale.onStateChange({data:1});assert.equal(events.length,1);assert.equal(destroyed,1);assert.equal(host.n,null)
});
function bucket(){const items=new Map();return {items,put:async(k,b)=>{items.set(k,b);return {}},get:async k=>items.has(k)?{body:items.get(k)}:null}}
const origin='https://owner.test',serviceKey='r'.repeat(40),romKey='g'.repeat(40);
test('fixed radio route rejects anonymous/other users and unrelated ROM credentials',async()=>{
 const b=bucket(),env={BUCKET:b,MEGADIVE_RADIO_UPLOAD_KEY:serviceKey,MEGADIVE_SERVICE_UPLOAD_KEY:romKey,MEGADIVE_RADIO_OWNER_EMAIL:'owner@example.test'};
 const get=(path='/api/media/radio',headers={})=>handleMedia(new Request(origin+path,{headers}),env);
 const write=(key,headers={},data=input)=>handleMedia(new Request(origin+'/api/media/service/radio',{method:'POST',headers:{'X-MegaDive-Upload-Key':key,'Content-Type':'application/json',...headers},body:JSON.stringify(data)}),env);
 assert.equal((await get()).status,403);
 assert.equal((await get('/api/media/radio',{'oai-authenticated-user-id':'x','oai-authenticated-user-email':'other@example.test'})).status,403);
 assert.equal((await get('/api/media/radio',{'oai-authenticated-user-email':'owner@example.test'})).status,403);
 assert.equal((await write(romKey)).status,403);
 for(const headers of [{Origin:origin},{Cookie:'demo=1'},{'oai-authenticated-user-id':'x'}])assert.equal((await write(serviceKey,headers)).status,403);
 assert.equal((await write(serviceKey,{}, {...input,stations:[{id:'broken',name:'Broken',track_ids:['missing']}]})).status,400);
 assert.equal(b.items.size,0);
 const upload=await write(serviceKey);assert.equal(upload.status,201);assert.deepEqual(await upload.json(),{ok:true,stations:3,tracks:6,linked:5});
 assert.deepEqual([...b.items.keys()],['radio/catalog-v1.json']);
 const response=await get('/api/media/radio',{'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'});
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');const readback=await response.json();assert.equal(readback.tracks.c.video_id,null);assert.equal(readback.tracks.a.verified_current_availability,false);
 const service=await get('/api/media/service/radio',{'X-MegaDive-Upload-Key':serviceKey});assert.equal(service.status,200);
 assert.equal((await get('/api/media/service/radio',{'X-MegaDive-Upload-Key':romKey})).status,403);
 const romUpload=await handleMedia(new Request(origin+'/api/media/service/games?name=game.nes',{method:'POST',headers:{'X-MegaDive-Upload-Key':serviceKey},body:'x'}),env);assert.equal(romUpload.status,403)
});

test('browsing or highlighting stations does not autoplay; activation plays and parks once',async()=>{
 let started=0,parked=0;const a=createActivity({update(){},loadRadio:async()=>cat(),random:rng,
  radioPlayStart(){started++},hidePanel(){parked++;a.park()}});
 a.focus();await new Promise(r=>setImmediate(r));assert.equal(started,0);
 a.shelfMove(1);assert.equal(a.radioView().selectedId,'quiet');assert.equal(started,0);
 a.shelfLaunch();assert.equal(started,1);assert.equal(parked,1);assert(a.radioDockView().showPlayer);
 const epoch=a.radioDockView().trackEpoch;a.focus();a.shelfMove(1);assert.equal(a.radioView().selectedId,'drive');assert.equal(a.radioDockView().trackEpoch,epoch);
 assert.equal(started,1);a.shelfLaunch();assert.equal(started,2);assert.equal(parked,2);
 assert(a.radioDockView().trackEpoch>epoch);a.close();
});

test('actual player failures skip silently, including duplicate video IDs, then use remaining catalog tracks',async()=>{
 const c=normalizeRadioCatalog({...input,tracks:{...input.tracks,dup:{title:'Duplicate',artist:'AA',video_id:input.tracks.a.video_id}},stations:[{id:'quiet',name:'Quiet',track_ids:['a','dup','b','c'],original_track_ids:['a','dup','b','c']},{id:'drive',name:'Drive',track_ids:['d','e','f']}]});
 let stops=0;const a=createActivity({update(){},loadRadio:async()=>c,random:rng,stopRadioPlayer(){stops++}});
 a.focus();await new Promise(r=>setImmediate(r));a.action('station','quiet');a.action('original');
 const error=()=>a.action('player-event',{type:'error',epoch:a.radioView().trackEpoch});
 assert.equal(a.radioView().current.id,'a');const before=stops,epoch=a.radioView().trackEpoch;
 error();assert.equal(a.radioView().current.id,'b');assert(a.radioView().showPlayer);assert.equal(a.radioView().command,'play');assert.equal(stops,before);
 a.action('player-event',{type:'error',epoch});assert.equal(a.radioView().current.id,'b','stale failure ignored');
 error();assert.equal(a.radioView().selectedId,ALL_STATIONS);assert(['d','e','f'].includes(a.radioView().current.id));assert(a.radioView().showPlayer);
 const tried=new Set();for(let i=0;i<3;i++){tried.add(a.radioView().current.id);error()}
 assert.equal(tried.size,3);assert.equal(a.radioView().current,null);assert(!a.radioView().showPlayer);assert(a.radioDockView());assert.match(a.radioDockView().message,/retry/i);
 a.action('play');assert(a.radioDockView().showPlayer);assert(a.radioDockView().current);a.close();
});
test('provider autoplay-blocked stays in official player rather than skipping every track',async()=>{
 const a=createActivity({update(){},loadRadio:async()=>cat(),random:rng});
 a.focus();await new Promise(r=>setImmediate(r));a.action('station','quiet');
 const before=a.radioView(),epoch=before.trackEpoch;
 a.action('player-event',{type:'blocked',epoch});const after=a.radioView();
 assert(after.showPlayer);assert.equal(after.current.id,before.current.id);assert.equal(after.trackEpoch,epoch);assert.match(after.message,/YouTube player/);a.close()
});
test('a ready official player that never starts emits a bounded failure, but autoplay-blocked cancels the watchdog',async()=>{
 let hooks;const events=[];
 const node=()=>({getBoundingClientRect:()=>({width:400,height:225,left:0,right:400,top:0,bottom:225})});
 const host={hidden:false,append(){},replaceChildren(){}};
 const doc={hidden:false,createElement:node,addEventListener(){},removeEventListener(){},documentElement:{clientWidth:800,clientHeight:600}};
 const win={location:{origin:'https://example.test'},innerWidth:800,innerHeight:600,addEventListener(){},removeEventListener(){}};
 const p=createOfficialRadioPlayer(host,e=>events.push(e),{win,doc,startupTimeoutMs:12,apiLoader:async()=>({Player:class {
  constructor(frame,opts){hooks=opts.events}playVideo(){}pauseVideo(){}destroy(){}
 }})});
 p.load('AbCdEfGhIj1',1);await new Promise(r=>setImmediate(r));hooks.onReady();await new Promise(r=>setTimeout(r,25));assert.deepEqual(events,[{type:'error',epoch:1}]);
 p.load('AbCdEfGhIj2',2);await new Promise(r=>setImmediate(r));hooks.onReady();hooks.onAutoplayBlocked();await new Promise(r=>setTimeout(r,25));assert.deepEqual(events.at(-1),{type:'blocked',epoch:2});assert.equal(events.length,2);p.destroy()
});
