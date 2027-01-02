import test from 'node:test';
import assert from 'node:assert/strict';
import {InputRouter,PAD,XR_PRESETS,XR_CONTROLS,normalizeXRBindings,thumbrestTouched,xrPad,xrNeutral,xrGameNeutral,xrWorldNeutral,keyboardPad,standardPad} from '../dist/input-router.js';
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
 game.action('rom',f);recv({type:'hello'});assert.equal(commands[0][0],'init');recv({type:'ready'});assert.equal(router.owner,'md.retro');router.sample(0,true);router.sample(16);game.park();assert.equal(router.owner,null);assert(commands.some(c=>c[0]==='input'&&c[1].mask===0));assert.equal(commands.at(-1)[1].playing,false);game.close();assert.equal(closed,true)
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

test('right-stick-free profile ignores drifting axes and a stuck right click; Start uses left click',()=>{
 const gp=(side,axes,pressed=[])=>({handedness:side,profiles:['oculus-touch-v3'],gamepad:{axes,buttons:Array.from({length:7},(_,i)=>({pressed:pressed.includes(i),value:pressed.includes(i)?1:0}))}});
 const left=gp('left',[0,0,0,0]),right=gp('right',[0,0,.99,-.91],[3]);
 assert.equal(xrGameNeutral(left,right,XR_PRESETS.accessible),true);
 assert.equal(xrPad(left,right,XR_PRESETS.accessible),0);
 assert.equal(xrGameNeutral(left,right,XR_PRESETS.standard),false);
 assert.equal(xrPad(gp('left',[0,0,0,0],[3]),right,XR_PRESETS.accessible),1<<PAD.START);
 assert.equal(xrWorldNeutral(left,right,'rest'),true);
 assert.equal(xrWorldNeutral(left,right,'click'),true);
 assert.equal(xrWorldNeutral(left,right,'snap'),false);
 assert.equal(xrGameNeutral(left,gp('right',[0,0,.9,0],[1,3]),XR_PRESETS.accessible),false);
});
test('thumb rest is detected only for known Touch profile, is remappable, and is not bound by default',()=>{
 const input={profiles:['meta-quest-touch-plus'],gamepad:{axes:[0,0,0,0],buttons:Array.from({length:7},(_,i)=>({touched:i===6,pressed:false,value:0}))}};
 assert.equal(thumbrestTouched(input),true);
 assert.equal(thumbrestTouched({...input,profiles:['generic-trigger-squeeze-thumbstick']}),false);
 assert.equal(xrPad(null,input,XR_PRESETS.accessible),0);
 const custom={...XR_PRESETS.accessible,rightRest:PAD.R2};
 assert.equal(xrPad(null,input,custom),1<<PAD.R2);assert.equal(xrGameNeutral(null,input,custom),false);
 assert.deepEqual(normalizeXRBindings(custom),custom);
 assert.equal(normalizeXRBindings({...custom,rightGrip:PAD.START}),null);
 assert.equal(normalizeXRBindings({...custom,rightRest:16}),null);
 assert.equal(normalizeXRBindings({...custom,rightRest:1.5}),null);
 assert.equal(normalizeXRBindings({}),null);
});
test('controller settings use actual shared binding config; presets and remap stay inside panel zones',()=>{
 let bindings={...XR_PRESETS.standard};const zones=[];
 const game=retro({owner:'md.retro',input:new InputRouter(),update(){},controls:{get:()=>({...bindings}),set:v=>bindings=normalizeXRBindings(v)}});
 const surface={txt(){},sub(){},footer(){},roundRect(){},croppedText(){},btn:(id,label,x,y,w,h)=>zones.push({id,label,x,y,w,h})};
 game.action('controls');game.draw(surface);
 assert.equal(zones.length,XR_CONTROLS.length+3);assert(zones.every(z=>z.x>=0&&z.y>=85&&z.x+z.w<=1080&&z.y+z.h<580));
 game.action('preset:accessible');assert.deepEqual(bindings,XR_PRESETS.accessible);
 game.action('remap:rightRest');zones.length=0;game.draw(surface);assert(zones.some(z=>z.id==='module:bind:12'));assert(zones.some(z=>z.id==='module:bind:-1'));
 game.action('bind:12');assert.equal(bindings.rightRest,PAD.L2);game.action('controls-done')
});

test('flat game presents the existing isolated frame and returns to the same paused runtime',async()=>{
 const input=new InputRouter(),messages=[],visibility=[];let recv,loads=0,closed=0;
 const game=retro({owner:'md.retro',input,immersive:()=>false,phoneLayout:()=>false,update(){},isolate(path,cb){
  loads++;recv=cb;return{send:(...args)=>messages.push(args),presentGame:show=>{visibility.push(show);return show},close(){closed++}}
 }});
 game.action('rom',{name:'test.md',size:12});recv({type:'hello'});recv({type:'ready'});
 assert.equal(input.owner,'md.retro');assert.equal(game.phoneMedia().direct,true);
 assert.equal(visibility.at(-1),true);
 assert.deepEqual(messages.at(-1),['mode',{playing:true,direct:true}]);
 input.sample(0,true);input.sample(16,false);
 assert.deepEqual(messages.at(-1),['input',{mask:16}]);
 input.release();
 assert.equal(game.phoneMedia().mode,'ready');assert.equal(game.phoneMedia().direct,false);
 assert.equal(visibility.at(-1),false);
 assert.deepEqual(messages.at(-1),['mode',{playing:false,direct:false}]);
 game.action('capture');assert.equal(loads,1);assert.equal(closed,0);
 game.close();assert.equal(closed,1)
});

test('immersive emulation waits for first real frame and keeps spatial frames instead of flat iframe',()=>{
 const input=new InputRouter(),messages=[],visibility=[];let recv;
 const game=retro({owner:'md.retro',input,immersive:()=>true,phoneLayout:()=>false,update(){},isolate(path,cb){
  recv=cb;return {send:(...args)=>messages.push(args),presentGame:show=>{visibility.push(show);return show},close(){}}
 }});
 game.action('rom',{name:'test.md',size:12});recv({type:'hello'});recv({type:'ready'});
 // Waiting for first frame: emulator is asked to play so it renders, but input is not captured yet.
 assert.equal(input.owner,null);
 assert.equal(game.gameStatus().stage,'waiting-frame');
 assert(!visibility.includes(true));
 assert.deepEqual(messages.at(-1),['mode',{playing:true,direct:false,immersive:true}]);
 recv({type:'frame',image:{width:320,height:224,close(){}}});
 assert.equal(input.owner,'md.retro');assert.equal(game.phoneMedia().direct,false);
 assert.equal(game.gameStatus().stage,'running');
 assert(!visibility.includes(true));assert.deepEqual(messages.at(-1),['mode',{playing:true,direct:false,immersive:true}]);
 game.close();
});
