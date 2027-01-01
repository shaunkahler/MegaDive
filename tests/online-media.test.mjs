import test from 'node:test';
import assert from 'node:assert/strict';
import {handleMedia,CAPACITY,ROM_LIMIT} from '../worker/media.js';
import {createActivity} from '../dist/retro-activity.js';
import {InputRouter} from '../dist/input-router.js';
const origin='https://test.example',path='/api/media/games';
function fixture(){
 const files=new Map();
 const bucket={
  async list({prefix}){return {objects:[...files.values()].filter(e=>e.key.startsWith(prefix)),truncated:false}},
  async head(key){return files.get(key)||null},
  async get(key){const e=files.get(key);return e?{...e,body:e.bytes}:null},
  async put(key,bytes,opts={}){if(opts.onlyIf)assert.equal(opts.onlyIf.get('If-None-Match'),'*');if(opts.onlyIf&&files.has(key))return null;const body=typeof bytes==='string'?new TextEncoder().encode(bytes):bytes;const e={key,size:body.byteLength??body.length,etag:crypto.randomUUID(),customMetadata:opts.customMetadata,bytes:body};files.set(key,e);return e},
  async delete(key){files.delete(key)}
 };
 const req=(method='GET',suffix='',body,headers={})=>handleMedia(new Request(origin+path+suffix,{method,body,headers}),{BUCKET:bucket});
 const upload=(name,body)=>req('POST','?name='+encodeURIComponent(name),body,{'Origin':origin,'X-MegaDive-Library':'1'});
 return {files,req,upload,bucket}
}
test('private library uploads, lists, fetches, deduplicates and removes a game',async()=>{
 const f=fixture(),put=await f.upload('Original.NES','example');assert.equal(put.status,201);
 const {item}=await put.json();assert.equal(item.name,'Original.NES');assert.equal(item.size,7);
 const again=await (await f.upload('Original.NES','example')).json();assert.equal(again.duplicate,true);assert.equal(f.files.size,1);
 const listing=await (await f.req()).json();assert.equal(listing.used,7);assert.equal(listing.capacity,CAPACITY);assert.equal(listing.maxFileSize,ROM_LIMIT);
 const game=await f.req('GET','/'+item.id+'?etag='+item.etag);assert.equal(await game.text(),'example');
 assert.equal((await f.req('DELETE','/'+item.id+'?etag='+item.etag)).status,403);
 const removed=await f.req('DELETE','/'+item.id+'?etag='+item.etag,undefined,{'Origin':origin,'X-MegaDive-Library':'1'});
 assert.equal(removed.status,200);assert.equal(f.files.size,0)
});
test('upload rejects cross-origin, forbidden names, wrong types, blank and oversize input',async()=>{
 const f=fixture();
 assert.equal((await f.req('POST','?name=game.nes','x',{'Origin':'https://other.example','X-MegaDive-Library':'1'})).status,403);
 for(const name of ['a.exe','a.zip','../game.nes','fake.__proto__'])assert.equal((await f.upload(name,'x')).status,400);
 assert.equal((await f.upload('empty.nes','')).status,413);
 assert.equal((await f.upload('big.nes',new Uint8Array(ROM_LIMIT+1))).status,413);assert.equal(f.files.size,0)
});
test('concurrent upload cannot overwrite an occupied storage slot',async()=>{
 const f=fixture();const results=await Promise.all([f.upload('a.nes','A'),f.upload('b.nes','B')]);assert.deepEqual(results.map(r=>r.status),[201,201]);assert.equal(f.files.size,2);
});
test('online game list selects and downloads a ROM into the existing emulator',async()=>{
 const file=new File(['demo'],'sample.nes'),entry={name:file.name,size:file.size,id:'262144/0000',etag:'a'};
 let received,started;
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){},onlineGames:{list:async()=>[entry],read:async x=>{assert.equal(x.name,entry.name);return file}},isolate(path,cb){received=cb;return {send:(type,data)=>{if(type==='init')started=data},close(){}}}});
 await game.action('online-library');await new Promise(r=>setImmediate(r));await game.action('online-entry:0');await new Promise(r=>setImmediate(r));received({type:'hello'});assert.equal(started.file.name,file.name);assert.equal(started.core,'nes');game.close()
});

