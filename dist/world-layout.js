// Original MegaDive coastal homeworld, rebuilt as modular Three.js geometry.
import * as THREE from './three.module.min.js';
import {localPoint} from './lounge.js';
export const WORLDS=[{id:'coast',title:'The overlook',description:'Coastal trails, ocean views and a timber pavilion.'},{id:'studio',title:'The studio',description:'An open-air creative workspace with a courtyard.'},{id:'blank',title:'Open plot',description:'An empty building area.'},{id:'relay',title:'Orb relay',description:'A movement and interaction challenge.'}];
export function makeWorld(id='coast'){
const group=new THREE.Group(),blocks=[],seats=[],televisions=[],batches=new Map();
let seed=844;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
const cube=new THREE.BoxGeometry(1,1,1),plane=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),cylinder=new THREE.CylinderGeometry(.5,.5,1,32),tapered=new THREE.CylinderGeometry(.38,.5,1,64),cone=new THREE.ConeGeometry(.5,1,10),ball=new THREE.SphereGeometry(.5,12,8);
const geometries=[cube,plane,cylinder,tapered,cone,ball];
const dummy=new THREE.Object3D();
function obj(geo,x,y,z,sx,sy,sz,color,type=0,yaw=0,em=0){
  const key=geo.uuid+color+em;
  if(!batches.has(key))batches.set(key,{geo,color,em,matrices:[]});
  dummy.position.set(x,y,z);dummy.rotation.set(0,yaw,0);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();
  batches.get(key).matrices.push(dummy.matrix.clone());
}
const box=(...a)=>obj(cube,...a),disk=(...a)=>obj(cylinder,...a);
// A lounge is physical, low-poly furniture. Interactive seat/TV bounds are
// separate from the instanced art, so pointing remains cheap on Quest.
function furnitureBox(x,z,yaw,lx,y,lz,sx,sy,sz,color){const p=localPoint(x,z,yaw,lx,y,lz);box(...p,sx,sy,sz,color,0,yaw)}
function lounge(id,x,z,yaw,style='#af6653'){
 const b=(lx,y,lz,sx,sy,sz,color)=>furnitureBox(x,z,yaw,lx,y,lz,sx,sy,sz,color);
 // Upholstered two-seat couch, contrasting woven cushions and timber feet.
 b(0,.24,.03,2.35,.25,.94,'#5f4940');b(0,.47,.03,2.28,.28,.93,style);
 b(0,.86,.37,2.26,.63,.25,style);
 for(const side of [-1,1]){b(side*1.06,.65,.02,.23,.46,.93,style);b(side*.92,.11,-.28,.12,.22,.13,'#51453a');b(side*.92,.11,.34,.12,.22,.13,'#51453a');}
 for(const lx of [-.50,.50]){
  b(lx,.63,-.04,.93,.16,.68,'#e3b793');b(lx,.87,.21,.92,.42,.14,'#d59776');
  const collider=localPoint(x,z,yaw,lx,0,.02);blocks.push([collider[0],collider[2],.58]);
 }
 // The entire couch is one central seating target, not two narrow cushion hitboxes.
 const eye=localPoint(x,z,yaw,0,1.26,-.04),center=localPoint(x,z,yaw,0,.74,.02),stand=localPoint(x,z,yaw,0,0,-1.18);
 seats.push({id:id+'-seat-center',label:'Couch',eye,stand,center,yaw,half:[1.03,.36,.49],cue:localPoint(x,z,yaw,0,1.23,.08)});
 // Original cel-inspired CRT cabinet with warm wood trim and colored controls.
 const p=localPoint(x,z,yaw,0,0,-3.30),tx=p[0],tz=p[2],t=(lx,y,lz,sx,sy,sz,color)=>furnitureBox(tx,tz,yaw,lx,y,lz,sx,sy,sz,color);
 t(0,.35,0,1.75,.64,.70,'#694838');t(0,.70,0,2.02,.12,.81,'#ba865d');
 t(0,1.23,0,1.98,1.02,.61,'#342f37');t(0,1.23,.31,1.90,.94,.08,'#b0734c');
 t(-.11,1.26,.36,1.62,.77,.05,'#182e38');t(.82,1.43,.37,.12,.17,.06,'#edd4a4');t(.82,1.13,.37,.12,.11,.06,'#789f85');
 const screen=localPoint(tx,tz,yaw,-.11,1.26,.40);
 televisions.push({id:id+'-tv',label:'Lounge TV',center:[tx,1.22,tz],yaw,half:[1,.55,.4],cue:[tx,1.96,tz],pose:{x:screen[0],y:screen[1],z:screen[2],yaw,w:1.58,h:.74,frameWidth:1.58,frameHeight:.74,visible:true,dockVisible:false}});
 blocks.push([tx,tz,.78]);
}
function benchSeat(id,x,z,yaw){
 for(const [i,lx] of [-.46,.46].entries())seats.push({id:id+'-'+i,label:'Bench',eye:localPoint(x,z,yaw,lx,1.14,0),stand:localPoint(x,z,yaw,lx,0,-1.15),center:localPoint(x,z,yaw,lx,.45,0),yaw,half:[.43,.18,.31],cue:localPoint(x,z,yaw,lx,.94,0)});
}

