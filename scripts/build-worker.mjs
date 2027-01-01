import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
const files=Object.create(null);
for(const item of readdirSync('dist',{withFileTypes:true})){
 if(!item.isFile())continue;
 if(!/\.(html|js|mjs|css|json|webmanifest|txt)$/.test(item.name))continue;
 const type={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json',webmanifest:'application/manifest+json',txt:'text/plain; charset=utf-8'}[item.name.split('.').at(-1)];
 files['/'+item.name]=[type,readFileSync('dist/'+item.name,'utf8')];
}
const api=readFileSync('worker/media.js','utf8').replaceAll('export const ','const ').replace('export async function ','async function ');
const entry=api+'\nconst assets='+JSON.stringify(files)+';\n'+`
export default {async fetch(request,env){
 const url=new URL(request.url);
 try{
  if(url.pathname.startsWith('/api/media/'))return await handleMedia(request,env);
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405});
  const key=url.pathname==='/'?'/index.html':url.pathname==='/library'?'/library.html':url.pathname;
  const file=assets[key];if(!Object.hasOwn(assets,key)||!file)return new Response('Not found',{status:404});
  return new Response(request.method==='HEAD'?null:file[1],{headers:{'Content-Type':file[0],'Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'}});
 }catch(e){console.error('MegaDive request failed',e?.message);return failure('Request failed. Please try again.',500)}
}};
`;
mkdirSync('dist/server',{recursive:true});
mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/server/index.js',entry);
writeFileSync('dist/.openai/hosting.json',readFileSync(existsSync('.openai/hosting.json') ? '.openai/hosting.json' : '.openai/hosting.example.json'));
console.log('Worker compressed bytes: '+gzipSync(entry).length);
