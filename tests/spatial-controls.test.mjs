import test from 'node:test';
import assert from 'node:assert/strict';
import {panelRayHit,summonPose,TurnController,turnAroundHead,DOCK_HEIGHT,DOCK_GAP} from '../dist/spatial-controls.js';
import {makeWorld,disposeWorld,WORLDS} from '../dist/world-layout.js';
const near=(a,b)=>assert(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('summoning places a panel directly ahead without relocating the player',()=>{
 const p={...summonPose([4,1.68,7],Math.PI/2,3),w:3.72,h:2.232};
 near(p.x,1);near(p.z,7);
 const h=panelRayHit(p,{o:[4,1.68,7],d:[-1,0,0]});near(h.x,540);near(h.y,324);near(h.t,3);assert(!h.dock);
 const dh=panelRayHit(p,{o:[4,1.68-p.h/2-DOCK_GAP-DOCK_HEIGHT/2,7],d:[-1,0,0]});assert(dh.dock);near(dh.y,56);
 assert.equal(panelRayHit({...p,visible:false},{o:[4,1.68,7],d:[-1,0,0]}),null);
 assert.equal(panelRayHit(p,{o:[0,1.68,7],d:[1,0,0]}),null);
});
test('rotated surface coordinates preserve left and right',()=>{
 const p={...summonPose([0,1.65,0],Math.PI/2,3),w:4,h:2};
 const h=panelRayHit(p,{o:[0,1.65,-1],d:[-1,0,0]});near(h.x,810);near(h.y,324);
});
test('click turns once per deliberate press; snap requires stick re-centering',()=>{
 const turns=new TurnController();near(turns.update({leftClick:true}),0);turns.update({});
 near(turns.update({leftClick:true}),Math.PI/6);near(turns.update({leftClick:true}),0);
 turns.update({});near(turns.update({rightClick:true}),-Math.PI/6);
 turns.update({mode:'snap',axis:0});near(turns.update({mode:'snap',axis:1,degrees:45}),-Math.PI/4);near(turns.update({mode:'snap',axis:1}),0);
 turns.update({mode:'snap',axis:0});near(turns.update({mode:'snap',axis:-1}),Math.PI/6);
 near(turns.update({mode:'smooth',axis:1,dt:.05}),-.09);
});
test('turning pivots around tracked headset, not center of guardian',()=>{
 const p={x:1,z:5,yaw:.3},h=[.6,1.8,-.5];
 const point=()=>[p.x+Math.cos(p.yaw)*h[0]+Math.sin(p.yaw)*h[2],p.z-Math.sin(p.yaw)*h[0]+Math.cos(p.yaw)*h[2]];
 const before=point();turnAroundHead(p,Math.PI/6,h);const after=point();near(before[0],after[0]);near(before[1],after[1]);
});
test('all offline Three.js layouts create valid instanced geometry and walkable spawn',()=>{
 for(const {id} of WORLDS){const w=makeWorld(id);assert(w.group.children.length>=3);assert(w.group.children.every(o=>o.isInstancedMesh&&o.count>0));assert(Math.hypot(...w.spawn)<w.bounds);assert(!w.blocks.some(([x,z,r])=>Math.hypot(w.spawn[0]-x,w.spawn[1]-z)<r+.17));disposeWorld(w)}
});
