// Seating and TV interaction math, independent of Three.js/WebXR/DOM.
import {flatHalfHeight,FLAT_HORIZONTAL_LIMIT} from './spatial-controls.js';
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
export function facingYaw(from,to){return Math.atan2(-(to[0]-from[0]),-(to[2]-from[2]))}
export function associatedTelevision(seat,televisions=[]){
 let best=null,bestD=Infinity;
 for(const tv of televisions){
  const d=Math.hypot(seat.eye[0]-tv.center[0],seat.eye[2]-tv.center[2]);
  if(d<bestD){best=tv;bestD=d}
 }
 return best&&bestD<=TV_REACH?best:null;
}
export function facingSeat(seat,televisions){
 const tv=associatedTelevision(seat,televisions);
 return tv?{...seat,yaw:facingYaw(seat.eye,tv.center),television:tv}:seat;
}
export function aimPose(player,target){
 const eye=[player.x,1.68+(player.y||0),player.z];
 const yaw=facingYaw(eye,target);
 const dist=Math.hypot(target[0]-eye[0],target[2]-eye[2])||1e-6;
 const pitch=Math.max(-1.15,Math.min(1.15,Math.atan2(target[1]-eye[1],dist)));
 return {...player,yaw,pitch};
}
function cameraMatrix(x,y,z,yaw,pitch=0){const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);return [cy,0,-sy,0,sy*sp,cp,cy*sp,0,sy*cp,-sp,cy*cp,0,x,y,z,1]}
function projectPoint(point,matrix,width,height,viewOffset){
 const dx=point[0]-matrix[12],dy=point[1]-matrix[13],dz=point[2]-matrix[14];
 const cx=matrix[0]*dx+matrix[1]*dy+matrix[2]*dz;
 const cy=matrix[4]*dx+matrix[5]*dy+matrix[6]*dz;
 const cz=matrix[8]*dx+matrix[9]*dy+matrix[10]*dz;
 if(cz>=-0.04)return null;
 const half=viewOffset?.fov?Math.tan(viewOffset.fov*Math.PI/360):flatHalfHeight(width,height);
 const f=1/half,aspect=width/Math.max(1,height);
 const ndcX=(cx/-cz)*f/aspect,ndcY=(cy/-cz)*f;
 return [(ndcX+1)*0.5*width,(1-ndcY)*0.5*height];
}
export function projectScreenRect(pose,player,width,height,viewOffset=null){
 if(!pose||!width||!height)return null;
 const matrix=cameraMatrix(player.x,1.68+(player.y||0),player.z,player.yaw,player.pitch||0);
 const hw=(pose.w||pose.frameWidth||1)/2,hh=(pose.h||pose.frameHeight||1)/2,c=Math.cos(pose.yaw||0),s=Math.sin(pose.yaw||0);
 const corners=[[-hw,-hh],[hw,-hh],[hw,hh],[-hw,hh]].map(([lx,ly])=>projectPoint([pose.x+c*lx,pose.y+ly,pose.z-s*lx],matrix,width,height,viewOffset));
 if(corners.some(p=>!p))return null;
 const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
 const left=Math.min(...xs),top=Math.min(...ys),right=Math.max(...xs),bottom=Math.max(...ys);
 if(right-left<8||bottom-top<8)return null;
 return {left:left-(viewOffset?.x||0),top:top-(viewOffset?.y||0),width:right-left,height:bottom-top};
}
// Maximize the visible picture above the thumb controls, with the official
// radio and the separate Return button treated as real rectangular obstacles.
export function fitGamePicture(width,height,limit,blockers=[],aspect=4/3){
 if(!(width>0&&height>0&&aspect>0))return null;
 const gap=5,left=gap,right=width-gap,top=gap,bottom=Math.min(height-gap,limit-gap);
 if(right<=left||bottom<=top)return null;
 const boxes=blockers.filter(r=>r&&r.width>0&&r.height>0).map(r=>({
  l:Math.max(left,r.left-gap),r:Math.min(right,r.left+r.width+gap),
  t:Math.max(top,r.top-gap),b:Math.min(bottom,r.top+r.height+gap)
 })).filter(r=>r.r>r.l&&r.b>r.t);
 const xs=[left,right,...boxes.flatMap(r=>[r.l,r.r])],ys=[top,bottom,...boxes.flatMap(r=>[r.t,r.b])];
 let best=null,bestSize=0,bestBias=Infinity;
 for(const l of xs)for(const r of xs)for(const t of ys)for(const b of ys){
  if(r<=l||b<=t||boxes.some(a=>l<a.r&&r>a.l&&t<a.b&&b>a.t))continue;
  const w=Math.min(r-l,(b-t)*aspect),h=w/aspect;
  if(w<8||h<8)continue;
  const cx=Math.min(r-w/2,Math.max(l+w/2,width/2)),cy=Math.min(b-h/2,Math.max(t+h/2,(top+bottom)/2));
  const bias=Math.hypot(cx-width/2,cy-(top+bottom)/2);
  if(w>bestSize+1e-6||Math.abs(w-bestSize)<1e-6&&bias<bestBias){
   best={left:cx-w/2,top:cy-h/2,width:w,height:h};bestSize=w;bestBias=bias;
  }
 }
 return best;
}
// A temporary, non-interactive capture camera sits directly on the screen's
// normal at the screen's eye height. Off-axis projection places the CRT in
// the free picture region without tilting it or moving the actual player.
export function frameTelevision(pose,rect,width,height){
 if(!pose||!rect||!(pose.w>0&&pose.h>0&&rect.width>0&&rect.height>0&&width>0&&height>0))return null;
 const yaw=pose.yaw||0,baseHalf=flatHalfHeight(width,height);
 // On a narrow phone the aperture can need a smaller projection than the
 // centered couch provides. Widen only this frozen camera rather than
 // backing through the sofa; keep the existing horizontal FOV safety cap.
 const requiredHalf=pose.w*height/(2*2.7*rect.width);
 const maxHalf=Math.min(1,Math.tan(FLAT_HORIZONTAL_LIMIT*Math.PI/360)*height/width);
 const half=Math.max(baseHalf,Math.min(requiredHalf,maxHalf));
 const dist=Math.max(.5,pose.w*height/(2*half*rect.width));
 const player={x:pose.x+Math.sin(yaw)*dist,y:pose.y-DESKTOP_EYE,z:pose.z+Math.cos(yaw)*dist,yaw,pitch:0};
 const viewOffset={x:width/2-(rect.left+rect.width/2),y:height/2-(rect.top+rect.height/2),fov:2*Math.atan(half)*180/Math.PI};
 const projected=projectScreenRect(pose,player,width,height,viewOffset);
 return projected?{player,viewOffset,rect:projected}:null;
}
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
