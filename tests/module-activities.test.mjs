import test from 'node:test';
import assert from 'node:assert/strict';
import {InputRouter,PAD,xrPad,xrNeutral,keyboardPad,standardPad} from '../dist/input-router.js';
import {ActivityModules} from '../dist/activity-modules.js';
import {createActivity as retro,validateROM} from '../dist/retro-activity.js';
import {createActivity as soundcloud,soundcloudURL} from '../dist/soundcloud-activity.js';
import {createIsolatedRuntime} from '../dist/isolated-runtime.js';
import {createSoundCloudWidget,WIDGET_ORIGIN} from '../dist/soundcloud-widget.js';

test('exclusive input focus waits for neutral, sends releases, and gates world movement on exit',()=>{
 const events=[],router=new InputRouter(owner=>events.push(owner)),masks=[];
 router.capture('md.retro',v=>masks.push(v),()=>events.push('paused'));
 assert.equal(router.worldReady(true),false);
 router.sample(1,false);router.sample(1,false);assert.deepEqual(masks,[]);
 router.sample(0,true);router.sample(16);router.sample(16);router.sample(17);
 assert.throws(()=>router.capture('other',()=>{}));
 assert.equal(router.release('other'),false);router.release('md.retro');
 assert.deepEqual(masks,[16,17,0]);assert.deepEqual(events,['md.retro','paused',null]);
 assert.equal(router.worldReady(false),false);assert.equal(router.worldReady(true),true)
});
test('Quest controller mapping reserves right grip and maps sticks, buttons, and triggers',()=>{
 const gp=(axes,pressed)=>({gamepad:{axes,buttons:Array.from({length:6},(_,i)=>({pressed:pressed.includes(i),value:pressed.includes(i)?1:0}))}});
 const l=gp([0,0,-.8,.8],[0,1,4]),r=gp([0,0,0,0],[0,1,3,4,5]);
 assert.equal(xrPad(l,r),[PAD.LEFT,PAD.DOWN,PAD.L,PAD.R,PAD.SELECT,PAD.START,PAD.A,PAD.B,PAD.X].reduce((a,b)=>a|(1<<b),0));
 assert.equal(xrNeutral([l,r]),false);assert.equal(xrNeutral([gp([0,0,0,0],[])]),true);
 assert.equal(keyboardPad(new Set(['w','z'])),(1<<PAD.UP)|(1<<PAD.B));
 assert.equal(standardPad({mapping:'standard',axes:[0,0],buttons:[{pressed:true}]}),1<<PAD.B);
});
test('trusted module lifecycle loads lazily, parks, restores, and forbids unregistered executable modules',async()=>{
 const events=[],m=new ActivityModules({update:()=>events.push('draw')},{'md.test':async()=>({createActivity:()=>({focus(){events.push('focus')},park(){events.push('park')},close(){events.push('close')},action(s){return s},draw(){}})})});
 assert.equal(m.open('bad.script'),false);assert.equal(m.open('md.test'),true);await m.get('md.test').ready;
 assert.equal(await m.action('md.test','a'),'a');m.park('md.test');await assert.rejects(m.action('md.test','b'));m.open('md.test');m.close('md.test');
 assert.deepEqual(events,['focus','draw','park','focus','close'])
});
test('closing during lazy import never mounts a stale module',async()=>{
 let resolve,created=0;const m=new ActivityModules({update(){}},{'md.test':()=>new Promise(r=>resolve=r)});
 m.open('md.test');const ready=m.get('md.test').ready;await Promise.resolve();m.close('md.test');resolve({createActivity(){created++}});await ready;assert.equal(created,0)
});
test('retro activity validates files, captures input, pauses on park, closes frames',async()=>{
 let recv,closed=false;const commands=[],router=new InputRouter(),f={name:'test.gba',size:12};
 const game=retro({owner:'md.retro',input:router,update(){},isolate:(path,cb)=>{recv=cb;return {send:(...a)=>commands.push(a),close(){closed=true}}}});
 assert.equal(validateROM(f),'gba');assert.throws(()=>validateROM({name:'test.zip',size:12}));assert.throws(()=>validateROM({name:'x.nes',size:17*1024*1024}));
 game.action('rom',f);recv({type:'hello'});assert.equal(commands[0][0],'init');recv({type:'ready'});game.action('capture');router.sample(0,true);router.sample(16);game.park();assert.equal(router.owner,null);assert(commands.some(c=>c[0]==='input'&&c[1].mask===0));assert.equal(commands.at(-1)[1].playing,false);game.close();assert.equal(closed,true)
});
test('SoundCloud uses public URLs and parks without stopping; close tears down playback',()=>{
 const events=[];let recv;const audio=soundcloud({update(){},soundcloud:(link,volume,cb)=>{recv=cb;events.push(link);return {send:(...a)=>events.push(a),show:v=>events.push(v),close:()=>events.push('closed')}}});
 assert.throws(()=>soundcloudURL('https://soundcloud.com.evil.test/u/x'));assert.throws(()=>soundcloudURL('https://x@y@ soundcloud.com/u/x'));assert.equal(soundcloudURL('https://soundcloud.com/u/x?secret_token=x'),'https://soundcloud.com/u/x');
 audio.action('edit:url','https://soundcloud.com/artist/track');audio.action('load');recv({type:'ready'});audio.action('play');recv({type:'playing',playing:true});audio.park();assert.equal(audio.phase(),'background');assert.equal(events.at(-1),false);audio.close();assert.equal(events.at(-1),'closed')
});
function fakeDOM(){const posts=[],listeners=new Map(),attrs={};const frame={contentWindow:{postMessage:(...args)=>posts.push(args)},setAttribute:(k,v)=>attrs[k]=v,classList:{toggle(){}},remove(){}};return {posts,listeners,attrs,frame,doc:{createElement:()=>frame,body:{appendChild(){}}},win:{addEventListener:(k,f)=>listeners.set(k,f),removeEventListener:k=>listeners.delete(k)}}}
test('isolated emulator requires exact source and opaque origin; frame is denied same-origin privilege',()=>{
 const h=fakeDOM(),received=[],f=createIsolatedRuntime('./retro-frame.html',m=>received.push(m),h.doc,h.win),receive=h.listeners.get('message'),data={protocol:'md-module-v1',type:'hello'};
 assert.equal(h.attrs.sandbox,'allow-scripts');receive({source:{},origin:'null',data});receive({source:h.frame.contentWindow,origin:'https://fake.test',data});receive({source:h.frame.contentWindow,origin:'null',data});assert.equal(received.length,1);f.close();assert.equal(h.listeners.size,0)
});
test('SoundCloud adapter verifies source and origin, subscribes on ready, and sends bounded commands only',()=>{
 const h=fakeDOM(),events=[],f=createSoundCloudWidget('https://soundcloud.com/a/b',70,m=>events.push(m),h.doc,h.win),receive=h.listeners.get('message'),data=JSON.stringify({method:'ready'});
 receive({origin:WIDGET_ORIGIN,source:{},data});receive({origin:'null',source:h.frame.contentWindow,data});assert.equal(events.length,0);
 receive({origin:WIDGET_ORIGIN,source:h.frame.contentWindow,data});assert.equal(events[0].type,'ready');
 f.send('play');assert.deepEqual(JSON.parse(h.posts.at(-1)[0]),{method:'play'});assert.equal(h.posts.at(-1)[1],WIDGET_ORIGIN);
 f.send('arbitrary');assert.equal(JSON.parse(h.posts.at(-1)[0]).method,'play');f.close();assert.equal(h.listeners.size,0)
});
