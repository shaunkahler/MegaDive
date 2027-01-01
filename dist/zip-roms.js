const limit=16*1024*1024;
const supported=name=>/\.(nes|sfc|smc|gb|gbc|gba|md|gen|smd)$/i.test(name);
const dv=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
export async function zipEntries(file){
 // Ordinary ZIPs use a central directory; ZIP64, encrypted and split archives are deliberately rejected.
 const tail=new Uint8Array(await file.slice(Math.max(0,file.size-65557)).arrayBuffer()),v=dv(tail);let at=-1;
 for(let i=tail.length-22;i>=0;i--)if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===tail.length){at=i;break}
 if(at<0||v.getUint16(at+4,true)!==0||v.getUint16(at+6,true)!==0)throw Error('Unsupported or invalid ZIP archive.');
 const count=v.getUint16(at+10,true),cdSize=v.getUint32(at+12,true),offset=v.getUint32(at+16,true);
 if(count===65535||count>10000||cdSize>16*1024*1024||offset+cdSize>file.size)throw Error('ZIP directory is too large or ZIP64.');
 const cd=new Uint8Array(await file.slice(offset,offset+cdSize).arrayBuffer()),c=dv(cd),entries=[];let cursor=0;
 for(let i=0;i<count;i++){
  if(cursor+46>cd.length||c.getUint32(cursor,true)!==0x02014b50)throw Error('Invalid ZIP directory.');
  const flags=c.getUint16(cursor+8,true),method=c.getUint16(cursor+10,true),crc=c.getUint32(cursor+16,true),compressed=c.getUint32(cursor+20,true),uncompressed=c.getUint32(cursor+24,true),n=c.getUint16(cursor+28,true),extra=c.getUint16(cursor+30,true),comment=c.getUint16(cursor+32,true),local=c.getUint32(cursor+42,true),end=cursor+46+n+extra+comment;
  if(end>cd.length)throw Error('Invalid ZIP entry.');
  const path=new TextDecoder().decode(cd.subarray(cursor+46,cursor+46+n)),name=path.split(/[\\/]/).at(-1);
  if(supported(name)&&!path.startsWith('__MACOSX/')&&!name.startsWith('._'))entries.push({name,flags,method,crc,compressed,uncompressed,local});
  cursor=end;
 }
 return entries;
}
export async function unpack(file,e){
 if(e.flags&1||![0,8].includes(e.method))throw Error('Encrypted or unsupported compression.');
 if(e.uncompressed<1||e.uncompressed>limit||e.compressed>limit+65536)throw Error('Game exceeds 16 MiB.');
 const h=dv(new Uint8Array(await file.slice(e.local,e.local+30).arrayBuffer()));if(h.byteLength!==30||h.getUint32(0,true)!==0x04034b50)throw Error('Invalid ZIP file header.');
 const start=e.local+30+h.getUint16(26,true)+h.getUint16(28,true);
 if(start+e.compressed>file.size)throw Error('Truncated ZIP entry.');
 const data=file.slice(start,start+e.compressed);
 const stream=e.method===0?data.stream():data.stream().pipeThrough(new DecompressionStream('deflate-raw'));
 const reader=stream.getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>e.uncompressed||n>limit){await reader.cancel();throw Error('ZIP entry exceeds declared size.')}chunks.push(value)}}finally{reader.releaseLock()}
 if(n!==e.uncompressed)throw Error('ZIP entry length mismatch.');
 let crc=0xffffffff;
 for(const chunk of chunks)for(const byte of chunk){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 if(((crc^0xffffffff)>>>0)!==e.crc)throw Error('ZIP entry integrity check failed.');
 return new File(chunks,e.name);
}
