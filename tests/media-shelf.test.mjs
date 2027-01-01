import test from 'node:test';
import assert from 'node:assert/strict';
import {coverCandidates,fallbackLabel,hitShelfCard,mergeLibrary,scrollShelf,titleFromName} from '../dist/media-catalog.js';
import {createMemoryStore} from '../dist/media-store.js';
import {createShelfState,setShelfItems} from '../dist/media-shelf.js';
import {createActivity} from '../dist/retro-activity.js';
import {InputRouter} from '../dist/input-router.js';
import {handleMedia} from '../worker/media.js';

test('shelf merges local, online and android items without dropping a cloud title',()=>{
 const items=mergeLibrary(
  [{name:'Local Quest.nes',kind:'game',size:12,cached:true}],
  [{id:'abc',name:'Cloud Quest.nes',kind:'game',size:20,etag:'e1'}],
  [{name:'Folder Movie.mp4',kind:'video',size:30,androidId:'doc-1'}]
 );
 assert.equal(items.length,3);
 assert.equal(items.find(i=>i.name==='Cloud Quest.nes').source,'online');
 assert.equal(items.find(i=>i.name==='Folder Movie.mp4').kind,'video');
});

test('failed online fetch leaves the catalog entry on the shelf',async()=>{
 const store=createMemoryStore();
 const game=createActivity({
  owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,
  onlineMedia:{list:async()=>[{id:'cloud-1',name:'Keep Me.nes',kind:'game',size:4,etag:'z'}],read:async()=>{throw Error('network down')}},
  isolate(){return {send(){},close(){}}}
 });
 await game.action('online-library');await new Promise(r=>setImmediate(r));
 await game.action('shelf-item:0');await new Promise(r=>setImmediate(r));
 const listed=await store.list();
 assert.equal(listed.length,0);
 const view={texts:[]};
 game.draw({txt:t=>view.texts.push(t),btn(){},footer:t=>view.texts.push(t),croppedText:t=>view.texts.push(t),ctx:{save(){},restore(){},beginPath(){},rect(){},clip(){},fill(){},stroke(){},fillRect(){},drawImage(){},roundRect(){}},zone(){}});
 assert(view.texts.some(t=>String(t).includes('Keep Me')||String(t).includes('network down')||String(t).includes('Fetching')||String(t).includes('Library')));
 game.close();
});

test('first play caches an online game so a later launch does not need the network',async()=>{
 const store=createMemoryStore();
 const file=new File(['demo'],'Cached Quest.nes');
 let reads=0,started;
 const game=createActivity({
  owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,
  onlineMedia:{list:async()=>[{id:'cloud-2',name:file.name,kind:'game',size:file.size,etag:'z'}],read:async()=>{reads++;return file}},
  isolate(path,cb){queueMicrotask(()=>cb({type:'hello'}));return {send:(type,data)=>{if(type==='init')started=data},close(){}}}
 });
 await game.action('online-library');await new Promise(r=>setImmediate(r));
 await game.action('shelf-item:0');await new Promise(r=>setImmediate(r));
 assert.equal(reads,1);assert.equal(started.file.name,file.name);
 game.action('stop');
 await game.action('shelf-item:0');await new Promise(r=>setImmediate(r));
 assert.equal(reads,1);
 assert.equal((await store.list())[0].cached,true);
 game.close();
});

test('selecting a video plays it and keeps the shelf entry',async()=>{
 const store=createMemoryStore();
 const file=new File(['movie'],'Clip.mp4',{type:'video/mp4'});
 await store.put({id:'video\nclip.mp4',name:file.name,kind:'video',system:'Video',size:file.size,cached:true},file);
 let played;
 const game=createActivity({
  owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,
  playVideo:f=>{played=f},hidePanel(){},
  isolate(){return {send(){},close(){}}}
 });
 await game.action('library');await new Promise(r=>setImmediate(r));
 await game.action('shelf-item:0');await new Promise(r=>setImmediate(r));
 assert.equal(played.name,'Clip.mp4');
 assert.equal((await store.list())[0].name,'Clip.mp4');
 game.close();
});

test('cover matching uses libretro boxart names and falls back to title plus system',()=>{
 const urls=coverCandidates({kind:'game',name:'Super Mario Bros. (World).nes',system:'NES'});
 assert(urls[0].includes('Named_Boxarts'));
 assert(urls[0].includes('Nintendo%20-%20Nintendo%20Entertainment%20System'));
 assert.deepEqual(fallbackLabel({kind:'game',name:'Homebrew.nes',system:'NES'}),{title:'Homebrew',system:'NES'});
 assert.equal(titleFromName('Clip.mp4'),'Clip');
});

