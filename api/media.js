import {handleHostedMedia} from '../worker/hosted-media.js';

async function readBody(req){
 const chunks=[];
 for await (const chunk of req) chunks.push(chunk);
 return chunks.length?Buffer.concat(chunks):undefined;
}

function requestURL(req){
 const host=req.headers['x-forwarded-host']||req.headers.host||'localhost';
 const proto=req.headers['x-forwarded-proto']||'https';
 const incoming=req.url||'/api/media';
 if(incoming.startsWith('http://')||incoming.startsWith('https://'))return incoming;
 return proto+'://'+host+(incoming.startsWith('/')?incoming:'/'+incoming);
}

export default async function handler(req,res){
 try{
  const method=req.method||'GET';
  const headers=new Headers();
  for(const [key,value] of Object.entries(req.headers||{})){
   if(typeof value==='string')headers.set(key,value);
   else if(Array.isArray(value))headers.set(key,value.join(', '));
  }
  const body=['GET','HEAD'].includes(method)?undefined:await readBody(req);
  const response=await handleHostedMedia(new Request(requestURL(req),{method,headers,body}),process.env);
  res.statusCode=response.status;
  response.headers.forEach((value,key)=>res.setHeader(key,value));
  if(method==='HEAD'||!response.body){res.end();return}
  const reader=response.body.getReader();
  while(true){const {done,value}=await reader.read();if(done)break;res.write(Buffer.from(value))}
  res.end();
 }catch{
  res.statusCode=502;
  res.setHeader('Content-Type','application/json');
  res.setHeader('Cache-Control','no-store');
  res.end(JSON.stringify({error:'The online library is unavailable.'}));
 }
}
