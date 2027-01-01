import test from 'node:test';
import assert from 'node:assert/strict';
import {onlineItemURL,readOnline,removeOnline} from '../dist/library-client.js';

test('legacy and current workers receive unescaped game slot separators and ETags',async()=>{
 const entry={id:'262144/0000',name:'Example.nes',kind:'game',etag:'a+b',size:3};
 const expected='/api/media/games/262144/0000?etag=a%2Bb';
 assert.equal(onlineItemURL(entry),expected);
 const calls=[];
 const fetcher=async(path,options)=>{
  calls.push([path,options.method||'GET']);
  assert.equal(path,expected);
  return options.method==='DELETE'?Response.json({ok:true}):new Response('rom');
 };
 assert.equal(await (await readOnline(entry,{fetcher})).text(),'rom');
 await removeOnline(entry,fetcher);
 assert.deepEqual(calls,[[expected,'GET'],[expected,'DELETE']]);
});

test('stale ROM slot is never downloaded or removed through an unchecked alternate route',async()=>{
 const entry={id:'262144/0000',name:'Example.nes',etag:'stale'};
 let calls=0;
 const fetcher=async()=>{calls++;return Response.json({error:'Library changed; refresh and try again.'},{status:409})};
 await assert.rejects(readOnline(entry,{fetcher}),/Library changed/);
 await assert.rejects(removeOnline(entry,fetcher),/Library changed/);
 assert.equal(calls,2);
});

test('video stream IDs remain encoded for the items route',()=>{
 assert.equal(onlineItemURL({id:'v/abc-def-123',kind:'video'}),'/api/media/items/v%2Fabc-def-123');
});
