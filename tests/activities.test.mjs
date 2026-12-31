import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ActivityRegistry,manifestSpec,registrySpec,endpointURL,initialInputs,requestSpec,executeRequest,fetchManifest,DEFAULT_PINS} from '../dist/activity-core.js';
import {WorldCatalog} from '../dist/platform-core.js';
import {createActivityUI} from '../dist/activity-ui.js';
const sample=name=>JSON.parse(fs.readFileSync(new URL('../examples/'+name+'.activity.json',import.meta.url)));
const reply=body=>new Response(JSON.stringify(body),{status:200,headers:{'Content-Type':'application/json'}});
test('manifest validates data-only card and board, ignoring executable properties',()=>{
 const raw=sample('echo');raw.script='alert(1)';raw.surface.actions[0].onClick='eval(1)';
 const v=manifestSpec(raw);assert.equal(v.id,'example.echo');assert(!('script' in v));assert(!('onClick' in v.surface.actions[0]));
 assert.equal(manifestSpec(sample('board')).surface.board.initial.length,16);
 assert.throws(()=>manifestSpec({...raw,id:'md.timer'}),/ID/);
 raw.surface.actions[0].input=['files'];assert.throws(()=>manifestSpec(raw),/unknown input/);
 const b=sample('board');b.surface.board.rows=40;assert.throws(()=>manifestSpec(b),/Board/);
});
test('endpoint validation denies loopback, IP addresses, non-HTTPS, redirects disguised as URL credentials and secret query strings',()=>{
 for(const u of ['http://api.example.com/','https://127.0.0.1/','https://[::1]/','https://localhost/','https://foo.local/','https://10.1.2.3/','https://user:secret@api.example.com/','https://api.example.com:444/','https://api.example.com/?key=secret','https://api.example.com/#secret','https://2130706433/','https://127.1/'])assert.throws(()=>endpointURL(u),undefined,u);
 assert.equal(endpointURL('https://api.example.com/echo'),'https://api.example.com/echo');
});
test('a request contains only declared inputs; no cookies, referrer, bridge token or redirected destination',async()=>{
 const m=manifestSpec(sample('echo')),req=requestSpec(m,'ask',{prompt:'Hello',private:'never',bridgeToken:'never'});
 assert.deepEqual(JSON.parse(req.opts.body),{prompt:'Hello'});assert.equal(req.opts.credentials,'omit');assert.equal(req.opts.redirect,'error');assert.equal(req.opts.referrerPolicy,'no-referrer');assert.equal(req.opts.mode,'cors');assert(!('Authorization' in req.opts.headers));
 const calls=[],result=await executeRequest(m,req,async(url,opts)=>{calls.push({url,opts});return reply({answer:'Hi',other:'ignore'})});
 assert.equal(calls[0].url,'https://api.example.com/echo');assert.equal(result.output,'Hi');
 assert.throws(()=>requestSpec(m,'ask',{prompt:''}),/Complete Prompt/);
 assert.throws(()=>requestSpec(m,'ask',{prompt:'x'.repeat(1001)}),/too long/);
});
test('board selection becomes algebraic coordinates and validated JSON updates board only',async()=>{
 const m=manifestSpec(sample('board')),req=requestSpec(m,'move',initialInputs(m),[0,5]);
 assert.deepEqual(JSON.parse(req.opts.body),{from:'a4',to:'b3'});
 const board=Array(16).fill('');board[5]='●';
 assert.deepEqual(await executeRequest(m,req,async()=>reply({message:'Moved',cells:board})),{output:'Moved',cells:board});
 await assert.rejects(executeRequest(m,req,async()=>reply({message:'Moved',cells:['x']})),/invalid board/);
});
test('GET request builds only user-declared query; response must be bounded JSON',async()=>{
 const raw=sample('echo');raw.endpoints[0].method='GET';
 const m=manifestSpec(raw),req=requestSpec(m,'ask',{prompt:'a+b & c',secret:'no'});
 assert.equal(new URL(req.url).searchParams.get('prompt'),'a+b & c');assert.equal(new URL(req.url).searchParams.has('secret'),false);assert.equal(req.opts.body,undefined);
 await assert.rejects(executeRequest(m,req,async()=>new Response('<html>',{headers:{'Content-Type':'text/html'}})),/JSON/);
 await assert.rejects(executeRequest(m,req,async()=>reply({answer:'a'.repeat(70000)})),/too large/);
 await assert.rejects(executeRequest(m,req,async()=>new Response('{}',{status:401,headers:{'Content-Type':'application/json'}})),/HTTP 401/);
});
test('URL install fetches manifest data without credentials and validates it before review',async()=>{
 const m=await fetchManifest('https://example.com/test.json',async(url,opts)=>{assert.equal(opts.credentials,'omit');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');return reply(sample('echo'))});
 assert.equal(m.id,'example.echo');
 await assert.rejects(fetchManifest('https://example.com/test.json',async()=>reply({format:'wrong'})),/Invalid activity/);
});
test('registry preserves local installation, pinned shortcuts and notes through catalog reload; upgrades need no world changes',()=>{
 const c=new WorldCatalog(),before=c.current.revision,r=new ActivityRegistry(()=>c.state.activities,s=>c.setActivities(s));
 assert.deepEqual(r.state.pinned,DEFAULT_PINS);r.pin('md.timer');r.install(sample('echo'));r.pin('example.echo');r.saveNote('Private note');
 const restored=new WorldCatalog(c.snapshot()),rr=new ActivityRegistry(()=>restored.state.activities,s=>restored.setActivities(s));
 assert.equal(rr.get('example.echo').version,'1.0.0');assert(rr.state.pinned.includes('example.echo'));assert.equal(rr.state.note,'Private note');assert.equal(restored.current.revision,before);
 rr.remove('example.echo');assert(!rr.get('example.echo'));assert(!rr.state.pinned.includes('example.echo'));
 const old=c.snapshot();delete old.activities;assert.deepEqual(new WorldCatalog(old).state.activities.pinned,DEFAULT_PINS);
 assert.equal(registrySpec({installed:[{format:'bad'}]}).installed.length,0);
});
test('activity lifecycle review, explicit POST confirmation and cancellation',async()=>{
 const c=new WorldCatalog();let mode='',calls=0,wire;
 const ui=createActivityUI(c,{draw(){},summon:m=>mode=m,hide(){mode='hidden'},notify(){},edit(){},system(){},fetch:async(url,opts)=>{calls++;wire=opts;return new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}))}});
 ui.previewInstall(sample('echo'));assert.equal(mode,'activity-install');assert(!ui.registry.get('example.echo'));ui.action('act:install');assert(ui.registry.get('example.echo'));
 ui.open('example.echo');assert.equal(mode,'activity');assert.equal(calls,0);
 ui.editorSubmit({kind:'activityField',data:{appId:'example.echo',key:'prompt'},value:'hello'});
 ui.action('act:request:ask');assert.equal(mode,'activity-confirm');assert.equal(calls,0);
 ui.action('act:request-cancel');assert.equal(mode,'activity');assert.equal(calls,0);
 ui.action('act:request:ask');ui.action('act:request-send');assert.equal(calls,1);assert.equal(mode,'activity');
 ui.action('act:close');assert.equal(mode,'hidden');assert(wire.signal.aborted);assert.equal(ui.active(),null);
 await new Promise(r=>setImmediate(r));assert.equal(ui.active(),null);
});
test('all endpoints are reviewed and installation never calls API',()=>{
 const c=new WorldCatalog();let mode='',calls=0;
 const ui=createActivityUI(c,{draw(){},summon:m=>mode=m,notify(){},fetch(){calls++}});
 ui.previewInstall(sample('board'));ui.action('act:install');assert(!ui.registry.get('example.board'));ui.action('act:review-next');ui.action('act:install');assert(ui.registry.get('example.board'));assert.equal(calls,0);
});
