// Shared interaction math; independent of WebXR, Three.js and the Android bridge.
export const DOCK_HEIGHT=.36, DOCK_GAP=.07;
// Keep the flat camera from becoming ultrawide when a phone rotates. XR
// continues to use the headset's own per-eye projections.
export const FLAT_VERTICAL_FOV=60, FLAT_HORIZONTAL_LIMIT=82;
export function flatVerticalFov(width,height){
 const aspect=Math.max(1e-6,(width||1)/(height||1));
 return Math.min(FLAT_VERTICAL_FOV,2*Math.atan(Math.tan(FLAT_HORIZONTAL_LIMIT*Math.PI/360)/aspect)*180/Math.PI);
}
export function flatHalfHeight(width,height){return Math.tan(flatVerticalFov(width,height)*Math.PI/360)}
export function screenRectFits(rect,width,height){
 return !!rect&&rect.width>0&&rect.height>0&&rect.left>=0&&rect.top>=0&&rect.left+rect.width<=width&&rect.top+rect.height<=height;
}
export function panelRayHit(p,r){
  if(!p.visible||!r)return null;
  const s=Math.sin(p.yaw),c=Math.cos(p.yaw),d=r.d[0]*s+r.d[2]*c;
  if(d>=-1e-5)return null;
  const t=((p.x-r.o[0])*s+(p.z-r.o[2])*c)/d;
  if(t<0||t>40)return null;
  const x=((r.o[0]+t*r.d[0]-p.x)*c-(r.o[2]+t*r.d[2]-p.z)*s)/p.w+.5;
  const y=r.o[1]+t*r.d[1]-p.y;
  // Radial input uses direction on the infinite menu plane, independent
  // of icon size and the rectangular bounds of the backing texture.
  if(p.radial)return {x:x*1080,y:(.5-y/p.h)*648,t,dock:false};
  if(x<0||x>1)return null;
  if(Math.abs(y)<=p.h/2)return {x:x*1080,y:(.5-y/p.h)*648,t,dock:false};
  if(p.dockVisible===false)return null;
  const dy=y+p.h/2+DOCK_GAP+DOCK_HEIGHT/2;
  if(Math.abs(dy)<=DOCK_HEIGHT/2)return {x:x*1080,y:(.5-dy/DOCK_HEIGHT)*112,t,dock:true};
  return null;
}
export function summonPose(head,heading,distance){
  return {x:head[0]-Math.sin(heading)*distance,y:head[1],z:head[2]-Math.cos(heading)*distance,yaw:heading,visible:true};
}
export function turnAroundHead(player,delta,head){
  const rot=(yaw)=>[Math.cos(yaw)*head[0]+Math.sin(yaw)*head[2],-Math.sin(yaw)*head[0]+Math.cos(yaw)*head[2]];
  const a=rot(player.yaw),b=rot(player.yaw+delta);
  player.x+=a[0]-b[0];player.z+=a[1]-b[1];player.yaw+=delta;
}
export class TurnController {
  constructor(){this.reset()}
  reset(){this.leftReady=false;this.rightReady=false;this.snapReady=false}
  update({mode='click',leftClick=false,rightClick=false,axis=0,degrees=30,dt=0}={}){
    const l=leftClick&&this.leftReady,r=rightClick&&this.rightReady;
    this.leftReady=!leftClick;this.rightReady=!rightClick;
    const edge=Math.abs(axis)>.65&&this.snapReady;
    if(Math.abs(axis)<.3)this.snapReady=true;
    if(Math.abs(axis)>.65)this.snapReady=false;
    const angle=degrees*Math.PI/180;
    if(mode==='click')return ((l?1:0)-(r?1:0))*angle;
    if(mode==='smooth')return Math.abs(axis)>.2?-Math.sign(axis)*(Math.abs(axis)-.2)/.8*1.8*dt:0;
    return edge?-Math.sign(axis)*angle:0;
  }
}
