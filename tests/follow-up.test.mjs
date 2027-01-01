import test from 'node:test';
import assert from 'node:assert/strict';
import {flatVerticalFov,flatHalfHeight,screenRectFits} from '../dist/spatial-controls.js';
import {facingSeat,facingYaw,projectScreenRect,aimPose} from '../dist/lounge.js';
import {allowedEmulatorAsset,loadEmulatorAsset,EMULATOR_CACHE} from '../dist/emulator-cache.js';
import {createMemoryStore} from '../dist/media-store.js';
import {createActivity} from '../dist/retro-activity.js';
import {InputRouter} from '../dist/input-router.js';
import {uploadOnline} from '../dist/library-client.js';

test('a viewing seat faces its nearby television without changing the stand pose',()=>{
 const seat={id:'couch',eye:[0,1.29,0],stand:[0,0,1],center:[0,.7,0],yaw:1.2};
 const tv={id:'tv',center:[0,1.22,-3.3],pose:{x:0,y:1.26,z:-2.9,yaw:0,w:1.58,h:.74}};
 const facing=facingSeat(seat,[tv]);
 assert.equal(facing.television.id,'tv');
 assert(Math.abs(facing.yaw-facingYaw(seat.eye,tv.center))<1e-9);
 assert.deepEqual(facing.stand,seat.stand);
 assert.equal(facingSeat(seat,[]).yaw,seat.yaw);
});

test('the frozen gameplay camera can frame a selected television',()=>{
 const player=aimPose({x:0,y:0,z:0,yaw:1,pitch:.4},[0,1.26,-3]);
 assert(Math.abs(player.yaw)<1e-9);
 const rect=projectScreenRect({x:0,y:1.26,z:-3,yaw:0,w:1.58,h:.74},player,1200,800);
 assert(rect&&rect.width>40&&rect.height>20);
 assert(rect.left>0&&rect.top>0);
});

test('emulator assets resolve from the versioned cache before the CDN',async()=>{
 assert.equal(allowedEmulatorAsset('https://cdn.emulatorjs.org/4.2.3/data/loader.js'),true);
 assert.equal(allowedEmulatorAsset('https://evil.example/4.2.3/data/loader.js'),false);
 const store=new Map();
 const cacheStore={
  async open(name){
   assert.equal(name,EMULATOR_CACHE);
   return {
    async match(url){return store.get(url)||null},
    async put(url,response){store.set(url,response)}
   };
  }
 };
 let fetches=0;
 const fetcher=async()=>{fetches++;return new Response('loader',{headers:{'Content-Type':'text/javascript'}})};
 const url='https://cdn.emulatorjs.org/4.2.3/data/loader.js';
 assert.equal(new TextDecoder().decode(await loadEmulatorAsset(url,{fetcher,cacheStore})),'loader');
 assert.equal(new TextDecoder().decode(await loadEmulatorAsset(url,{fetcher,cacheStore})),'loader');
 assert.equal(fetches,1);
});

test('fetched artwork is reused from local storage before another network request',async()=>{
 const store=createMemoryStore();
 await store.put({id:'game\nart.nes',name:'Art.nes',kind:'game',system:'NES',size:4,cached:true},new File(['demo'],'Art.nes'));
 const art=new Blob(['png'],{type:'image/png'});
 await store.setArtwork('game\nart.nes',art);
 assert.equal(await (await store.cover('game\nart.nes')).text(),'png');
 assert.equal((await store.get('game\nart.nes')).customCover,false);
});

test('videos stay local when the online library cannot store them',async()=>{
 const file=new File(['movie'],'Clip.mp4',{type:'video/mp4'});
 const result=await uploadOnline(file,{fetcher:async()=>new Response('missing',{status:404})});
 assert.equal(result.localOnly,true);
 const store=createMemoryStore();
 let uploaded=0;
 const game=createActivity({
  owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,
  onlineMedia:{list:async()=>[],upload:async()=>{uploaded++;return {localOnly:true}}},
  isolate(){return {send(){},close(){}}}
 });
 await game.action('library');await new Promise(r=>setImmediate(r));
 await game.action('add-files',[file]);await new Promise(r=>setImmediate(r));
 assert.equal((await store.list())[0].name,'Clip.mp4');
 game.close();
});

test('flat landscape camera caps horizontal field of view and keeps portrait unchanged',()=>{
 assert.equal(flatVerticalFov(360,740),60);
 const width=760,height=300,f=flatVerticalFov(width,height),horizontal=2*Math.atan(flatHalfHeight(width,height)*width/height)*180/Math.PI;
 assert(f<40);assert(Math.abs(horizontal-82)<1e-9);
 const player=aimPose({x:0,y:0,z:0,yaw:0,pitch:0},[0,1.68,-3]);
 const rect=projectScreenRect({x:0,y:1.68,z:-3,yaw:0,w:1.5,h:.8},player,width,height);
 assert(screenRectFits(rect,width,height));assert(Math.abs(rect.width-height*1.5/(6*flatHalfHeight(width,height)))<1e-8);
 assert(!screenRectFits({...rect,top:height-1},width,height));assert(!screenRectFits(null,width,height));
});
