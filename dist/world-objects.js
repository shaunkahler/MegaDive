import * as THREE from './three.module.min.js';
import {disposeModel} from './asset-library.js';
const vec=(o,v)=>o.set(...v);
function standard(color,em=0){return new THREE.MeshStandardMaterial({color,roughness:.73,metalness:.05,emissive:em?color:0x000000,emissiveIntensity:em})}
function mesh(g,m){return new THREE.Mesh(g,m)}
function geometry(kind){
 switch(kind){case 'sphere':return new THREE.SphereGeometry(.5,20,12);case 'cylinder':return new THREE.CylinderGeometry(.5,.5,1,24);case 'cone':return new THREE.ConeGeometry(.5,1,24);case 'torus':return new THREE.TorusGeometry(.36,.115,12,32);default:return new THREE.BoxGeometry(1,1,1)}
}
function objectNode(o){
 const g=new THREE.Group();g.name=o.name;g.userData.objectId=o.id;
 if(o.kind==='portal'){
  const m=standard(o.color,.5),frame=standard('#263f52');
  const left=mesh(new THREE.BoxGeometry(.12,1,.5),frame),right=left.clone(),top=mesh(new THREE.BoxGeometry(1,.09,.5),frame);
  left.position.x=-.44;right.position.x=.44;top.position.y=.46;const inner=mesh(new THREE.PlaneGeometry(.78,.88),new THREE.MeshBasicMaterial({color:o.color,transparent:true,opacity:.5,side:THREE.DoubleSide}));
  g.add(left,right,top,inner);
 }else if(o.kind==='vehicle'){
  const main=mesh(new THREE.BoxGeometry(.9,.5,.95),standard(o.color));main.position.y=-.12;g.add(main);
  const seat=mesh(new THREE.BoxGeometry(.56,.12,.4),standard('#354551'));seat.position.set(0,.23,.08);g.add(seat);
  for(const x of [-.52,.52])for(const z of [-.33,.33]){const wheel=mesh(new THREE.CylinderGeometry(.23,.23,.13,18),standard('#232d35'));wheel.rotation.z=Math.PI/2;wheel.position.set(x,-.3,z);g.add(wheel)}
 }else if(o.kind==='jetpack'){
  for(const x of [-.26,.26]){const c=mesh(new THREE.CylinderGeometry(.21,.21,.88,16),standard(o.color,.1));c.position.x=x;g.add(c)}g.add(mesh(new THREE.BoxGeometry(.3,.5,.3),standard('#36495b')));
 }else if(o.kind==='light'){
  g.add(mesh(new THREE.SphereGeometry(.5,14,8),new THREE.MeshBasicMaterial({color:o.color})));const light=new THREE.PointLight(o.color,5,10,2);g.add(light)
 }else if(o.kind==='model'){
  g.add(mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:o.color,wireframe:true})));
 }else g.add(mesh(geometry(o.kind),standard(o.color,o.behavior.type==='collect'?.55:0)));
 vec(g.position,o.position);vec(g.rotation,o.rotation);vec(g.scale,o.scale);return g;
}
export function createObjectLayer(scene){
 const layer=new THREE.Group(),nodes=new Map(),specs=new Map(),raycaster=new THREE.Raycaster(),a=new THREE.Vector3(),b=new THREE.Vector3();scene.add(layer);
 let generation=0,selected='',helper=null,assetLoad=null,removed=new Set(),last=0;
 function clearHelper(){if(helper){scene.remove(helper);helper.geometry.dispose();helper.material.dispose();helper=null}}
 function select(id){selected=id;clearHelper();if(nodes.has(id)){helper=new THREE.BoxHelper(nodes.get(id),0xafffea);helper.material.depthTest=false;helper.renderOrder=10;scene.add(helper)}}
 function clear(){generation++;clearHelper();for(const n of nodes.values()){layer.remove(n);disposeModel(n)}nodes.clear();specs.clear();removed.clear()}
 function install(objects,load){
  clear();assetLoad=load;const version=generation;
  for(const o of objects){const g=objectNode(o);layer.add(g);nodes.set(o.id,g);specs.set(o.id,o);
   if(o.kind==='model'&&load)load(o.assetId).then(model=>{if(version!==generation||!nodes.has(o.id)){disposeModel(model);return}for(const c of [...g.children]){g.remove(c);disposeModel(c)}g.add(model);if(selected===o.id)select(selected)}).catch(e=>{g.userData.error=e.message;console.warn('Model import:',e.message)});
  }
  select(selected);
 }
 function hit(ray,max=40){if(!ray)return null;a.fromArray(ray.o);b.fromArray(ray.d).normalize();raycaster.set(a,b);raycaster.far=max;layer.updateMatrixWorld(true);
  for(const hit of raycaster.intersectObjects(layer.children,true)){let n=hit.object;while(n&&n.parent!==layer)n=n.parent;if(n&&n.visible&&!removed.has(n.userData.objectId))return {id:n.userData.objectId,t:hit.distance,point:hit.point.toArray()}}
  return null;
 }
 function transform(id,patch){const node=nodes.get(id);if(!node)return;if(patch.position)vec(node.position,patch.position);if(patch.rotation)vec(node.rotation,patch.rotation);if(patch.scale)vec(node.scale,patch.scale);helper?.update()}
 function update(time,poses=[]){const dt=last?Math.min((time-last)/1000,.05):0;last=time;
  for(const o of poses){const n=nodes.get(o.id);if(n){vec(n.position,o.position);n.quaternion.set(...o.rotation)}}
  for(const [id,o] of specs){if(o.spin&&!o.dynamic&&!removed.has(id))nodes.get(id).rotation.y+=dt*.7}
  helper?.update();
 }
 return {install,clear,hit,select,transform,update,resetClock(){last=0},hide:id=>{removed.add(id);if(nodes.has(id))nodes.get(id).visible=false},show:id=>{removed.delete(id);if(nodes.has(id))nodes.get(id).visible=true},get:id=>nodes.get(id),toggleSpin:id=>{const o=specs.get(id);if(o)specs.set(id,{...o,spin:!o.spin})}};
}
