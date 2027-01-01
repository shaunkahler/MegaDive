import test from 'node:test';
import assert from 'node:assert/strict';
import {handleGatewayMedia,gatewayConfigured} from '../worker/storage-gateway.js';
import {handleHostedMedia} from '../worker/hosted-media.js';
import {handleMedia} from '../worker/media.js';

const origin='https://app.example';
const env={MEGADIVE_STORAGE_URL:'https://gateway.example',MEGADIVE_STORAGE_KEY:'test-gateway-key-value'};

function mockGateway(handler){
 const calls=[];
 const fetcher=async(url,opts={})=>{
  calls.push({url:String(url),method:opts.method||'GET',key:opts.headers?.get?.('X-MegaDive-Key')||opts.headers?.['X-MegaDive-Key'],body:opts.body});
  return handler(String(url),opts);
 };
 return {calls,fetcher};
}

test('gateway secrets stay server-side and list maps slot files onto shelf items',async()=>{
 assert.equal(gatewayConfigured({}),false);
 const {calls,fetcher}=mockGateway(async url=>{
  assert.equal(url,'https://gateway.example/api/files');
  return Response.json({files:[{id:'262144/0000',name:'Quest.nes',size:4,etag:'a+b'}],used:4,capacity:1073741824});
 });
 const response=await handleGatewayMedia(new Request(origin+'/api/media/items'),env,fetcher);
 const data=await response.json();
 assert.equal(response.status,200);
 assert.equal(data.items[0].id,'262144/0000');
 assert.equal(data.items[0].kind,'game');
 assert.equal(data.items[0].system,'NES');
 assert.equal(data.canDelete,false);
 assert.equal(data.videos,false);
 assert.equal(calls[0].key,env.MEGADIVE_STORAGE_KEY);
 assert.equal(JSON.stringify(data).includes(env.MEGADIVE_STORAGE_KEY),false);
});

test('download keeps the slot slash and encodes the etag',async()=>{
 const {calls,fetcher}=mockGateway(async url=>{
  assert.equal(url,'https://gateway.example/api/files/262144/0000?etag=a%2Bb');
  return new Response('rom',{headers:{'Content-Type':'application/octet-stream',ETag:'a+b'}});
 });
 const response=await handleGatewayMedia(new Request(origin+'/api/media/games/262144/0000?etag=a%2Bb'),env,fetcher);
 assert.equal(await response.text(),'rom');
 assert.equal(calls[0].key,env.MEGADIVE_STORAGE_KEY);
});

test('supported ROM uploads go to the gateway and videos stay local',async()=>{
 const {calls,fetcher}=mockGateway(async(url,opts)=>{
  assert.equal(url,'https://gateway.example/api/files?name=Quest.nes');
  assert.equal(opts.method,'POST');
  return Response.json({item:{id:'262144/0001',name:'Quest.nes',size:3,etag:'z'}},{status:201});
 });
 const upload=await handleGatewayMedia(new Request(origin+'/api/media/games?name=Quest.nes',{method:'POST',body:'rom',headers:{'X-MegaDive-Library':'1','Sec-Fetch-Site':'same-origin'}}),env,fetcher);
 assert.equal(upload.status,201);
 assert.equal((await upload.json()).item.name,'Quest.nes');
 const video=await handleGatewayMedia(new Request(origin+'/api/media/uploads?name=Clip.mp4',{method:'POST',headers:{'X-MegaDive-Library':'1','Sec-Fetch-Site':'same-origin','Content-Type':'application/json'},body:JSON.stringify({size:12})}),env,fetcher);
 assert.equal(video.status,404);
 assert.equal(calls.length,1);
 const removed=await handleGatewayMedia(new Request(origin+'/api/media/games/262144/0001',{method:'DELETE',headers:{'X-MegaDive-Library':'1','Sec-Fetch-Site':'same-origin'}}),env,fetcher);
 assert.equal(removed.status,405);
});

test('hosted media uses the gateway only when secrets are set and never calls rotate or revoke',async()=>{
 const {calls,fetcher}=mockGateway(async()=>Response.json({items:[]}));
 const missing=await handleHostedMedia(new Request(origin+'/api/media/games'),{},fetcher);
 assert.equal(missing.status,503);
 const listed=await handleHostedMedia(new Request(origin+'/api/media/games'),env,fetcher);
 assert.equal(listed.status,200);
 assert.equal(calls.some(call=>/\/api\/key\/(rotate|revoke)/.test(call.url)),false);
});

test('Sites media routes still talk to the R2 bucket handler',async()=>{
 const files=new Map();
 const bucket={
  async list({prefix}){return {objects:[...files.values()].filter(e=>e.key.startsWith(prefix)),truncated:false}},
  async head(key){return files.get(key)||null},
  async get(key){const e=files.get(key);return e?{...e,body:e.bytes}:null},
  async put(key,bytes,opts={}){const body=typeof bytes==='string'?new TextEncoder().encode(bytes):bytes;const e={key,size:body.byteLength??body.length,etag:'e',customMetadata:opts.customMetadata,bytes:body};files.set(key,e);return e},
  async delete(key){files.delete(key)}
 };
 const put=await handleMedia(new Request(origin+'/api/media/games?name=Site.nes',{method:'POST',body:'rom',headers:{Origin:origin,'X-MegaDive-Library':'1'}}),{BUCKET:bucket});
 assert.equal(put.status,201);
 const listed=await handleMedia(new Request(origin+'/api/media/games'),{BUCKET:bucket});
 assert.equal((await listed.json()).items[0].name,'Site.nes');
});
