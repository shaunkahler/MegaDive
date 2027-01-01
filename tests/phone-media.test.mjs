import test from 'node:test';
import assert from 'node:assert/strict';
import {createPhoneMedia} from '../dist/phone-media.js';
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.attributes={};this.scrollLeft=0;this.textContent='';this.hidden=false;this.classList={toggle(){},remove(){}}}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 setAttribute(k,v){this.attributes[k]=v}
 addEventListener(k,fn){this.listeners[k]=fn}
 getContext(){return {drawImage(){}}}
 click(){this.listeners.click?.()}
}
test('phone view preserves the scroller and buttons across progress and cover updates; taps dispatch stable item IDs',()=>{
 const old=globalThis.document;
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const root=new Element('section'),calls=[],ui=createPhoneMedia(root,(...args)=>calls.push(args));
  const items=Array.from({length:12},(_,i)=>({id:'id-'+i,title:'Demo '+i,system:'NES'}));
  const state={mode:'shelf',filter:'game',items,covers:new Map(),selectedId:'id-0',message:''};
  assert(ui.render(state));const more=root.children[0].children[1].children[1],extra=root.children[5];assert(extra.hidden);more.click();assert(!extra.hidden);more.click();assert(extra.hidden);const track=root.children[1],card=track.children[5];
  assert.equal(track.children.length,12);track.scrollLeft=270;
  ui.render({...state,fetchingId:'id-5',progress:.5});
  assert.equal(track.scrollLeft,270);assert.equal(track.children[5],card);
  assert.equal(card.children.at(-1).value,.5);
  state.covers.set('id-5',{width:80,height:120});ui.render(state);
  assert.equal(track.children[5],card);assert.equal(card.children[0].hidden,false);
  card.click();assert.deepEqual(calls,[['shelf-id','id-5']]);
  ui.render({...state,mode:'loading',name:'Demo 5',message:'Starting emulator…'});
  assert(!track.hidden,'core loading keeps existing covers visible');assert.equal(track.children[5],card);assert.equal(track.scrollLeft,270);assert.equal(root.children[3].textContent,'Starting emulator…');
  card.click();assert.equal(calls.length,1,'loading does not launch a second game');
  const cancel=root.children[4].children[2];assert(!cancel.hidden);cancel.click();assert.deepEqual(calls.at(-1),['cancel-launch',undefined]);
  ui.render({...state,mode:'ready',name:'Demo 5'});root.children[4].children[0].click();
  assert.deepEqual(calls.at(-1),['capture',undefined]);
  ui.hide();assert(root.hidden);
 }finally{globalThis.document=old}
});
