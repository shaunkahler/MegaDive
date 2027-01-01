import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutWheel,wheelHit,drawWheel,PointerOwner} from '../dist/radial-menu.js';
import {panelRayHit} from '../dist/spatial-controls.js';

const aim=(angle,r)=>[540+Math.cos(angle)*r,324+Math.sin(angle)*r];

test('the entire sector works near and far for every group',()=>{
 for(const key of ['home','radio','apps','settings','games','media','files','worlds','world','create','object','pins','running','demos','screen']){
  const layout=layoutWheel(key,{native:true});
  for(const option of layout.items){
   assert.equal(wheelHit(layout,option.x,option.y),option.id);
   for(const r of [95,208,520,3500])for(const offset of [-.47,0,.47])
    assert.equal(wheelHit(layout,...aim(option.angle+layout.step*offset,r)),option.id);
  }
 }
});

test('neutral center, submenu back and stable edges work across the wrap point',()=>{
 const home=layoutWheel('home'),more=layoutWheel('apps');
 assert.equal(wheelHit(home,540,324),null);
 assert.equal(wheelHit(more,540,324),'wheel:back');
 assert.equal(wheelHit(more,540,390),null);
 for(const [i,item] of home.items.entries()){
  const next=home.items[(i+1)%home.items.length].id;
  const edge=aim(item.angle+home.step*.53,404);
  assert.equal(wheelHit(home,...edge),next);
  assert.equal(wheelHit(home,...edge,item.id),item.id);
  assert.equal(wheelHit(home,...aim(item.angle+home.step*.58,404),item.id),next);
 }
});

test('only the open radial menu accepts a controller ray outside the canvas',()=>{
 const panel={visible:true,x:0,y:1,z:-2,yaw:0,w:2.15,h:1.29,dockVisible:false};
 const ray={o:[0,1,0],d:[.8,0,-.6]};
 assert.equal(panelRayHit(panel,ray),null);
 panel.radial=true;
 const h=panelRayHit(panel,ray);
 assert(h.x>1080);
 assert.equal(wheelHit(layoutWheel('home'),h.x,h.y),'wheel-action:games');
 assert.equal(panelRayHit(panel,{...ray,d:[0,0,1]}),null);
 panel.visible=false;
 assert.equal(panelRayHit(panel,ray),null);
});

test('the moving hand owns the highlight until a trigger takes priority',()=>{
 const owner=new PointerOwner(),hands=[{side:'left',x:540,y:110},{side:'right',x:540,y:324}];
 assert.equal(owner.choose(hands).side,'left');
 for(let i=0;i<5;i++){hands[1].x+=2;owner.choose(hands)}
 assert.equal(owner.side,'right');
 owner.pressed='left';
 hands[1].x+=100;
 assert.equal(owner.choose(hands).side,'left');
 assert.equal(owner.choose([]),null);
});

test('drawing paints only icons and one optional label, with no window or pie',()=>{
 const labels=[],radii=[];
 const c=new Proxy({fillText:s=>labels.push(s),arc:(x,y,r)=>radii.push(r),fillRect:()=>assert.fail('menu background')},{get:(obj,k)=>obj[k]??(()=>{})});
 const home=layoutWheel('home');
 drawWheel(c,home,'');
 assert.deepEqual(labels,[]);
 drawWheel(c,home,'wheel-action:games');
 assert.deepEqual(labels,['Games']);
 assert(Math.max(...radii)<60);
});

test('active Music offers minimal transport controls and opens the existing radio',()=>{
 const active={radioTransport:{playing:true,active:true}};
 assert.equal(layoutWheel('home',active).items[0].id,'wheel:radio');
 const commands=layoutWheel('radio',active).items.map(i=>i.id);
 assert.deepEqual(commands,['wheel-action:radio-pause','wheel-action:radio-next','wheel-action:radio-previous','act:open:md.radio','wheel-action:radio-stop']);
 assert.equal(layoutWheel('radio',{radioTransport:{playing:false,active:true}}).items[0].id,'wheel-action:radio-play');
});
