// Seating and TV interaction math, independent of Three.js/WebXR/DOM.
export const DESKTOP_EYE=1.68;
export const SEAT_REACH=4.5;
export const TV_REACH=8;
export function rotateXZ(x,z,yaw){const c=Math.cos(yaw),s=Math.sin(yaw);return [c*x+s*z,-s*x+c*z]}
export function localPoint(x,z,yaw,lx,y,lz){const [dx,dz]=rotateXZ(lx,lz,yaw);return [x+dx,y,z+dz]}
// The target pose anchors the tracked HEAD, not the tracking origin. This
// preserves real head rotation, leaning and controller tracking once seated.
export function seatedPose(seat,viewer={position:[0,DESKTOP_EYE,0],heading:0},baseHeight=0){
 const yaw=seat.yaw-viewer.heading,[dx,dz]=rotateXZ(viewer.position[0],viewer.position[2],yaw);
 return {x:seat.eye[0]-dx,y:seat.eye[1]-viewer.position[1]-baseHeight,z:seat.eye[2]-dz,yaw,pitch:0};
}
export function standingPose(seat,player,viewer={position:[0,DESKTOP_EYE,0]}){
 const [dx,dz]=rotateXZ(viewer.position[0],viewer.position[2],player.yaw);
 return {x:seat.stand[0]-dx,y:0,z:seat.stand[2]-dz,yaw:player.yaw,pitch:0};
}
export function saveStandingPose(seat,player){return seat?{x:seat.stand[0],y:0,z:seat.stand[2],yaw:seat.yaw,pitch:0}:player}
function boxHit(ray,target,max){
 if(!ray||!ray.o||!ray.d)return null;
 const [x,z]=rotateXZ(ray.o[0]-target.center[0],ray.o[2]-target.center[2],-target.yaw);
 const [dx,dz]=rotateXZ(ray.d[0],ray.d[2],-target.yaw);
 const o=[x,ray.o[1]-target.center[1],z],d=[dx,ray.d[1],dz];
 let lo=0,hi=max;
 for(let i=0;i<3;i++){
  const h=target.half[i];if(Math.abs(d[i])<1e-8){if(Math.abs(o[i])>h)return null;continue}
  let a=(-h-o[i])/d[i],b=(h-o[i])/d[i];if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);if(lo>hi)return null;
 }
 return lo>=.001&&lo<=max?lo:null;
}
export function hitFurniture(world,ray){
 let result=null;
 for(const [kind,targets,reach] of [['seat',world?.seats||[],SEAT_REACH],['tv',world?.televisions||[],TV_REACH]]){
  for(const target of targets){const t=boxHit(ray,target,reach);if(t!==null&&(!result||t<result.t))result={kind,target,t}}
 }
 return result;
}
export function seatedMediaPose(head,heading){
 const dist=2.9;return {x:head[0]-Math.sin(heading)*dist,y:head[1],z:head[2]-Math.cos(heading)*dist,yaw:heading,visible:true,w:2.4,h:1.35,dockVisible:false};
}
// For a fixed television letterbox to the screen aperture instead of painting over its frame.
export function fitMediaPose(p,videoWidth,videoHeight){
 if(!videoWidth||!videoHeight)return p;
 const aspect=videoWidth/videoHeight,w=p.frameWidth||p.w,maxH=p.frameHeight||Infinity;
 const h=Math.min(w/aspect,maxH);return {...p,w:Math.min(w,h*aspect),h};
}
