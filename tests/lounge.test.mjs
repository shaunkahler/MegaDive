import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld,disposeWorld} from '../dist/world-layout.js';
import {seatedPose,standingPose,saveStandingPose,rotateXZ,hitFurniture,fitMediaPose,seatedMediaPose} from '../dist/lounge.js';
import {layoutWheel,wheelHit} from '../dist/radial-menu.js';
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const chair={id:'test',label:'Couch',eye:[4,1.29,-3],stand:[4,0,-4],center:[4,.7,-3],yaw:1.1,half:[.5,.4,.5],cue:[4,1.2,-3]};
function head(p,viewer,base){const [dx,dz]=rotateXZ(viewer.position[0],viewer.position[2],p.yaw);return [p.x+dx,p.y+viewer.position[1]+base,p.z+dz]}
function ray(origin,point){let d=point.map((v,i)=>v-origin[i]),length=Math.hypot(...d);return {o:origin,d:d.map(v=>v/length)}}
test('seating anchors a desktop or offset tracked headset at the actual eye position',()=>{
 for(const [viewer,base] of [[{position:[0,1.68,0],heading:0},0],[{position:[.4,1.72,-.35],heading:-.9},0],[{position:[.18,-.30,.7],heading:.6},1.65]]){
  const p=seatedPose(chair,viewer,base);head(p,viewer,base).forEach((n,i)=>near(n,chair.eye[i]));near(p.yaw+viewer.heading,chair.yaw);
  const q=standingPose(chair,p,viewer),h=head(q,viewer,base);near(h[0],chair.stand[0]);near(h[2],chair.stand[2]);near(q.y,0);near(q.yaw,p.yaw);
  const leaning={...viewer,position:[viewer.position[0]+.2,viewer.position[1]-.1,viewer.position[2]]};near(Math.hypot(head(p,leaning,base)[0]-chair.eye[0],head(p,leaning,base)[2]-chair.eye[2]),.2);
 }
 assert.deepEqual(saveStandingPose(chair,{x:0,z:0,y:-.6,yaw:0,pitch:.4}),{x:4,y:0,z:-4,yaw:1.1,pitch:0});
});
test('couches and benches have reachable cushions, distinct TV targets, and safe egress from static scenery',()=>{
 for(const id of ['coast','studio']){
  const w=makeWorld(id);assert(w.seats.length>=2&&w.televisions.length>=1);
  for(const s of w.seats){
   assert(!w.blocks.some(([x,z,r])=>Math.hypot(s.stand[0]-x,s.stand[2]-z)<r+.24),s.id+' has blocked egress');
   const origin=[s.stand[0],1.68,s.stand[2]],hit=hitFurniture(w,ray(origin,s.center));assert.equal(hit?.kind,'seat');assert.equal(hit?.target.id,s.id);
  }
  for(const tv of w.televisions){const origin=[tv.pose.x+Math.sin(tv.yaw)*3,tv.pose.y,tv.pose.z+Math.cos(tv.yaw)*3];assert.equal(hitFurniture(w,ray(origin,tv.center))?.target.id,tv.id)}
  disposeWorld(w)
 }
 const w=makeWorld('blank');assert.equal(w.seats.length,0);assert.equal(w.televisions.length,0);disposeWorld(w);
});
test('furniture targets honor directional rays and maximum seat/TV reach',()=>{
 const w={seats:[chair],televisions:[]};assert.equal(hitFurniture(w,ray([4,.7,7],chair.center)),null);assert.equal(hitFurniture(w,ray([4,1.68,-4],chair.center))?.target.id,'test');assert.equal(hitFurniture(w,{o:[4,1.68,-4],d:[0,1,0]}),null);
});
test('only the seated radial menu adds Stand up; it remains an ordinary angular target',()=>{
 assert(!layoutWheel('home').items.some(i=>i.id==='wheel-action:stand'));
 const m=layoutWheel('home',{seated:true}),s=m.items.find(i=>i.id==='wheel-action:stand');assert(s&&s.color);assert.equal(wheelHit(m,s.x,s.y),s.id)
});
test('seated summon is in front at eye height and media fits the CRT aperture',()=>{
 const p=seatedMediaPose([4,1.29,1],Math.PI/2);near(p.x,1.1);near(p.y,1.29);near(p.z,1);
 const tv={x:0,y:1.25,z:1,w:1.58,h:.74,frameWidth:1.58,frameHeight:.74};
 for(const [w,h] of [[1920,1080],[1920,800],[640,480],[500,900]]){const p=fitMediaPose(tv,w,h);assert(p.w<=1.58+1e-6&&p.h<=.74+1e-6);near(p.w/p.h,w/h)}
 const free=fitMediaPose({w:3,h:1.5},1920,1080);near(free.w,3);near(free.h,1.6875)
});
