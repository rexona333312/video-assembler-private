import {createServer} from 'node:http';
import {mkdir,readFile,writeFile,rename,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {deflateSync} from 'node:zlib';

// Cache immutable provider tiles once; browser renders never send third-party API requests.
// Offline fallback: when NASA GIBS (satellite) or the terrain tiles cannot be reached, the map is not left empty.
//   * start-up probe → `status` {satellite, terrain}: GeographicMap draws its stylised vector relief instead
//     (land from the bundled Natural Earth countries, hillshade from cached/available terrain, graticule);
//   * a single tile that fails later is answered with a neutral tile (transparent satellite, sea-level terrain),
//     so one missing tile shows the vector land below it instead of cancelling the render.
// MAP_TILES_OFFLINE=1 skips the network entirely (cached tiles are still used).

const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
const crc=bytes=>{let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
const chunk=(type,data)=>{
  const head=Buffer.alloc(8);head.writeUInt32BE(data.length,0);head.write(type,4,'ascii');
  const tail=Buffer.alloc(4);tail.writeUInt32BE(crc(Buffer.concat([head.subarray(4),data])),0);
  return Buffer.concat([head,data,tail]);
};
// A solid 256×256 RGBA PNG.
export const solidPng=(r,g,b,a)=>{
  const size=256,row=Buffer.alloc(1+size*4);
  for(let x=0;x<size;x++)row.set([r,g,b,a],1+x*4);
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(size,0);ihdr.writeUInt32BE(size,4);ihdr.set([8,6,0,0,0],8);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),
    chunk('IDAT',deflateSync(Buffer.concat(Array(size).fill(row)))),chunk('IEND',Buffer.alloc(0))]);
};
// Terrarium encodes height = R*256 + G + B/256 − 32768: sea level is (128, 0, 0).
export const FALLBACK={satellite:solidPng(0,0,0,0),terrain:solidPng(128,0,0,255)};

const providerUrl=(kind,z,x,y)=>kind==='satellite'
  ?`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpeg`
  :`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const validImage=(kind,bytes)=>kind==='satellite'
  ?bytes[0]===255&&bytes[1]===216
  :bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));

export const startMapTiles=async(root,{offline=process.env.MAP_TILES_OFFLINE==='1',probeTimeout=6000}={})=>{
  const cache=resolve(root,'../../geodata/tile_cache');
  const queue=[];let active=0;
  const fallbacks={satellite:0,terrain:0};
  const limited=async(job)=>{
    if(active>=4)await new Promise(ok=>queue.push(ok));
    active++;
    try{return await job();}finally{active--;queue.shift()?.();}
  };
  const fetchTile=async(kind,z,x,y,{attempts=3,timeout=20000}={})=>{
    const folder=resolve(cache,kind,String(z),String(x)),path=resolve(folder,String(y));
    try{return await readFile(path);}catch(error){if(error.code!=='ENOENT')throw error;}
    if(offline)throw new Error(`${kind} tile ${z}/${x}/${y}: offline and not cached`);
    const url=providerUrl(kind,z,x,y);
    const bytes=await limited(async()=>{
      let last;
      for(let attempt=0;attempt<attempts;attempt++){
        try{
          const response=await fetch(url,{signal:AbortSignal.timeout(timeout)});
          if(!response.ok)throw new Error(`${kind} tile ${z}/${x}/${y}: HTTP ${response.status}`);
          return Buffer.from(await response.arrayBuffer());
        }catch(error){last=error;if(attempt<attempts-1)await new Promise(ok=>setTimeout(ok,500*(attempt+1)));}
      }
      throw new Error(`${url}: ${last.message}; ${last.cause?.message??''}`);
    });
    if(!validImage(kind,bytes))throw new Error('Provider returned an invalid map image');
    await mkdir(folder,{recursive:true});const temp=path+'.'+randomUUID();await writeFile(temp,bytes);await rename(temp,path);
    return bytes;
  };
  const cached=async kind=>{try{return (await readdir(resolve(cache,kind))).length>0;}catch{return false;}};
  // One low-zoom tile decides whether a provider is usable for this render.
  const probe=async kind=>{
    try{await fetchTile(kind,1,1,0,{attempts:1,timeout:probeTimeout});return true;}
    catch{return offline?await cached(kind):false;}
  };
  const status={satellite:await probe('satellite'),terrain:await probe('terrain')};
  const server=createServer(async(req,res)=>{
    res.setHeader('Access-Control-Allow-Origin','*');
    const m=/^\/(satellite|terrain)\/(\d{1,2})\/(\d+)\/(\d+)$/.exec(req.url);
    if(!m){res.writeHead(400).end();return;}
    const [,kind,zs,xs,ys]=m,[z,x,y]=[zs,xs,ys].map(Number);
    if(z>14||x>=2**z||y>=2**z){res.writeHead(400).end();return;}
    try{
      const bytes=await fetchTile(kind,z,x,y);
      res.setHeader('Content-Type',kind==='satellite'?'image/jpeg':'image/png');res.end(bytes);
    }catch(error){
      fallbacks[kind]++;
      if(fallbacks[kind]===1)console.error(`Map tile fallback (${kind}):`,error.message);
      res.setHeader('Content-Type','image/png');res.end(FALLBACK[kind]);
    }
  });
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  if(!status.satellite||!status.terrain)console.error(`Map tiles: satellite ${status.satellite?'ok':'unavailable'}, `+
    `terrain ${status.terrain?'ok':'unavailable'}; using the stylised offline relief where needed.`);
  return {url:`http://127.0.0.1:${server.address().port}/`,status,fallbacks,
    close:()=>new Promise(ok=>server.close(ok))};
};
