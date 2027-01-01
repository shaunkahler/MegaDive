import test from 'node:test';
import assert from 'node:assert/strict';
import {WorldCatalog} from '../dist/platform-core.js';
import {createActivityUI} from '../dist/activity-ui.js';
import {createCircuit} from '../dist/arcade-circuit.js';
import {createMediaScreen,mediaURL} from '../dist/media-screen.js';
const uiWith=()=>{const notices=[];const ui=createActivityUI(new WorldCatalog(),{draw(){},summon(){},hide(){},notify:s=>notices.push(s)});return {ui,notices}};
test('timer keeps counting while a game is focused and reports completion',()=>{
 const {ui,notices}=uiWith();
 ui.open('md.timer');ui.action('act:timer-start');const timer=ui.active();timer.end=Date.now()-10;
 ui.open('md.grid');ui.action('act:cell:0');ui.tick('activity');
 assert.equal(timer.remaining,0);assert(notices.includes('Timer complete'));assert.equal(ui.active().cells[0],'X');
 ui.park();ui.open('md.grid');assert.equal(ui.active().cells[0],'X');
 ui.close();assert(!ui.running().some(s=>s.id==='md.grid'));assert(ui.running().some(s=>s.id==='md.timer'))
});
test('session cap protects current focus and closing releases a slot',()=>{
 const {ui}=uiWith();
 for(const id of ['md.timer','md.notes','md.prompt','md.grid'])ui.open(id);
 assert.throws(()=>ui.open('md.tv'),/limit/);assert.equal(ui.active().app.id,'md.grid');
 ui.close('md.notes');ui.open('md.tv');assert.equal(ui.running().length,4);
});
test('arcade loads on activation and state survives suspend; close starts new run',async()=>{
 const {ui}=uiWith();ui.open('md.arcade');assert.equal(ui.active().module,null);
 for(let i=0;i<20&&!ui.active().module;i++)await new Promise(r=>setTimeout(r,5));
 assert(ui.active().module);ui.action('act:cell:1');assert.equal(ui.active().module.snapshot().moves,1);
 ui.park();ui.open('md.arcade');assert.equal(ui.active().module.snapshot().moves,1);
 ui.close();ui.open('md.arcade');
 for(let i=0;i<20&&!ui.active().module;i++)await new Promise(r=>setTimeout(r,5));
 assert.equal(ui.active().module.snapshot().moves,0)
});
test('circuit can be completed and rejects illegal moves',()=>{
 const g=createCircuit();assert.equal(g.move(35),false);
 for(const i of [1,2,3,4,5,11,10,16,22,21,15]){if(i===15)assert.equal(g.move(i),false);else assert(g.move(i))}
 for(const i of [27,33,32,31,30,24,18,12,13,14,13,12,18,24,30,31,32,33,34,35])assert(g.move(i),String(i));
 assert.equal(g.snapshot().done,true);assert.equal(g.snapshot().left,0)
});
test('media screen allocates a decoder only when started, validates direct HTTPS and releases it on stop',async()=>{
 let created=0,set=0,clear=0,closed=0,video;const h={
  native:true,createVideo(){created++;video={paused:true,addEventListener(){},play(){this.paused=false;return Promise.resolve()},pause(){this.paused=true},removeAttribute(){closed++},load(){}};return video},
  createCanvas:()=>({getContext:()=>({fillRect(){},fillText(){},drawImage(){}})}),
  pose:()=>({x:0,y:0,z:0,w:3,h:1.5,visible:true}),browserFocused:()=>false,place(){},set(){set++},clear(){clear++},dirty(){},stopBrowser(){closed++},openBrowser(){},openTV(){}
 };
 const m=createMediaScreen(h);assert.equal(created,0);assert.throws(()=>mediaURL('http://example.org/a.mp4'));assert.throws(()=>m.playURL('https://youtube.com/watch?v=x'),/YouTube/);
 m.playURL('https://example.org/a.mp4');assert.equal(created,1);assert.equal(set,1);assert.equal(m.status().paused,false);
 m.toggle();assert.equal(video.paused,true);m.pinBrowser();assert.equal(closed,1);assert.equal(m.kind(),'browser');m.stop();assert.equal(closed,2);assert.equal(m.kind(),'');assert(clear>=3)
 const canvas={width:640,height:480};m.showCanvas(canvas,'game');assert.equal(m.kind(),'game');assert.equal(created,1);m.showCanvas(canvas,'music');assert.equal(m.kind(),'music');m.stop();assert.equal(m.kind(),'')
});
