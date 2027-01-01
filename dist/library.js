import {uploadGameFiles} from './rom-upload.js';
const root='/api/media/games',head={'X-MegaDive-Library':'1'},$=id=>document.getElementById(id);
const upload=$('upload-input'),status=$('status'),games=$('games');
function size(n){return n>=1073741824?(n/1073741824).toFixed(2)+' GiB':n>=1048576?(n/1048576).toFixed(1)+' MiB':(n/1024).toFixed(1)+' KiB'}
async function response(r){let data;try{data=await r.json()}catch{throw Error('The online library is unavailable.')}if(!r.ok)throw Error(data.error||'Request failed.');return data}
async function refresh(){
 const data=await response(await fetch(root,{cache:'no-store',credentials:'same-origin'}));
 $('usage').textContent=size(data.used)+' used · up to '+size(data.capacity);
 $('fill').style.width=Math.min(100,100*data.used/data.capacity)+'%';
 games.replaceChildren();
 if(!data.items.length){const el=document.createElement('li');el.className='empty';el.textContent='No games uploaded yet.';games.append(el)}
 for(const game of data.items){
  const row=document.createElement('li'),name=document.createElement('div'),more=document.createElement('small'),del=document.createElement('button');
  name.className='name';name.textContent=game.name;more.textContent=game.system+' · '+size(game.size);name.append(more);del.textContent='Remove';
  del.onclick=async()=>{if(!confirm('Remove '+game.name+' from the online library?'))return;del.disabled=true;try{await response(await fetch(root+'/'+game.id+'?etag='+encodeURIComponent(game.etag),{method:'DELETE',headers:head}));await refresh()}catch(e){status.textContent=e.message;del.disabled=false}};
  row.append(name,del);games.append(row);
 }
}
upload.addEventListener('change',async()=>{
 const files=Array.from(upload.files);if(!files.length)return;
 upload.disabled=true;$('refresh').disabled=true;
 try{
  const result=await uploadGameFiles(files,{progress:text=>status.textContent=text});
  await refresh();status.textContent=result.summary+(result.errors.length?'\n'+result.errors.join('\n'):'');
 }catch(e){status.textContent=e.message}
 finally{upload.value='';upload.disabled=false;$('refresh').disabled=false}
});
$('refresh').onclick=()=>refresh().catch(e=>status.textContent=e.message);
refresh().catch(e=>status.textContent=e.message);