test('ordinary ZIP archives extract stored and deflated ROMs and reject corrupt data',async()=>{
 const {zipEntries,unpack}=await import('../dist/zip-roms.js');
 const {deflateRawSync,crc32}=await import('node:zlib');
 for(const method of [0,8]){
  const raw=Buffer.from('this is a synthetic ROM fixture'),name=Buffer.from('folder/example.nes'),data=method?deflateRawSync(raw):raw;
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(method,8);local.writeUInt32LE(crc32(raw),14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
  const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50);cd.writeUInt16LE(method,10);cd.writeUInt32LE(crc32(raw),16);cd.writeUInt32LE(data.length,20);cd.writeUInt32LE(raw.length,24);cd.writeUInt16LE(name.length,28);
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(cd.length+name.length,12);end.writeUInt32LE(local.length+name.length+data.length,16);
  const zip=new File([local,name,data,cd,name,end],'game.zip');
  const entries=await zipEntries(zip);assert.equal(entries.length,1);const rom=await unpack(zip,entries[0]);assert.equal(rom.name,'example.nes');assert.equal(await rom.text(),raw.toString());
  await assert.rejects(unpack(zip,{...entries[0],crc:0}),/integrity/);
 }
});

test('upload is available inside the empty online library and refreshes without leaving the activity',async()=>{
 const file=new File(['demo'],'sample.nes'),entry={name:file.name,size:file.size,id:'262144/0000',etag:'a'};
 let choose,cleaned=0,uploaded=false,updates=0;
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){updates++},
  onlineGames:{list:async()=>uploaded?[entry]:[],read:async()=>file,choose:done=>{choose=done;return ()=>cleaned++},upload:async(files,{progress})=>{assert.equal(files[0].name,file.name);progress('Uploading file…');uploaded=true;return {summary:'1 added',errors:[]}}}});
 const draw=()=>{const buttons={},texts=[];game.draw({txt:t=>texts.push(t),btn:(id,label)=>buttons[id]=label,footer:t=>texts.push(t),croppedText:t=>texts.push(t)});return {buttons,texts}};
 await game.action('online-library');await new Promise(r=>setImmediate(r));
 assert.match(draw().buttons['module:shelf-add'],/^Add|^＋$/);
 game.action('upload-online');assert.equal(typeof choose,'function');
 choose([file]);await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
 assert.equal(cleaned,1);assert(draw().texts.some(t=>String(t).includes('sample')));assert(updates>0);game.close();
});

test('shared uploader accepts multiple ROMs, surfaces errors, and skips duplicate copies',async()=>{
 const {uploadGameFiles}=await import('../dist/rom-upload.js');
 const a=new File(['a'],'a.nes'),b=new File(['b'],'b.sfc'),c=new File(['c'],'c.txt');
 const requests=[];
 const result=await uploadGameFiles([a,b,c],{fetcher:async(url,options)=>{requests.push(url);assert.equal(options.method,'POST');return Response.json({duplicate:url.includes('b.sfc')})}});
 assert.equal(requests.length,2);assert.equal(result.ok,1);assert.equal(result.skipped,1);assert.equal(result.failed,1);
});

test('private service upload requires a dedicated upload key, never browser credentials',async()=>{
 const f=fixture(),key='test-only-secret-value-32-characters-minimum';
 const env={BUCKET:f.bucket,MEGADIVE_SERVICE_UPLOAD_KEY:key};
 const service=(headers={},method='POST',bindings=env)=>handleMedia(new Request(origin+'/api/media/service/games?name=demo.nes',{method,body:method==='POST'?'example':undefined,headers}),bindings);
 assert.equal((await service()).status,403);
 assert.equal((await service({'X-MegaDive-Upload-Key':'wrong'})).status,403);
 assert.equal((await service({'X-MegaDive-Upload-Key':key},'POST',{BUCKET:f.bucket})).status,403);
 for(const headers of [{Origin:origin},{Cookie:'session=demo'},{'oai-authenticated-user-id':'demo'}])assert.equal((await service({'X-MegaDive-Upload-Key':key,...headers})).status,403);
 assert.equal((await service({'X-MegaDive-Upload-Key':key})).status,201);
 assert.equal((await (await service({'X-MegaDive-Upload-Key':key})).json()).duplicate,true);
 assert.equal((await service({'X-MegaDive-Upload-Key':key},'DELETE')).status,404);
 assert.equal(f.files.size,1);
});

test('gateway upload key is independently scoped and preserves existing imports',async()=>{
 const f=fixture(),old='old-test-import-key-32-characters-minimum',gateway='gateway-test-key-32-characters-minimum';
 const env={BUCKET:f.bucket,MEGADIVE_SERVICE_UPLOAD_KEY:old,MEGADIVE_GATEWAY_UPLOAD_KEY:gateway};
 const req=(key,headers={})=>handleMedia(new Request(origin+'/api/media/service/games?name=fixture.nes',{method:'POST',body:'test',headers:{'X-MegaDive-Upload-Key':key,...headers}}),env);
 assert.equal((await req('wrong')).status,403);
 assert.equal((await req(gateway,{Origin:origin})).status,403);
 assert.equal((await req(gateway)).status,201);
 assert.equal((await (await req(old)).json()).duplicate,true);
 assert.equal(f.files.size,1);
});
