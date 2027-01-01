import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutWheel,menuItems} from '../dist/radial-menu.js';
import {createShelfState,setShelfFilter,setShelfItems,shelfItems} from '../dist/media-shelf.js';
import {createActivity} from '../dist/retro-activity.js';
import {createMemoryStore} from '../dist/media-store.js';
import {InputRouter} from '../dist/input-router.js';

test('the home radial leads with Music, Games and Watch',()=>{
 const home=layoutWheel('home');
 assert.deepEqual(home.items.map(item=>item.label),['Music','Games','Watch','World','More']);
 assert.equal(home.items[0].id,'act:open:md.radio');
 assert.equal(home.items[1].id,'wheel-action:games');
 assert.equal(home.items[2].id,'wheel-action:watch');
 assert(!home.items.some(item=>/Circuit|Orb relay|Three in a row|Explore/.test(item.label)));
});

test('bundled demos stay reachable under More and screens offer the three media choices',()=>{
 const more=menuItems('apps');
 assert(more.some(item=>item.id==='wheel:demos'));
 assert(more.some(item=>item.id==='act:open:md.soundcloud'));
 assert(!more.some(item=>item.label==='Circuit Run'));
 assert.deepEqual(menuItems('demos').map(item=>item.label),['Circuit Run','Orb relay','Three in a row','Explore']);
 assert.deepEqual(menuItems('screen').map(item=>item.label),['Music','Games','Watch']);
 assert.deepEqual(menuItems('screen',{screenMove:true,screenStop:true}).map(item=>item.label),['Music','Games','Watch','Move here','Stop']);
});

test('Games and Watch filter the shared shelf',async()=>{
 const shelf=createShelfState();
 setShelfItems(shelf,
  [{id:'game\nquest.nes',name:'Quest.nes',kind:'game',system:'NES',size:4,cached:true}],
  [{id:'vid-1',name:'Clip.mp4',kind:'video',size:8,etag:'e'}],
  []
 );
 assert.equal(shelfItems(shelf).length,2);
 assert.deepEqual(setShelfFilter(shelf,'game').map(item=>item.name),['Quest.nes']);
 assert.deepEqual(setShelfFilter(shelf,'video').map(item=>item.name),['Clip.mp4']);

 const store=createMemoryStore();
 await store.put({id:'game\nquest.nes',name:'Quest.nes',kind:'game',system:'NES',size:4,cached:true},new File(['demo'],'Quest.nes'));
 await store.put({id:'video\nclip.mp4',name:'Clip.mp4',kind:'video',system:'Video',size:5,cached:true},new File(['movie'],'Clip.mp4',{type:'video/mp4'}));
 let played,started;
 const game=createActivity({
  owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,
  playVideo:file=>{played=file},hidePanel(){},
  isolate(path,cb){queueMicrotask(()=>cb({type:'hello'}));return {send:(type,data)=>{if(type==='init')started=data},close(){}}}
 });
 await game.action('library');await new Promise(r=>setImmediate(r));
 await game.action('shelf-filter','video');
 const view={texts:[]};
 game.draw({txt:t=>view.texts.push(t),btn(){},footer:t=>view.texts.push(t),croppedText:t=>view.texts.push(t),ctx:{save(){},restore(){},beginPath(){},rect(){},clip(){},fill(){},stroke(){},fillRect(){},drawImage(){},roundRect(){}},zone(){}});
 assert(view.texts.includes('Watch'));
 assert(!view.texts.includes('Quest.nes')&&!view.texts.some(t=>String(t).includes('Quest')));
 await game.action('shelf-item:0');await new Promise(r=>setImmediate(r));
 assert.equal(played.name,'Clip.mp4');
 game.action('stop');
 await game.action('shelf-filter','game');
 await game.action('shelf-item:0');await new Promise(r=>setImmediate(r));
 assert.equal(started.file.name,'Quest.nes');
 game.close();
});

test('spatial card hit zones dispatch through the same activity namespace as buttons',async()=>{
 const {createActivityUI}=await import('../dist/activity-ui.js');
 const {WorldCatalog}=await import('../dist/platform-core.js');
 let cmd;const zones=[];
 const ui=createActivityUI(new WorldCatalog(),{draw(){},summon(){},modules:{
  has:id=>id==='md.retro',open(){},park(){},
  draw(id,p){p.zone('module:shelf-item:3',20,120,200,230)},
  immediate(id,c){cmd=c}
 }});
 ui.open('md.retro');
 ui.draw('activity',{txt(){},button(){},roundRect(){},croppedText(){},ctx:{},zone:(...args)=>zones.push(args)});
 assert.equal(zones[0][0],'act:module:shelf-item:3');
 assert.equal(ui.action(zones[0][0]),true);
 assert.equal(cmd,'shelf-item:3');
});
test('phone shelf launches by stable identity, reports startup, then capture and release',async()=>{
 const store=createMemoryStore(),input=new InputRouter();let receive,started;
 const item={id:'game\nphone.nes',name:'Phone.nes',kind:'game',size:4,cached:true};
 await store.put(item,new File(['demo'],item.name));
 const a=createActivity({owner:'md.retro',input,update(){},mediaStore:store,isolate(path,cb){
  receive=cb;queueMicrotask(()=>cb({type:'hello'}));return{send(type,value){if(type==='init')started=value},close(){}}
 }});
 await a.action('library');
 const snapshot=a.phoneMedia();assert.equal(snapshot.mode,'shelf');assert.equal(snapshot.items.length,1);
 await a.action('shelf-id',snapshot.items[0].id);
 assert.equal(started.file.name,'Phone.nes');assert.equal(a.phoneMedia().mode,'loading');
 receive({type:'ready'});assert.equal(a.phoneMedia().mode,'ready');
 a.action('capture');assert.equal(input.owner,'md.retro');assert.equal(a.phoneMedia().mode,'playing');
 input.release();assert.equal(a.phoneMedia().mode,'ready');a.close();
});
