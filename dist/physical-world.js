import RAPIER from './rapier.mjs';
const R=.24,H=.50,CENTER=R+H;
let ready=false,init=null;
export function initializePhysics(){return init??=(RAPIER.init().then(()=>{ready=true;return true}).catch(e=>{console.warn('Rapier unavailable',e);return false}))}
export class PhysicalWorld{
 constructor(blocks=[],objects=[]){
  if(!ready)throw Error('Rapier not initialized');
  this.world=new RAPIER.World({x:0,y:-9.81,z:0});this.world.timestep=1/60;this.dynamic=new Map();this.vy=0;this.grounded=true;this.acc=0;
  this.world.createCollider(RAPIER.ColliderDesc.cuboid(45,.25,45).setTranslation(0,-.25,0));
  for(const [x,z,r] of blocks)this.world.createCollider(RAPIER.ColliderDesc.cylinder(1.5,r).setTranslation(x,1.5,z));
  for(const o of objects){if(!o.solid||o.behavior.type==='mount'||o.behavior.type==='collect')continue;const [x,y,z]=o.position,[sx,sy,sz]=o.scale;const q=quaternion(o.rotation);
   let collider=o.kind==='sphere'?RAPIER.ColliderDesc.ball(Math.max(sx,sy,sz)/2):RAPIER.ColliderDesc.cuboid(sx/2,sy/2,sz/2);
   if(o.dynamic&&!o.frozen){const body=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x,y,z).setRotation(q).setLinearDamping(.25).setAngularDamping(.35));this.world.createCollider(collider.setRestitution(.3),body);this.dynamic.set(o.id,body)}
   else this.world.createCollider(collider.setTranslation(x,y,z).setRotation(q));
  }
  this.body=this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,CENTER,6));
  this.collider=this.world.createCollider(RAPIER.ColliderDesc.capsule(H,R),this.body);
  this.controller=this.world.createCharacterController(.015);this.controller.enableAutostep(.35,.18,true);this.controller.enableSnapToGround(.15);
 }
 jump(flying=false){if(this.grounded||flying){this.vy=flying?Math.min(5,this.vy+3):4.2;this.grounded=false}}
 step(p,dx,dz,dt,{flying=false,boost=false,mounted=false}={}){
  if(dt<=0)return {x:p.x,y:p.y||0,z:p.z,grounded:this.grounded,poses:[]};
  const y=p.y||0;
  if(mounted){this.body.setTranslation({x:p.x+dx,y:CENTER,z:p.z+dz},true);this.vy=0;this.grounded=true;this.world.step();return {x:p.x+dx,y:0,z:p.z+dz,grounded:true,poses:this.poses()}}
  this.body.setTranslation({x:p.x,y:y+CENTER,z:p.z},true);
  this.vy=flying&&boost?Math.min(3.8,this.vy+7*dt):Math.max(-12,this.vy-9.81*dt);
  this.controller.computeColliderMovement(this.collider,{x:dx,y:this.vy*dt,z:dz});
  const m=this.controller.computedMovement();this.grounded=this.controller.computedGrounded();
  if(this.grounded&&this.vy<0)this.vy=0;
  let next={x:p.x+m.x,y:Math.max(0,y+m.y),z:p.z+m.z};
  if(next.y>12){next.y=12;this.vy=0}
  this.body.setNextKinematicTranslation({x:next.x,y:next.y+CENTER,z:next.z});
  this.acc+=dt;while(this.acc>=1/60){this.world.step();this.acc-=1/60}
  return {...next,grounded:this.grounded,poses:this.poses()};
 }
 passiveStep(dt){
  // The seated camera is not a kinematic walking capsule. Keep authored
  // dynamics active but do not leave an invisible walking collider in the couch.
  this.vy=0;this.grounded=true;this.body.setTranslation({x:0,y:-100,z:0},true);this.body.setNextKinematicTranslation({x:0,y:-100,z:0});
  this.acc+=Math.max(0,dt);while(this.acc>=1/60){this.world.step();this.acc-=1/60}return this.poses();
 }
 poses(){return Array.from(this.dynamic,([id,b])=>{const t=b.translation(),q=b.rotation();return {id,position:[t.x,t.y,t.z],rotation:[q.x,q.y,q.z,q.w]}})}
 dispose(){this.world.removeCharacterController(this.controller);this.world.free()}
}
function quaternion([x,y,z]){const c1=Math.cos(x/2),c2=Math.cos(y/2),c3=Math.cos(z/2),s1=Math.sin(x/2),s2=Math.sin(y/2),s3=Math.sin(z/2);return {x:s1*c2*c3+c1*s2*s3,y:c1*s2*c3-s1*c2*s3,z:c1*c2*s3+s1*s2*c3,w:c1*c2*c3-s1*s2*s3}}
