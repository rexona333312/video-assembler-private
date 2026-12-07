import React,{useEffect,useRef,useState} from 'react';
import {AbsoluteFill,useCurrentFrame,delayRender,continueRender,cancelRender,interpolate,Easing,staticFile} from 'remotion';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {FONT, useChannelFonts} from './Fonts';
import {motionFor} from './Theme';

// Four map skins, one per episode theme (geo.skin may name one). A skin grades the imagery, sets the vignette,
// the colours of routes / pins / areas, the label and title typography and where the title sits.
// `raster` grades the satellite imagery inside MapLibre (so routes, pins and areas keep the skin's own colours),
// `tint` lays a light colour wash over the whole map, `relief` colours the stylised offline map used when
// NASA GIBS (satellite) is unreachable.
export const MAP_SKINS={
  neutral:{ground:'#172120',raster:{'raster-brightness-max':.85,'raster-saturation':-.25},tint:null,vignette:'radial-gradient(ellipse at center,transparent 40%,#080b0d88)',
    route:'#e54e46',pin:'#e5c65f',area:'#e5c65f',border:['#e5e1cc',.4],dash:null,
    label:{background:'#11191be8',color:'#f4ecdc',weight:500,size:27,transform:'none',spacing:'0'},
    title:{place:'top-left',weight:600,size:44,transform:'none',color:'#f0e9da',date:'#e86152'},
    relief:{sea:'#13262b',land:'#2c3a33',shadow:'#0b1513',highlight:'#5d6b5b',graticule:'#e5e1cc22'}},
  horror:{ground:'#07090b',raster:{'raster-saturation':-.85,'raster-brightness-max':.6,'raster-contrast':.25,'raster-hue-rotate':180},
    tint:{color:'#9fb3c2',blend:'multiply',opacity:.35},
    vignette:'radial-gradient(ellipse 70% 70% at 50% 50%,transparent 30%,#000000e6 100%)',
    route:'#e01b24',pin:'#dfe3e6',area:'#a30d14',border:['#9fb3c2',.22],dash:null,
    label:{background:'#000000b0',color:'#e4dfd4',weight:500,size:23,transform:'uppercase',spacing:'.12em',rule:'#a30d14'},
    title:{place:'bottom-left',weight:600,size:36,transform:'uppercase',color:'#e4dfd4',date:'#c3121b',rule:'#a30d14',spacing:'.1em'},
    relief:{sea:'#07090b',land:'#2b3036',shadow:'#000000',highlight:'#8a96a3',graticule:'#9fb3c222'}},
  paleo:{ground:'#d8c59b',raster:{'raster-saturation':-.6,'raster-brightness-min':.2,'raster-contrast':-.1,'raster-hue-rotate':-20},
    tint:{color:'#d9b77a',blend:'multiply',opacity:.3},
    vignette:'radial-gradient(ellipse 85% 85% at 50% 50%,transparent 50%,#5a3d1488 100%)',
    route:'#7a3b0c',pin:'#b5651d',area:'#b5651d',border:['#4a2f12',.35],dash:[2,1.6],
    label:{background:'#f3e7cbf0',color:'#2a2013',weight:500,size:26,transform:'none',spacing:'0',border:'#7a3b0c'},
    title:{place:'bottom-right',weight:600,size:36,transform:'uppercase',color:'#2a2013',date:'#84460f',paper:'#f3e7cbf2',spacing:'.06em'},
    relief:{sea:'#c9d3c4',land:'#e8d8b0',shadow:'#a98f5f',highlight:'#fff6dc',graticule:'#7a3b0c30'}},
  celebrity:{ground:'#0d0b08',raster:{'raster-saturation':-.1,'raster-contrast':.2,'raster-brightness-max':.7},
    tint:{color:'#ffc46b',blend:'soft-light',opacity:.25},
    vignette:'radial-gradient(ellipse 80% 70% at 50% 50%,transparent 35%,#0d0b08cc 100%)',
    route:'#f2cb62',pin:'#ffd84a',area:'#d9ae45',border:['#f7ecd0',.3],dash:null,glow:true,
    label:{background:'#120f0ad9',color:'#f7ecd0',weight:500,size:22,transform:'uppercase',spacing:'.16em',rule:'#d9ae45'},
    title:{place:'top-center',weight:600,size:36,transform:'uppercase',color:'#f7ecd0',date:'#d9ae45',spacing:'.16em',lines:'#d9ae45'},
    relief:{sea:'#0d0b08',land:'#2a241a',shadow:'#050403',highlight:'#8a7550',graticule:'#d9ae4522'}},
};

