// One exclusive input owner. Retropad IDs are the libretro joypad ABI.
export const PAD=Object.freeze({B:0,Y:1,SELECT:2,START:3,UP:4,DOWN:5,LEFT:6,RIGHT:7,A:8,X:9,L:10,R:11,L2:12,R2:13,L3:14,R3:15});
export const KEY_PAD=Object.freeze({arrowup:4,arrowdown:5,arrowleft:6,arrowright:7,w:4,s:5,a:6,d:7,z:0,x:8,c:1,v:9,enter:3,shift:2,j:10,k:11,u:12,i:13});
const down=(g,n)=>!!(g?.buttons?.[n]?.pressed||g?.buttons?.[n]?.value>.55);
const axis=(g,n)=>Number(g?.axes?.[n])||0;
const bits=(out,i,on)=>{if(on)out|=1<<i;return out};
function directionMask(x,y){return (x<-.5?1<<6:0)|(x>.5?1<<7:0)|(y<-.5?1<<4:0)|(y>.5?1<<5:0)}
// Eight directional sectors with a small neutral center. A captured thumb
// may roll from cardinal to diagonal directions without lifting off the pad.
export function touchDirectionMask(clientX,clientY,rect){
 if(!rect||!(rect.width>0&&rect.height>0))return 0;
 const x=2*(clientX-rect.left)/rect.width-1,y=2*(clientY-rect.top)/rect.height-1;
 if(!Number.isFinite(x)||!Number.isFinite(y)||Math.hypot(x,y)<.18||Math.max(Math.abs(x),Math.abs(y))>1.5)return 0;
 const a=Math.abs(x),b=Math.abs(y);
 return directionMask(a>=b*.414?(x<0?-1:1):0,b>=a*.414?(y<0?-1:1):0);
}
// Physical Quest controls are independent from the virtual RetroPad. Right grip
// is deliberately absent: it always releases the exclusive game focus.
export const XR_CONTROLS=Object.freeze([
 ['leftClick','Left stick click','left',3],['rightClick','Right stick click','right',3],
 ['leftTrigger','Left trigger','left',0],['rightTrigger','Right trigger','right',0],
 ['leftGrip','Left grip','left',1],['leftX','Left X','left',4],['leftY','Left Y','left',5],
 ['rightA','Right A','right',4],['rightB','Right B','right',5],
 ['leftRest','Left thumb rest','left',6],['rightRest','Right thumb rest','right',6]
].map(Object.freeze));
export const XR_PRESETS=Object.freeze({
 standard:Object.freeze({leftClick:PAD.L3,rightClick:PAD.START,leftTrigger:PAD.L,rightTrigger:PAD.R,leftGrip:PAD.SELECT,leftX:PAD.X,leftY:PAD.Y,rightA:PAD.A,rightB:PAD.B,leftRest:-1,rightRest:-1}),
 accessible:Object.freeze({leftClick:PAD.START,rightClick:-1,leftTrigger:PAD.L,rightTrigger:PAD.R,leftGrip:PAD.SELECT,leftX:PAD.X,leftY:PAD.Y,rightA:PAD.A,rightB:PAD.B,leftRest:-1,rightRest:-1})
});
export function normalizeXRBindings(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==XR_CONTROLS.length)return null;
 const result={};
 for(const [id] of XR_CONTROLS){const n=raw[id];if(!Object.hasOwn(raw,id)||!Number.isInteger(n)||n< -1||n>15)return null;result[id]=n}
 return result
}
export function thumbrestTouched(input){
 // Index 6 is device-specific. Only recognized Touch profiles may use it.
 if(!input?.profiles?.some(p=>p==='oculus-touch'||p.startsWith('oculus-touch-v')||p.startsWith('meta-quest-touch-')))return false;
 const b=input.gamepad?.buttons?.[6];return !!(b?.touched||b?.pressed||b?.value>.55)
}
function stickNeutral(input){const g=input?.gamepad,o=g?.axes?.length>=4?2:0;return Math.abs(axis(g,o))<=.2&&Math.abs(axis(g,o+1))<=.2}
function controlDown(input,index){return index===6?thumbrestTouched(input):down(input?.gamepad,index)}
export function xrPad(left,right,bindings=XR_PRESETS.standard){
 const l=left?.gamepad,o=l?.axes?.length>=4?2:0;
 let mask=directionMask(axis(l,o),axis(l,o+1));
 for(const [name,,side,index] of XR_CONTROLS){const id=bindings[name];if(Number.isInteger(id)&&id>=0&&id<16)mask=bits(mask,id,controlDown(side==='left'?left:right,index))}
 return mask
}
// Only mapped controls count toward game neutral. A drifting right stick (and
// even a physically stuck right stick click when unbound) cannot block capture.
export function xrGameNeutral(left,right,bindings){
 return stickNeutral(left)&&xrPad(left,right,bindings)===0&&!down(right?.gamepad,1)
}
// Ignore unused axes in the world too: click and thumb-rest turning do not
// use right-stick axes. TurnController re-arms touch/click on release.
export function xrWorldNeutral(left,right,mode){
 if(!stickNeutral(left)||(['snap','smooth'].includes(mode)&&!stickNeutral(right)))return false;
 for(const input of [left,right])for(const n of [0,1,4,5])if(down(input?.gamepad,n))return false;
 return true
}
export function standardPad(g){
 if(!g||g.mapping!=='standard')return 0;
 let mask=directionMask(axis(g,0),axis(g,1));
 for(const [b,id] of [[0,PAD.B],[1,PAD.A],[2,PAD.Y],[3,PAD.X],[4,PAD.L],[5,PAD.R],[6,PAD.L2],[7,PAD.R2],[8,PAD.SELECT],[9,PAD.START],[10,PAD.L3],[11,PAD.R3],[12,PAD.UP],[13,PAD.DOWN],[14,PAD.LEFT],[15,PAD.RIGHT]])mask=bits(mask,id,down(g,b));
 return mask
}
export function keyboardPad(keys){let mask=0;for(const key of keys)if(Object.hasOwn(KEY_PAD,key))mask|=1<<KEY_PAD[key];return mask}
export function xrNeutral(inputs){return inputs.every(({gamepad:g})=>!g||(![...(g.axes||[])].slice(g.axes?.length>=4?2:0).some(v=>Math.abs(v)>.2)&&![...(g.buttons||[])].some(b=>b.pressed||b.value>.3)))}
export class InputRouter {
 constructor(onChange=()=>{}){this.owner=null;this.sink=null;this.onRelease=null;this.last=0;this.armed=false;this.returnGate=false;this.onChange=onChange}
 capture(owner,sink,onRelease){
  if(this.owner===owner)return true;
  if(this.owner)throw Error('Another activity owns input');
  if(typeof sink!=='function')throw Error('Missing game input handler');
  this.owner=owner;this.sink=sink;this.onRelease=onRelease;this.last=0;this.armed=false;this.returnGate=false;this.onChange(owner);return true
 }
 sample(mask,neutral=mask===0){
  if(!this.owner)return false;
  if(!this.armed){if(neutral&&mask===0)this.armed=true;return true}
  mask=mask&0xffff;
  if(mask!==this.last){this.last=mask;this.sink(mask)}
  return true
 }
 release(owner){
  if(!this.owner||owner&&owner!==this.owner)return false;
  const sink=this.sink,done=this.onRelease;this.owner=null;this.sink=null;this.onRelease=null;this.last=0;this.armed=false;this.returnGate=true;
  try{sink(0)}finally{try{done?.()}finally{this.onChange(null)}}return true
 }
 // After releasing an activity, hold world motion until controls are neutral.
 worldReady(neutral){if(this.owner)return false;if(this.returnGate&&neutral)this.returnGate=false;return !this.returnGate}
}
