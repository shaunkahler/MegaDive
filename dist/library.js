import {uploadOnline,listOnline,removeOnline} from './library-client.js';
import {zipEntries,unpack} from './zip-roms.js';
const $ = id => document.getElementById(id);
const upload = $('upload-input'), status = $('status'), games = $('games');
function size(n){return n>=1073741824?(n/1073741824).toFixed(2)+' GiB':n>=1048576?(n/1048576).toFixed(1)+' MiB':(n/1024).toFixed(1)+' KiB'}
async function refresh(){
 const items = await listOnline();
 try{
  const listing=await fetch('/api/media/items',{cache:'no-store',credentials:'same-origin'});
  const meta=listing.ok?await listing.json():{};
  window.__megadiveCanDelete=meta.canDelete!==false;
 }catch{window.__megadiveCanDelete=true}
 games.replaceChildren();
 if(!items.length){const el=document.createElement('li');el.className='empty';el.textContent='No items yet.';games.append(el)}
 for(const item of items){
  const row=document.createElement('li'),name=document.createElement('div'),more=document.createElement('small'),del=document.createElement('button');
  name.className='name';name.textContent=item.title||item.name;more.textContent=(item.system||item.kind)+' · '+size(item.size);name.append(more);del.textContent='Remove';
  del.onclick=async()=>{if(!confirm('Remove '+item.name+' from the online library?'))return;del.disabled=true;try{await removeOnline(item);await refresh()}catch(e){status.textContent=e.message;del.disabled=false}};
  row.append(name);if(window.__megadiveCanDelete!==false)row.append(del);games.append(row);
 }
 $('usage').textContent=items.length+' item'+(items.length===1?'':'s');
}
async function addFiles(files){
 let ok=0,failed=0,errors=[];
 for(const file of files){
  try{
   if(/\.zip$/i.test(file.name)){
    const entries=await zipEntries(file);
    for(const entry of entries)await uploadOnline(await unpack(file,entry));
   }else{
    const saved=await uploadOnline(file);
    if(saved?.localOnly){status.textContent='Videos stay on this device.';continue}
   }
   ok++;
  }catch(e){failed++;if(errors.length<8)errors.push(file.name+': '+(e.message||e))}
 }
 return {ok,failed,errors};
}
upload.addEventListener('change',async()=>{
 const files=Array.from(upload.files);if(!files.length)return;
 upload.disabled=true;$('refresh').disabled=true;
 try{
  const result=await addFiles(files);
  const note=status.textContent;
  await refresh();
  status.textContent=result.ok+' added · '+result.failed+' failed'+(result.errors.length?'\n'+result.errors.join('\n'):'')+(note.includes('Videos stay')?'\nVideos stay on this device.':'');
 }catch(e){status.textContent=e.message}
 finally{upload.value='';upload.disabled=false;$('refresh').disabled=false}
});
$('refresh').onclick=()=>refresh().catch(e=>status.textContent=e.message);
refresh().catch(e=>status.textContent=e.message);