if(id==='coast'){
obj(plane,0,-.68,0,380,1,380,'#167a86',1);
obj(tapered,0,-.55,0,49,1.05,49,'#7f8376');
disk(0,-.09,0,47.5,.18,47.5,'#64836b',4);
disk(0,-.002,0,47,.025,47,'#7b9b75',4);
for(let i=0;i<15;i++){let a=i/15*Math.PI*2;let dist=65+rand()*45;let h=7+rand()*17;obj(cone,Math.cos(a)*dist,h*.35-1,Math.sin(a)*dist,13+rand()*32,h,13+rand()*32,'#7a9c9b',0,a)}
// Stone pathway and plaza.
for(let z=9;z>=-6;z-=1.2){box(0,.025,z,1.9,.07,1.05,'#d8cab3',4);box(-1.07,.035,z,.06,.055,1.07,'#a7b6a4');box(1.07,.035,z,.06,.055,1.07,'#a7b6a4')}
disk(0,.055,-6.4,9,.11,9,'#b9b8a1',4);
box(0,.17,-6.6,5.7,.24,5.2,'#b4865f');
for(let i=0;i<14;i++)box(-2.6+i*.4,.3,-6.6,.018,.014,5.1,'#765f46');
for(const x of [-2.5,2.5])for(const z of [-4.35,-8.9]){box(x,1.55,z,.24,2.9,.24,'#574d42');box(x,.17,z,.48,.28,.48,'#c8c5ae');blocks.push([x,z,.48])}
box(0,3.03,-6.6,5.9,.22,5.35,'#314c4e');box(0,3.17,-6.6,5.55,.08,5.07,'#466f6a');
for(let i=0;i<10;i++)box(-2.64+i*.59,3.24,-6.6,.16,.1,5.4,'#b38b5d');
box(0,2.8,-4.23,5.4,.09,.08,'#f3d8a0',0,0,.7);
// benches and planters
for(const s of [-1,1]){box(s*3.8,.4,-5,1.7,.17,.56,'#b58a61');box(s*4.42,.17,-5,.18,.34,.42,'#445a56');box(s*3.18,.17,-5,.18,.34,.42,'#445a56');blocks.push([s*3.8,-5,.7]);benchSeat('plaza-bench-'+s,s*3.8,-5,Math.PI);
for(let i=0;i<6;i++){let z=-1.3+i*1.2;disk(s*1.65,.10,z,.26,.20,.26,'#536968');disk(s*1.65,.22,z,.31,.06,.31,'#cbe7cf',0,0,.75)}}
function tree(x,z,k){let h=2.0+1.4*k;disk(x,h*.36,z,.33+.19*k,h*.72,.33+.19*k,'#7a654e');obj(ball,x,h*.78,z,2.0*k+1.1,h*.9,2*k+1.1,'#315f56');obj(ball,x+.5*k,h*1.1,z+.1,1.6*k+.9,1.3*k+1,1.7*k+.7,'#538b64');blocks.push([x,z,.35])}
for(let i=0;i<24;i++){let a=i/24*Math.PI*2+.04, r=13+rand()*6;let x=Math.cos(a)*r,z=Math.sin(a)*r;if(Math.abs(x)<3&&z>0)continue;tree(x,z,.6+rand()*.55)}
for(const [x,z] of [[-7,-3],[7,-3],[-8,6],[8,6],[-9,-10],[9,-10],[-4,10],[4,10]])tree(x,z,.8+rand()*.3);
for(let i=0;i<30;i++){let a=rand()*6.28,r=9+rand()*11;let x=Math.cos(a)*r,z=Math.sin(a)*r;if(Math.abs(x)<3)continue;let k=.2+rand()*.7;obj(ball,x,.13,z,k,.23+k*.21,k*1.1,'#47765e')}
// A lounge by the walking path. Its TV can receive the shared media decoder.
lounge('coastal-lounge',4.15,2.25,0,'#a96956');
// An ocean overlook and subtle stone markers.
for(const [x,z,a] of [[-14,0,1.57],[14,0,-1.57],[0,15,0]]){box(x,.1,z,3,.2,2,'#bfbea9',0,a);box(x,.45,z,2.1,.16,.55,'#b18561',0,a);benchSeat('overlook-'+x+'-'+z,x,z,a)}
for(let i=0;i<8;i++){let a=2*Math.PI*i/8;let x=Math.cos(a)*21.8,z=Math.sin(a)*21.8;box(x,.36,z,.18,.72,.18,'#405a58');box(x,.76,z,.24,.12,.24,'#deefce',0,0,.8)}

}else if(id==='studio'){
  obj(plane,0,-.025,0,220,1,220,'#344a54');
  disk(0,-.13,0,38,.26,38,'#a4b1ae');
  box(0,.025,0,22,.05,22,'#b7c4c2');
  lounge('studio-lounge',3.55,3.9,0,'#487a75');
  for(let i=-10;i<=10;i+=2){box(i,.06,0,.025,.008,22,'#839a9a');box(0,.06,i,22,.008,.025,'#839a9a')}
  for(const x of [-9,9])for(const z of [-9,9]){box(x,2.2,z,.45,4.4,.45,'#52666d');blocks.push([x,z,.4])}
  for(const z of [-9,9])box(0,4.4,z,18.5,.36,.42,'#52666d');
  for(const x of [-9,9])box(x,4.4,0,.42,.36,18.5,'#52666d');
  for(let x=-8;x<=8;x+=2)box(x,4.6,0,.18,.18,18.5,'#a8c0c4');
  for(let i=0;i<6;i++){let x=-7.5+i*3;box(x,.46,-8,1.8,.92,1.8,'#5c737a');obj(ball,x,1.35,-8,1.45,1.8,1.45,'#449c77');blocks.push([x,-8,1])}
  for(const x of [-7,7])for(const z of [-3,3]){box(x,.75,z,2.3,.14,1.1,'#cfb58c');for(const a of [-.9,.9])box(x+a,.34,z,.18,.68,.9,'#485b63');blocks.push([x,z,1.25])}
  disk(0,.11,-4,3,.22,3,'#3e7180');disk(0,.24,-4,2.65,.06,2.65,'#5cd2d1',0,0,.4);blocks.push([0,-4,1.5]);
}else if(id==='blank'||id==='relay'){
  obj(plane,0,-.025,0,200,1,200,'#435f6c');
  disk(0,-.13,0,42,.26,42,'#7f9b91');
  for(let i=-18;i<=18;i+=2){box(i,.012,0,.025,.012,36,'#6a827d');box(0,.012,i,36,.012,.025,'#6a827d')}
  if(id==='relay'){for(let i=0;i<12;i++){const a=i*Math.PI/6;disk(Math.cos(a)*13,.16,Math.sin(a)*13,.75,.32,.75,'#48616f');obj(ball,Math.cos(a)*13,.43,Math.sin(a)*13,.28,.18,.28,'#9adecb',0,0,.6)}}
}else throw Error('Unknown world');
for(const {geo,color,em,matrices} of batches.values()){
 const material=new THREE.MeshStandardMaterial({color,roughness:.87,emissive:em?color:0,emissiveIntensity:em*.3});
 const mesh=new THREE.InstancedMesh(geo,material,matrices.length);
 matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();group.add(mesh);
}
const used=new Set([...batches.values()].map(b=>b.geo));geometries.filter(g=>!used.has(g)).forEach(g=>g.dispose());
return {group,blocks,seats,televisions,bounds:id==='coast'?21:id==='studio'?17:19,spawn:[0,6],title:WORLDS.find(w=>w.id===id).title,background:id==='coast'?0x9dcbd5:0x9cb9c9,fog:id==='coast'?0xadcfd2:0x9cb9c9};
}
export function disposeWorld(w){const geometries=new Set();w.group.traverse(o=>{if(o.geometry)geometries.add(o.geometry);o.material?.dispose()});geometries.forEach(g=>g.dispose())}