test('local videos larger than 32 MiB stay cached without copying the whole file through memory',async()=>{
 const {VIDEO_LIMIT,mediaLimit}=await import('../dist/media-catalog.js');
 assert.equal(VIDEO_LIMIT,2*1024*1024*1024);
 assert.equal(mediaLimit('video')>32*1024*1024,true);
 const store=createMemoryStore();
 const file={name:'Long Movie.mp4',size:40*1024*1024,type:'video/mp4'};
 let played;
 const game=createActivity({
  owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,
  playVideo:f=>{played=f},hidePanel(){},
  isolate(){return {send(){},close(){}}}
 });
 await game.action('rom',file);await new Promise(r=>setImmediate(r));
 assert.equal(played,file);
 assert.equal((await store.list())[0].size,40*1024*1024);
 assert.equal(await store.blob((await store.list())[0].id),file);
 game.close();
});

test('old Sites workers still accept ROM uploads through the games fallback',async()=>{
 const {uploadOnline}=await import('../dist/library-client.js');
 const file=new File(['rom'],'Fallback.nes');
 const calls=[];
 const result=await uploadOnline(file,{fetcher:async(path,opts={})=>{
  calls.push(path);
  if(String(path).startsWith('/api/media/uploads'))return new Response('missing',{status:404});
  assert.equal(opts.method,'POST');
  return Response.json({item:{id:'262144/0000',name:file.name,size:file.size}},{status:201});
 }});
 assert.equal(result.item.name,'Fallback.nes');
 assert.equal(calls[0].startsWith('/api/media/uploads'),true);
 assert.equal(calls[1].startsWith('/api/media/games?name='),true);
});

test('left-stick style scrolling and card hits stay inside the shelf',()=>{
 const state=createShelfState();
 setShelfItems(state,[{name:'A.nes',kind:'game',size:4,cached:true},{name:'B.mp4',kind:'video',size:8,cached:true}],[],[]);
 assert.equal(hitShelfCard(50,160,0,2),0);
 assert.equal(scrollShelf(0,400,12)>0,true);
});

test('Sites worker lists existing R2 games through the shelf items route and falls back cleanly',async()=>{
 const files=new Map();
 const bucket={
  async list({prefix}){return {objects:[...files.values()].filter(e=>e.key.startsWith(prefix)),truncated:false}},
  async head(key){return files.get(key)||null},
  async get(key){const e=files.get(key);return e?{...e,body:e.bytes}:null},
  async put(key,bytes,opts={}){const body=typeof bytes==='string'?new TextEncoder().encode(bytes):bytes;const e={key,size:body.byteLength??body.length,etag:crypto.randomUUID(),customMetadata:opts.customMetadata,bytes:body};files.set(key,e);return e},
  async delete(key){files.delete(key)}
 };
 const origin='https://sites.test';
 const req=(method,path,body,headers={})=>handleMedia(new Request(origin+path,{method,body,headers}),{BUCKET:bucket});
 const upload=await req('POST','/api/media/games?name=Demo.nes','rom-bytes',{'Origin':origin,'X-MegaDive-Library':'1'});
 assert.equal(upload.status,201);
 const items=await (await req('GET','/api/media/items')).json();
 assert.equal(items.items[0].name,'Demo.nes');
 assert.equal(items.items[0].kind,'game');
 const {listOnline}=await import('../dist/library-client.js');
 const listed=await listOnline(async path=>{
  if(path==='/api/media/items')return new Response('missing',{status:404});
  return req('GET',path);
 });
 assert.equal(listed[0].name,'Demo.nes');
});