const progress=(f,r)=>interpolate(f,[r.start_frame??0,(r.start_frame??0)+(r.draw_frames??24)],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});
const fc=geometry=>({type:'Feature',properties:{},geometry});
const slice=(points,p)=>{
  const lengths=points.slice(1).map((v,i)=>Math.hypot(v[0]-points[i][0],v[1]-points[i][1]));
  let left=lengths.reduce((a,b)=>a+b,0)*p,out=[points[0]];
  for(let i=0;i<lengths.length;i++){
    const t=Math.min(1,left/Math.max(lengths[i],1e-12));
    out.push(points[i].map((v,k)=>v+(points[i+1][k]-v)*t));
    if(t<1)break;left-=lengths[i];
  }
  return out.length===1?[...out,out[0]]:out;
};
// Meridians and parallels every 5°: the cartographic grid of the offline relief.
const graticule=()=>{
  const lines=[];
  for(let lon=-180;lon<=180;lon+=5)lines.push([[lon,-80],[lon,0],[lon,80]]);
  for(let lat=-80;lat<=80;lat+=5)lines.push(Array.from({length:73},(_,i)=>[-180+i*5,lat]));
  return {type:'FeatureCollection',features:lines.map(c=>fc({type:'LineString',coordinates:c}))};
};

// The style: offline relief always underneath (land, hillshade, grid), satellite on top when it is reachable.
const buildStyle=(p,skin,tileBase,status)=>{
  const terrain=p.mode!=='flat',satellite=status?.satellite!==false,dem=status?.terrain!==false;
  const r=skin.relief;
  const sources={borders:{type:'geojson',data:p.countries},grid:{type:'geojson',data:graticule()}};
  if(satellite)sources.satellite={type:'raster',tiles:[`${tileBase}satellite/{z}/{x}/{y}`],tileSize:256,maxzoom:8};
  if(dem){
    sources.dem={type:'raster-dem',tiles:[`${tileBase}terrain/{z}/{x}/{y}`],tileSize:256,encoding:'terrarium',maxzoom:12};
    sources.shade={type:'raster-dem',tiles:[`${tileBase}terrain/{z}/{x}/{y}`],tileSize:256,encoding:'terrarium',maxzoom:12};
  }
  const layers=[{id:'sea',type:'background',paint:{'background-color':r.sea}},
    {id:'land',type:'fill',source:'borders',paint:{'fill-color':r.land,'fill-antialias':true}}];
  if(dem&&!satellite)layers.push({id:'hillshade',type:'hillshade',source:'shade',paint:{'hillshade-shadow-color':r.shadow,
    'hillshade-highlight-color':r.highlight,'hillshade-accent-color':r.shadow,'hillshade-exaggeration':.65,'hillshade-illumination-direction':315}});
  if(!satellite)layers.push({id:'grid',type:'line',source:'grid',paint:{'line-color':r.graticule,'line-width':1}});
  if(satellite)layers.push({id:'satellite',type:'raster',source:'satellite',paint:{'raster-fade-duration':0,...skin.raster}});
  layers.push({id:'borders',type:'line',source:'borders',paint:{'line-color':skin.border[0],'line-opacity':skin.border[1],'line-width':1}});
  return {version:8,transition:{duration:0,delay:0},sources,layers,...(terrain&&dem?{terrain:{source:'dem',exaggeration:1.35}}:{})};
};

const Title=({p,skin,k})=>{
  const t=skin.title;
  if(!p.title&&!p.date)return null;
  const box={position:'absolute',color:t.color,fontFamily:FONT.ui,fontWeight:t.weight,lineHeight:1.18,letterSpacing:t.spacing??'0',textShadow:t.paper?'none':'0 3px 9px #000'};
  // Dates and years are set in the mono role; the title and labels in the ui role (Fonts.jsx).
  const date=p.date&&<div style={{fontFamily:FONT.mono,fontWeight:500,fontSize:t.size*.62*k,letterSpacing:'.12em',color:t.date,marginBottom:14*k}}>{p.date}</div>;
  const title=p.title&&<div style={{fontSize:t.size*k}}>{t.transform==='uppercase'?p.title.toUpperCase():p.title}</div>;
  if(t.place==='bottom-left')return <div style={{...box,left:90*k,bottom:110*k,maxWidth:1100*k}}>
    <div style={{width:120*k,height:3*k,background:t.rule,marginBottom:20*k}}/>{date}{title}</div>;
  if(t.place==='bottom-right')return <div style={{...box,right:80*k,bottom:100*k,maxWidth:900*k,background:t.paper,
    padding:`${18*k}px ${26*k}px`,boxShadow:`0 ${10*k}px ${30*k}px #3a250c55`,transform:'rotate(-1.2deg)',textAlign:'right'}}>{date}{title}</div>;
  if(t.place==='top-center')return <div style={{...box,left:0,right:0,top:64*k,textAlign:'center'}}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:26*k}}>
      <div style={{width:110*k,height:1.5*k,background:t.lines}}/>{title}<div style={{width:110*k,height:1.5*k,background:t.lines}}/></div>
    {p.date&&<div style={{fontFamily:FONT.mono,fontWeight:500,fontSize:t.size*.55*k,letterSpacing:'.24em',color:t.date,marginTop:12*k}}>{p.date}</div>}</div>;
  return <div style={{...box,top:70*k,left:90*k,right:90*k}}>{date}{title}</div>;
};

