import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createActivity,romCore} from '../dist/retro-activity.js';
import {InputRouter} from '../dist/input-router.js';

const file=new File(['fixture'],'test.NES');
function fixture(overrides={}){
 const log=[];
 let recv;
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){},
  isolate(path,receive){recv=receive;log.push(path);return {send:(...a)=>log.push(a),close(){}}},...overrides});
 function view(){
  const buttons={},text=[];
  game.draw({txt:s=>text.push(s),btn:(id,s)=>buttons[id]=s,footer:s=>text.push(s),croppedText:s=>text.push(s),sub:s=>text.push(s)});
  return {buttons,text:text.join(' ')}
 }
 return {game,view,log,send:type=>recv({type})}
}

test('silent cancel in VR stays in VR without exiting, then loads in the same activity',async()=>{
 let xr=true,left=0,done,cleaned=0,recvRef;
 const log=[];
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){},immersive:()=>xr,leaveVR:async()=>{left++;xr=false},
  pickLocal(state,complete){assert.equal(state,false);done=complete;return ()=>cleaned++},
  isolate(path,receive){recvRef=receive;log.push(path);return {send:(...a)=>log.push(a),close(){}}}});
 function view(){const buttons={},text=[];game.draw({txt:s=>text.push(s),btn:(id,s)=>buttons[id]=s,footer:s=>text.push(s),croppedText:s=>text.push(s),sub:s=>text.push(s),ctx:{save(){},restore(){},beginPath(){},rect(){},clip(){},fill(){},stroke(){},fillRect(){},drawImage(){},roundRect(){return this}}});return {buttons,text:text.join(' ')}}
 game.action('choose');
 assert.equal(typeof done,'function');
 done(null);
 assert.equal(view().buttons['module:flat-pick'],undefined);
 assert(view().buttons['module:cancel-pick']);
 assert.equal(left,0);
 assert.equal(xr,true);
 done(new File(['x'],'archive.zip'));
 await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));
 assert.match(view().text,/uncompressed|ZIP/);
 assert.equal(log.length,0);
 done(file);await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));assert.equal(cleaned,1);
 recvRef({type:'hello'});assert.equal(log[1][1].file.name,file.name);assert.equal(log[1][1].core,'nes');
 recvRef({type:'ready'});
 // In VR, do not mark ready/capture until the first real frame arrives.
 assert.equal(view().buttons['module:capture'],undefined);
 recvRef({type:'frame',image:{width:256,height:240,close(){}}});
 assert(view().buttons['module:capture']);
 game.close()
});

test('the browser only stores a ROM on request and saved games work without another picker',async()=>{
 const files=new Map();
 const storage=async(op,key,value)=>{
  if(op==='list')return [...files.keys()];
  if(op==='add')return files.set(key,value);
  if(op==='remove')return files.delete(key);
  return files.get(key)
 };
 const media=new Map();
 const mediaStore={
  async list(){return [...media.values()].map(row=>row.item)},
  async get(id){return media.get(id)?.item||null},
  async put(item,blob){media.set(item.id,{item:{...item,cached:true},blob});return item},
  async blob(id){return media.get(id)?.blob||null},
  async remove(id){media.delete(id)},
  async setCover(){},
  async cover(){return null}
 };
 const first=fixture({gameStore:storage,mediaStore});
 await first.game.action('rom',file);await new Promise(r=>setImmediate(r));
 assert.equal(media.size,1);
 first.game.close();
 const second=fixture({gameStore:storage,mediaStore});await new Promise(r=>setImmediate(r));
 second.game.action('library');await new Promise(r=>setImmediate(r));
 assert(second.view().text.includes('test')||second.view().buttons['module:shelf-item:0']);
 await second.game.action('shelf-item:0');await new Promise(r=>setImmediate(r));second.send('hello');
 assert.equal(second.log[1][1].file.name,file.name);assert.equal(await second.log[1][1].file.text(),await file.text());
 second.game.close()
});

test('native picker only displays folders and matching files and reads the selected entry',async()=>{
 const reads=[];
 const {game,view,log}=fixture({deviceFiles:{
  list:async id=>({id,entries:id?[{name:'photo.jpg'},file,{name:'old.state'}]:[{directory:true,id:'folder',name:'Games'}]}),
  read:async entry=>{reads.push(entry);return entry}
 }});
 await game.action('choose');await game.action('entry:0');
 assert.equal(view().buttons['module:entry:0'],file.name);
 assert(!view().buttons['module:entry:1']);
 await game.action('entry:0');assert.deepEqual(reads,[file]);assert.equal(log[0],'./retro-frame.html');game.close()
});

test('parking cancels an in-flight native read and discards the result',async()=>{
 let finish;
 const {game,log}=fixture({deviceFiles:{list:async()=>({entries:[file]}),read:()=>new Promise(r=>finish=r)}});
 await game.action('choose');const pending=game.action('entry:0');
 game.park();finish(file);await pending;assert.equal(log.length,0);game.close()
});

test('ROM names require supported extensions and cannot match inherited keys',()=>{
 for(const name of ['nes','bad.zip','foo.constructor','x.__proto__'])assert.equal(romCore(name),null)
});

test('both sandbox policies allow exactly the embedded bootstrap by hash',()=>{
 const source=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const html=source('dist/retro-frame.html'),java=source('android/src/main/java/xr/megadive/browser/BrowserService.java');
 const [,script]=html.match(/<script>([\s\S]+?)<\/script>/);
 const hash=createHash('sha256').update(script).digest('base64');
 for(const policy of [html,java])assert(policy.includes("script-src 'sha256-"+hash+"' "));
 assert(!html.includes('script src='));
 assert(java.includes("sandbox allow-scripts; frame-ancestors 'self'"))
});
