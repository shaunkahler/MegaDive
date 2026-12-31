// One exclusive input owner. Retropad IDs are the libretro joypad ABI.
export const PAD=Object.freeze({B:0,Y:1,SELECT:2,START:3,UP:4,DOWN:5,LEFT:6,RIGHT:7,A:8,X:9,L:10,R:11,L2:12,R2:13,L3:14,R3:15});
export const KEY_PAD=Object.freeze({arrowup:4,arrowdown:5,arrowleft:6,arrowright:7,w:4,s:5,a:6,d:7,z:0,x:8,c:1,v:9,enter:3,shift:2,j:10,k:11,u:12,i:13});
const down=(g,n)=>!!(g?.buttons?.[n]?.pressed||g?.buttons?.[n]?.value>.55);
const axis=(g,n)=>Number(g?.axes?.[n])||0;
const bits=(out,i,on)=>{if(on)out|=1<<i;return out};
function directionMask(x,y){return (x<-.5?1<<6:0)|(x>.5?1<<7:0)|(y<-.5?1<<4:0)|(y>.5?1<<5:0)}
export function xrPad(left,right){
 const l=left?.gamepad,r=right?.gamepad,o=l?.axes?.length>=4?2:0;
 let mask=directionMask(axis(l,o),axis(l,o+1));
 for(const [g,b,id] of [[r,4,PAD.A],[r,5,PAD.B],[l,4,PAD.X],[l,5,PAD.Y],[l,0,PAD.L],[r,0,PAD.R],[l,1,PAD.SELECT],[r,3,PAD.START],[l,3,PAD.L3]])mask=bits(mask,id,down(g,b));
 return mask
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
