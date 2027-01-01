import test from 'node:test';
import assert from 'node:assert/strict';
import {createActivity as createWatch,loadWatchCatalog} from '../dist/watch-activity.js';
import {createActivity as createRadio} from '../dist/radio-activity.js';
import {createActivity as createLocalVideos} from '../dist/video-activity.js';
import {normalizeRadioCatalog} from '../dist/radio-catalog.js';
import {ActivityModules} from '../dist/activity-modules.js';
import {InputRouter} from '../dist/input-router.js';
import {createMemoryStore} from '../dist/media-store.js';
import {handleMedia} from '../worker/media.js';
const fixture={schema_version:1,stations:[{id:'sample',name:'Sample',track_ids:['a','b']}],tracks:{a:{title:'A',artist:'A',video_id:'AbCdEfGhIj1'},b:{title:'B',artist:'B',video_id:'AbCdEfGhIj2'}}};
const catalog=normalizeRadioCatalog(fixture);
const tick=()=>new Promise(r=>setImmediate(r));

test('Watch and Radio retain independent queues, transport, snapshots and game input',async()=>{
 const input=new InputRouter(),values=new Map(),stops=[],storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 let radioStarts=0;const modules=new ActivityModules({update(){},input,storage,loadRadio:async()=>catalog,loadWatch:async()=>catalog,random:()=>.1,stopRadioPlayer:()=>stops.push('radio'),stopWatchPlayer:()=>stops.push('watch'),radioPlayStart:()=>radioStarts++},{
  'md.radio':async()=>({createActivity:createRadio}),
  'md.watch':async()=>({createActivity:createWatch})
 });
 for(const id of ['md.radio','md.watch']){modules.open(id);await modules.get(id).ready;await tick()}
 await modules.action('md.radio','station','sample');
 const radio=modules.get('md.radio').module;modules.radioCommand('player-event',{type:'playing',epoch:radio.radioView().trackEpoch});modules.park('md.radio');
 input.capture('md.retro',()=>{});
 await modules.action('md.watch','station','sample');
 const watch=modules.get('md.watch').module;
 modules.watchCommand('player-event',{type:'playing',epoch:watch.radioView().trackEpoch});modules.park('md.watch');
 const radioState=radio.radioDockView();const old=watch.radioDockView().current.id;
 modules.watchCommand('next');assert.notEqual(watch.radioDockView().current.id,old);
 assert.deepEqual(radio.radioDockView(),radioState);assert.equal(input.owner,'md.retro');assert.equal(radioStarts,1);
 modules.watchCommand('stop');assert.equal(watch.radioDockView(),null);assert.deepEqual(radio.radioDockView(),radioState);
 assert(values.has('megadive-radio-queue-v1'));assert(values.has('megadive-watch-queue-v1'));
 assert.equal(stops.filter(x=>x==='radio').length,1);input.release();modules.close('md.radio');modules.close('md.watch');
});
test('Watch requests the private catalog; owner access only and no credential or private data in assets',async()=>{
 const json=JSON.stringify(fixture),env={MEGADIVE_RADIO_OWNER_ID:'test-owner',MEGADIVE_WATCH_CATALOG_0:json.slice(0,40),MEGADIVE_WATCH_CATALOG_1:json.slice(40)};
 const get=(id,method='GET')=>handleMedia(new Request('https://test.example/api/media/watch',{method,headers:id?{'oai-authenticated-user-id':id}:{}}),env);
 assert.equal((await get('other')).status,403);assert.equal((await get()).status,403);assert.equal((await get('test-owner','POST')).status,405);
 const data=await loadWatchCatalog((url,opt)=>{assert.equal(url,'/api/media/watch');assert.equal(opt.credentials,'same-origin');return get('test-owner')});assert.equal(data.stations[0].name,'Sample');assert.equal(data.tracks.a.video_id,'AbCdEfGhIj1');
 assert.equal((await get('test-owner')).headers.get('Cache-Control'),'private, no-store');
});
test('local video library uses its own filter with an emulator already captured',async()=>{
 const input=new InputRouter(),store=createMemoryStore();
 await store.put({id:'game\nGame.nes',kind:'game',name:'Game.nes',size:4,cached:true},new File(['demo'],'Game.nes'));
 await store.put({id:'video\nClip.mp4',kind:'video',name:'Clip.mp4',size:4,cached:true},new File(['demo'],'Clip.mp4',{type:'video/mp4'}));
 input.capture('md.retro',()=>{});
 let current;const a=createLocalVideos({owner:'md.video',input,update(){},mediaStore:store,playVideo:f=>{current=f}});
 await a.action('library');assert.equal(a.phoneMedia().filter,'video');
 assert.deepEqual(a.phoneMedia().items.map(i=>i.name),['Clip.mp4']);await a.action('shelf-item:0');
 assert.equal(current.name,'Clip.mp4');a.close();assert.equal(input.owner,'md.retro');input.release();
});
