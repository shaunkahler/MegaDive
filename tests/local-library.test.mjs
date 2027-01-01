import test from 'node:test';
import assert from 'node:assert/strict';
import {scanDirectory,indexFolder} from '../dist/local-library.js';
import {createMemoryStore} from '../dist/media-store.js';
import {createActivity} from '../dist/retro-activity.js';
import {createShelfState,setShelfItems,shelfItems,shelfInfo,setShelfPage,moveShelf} from '../dist/media-shelf.js';
import {InputRouter} from '../dist/input-router.js';

function mockFolder(entries){
 let permission='granted';
 const handle={kind:'directory',name:'ROMs',async *entries(){yield*Object.entries(entries)},async queryPermission(){return permission},async requestPermission(){permission='granted';return permission}};
 return {handle,deny(){permission='prompt'}};
}
test('linked directory scan does not read ROM bytes, and matches adjacent artwork, with duplicate basenames preserved',async()=>{
 let reads=0;
 const file=name=>({kind:'file',async getFile(){reads++;return new File(['rom'],name)}});
 const a=file('Same.nes'),b=file('Same.nes'),art=file('Same.png');
 const root=mockFolder({NES:mockFolder({'Same.nes':a,covers:mockFolder({'Same.png':art}).handle}).handle,Other:mockFolder({'Same.nes':b,'Same.png':file('Same.png')}).handle,'ignore.txt':file('ignore.txt')});
 const result=await scanDirectory(root.handle,'test');
 assert.equal(reads,0);assert.equal(result.items.length,2);
 assert.notEqual(result.items[0].id,result.items[1].id);
 assert.equal(result.covers.get(result.items[0].id),art);
 assert.equal(result.files.get(result.items[1].id),b);
});
test('directory permission and index survive activity reopen; launch reads selected ROM directly without caching it',async()=>{
 const store=createMemoryStore(),file=new File(['demo'],'Demo.nes');let reads=0,played;
 const root=mockFolder({'Demo.nes':{kind:'file',async getFile(){reads++;return file}}});
 const make=()=>createActivity({owner:'md.retro',mediaStore:store,input:new InputRouter(),update(){},chooseDirectory:async()=>root.handle,isolate(path,cb){queueMicrotask(()=>cb({type:'hello'}));return {send(type,data){if(type==='init')played=data.file},close(){}}}});
 let game=make();await game.action('link-folder');assert.equal(game.phoneMedia().items.length,1);
 assert.equal(reads,0);assert.equal((await store.getFolder()).handle,root.handle);game.close();
 root.deny();game=make();await game.action('library');
 assert.equal(game.phoneMedia().folderLabel,'Reconnect folder');assert.equal(game.phoneMedia().items.length,1);
 await game.action('link-folder');assert.equal(game.phoneMedia().folderLabel,'Change game folder');
 await game.action('shelf-item:0');await new Promise(r=>setImmediate(r));assert.equal(played,file);assert.equal(reads,1);assert.equal((await store.list()).length,0);
 game.action('cancel-launch');await game.action('unlink-folder');assert.equal(await store.getFolder(),null);assert.equal(game.phoneMedia().items.length,0);game.close();
});
test('large catalog uses 18-item pages, keyboard can traverse them, and query/console narrow results',()=>{
 const shelf=createShelfState();
 setShelfItems(shelf,Array.from({length:1000},(_,i)=>({name:'Game '+String(i).padStart(4,'0')+(i%2?'.nes':'.gba'),cached:true})),[],[]);
 assert.equal(shelfInfo(shelf).count,1000);assert.equal(shelfInfo(shelf).compact,true);assert.equal(shelfItems(shelf).length,18);
 moveShelf(shelf,18);assert.equal(shelf.page,1);assert.equal(shelf.selected,0);
 setShelfPage(shelf,55);assert.equal(shelfItems(shelf).length,10);
 shelf.query='Game 000';shelf.system='NES';setShelfPage(shelf,0);
 assert.equal(shelfInfo(shelf).count,5);assert.equal(shelfItems(shelf).length,5);
});
test('fallback imports matched path-specific game files and covers without uploading',async()=>{
 const store=createMemoryStore();let choose,uploads=0;
 const rom=new File(['demo'],'Demo.nes'),cover=new File(['image'],'Demo.png');Object.defineProperty(rom,'webkitRelativePath',{value:'Games/NES/Demo.nes'});Object.defineProperty(cover,'webkitRelativePath',{value:'Games/NES/Demo.png'});
 const game=createActivity({owner:'md.retro',input:new InputRouter(),update(){},mediaStore:store,pickMedia(state,done,fail,mode){assert.equal(mode,'folder');choose=done;return ()=>{}},onlineMedia:{list:async()=>[],upload:async()=>{uploads++}}});
 await game.action('link-folder');choose([rom,cover]);await new Promise(r=>setImmediate(r));
 const items=await store.list();assert.equal(items.length,1);assert.equal(await store.blob(items[0].id),rom);assert.equal(await store.cover(items[0].id),cover);assert.equal(uploads,0);game.close();
});
