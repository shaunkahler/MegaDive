// Circuit Run: a small original, offline turn-based arcade puzzle.
// Loaded only when selected. No external resources, ROMs or dependencies.
const SIZE=6,EXIT=35,CHARGE=[5,14,22,30],WALLS=[8,9,15,20,26];
export function createCircuit(){
 let position=0,charges=new Set(CHARGE),moves=0,done=false;
 return {
  reset(){position=0;charges=new Set(CHARGE);moves=0;done=false},
  move(i){
   if(done||!Number.isInteger(i)||i<0||i>=SIZE*SIZE||WALLS.includes(i))return false;
   if(Math.abs(i%SIZE-position%SIZE)+Math.abs(Math.floor(i/SIZE)-Math.floor(position/SIZE))!==1)return false;
   if(i===EXIT&&charges.size)return false;
   position=i;charges.delete(i);moves++;done=i===EXIT;return true
  },
  snapshot(){
   return {rows:SIZE,cols:SIZE,moves,left:charges.size,done,cells:Array.from({length:SIZE*SIZE},(_,i)=>i===position?'◆':WALLS.includes(i)?'■':charges.has(i)?'✦':i===EXIT?'◎':'')}
  }
 }
}
