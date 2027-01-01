// Folder indexes contain paths and file handles, never ROM bytes. Artwork is
// matched locally before using the remote thumbnail service.
import {mediaKind,isCoverName,normalizeItem,mediaLimit} from './media-catalog.js';
export const MAX_FOLDER_ENTRIES=20000;
const stem=name=>name.replace(/\.[^.]+$/,'').replace(/\.(nes|sfc|smc|gb|gbc|gba|gen|md|smd)$/i,'').toLowerCase();
const parent=path=>path.split('/').slice(0,-1).join('/');
export function indexFolder(entries,sourceId,source='folder'){
 const art=new Map(),files=new Map(),covers=new Map(),items=[];
 for(const e of entries){
  if(!isCoverName(e.name))continue;
  const key=stem(e.name),group=art.get(key)||[];group.push(e);art.set(key,group);
 }
 for(const e of entries){
  const kind=mediaKind(e.name);
  if((kind!=='game'&&!(source==='android'&&kind==='video'))||(e.size!=null&&(e.size<1||e.size>mediaLimit(kind))))continue;
  const id=source+'\n'+sourceId+'\n'+e.path;
  const item=normalizeItem({id,name:e.name,kind,size:e.size||0,source,folderPath:e.path,folderKey:id,androidId:source==='android'?e.ref:''});
  if(!item)continue;
  const dir=parent(e.path),choices=art.get(stem(e.name))||[];
  const ranked=choices.map(c=>{const p=parent(c.path),sub=p.split('/').at(-1)||'';
   return {c,rank:p===dir?4:parent(p)===dir&&/^(covers?|artwork|images|named_boxarts|boxart|thumbnails)$/i.test(sub)?3:choices.length===1?1:0};
  }).filter(x=>x.rank).sort((a,b)=>b.rank-a.rank||a.c.path.localeCompare(b.c.path));
  if(ranked.length&&(ranked.length===1||ranked[0].rank>ranked[1].rank)){
   covers.set(id,ranked[0].c.ref);
   if(source==='android')item.androidCoverId=ranked[0].c.ref;
  }
  files.set(id,e.ref);items.push(item);
 }
 return {items,files,covers};
}
export async function scanDirectory(handle,sourceId){
 const entries=[];let visited=0,truncated=false;
 async function walk(dir,prefix,depth){
  if(depth>16){truncated=true;return}
  for await(const [name,ref] of dir.entries()){
   if(++visited>MAX_FOLDER_ENTRIES){truncated=true;return}
   const path=prefix+name;
   if(ref.kind==='directory')await walk(ref,path+'/',depth+1);
   else if(mediaKind(name)==='game'||isCoverName(name))entries.push({name,path,ref});
   if(visited>MAX_FOLDER_ENTRIES)return;
  }
 }
 await walk(handle,'',0);
 return {...indexFolder(entries,sourceId),truncated};
}
