import test from 'node:test';
import assert from 'node:assert/strict';
import {WorldCatalog,createWorld,createObject,worldSpec,resolveLocalCommand,createSDK} from '../dist/platform-core.js';
import {validateGLB} from '../dist/asset-library.js';
import {initializePhysics,PhysicalWorld} from '../dist/physical-world.js';
import {createObjectLayer} from '../dist/world-objects.js';
import * as THREE from '../dist/three.module.min.js';
test('world creation, edit, history, export and reopen preserve identities and transforms',()=>{
 const saves=[],catalog=new WorldCatalog(null,(json,reason)=>saves.push({json,reason}));
 const w=catalog.create('Workshop','blank'),box=catalog.add(createObject('box',[0,.5,0]));
 catalog.update(box.id,{color:'#e6bc79',scale:[2,2,2]});
 assert.equal(catalog.current.objects[0].scale[0],2);
 assert(catalog.undo());assert.equal(catalog.current.objects[0].scale[0],1);
 assert(catalog.undo(true));assert.equal(catalog.current.objects[0].scale[0],2);
 catalog.setPose({x:1,z:2,yaw:.2,pitch:.1});
 const restored=new WorldCatalog(JSON.parse(saves.at(-1).json));
 assert.equal(restored.current.id,w.id);assert.equal(restored.current.objects[0].id,box.id);
 assert.deepEqual(restored.state.poses[w.id],{x:1,z:2,yaw:.2,pitch:.1});
 const imported=restored.importWorld(restored.current);assert.notEqual(imported.id,w.id);assert.equal(imported.objects[0].id,box.id);
 restored.switch(w.id);assert.equal(restored.current.title,'Workshop');
});
test('invalid edits and externally supplied executable behavior are rejected atomically',()=>{
 const c=new WorldCatalog(),o=c.add(createObject('box',[0,1,0])),snap=c.snapshot();
 assert.throws(()=>c.update(o.id,{scale:[999,1,1]}),/Invalid scale/);
 assert.throws(()=>c.update(o.id,{behavior:{type:'script',source:'fetch("/")'}}),/Unsupported/);
 assert.throws(()=>c.update(o.id,{behavior:{type:'browser',url:'javascript:alert(1)'}}),/HTTPS/);
 assert.throws(()=>worldSpec({...c.current,objects:[o,o]}),/Duplicate/);
 assert.deepEqual(c.snapshot(),snap);
 const safe=worldSpec({...c.current,script:'not executed',objects:[{...o,onClick:'not executed'}]});
 assert(!Object.hasOwn(safe,'script'));assert(!Object.hasOwn(safe.objects[0],'onClick'));
});
test('offline command interpreter resolves shapes, edits and tagged model placement',()=>{
 const o=createObject('box',[1,2,3]);assert.deepEqual(resolveLocalCommand('Add a cube.',o),{op:'add',kind:'box'});
 assert.deepEqual(resolveLocalCommand('move it up 2 meters',o).patch.position,[1,4,3]);
 assert.deepEqual(resolveLocalCommand('make it twice as big',o).patch.scale,[2,2,2]);
 assert.equal(resolveLocalCommand('freeze it',o).patch.frozen,true);
 assert.equal(resolveLocalCommand('place seat',o,[{name:'chair.glb',tags:'seat, furniture'}]).op,'asset');
 assert.equal(resolveLocalCommand('run arbitrary JavaScript',o),null);
});
test('common API has scoped storage, validated navigation and mediated settings panels',async()=>{
 const c=new WorldCatalog(),opened=[],sdk=createSDK(c,{createWorld:(...a)=>c.create(...a),openWorld:id=>c.switch(id),openBrowser:u=>opened.push(u),openExperience:u=>opened.push(u),openSettings:()=>opened.push('settings'),openFiles:()=>opened.push('files'),deviceStatus:async()=>({available:false})});
 sdk.storage.set('level',3);assert.equal(sdk.storage.get('level'),3);
 assert.throws(()=>sdk.storage.set('__proto__',{}));
 sdk.worlds.create('Test','blank');assert.equal(sdk.storage.get('level'),null);
 assert.throws(()=>sdk.navigate.experience('http://example.com'));
 sdk.navigate.browser('https://example.com');sdk.device.openSettings();sdk.files.open();
 assert.deepEqual(opened,['https://example.com/','settings','files']);
 assert.equal((await sdk.permissions.request('shell.exec')).granted,false);
 assert.deepEqual(await sdk.device.status(),{available:false});
});
function glb(doc){let raw=JSON.stringify(doc);raw=raw.padEnd(Math.ceil(raw.length/4)*4,' ');const b=new ArrayBuffer(20+raw.length),v=new DataView(b);[0x46546c67,2,b.byteLength,raw.length,0x4e4f534a].forEach((n,i)=>v.setUint32(i*4,n,true));new Uint8Array(b,20).set(new TextEncoder().encode(raw));return b}
test('GLB only permits bounded self-contained model documents',()=>{
 assert.equal(validateGLB(glb({asset:{version:'2.0'}})).asset.version,'2.0');
 assert.throws(()=>validateGLB(glb({asset:{version:'2.0'},images:[{uri:'https://example.com/image.png'}]})),/external/);
 assert.throws(()=>validateGLB(glb({asset:{version:'2.0'},accessors:[{count:1000001}]})),/limit/);
 assert.throws(()=>validateGLB(new ArrayBuffer(64)),/Invalid GLB/);
});
test('actual Rapier collision, falling dynamic prop and jump',async()=>{
 assert(await initializePhysics());const wall=createObject('box',[0,1,0],{scale:[4,2,.5]}),ball=createObject('sphere',[3,4,0],{dynamic:true});
 const phys=new PhysicalWorld([],[wall,ball]);try{
 let p={x:0,y:0,z:2};for(let i=0;i<90;i++)p=phys.step(p,0,-.045,1/60);
 assert(p.z>.35,'player must stop before wall');
 assert(phys.poses().find(o=>o.id===ball.id).position[1]<2,'ball falls');
 phys.jump();let max=0;for(let i=0;i<100;i++){p=phys.step(p,0,0,1/60);max=Math.max(max,p.y)}
 assert(max>.4);assert(p.y<.1);
 }finally{phys.dispose()}
});
test('actual Three object layer supports selection, hits, and removal',()=>{
 const scene=new THREE.Scene(),layer=createObjectLayer(scene),o=createObject('box',[0,1,0]);layer.install([o],()=>null);scene.updateMatrixWorld(true);
 assert.equal(layer.hit({o:[0,1,3],d:[0,0,-1]},5)?.id,o.id);
 layer.select(o.id);layer.hide(o.id);assert.equal(layer.hit({o:[0,1,3],d:[0,0,-1]},5),null);
 layer.show(o.id);layer.clear();
});

test('resuming authored world animation resets the simulation clock',()=>{
 const scene=new THREE.Scene(),layer=createObjectLayer(scene),o=createObject('box',[0,1,0]);o.spin=true;
 layer.install([o],()=>null);layer.update(1000);layer.update(1020);
 const before=layer.get(o.id).rotation.y;assert(before>0);
 layer.resetClock();layer.update(100000);assert.equal(layer.get(o.id).rotation.y,before);
 layer.update(100020);assert(layer.get(o.id).rotation.y>before);
 layer.clear();
});
