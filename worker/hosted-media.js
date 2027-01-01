// Hosted Grok/Vercel entry: use the storage gateway when its server secrets
// are set, otherwise keep the existing Sites media handler unchanged.
import {handleMedia} from './media.js';
import {gatewayConfigured,handleGatewayMedia} from './storage-gateway.js';

export async function handleHostedMedia(request,env=process.env,fetcher=fetch){
 const url=new URL(request.url);
 if(request.method==='GET'&&url.pathname==='/api/media/cover')return handleMedia(request,env);
 if(gatewayConfigured(env))return handleGatewayMedia(request,env,fetcher);
 return handleMedia(request,env);
}
