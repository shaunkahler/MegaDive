// Developer reference. Local-only HTTP backend; deploy behind your own HTTPS reverse proxy.
// This process is an isolated single-player demo, not a multi-user production service.
import http from 'node:http';
const port=Number(process.env.PORT||8080),origin=process.env.MEGADIVE_ORIGIN||'*';
const fresh=()=>['●',...Array(15).fill('')];let cells=fresh();
function index(s){if(typeof s!=='string'||! /^[a-d][1-4]$/.test(s))return -1;return (4-Number(s[1]))*4+s.charCodeAt(0)-97}
const server=http.createServer(async(req,res)=>{
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Accept','Content-Type':'application/json','Vary':'Origin','Cache-Control':'no-store'};
 const send=(code,body)=>{res.writeHead(code,headers);res.end(JSON.stringify(body))};
 if(req.method==='OPTIONS'){res.writeHead(204,headers);res.end();return}
 if(req.method==='GET'&&req.url==='/status'){send(200,{answer:'Service ready'});return}
 if(req.method!=='POST'){send(404,{error:'Unknown route'});return}
 let raw='';try{for await(const chunk of req){raw+=chunk;if(raw.length>4096){send(413,{error:'Too large'});return}}const data=JSON.parse(raw);
 if(req.url==='/echo'&&typeof data.prompt==='string'){send(200,{answer:'Echo: '+data.prompt.slice(0,1000)});return}
 if(req.url==='/reset'){cells=fresh();send(200,{message:'New board',cells});return}
 if(req.url==='/move'){
  const a=index(data.from),b=index(data.to);if(a<0||b<0||!cells[a]||cells[b]){send(200,{message:'Select the token and an empty square',cells});return}
  cells[b]=cells[a];cells[a]='';send(200,{message:'Played '+data.from+' to '+data.to,cells});return
 }
 send(400,{error:'Bad request'});
 }catch{send(400,{error:'Invalid JSON'})}
});
server.listen(port,'127.0.0.1',()=>console.log('Demo backend on http://127.0.0.1:'+port+' (put behind HTTPS for activity use)'));