export const GeographicMap=({geo:p,tileBase,tileStatus,theme,motionProfile,energy})=>{
  useChannelFonts();
  const skin=MAP_SKINS[p.skin??theme]??MAP_SKINS.neutral;
  const motion=motionFor(motionProfile,energy);
  const f=useCurrentFrame(),container=useRef(),[map,setMap]=useState(),[labels,setLabels]=useState([]);
  const [loading]=useState(()=>delayRender('Loading geographical map',{timeoutInMilliseconds:120000}));
  const k=1;
  useEffect(()=>{
    maplibregl.setWorkerUrl(staticFile('maplibre-gl-worker.mjs'));
    const camera=p.camera[0], terrain=p.mode!=='flat';
    const instance=new maplibregl.Map({container:container.current,interactive:false,attributionControl:false,
      center:camera.center,zoom:camera.zoom??6,pitch:terrain?(camera.pitch??0):0,bearing:camera.bearing??0,
      fadeDuration:0,renderWorldCopies:false,maxPitch:70,canvasContextAttributes:{preserveDrawingBuffer:true},
      style:buildStyle(p,skin,tileBase,tileStatus)});
    // Tile sources answer with neutral tiles when a provider fails; only the map's own data is fatal.
    instance.on('error',event=>{
      if(['satellite','dem','shade'].includes(event.sourceId)){console.warn('Map tile:',event.error?.message);return;}
      cancelRender(new Error(`Map data unavailable: ${event.error?.message??'map error'}`));
    });
    instance.on('load',()=>{
      (p.highlights??[]).forEach((r,i)=>{
        instance.addSource(`area${i}`,{type:'geojson',data:p.features[i]});
        instance.addLayer({id:`fill${i}`,type:'fill',source:`area${i}`,paint:{'fill-color':r.color??skin.area,'fill-opacity':0}});
        instance.addLayer({id:`edge${i}`,type:'line',source:`area${i}`,paint:{'line-color':r.color??skin.area,'line-width':2.5,'line-opacity':0}});
      });
      (p.routes??[]).forEach((r,i)=>{
        instance.addSource(`route${i}`,{type:'geojson',data:fc({type:'LineString',coordinates:[r.points[0],r.points[0]]})});
        if(skin.glow)instance.addLayer({id:`glow${i}`,type:'line',source:`route${i}`,layout:{'line-cap':'round','line-join':'round'},
          paint:{'line-color':r.color??skin.route,'line-width':16,'line-blur':10,'line-opacity':.55}});
        instance.addLayer({id:`line${i}`,type:'line',source:`route${i}`,layout:{'line-cap':skin.dash?'butt':'round','line-join':'round'},
          paint:{'line-color':r.color??skin.route,'line-width':5,...(skin.dash?{'line-dasharray':skin.dash}:{})}});
      });
      (p.regions??[]).forEach((r,i)=>{
        instance.addSource(`region${i}`,{type:'geojson',data:fc({type:'Polygon',coordinates:[[...r.points,r.points[0]]]})});
        instance.addLayer({id:`regionfill${i}`,type:'fill',source:`region${i}`,paint:{'fill-color':r.color??skin.route,'fill-opacity':0}});
        instance.addLayer({id:`regionedge${i}`,type:'line',source:`region${i}`,paint:{'line-color':r.color??skin.route,'line-width':3,'line-opacity':0}});
      });
      instance.once('idle',()=>{setMap(instance);continueRender(loading);});instance.triggerRepaint();
    });
    // Remotion owns this page's lifetime; map.remove() can clear a pending frame.
  },[loading,p,tileBase,tileStatus,skin]);
  useEffect(()=>{
    if(!map)return;
    const handle=delayRender('Updating map frame',{timeoutInMilliseconds:120000});
    const cameras=p.camera;
    let i=0;while(i<cameras.length-2&&f>=cameras[i+1].frame)i++;
    const a=cameras[i],b=cameras[i+1];
    // A hard-cut episode does not ease into the camera move: it is already travelling on the first frame.
    const ease=motion.hardCut?Easing.out(Easing.cubic):Easing.inOut(Easing.cubic);
    const t=interpolate(f,[a.frame,b.frame],[0,1],{easing:ease,extrapolateLeft:'clamp',extrapolateRight:'clamp'});
    const mix=(key,def)=> (a[key]??def)+((b[key]??def)-(a[key]??def))*t;
    map.jumpTo({center:a.center.map((v,k)=>v+(b.center[k]-v)*t),zoom:mix('zoom',6),bearing:mix('bearing',0),pitch:p.mode==='flat'?0:mix('pitch',0)});
    (p.highlights??[]).forEach((r,j)=>{const q=progress(f,r);map.setPaintProperty(`fill${j}`,'fill-opacity',q*.28);map.setPaintProperty(`edge${j}`,'line-opacity',q);});
    (p.regions??[]).forEach((r,j)=>{const q=progress(f,r);map.setPaintProperty(`regionfill${j}`,'fill-opacity',q*.28);map.setPaintProperty(`regionedge${j}`,'line-opacity',q);});
    (p.routes??[]).forEach((r,j)=>map.getSource(`route${j}`).setData(fc({type:'LineString',coordinates:slice(r.points,progress(f,r))})));
    map.once('idle',()=>{
      const rows=[...(p.markers??[]).map(r=>({...r,point:true})),...(p.routes??[]).map(r=>({...r,position:r.points.at(-1)})),
        ...(p.regions??[]).map(r=>({...r,position:[0,1].map(k=>r.points.reduce((a,v)=>a+v[k],0)/r.points.length)}))];
      setLabels(rows.map(r=>({...r,xy:map.project(r.position),opacity:progress(f,r)})));
      requestAnimationFrame(()=>continueRender(handle));
    });
    map.triggerRepaint();
  },[f,map,p,motion.hardCut]);
  const L=skin.label,offline=tileStatus&&tileStatus.satellite===false;
  return <AbsoluteFill style={{background:skin.ground,fontFamily:FONT.ui,overflow:'hidden'}}>
    <AbsoluteFill ref={container}/>
    {skin.tint&&<AbsoluteFill style={{pointerEvents:'none',background:skin.tint.color,mixBlendMode:skin.tint.blend,opacity:skin.tint.opacity}}/>}
    <AbsoluteFill style={{pointerEvents:'none',background:skin.vignette}}/>
    {labels.map((r,i)=><div key={i} style={{position:'absolute',left:r.xy.x,top:r.xy.y,opacity:r.opacity,transform:'translate(-50%,-50%)',textAlign:'center'}}>
      {r.point&&<div style={{margin:'0 auto 8px',width:12,height:12,background:r.color??skin.pin,border:`2px solid ${theme==='paleo'?'#2a2013':'white'}`,
        borderRadius:theme==='celebrity'?2:'50%',transform:theme==='celebrity'?'rotate(45deg)':undefined}}/>}
      <span style={{display:'inline-block',whiteSpace:'nowrap',padding:'8px 16px',background:L.background,color:L.color,fontSize:L.size,
        fontFamily:FONT.ui,fontWeight:L.weight,lineHeight:1.2,textTransform:L.transform,letterSpacing:L.spacing,borderBottom:L.rule?`3px solid ${L.rule}`:undefined,
        border:L.border?`1.5px solid ${L.border}`:undefined}}>{r.label}</span>
    </div>)}
    <Title p={p} skin={skin} k={k}/>
    <div style={{position:'absolute',bottom:12,left:20,fontFamily:FONT.mono,fontWeight:400,fontSize:14,color:'#e5e1d8',background:'#07100eb8',padding:'5px 10px'}}>
      {offline?`${tileStatus.terrain===false?'':'Relief: Mapzen terrain / source agencies | '}Land and boundaries: Natural Earth (modern) | stylised map`
        :'Imagery: NASA Blue Marble / GIBS (500 m) | Terrain: Mapzen / source agencies | Boundaries: Natural Earth (modern)'}</div>
  </AbsoluteFill>;
};
