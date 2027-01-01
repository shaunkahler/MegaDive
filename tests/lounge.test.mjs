import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld,disposeWorld} from '../dist/world-layout.js';
import {seatedPose,standingPose,saveStandingPose,rotateXZ,hitFurniture,fitMediaPose,seatedMediaPose,fitGamePicture,frameTelevision,localPoint} from '../dist/lounge.js';
import * as THREE from '../dist/three.module.min.js';
import {screenRectFits} from '../dist/spatial-controls.js';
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
  const w=makeWorld(id);assert(w.seats.length>=1&&w.televisions.length>=1);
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

test('each lounge couch accepts a tap on either cushion or its middle and seats the player centrally',()=>{
 for(const id of ['coast','studio']){
  const w=makeWorld(id),couches=w.seats.filter(s=>s.label==='Couch');
  assert.equal(couches.length,1);const seat=couches[0];
  assert(seat.id.endsWith('-seat-center'));
  for(const dx of [-.7,0,.7]){
   const point=localPoint(seat.center[0],seat.center[2],seat.yaw,dx,seat.center[1],0);
   const origin=localPoint(seat.stand[0],seat.stand[2],seat.yaw,dx,1.68,0);
   assert.equal(hitFurniture(w,ray(origin,point))?.target.id,seat.id);
  }
  const p=seatedPose(seat),tv=w.televisions[0];
  near(p.x,seat.center[0]);near(p.y+1.68,tv.pose.y);
  disposeWorld(w);
 }
});

test('off-axis TV frame matches the real Three.js projection and stays clear of radio and controls',()=>{
 const pose={x:4,y:1.26,z:-3,yaw:.74,w:1.58,h:.74};
 for(const [width,height,limit,radio] of [
  [360,780,432,{left:157,top:26,width:200,height:242}],
  [320,650,356,{left:117,top:0,width:200,height:242}],
  [780,360,240,{left:577,top:0,width:200,height:200}],
  [360,780,432,null]
 ]){
  const blockers=[{left:8,top:8,width:116,height:40},radio].filter(Boolean);
  if(width>height&&radio)blockers.push({left:451,top:0,width:126,height:42});
  const rect=fitGamePicture(width,height,limit,blockers,pose.w/pose.h);
  assert(screenRectFits(rect,width,height));
  assert(rect.top+rect.height<=limit);
  for(const b of blockers)assert(rect.left+rect.width<=b.left||b.left+b.width<=rect.left||rect.top+rect.height<=b.top||b.top+b.height<=rect.top);
  const frame=frameTelevision(pose,rect,width,height);
  near(frame.player.y+1.68,pose.y);near(frame.player.yaw,pose.yaw);near(frame.player.pitch,0);
  const dx=frame.player.x-pose.x,dz=frame.player.z-pose.z;
  near(dx*Math.cos(pose.yaw)-dz*Math.sin(pose.yaw),0);
  assert(Math.hypot(dx,dz)<=2.70001);
  assert(2*Math.atan(Math.tan(frame.viewOffset.fov*Math.PI/360)*width/height)*180/Math.PI<=82.00001);
  // Project the actual screen corners using the same Three.js camera API.
  const cam=new THREE.PerspectiveCamera(frame.viewOffset.fov,width/height,.04,240);
  cam.position.set(frame.player.x,frame.player.y+1.68,frame.player.z);cam.rotation.set(0,frame.player.yaw,0);
  cam.setViewOffset(width,height,frame.viewOffset.x,frame.viewOffset.y,width,height);cam.updateMatrixWorld();
  const corners=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([x,y])=>{
   const v=new THREE.Vector3(pose.x+Math.cos(pose.yaw)*pose.w*x/2,pose.y+pose.h*y/2,pose.z-Math.sin(pose.yaw)*pose.w*x/2).project(cam);
   return [(v.x+1)*width/2,(1-v.y)*height/2];
  });
  near(Math.min(...corners.map(c=>c[0])),rect.left);near(Math.max(...corners.map(c=>c[0])),rect.left+rect.width);
  near(Math.min(...corners.map(c=>c[1])),rect.top);near(Math.max(...corners.map(c=>c[1])),rect.top+rect.height);
  near(frame.rect.left,rect.left);near(frame.rect.top,rect.top);near(frame.rect.width,rect.width);near(frame.rect.height,rect.height);
 }
});