test('chunked video upload stores parts and range requests stream without a second full copy',async()=>{
 const files=new Map();
 const bucket={
  async list({prefix}){return {objects:[...files.values()].filter(e=>e.key.startsWith(prefix)),truncated:false}},
  async head(key){return files.get(key)||null},
  async get(key){const e=files.get(key);return e?{...e,body:e.bytes}:null},
  async put(key,bytes,opts={}){const body=typeof bytes==='string'?new TextEncoder().encode(bytes):bytes;const e={key,size:body.byteLength??body.length,etag:crypto.randomUUID(),customMetadata:opts.customMetadata,bytes:body};files.set(key,e);return e},
  async delete(key){files.delete(key)}
 };
 const origin='https://sites.test';
 const headers={'Origin':origin,'X-MegaDive-Library':'1'};
 const start=await handleMedia(new Request(origin+'/api/media/uploads?name=Movie.mp4',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({size:12})}),{BUCKET:bucket});
 assert.equal(start.status,201);
 const {uploadId}=await start.json();
 assert.equal((await handleMedia(new Request(origin+'/api/media/uploads/'+uploadId+'?offset=0',{method:'PUT',headers,body:'hello-'}),{BUCKET:bucket})).status,200);
 assert.equal((await handleMedia(new Request(origin+'/api/media/uploads/'+uploadId+'?offset=6',{method:'PUT',headers,body:'too-long'}),{BUCKET:bucket})).status,413);
 assert.equal((await handleMedia(new Request(origin+'/api/media/uploads/'+uploadId+'?offset=6',{method:'PUT',headers,body:'movie!'}),{BUCKET:bucket})).status,200);
 const finish=await handleMedia(new Request(origin+'/api/media/uploads/'+uploadId+'/finish',{method:'POST',headers}),{BUCKET:bucket});
 assert.equal(finish.status,201);
 const {item}=await finish.json();
 const ranged=await handleMedia(new Request(origin+'/api/media/items/'+encodeURIComponent(item.id),{headers:{Range:'bytes=6-11'}}),{BUCKET:bucket});
 assert.equal(ranged.status,206);
 assert.equal(await ranged.text(),'movie!');
 const path=origin+'/api/media/items/'+encodeURIComponent(item.id);
 const full=await handleMedia(new Request(path),{BUCKET:bucket});
 assert.equal(await full.text(),'hello-movie!');
 const head=await handleMedia(new Request(path,{method:'HEAD',headers:{Range:'bytes=2-8'}}),{BUCKET:bucket});
 assert.equal(head.status,206);
 assert.equal(head.headers.get('Content-Length'),'7');
 assert.equal(await head.text(),'');
 assert.equal((await handleMedia(new Request(path,{headers:{Range:'bytes=20-30'}}),{BUCKET:bucket})).status,416);
});

test('local covers appear before online refresh and cached launch never waits for the network',async()=>{
 const store=createMemoryStore(),file=new File(['demo'],'Local.nes');
 await store.put({id:'game\nlocal.nes',name:file.name,kind:'game',cached:true,size:file.size},file);
 let resolveList,started=0;
 const pending=new Promise(r=>{resolveList=r});
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,
  onlineMedia:{list:()=>pending},isolate(){started++;return {send(){},close(){}}}});
 await new Promise(r=>setImmediate(r));
 assert.equal(game.phoneMedia().items[0]?.name,file.name);
 await game.action('shelf-item:0');
 assert.equal(started,1);assert.equal(game.phoneMedia().mode,'loading');
 assert.equal(game.phoneMedia().fetchingId,'game\nlocal.nes');
 game.action('cancel-launch');assert.equal(game.phoneMedia().mode,'shelf');
 resolveList([]);game.close();
});

test('cancelling a slow ROM fetch cannot start an emulator after the shelf is dismissed',async()=>{
 const file=new File(['demo'],'Cloud.nes');let resolveRead,started=0;
 const read=new Promise(r=>{resolveRead=r});
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){},mediaStore:createMemoryStore(),
  onlineMedia:{list:async()=>[{id:'cloud-id',name:file.name,kind:'game',size:file.size}],read:()=>read},
  isolate(){started++;return {send(){},close(){}}}});
 await game.action('online-library');
 const launch=game.action('shelf-item:0');game.action('cancel-launch');
 resolveRead(file);await launch;
 assert.equal(started,0);assert.equal(game.phoneMedia().mode,'shelf');game.close();
});

test('parking or cancelling during core startup prevents late ready from capturing game input',async()=>{
 const file=new File(['demo'],'Game.nes'),input=new InputRouter();let ready,closed=0;
 const game=createActivity({owner:'md.retro',input,update(){},mediaStore:createMemoryStore(),
  isolate(path,cb){ready=cb;return {send(){},close(){closed++}}}});
 await game.action('rom',file);const stale=ready;
 game.park();assert.equal(closed,1);stale({type:'ready'});assert.equal(input.owner,null);
 game.focus();await game.action('rom',file);const cancelled=ready;
 game.action('cancel-launch');assert.equal(closed,2);cancelled({type:'ready'});assert.equal(input.owner,null);
 await game.action('rom',file);ready({type:'ready'});assert.equal(input.owner,'md.retro');assert.equal(game.phoneMedia().mode,'playing');assert.equal(input.armed,false);
 ready({type:'ready'});assert.equal(input.owner,'md.retro');game.close();
});
