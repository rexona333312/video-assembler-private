import React from 'react';
import {AbsoluteFill, Img, Video, staticFile, useCurrentFrame, useVideoConfig, interpolate, Easing} from 'remotion';
import {DISPLAY_SCALE,FONT,fitFont,useChannelFonts} from './Fonts';
import {Exit, pick, useSeed, useTheme, VintageBackdrop} from './Theme';
import {EASE_OUT, EASE_PEN, LabelBar, MarkerStroke, RisingLines, fitLines, measureText} from './TextKit';

const progress = (f,s,d) => interpolate(f,[s,s+d],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:EASE_OUT});
const CARD_SHADOW='0 4px 10px #0009, 0 30px 70px #0009';
const ink='#eee9df';
const tag={background:'#e8e2d6',color:'#17191b',padding:'12px 22px',display:'inline-block'};

export const DocumentaryScene=({variant,picture,isVideo,pictureWidth,pictureHeight,motionParams:p})=>{
  useChannelFonts();
  const red=useTheme().accent, seed=useSeed();
  const f=useCurrentFrame(), {width,height,durationInFrames}=useVideoConfig();
  const a=progress(f,p.start_frame,p.arrival_frames);
  const Media=isVideo?Video:Img;
  const mediaStyle={width:'100%',height:'100%',objectFit:'contain'};
  const media=<Media src={staticFile(picture)} muted style={mediaStyle}/>;
  let content;
  if(variant==='stat_callout'){
    const overlay=p.layout==='overlay';
    const mediaArrival=progress(f,0,p.arrival_frames);
    const value=String(p.value), numeric=/^\d+$/.test(value);
    // The figure sits on one side, flies in from that edge of the frame and leaves the way it came.
    // Side and style come from the scene unless the job names them.
    const side=p.side??(overlay?'left':pick(seed,['right','left']));
    const style=p.number_style??pick(seed,numeric?['count','typewriter','rise']:['typewriter','rise'],1);
    const sign=side==='left'?-1:1;
    const outFrames=p.number_exit_frames??14;
    const fly=progress(f,p.start_frame,p.arrival_frames*1.6);
    const back=interpolate(f,[durationInFrames-1-outFrames,durationInFrames-1],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:t=>t*t*t});
    const offset=sign*(1-fly+back)*1100;
    const count=progress(f,p.start_frame+2,p.arrival_frames*2.6);
    const shown=style==='count'?String(Math.round(Number(value)*count)).padStart(value.length,' '):value;
    const typed=style==='typewriter';
    const size=typed?Math.min(230,1250/(value.length*.62)):Math.min(290*DISPLAY_SCALE,1500/(value.length*.5));
    content=<>
      {overlay?<AbsoluteFill>{media}</AbsoluteFill>:<div style={{position:'absolute',left:side==='left'?970:130,top:210,width:820,height:640,border:'15px solid #f3eee5',transform:`translateY(${50*(1-mediaArrival)}px) rotate(${(side==='left'?2:-2)*(1+2*(1-mediaArrival))}deg) scale(${.94+.06*mediaArrival})`,opacity:Math.min(1,mediaArrival*2.5),boxShadow:CARD_SHADOW}}>{media}</div>}
      {overlay&&<AbsoluteFill style={{background:'linear-gradient(transparent 30%,#080b0fd9)'}}/>}
      <div style={{position:'absolute',left:overlay?160:side==='left'?130:1060,top:overlay?600:330,width:overlay?1580:760,transform:`translateX(${offset}px)`}}>
        <div style={{fontSize:size,color:ink,lineHeight:1.08,fontVariantNumeric:'tabular-nums',overflow:'hidden',whiteSpace:'pre',textShadow:'0 6px 30px #000a',
          fontFamily:typed?FONT.mono:FONT.display,fontWeight:typed?500:700,filter:`blur(${Math.min(14,Math.abs(1-fly+back)*26).toFixed(1)}px)`}}>
          {Array.from(shown).map((char,i)=>{
            // Typewriter: every digit is struck on its own frame. Rise: digits come up from the line.
            const struck=p.start_frame+p.arrival_frames*.9+i*3, age=Math.min(1,Math.max(0,(f-struck)/3));
            return <span key={i} style={{display:'inline-block',whiteSpace:'pre',
              visibility:typed&&f<struck?'hidden':'visible',
              transform:typed?`scale(${1.25-.25*(1-Math.pow(1-age,3))})`:style==='rise'?`translateY(${(1-progress(f,p.start_frame+i*2,p.arrival_frames))*108}%)`:undefined}}>{char}</span>;
          })}
        </div>
        <div style={{height:7,width:150*progress(f,p.start_frame+6,p.arrival_frames),background:red,margin:'18px 0 24px'}}/>
        <div style={{fontWeight:400,fontSize:42,lineHeight:1.3,color:'#ddd5c9',maxWidth:overlay?1400:700,opacity:progress(f,p.start_frame+8,p.arrival_frames),
          transform:`translateY(${22*(1-progress(f,p.start_frame+8,p.arrival_frames))}px)`}}>{p.label}</div>
      </div>
    </>;
  }else if(variant==='portrait_profile'){
    content=<>
      <div style={{position:'absolute',left:150,top:150,width:690,height:760,padding:18,background:'#f3eee5',boxSizing:'border-box',transform:`translateY(${60*(1-a)}px) rotate(${-2-4*(1-a)}deg)`,opacity:Math.min(1,a*2.5),boxShadow:CARD_SHADOW}}>{media}</div>
      <div style={{position:'absolute',left:1000,top:330,width:750}}>
        <div style={{fontFamily:FONT.display,fontWeight:700,letterSpacing:'0.012em',fontSize:fitFont(p.name,72*DISPLAY_SCALE,690),transform:'rotate(-1.2deg)',transformOrigin:'left center'}}>
          <LabelBar frame={f} start={p.start_frame+3} background="#e8e2d6" color="#17191b">{p.name}</LabelBar>
        </div>
        <div style={{marginTop:46,fontWeight:400,fontSize:40,lineHeight:1.4,color:ink}}>
          <RisingLines lines={fitLines(p.description,40,750,9,'ui').lines} frame={f} start={p.start_frame+10}/>
        </div>
      </div>
    </>;
  }else if(variant==='data_comparison'){
    const max=Math.max(...p.items.map(r=>r.value));
    content=<>
      <AbsoluteFill style={{backgroundImage:'linear-gradient(#b6c3c512 1px,transparent 1px),linear-gradient(90deg,#b6c3c512 1px,transparent 1px)',backgroundSize:'68px 68px'}}/>
      <div style={{position:'absolute',left:150,top:95,right:150,fontFamily:FONT.display,fontWeight:700,letterSpacing:'0.012em',fontSize:fitFont(p.title,55*DISPLAY_SCALE,1300),color:ink,opacity:a}}>{p.title}<span style={{float:'right',fontFamily:FONT.mono,fontWeight:400,fontSize:26,opacity:.6}}>{p.unit}</span></div>
      {p.items.map((r,i)=>{
        const b=progress(f,r.start_frame,p.arrival_frames), y=280+i*(640/p.items.length);
        return <div key={i} style={{position:'absolute',left:150,right:150,top:y,opacity:Math.min(1,b*3)}}>
          <div style={{position:'absolute',left:0,top:74,width:1240,height:2,background:'#ffffff14'}}/>
          <div style={{fontSize:32,color:'#dad3c8',marginBottom:14}}>{r.label}</div>
          <div style={{display:'flex',alignItems:'center',gap:30}}>
            <div style={{height:52,width:Math.max(2,r.value/max*1240*b),background:i%2?'#de945e':red,boxShadow:'6px 6px 0 #0006, inset 0 -5px 0 #0002'}}/>
            <div style={{fontFamily:FONT.display,fontWeight:700,fontSize:fitFont(r.display,39*DISPLAY_SCALE,320),color:ink,whiteSpace:'nowrap'}}>{r.display}</div>
          </div>
        </div>;
      })}
    </>;
  }else{
    const [x,y,w,h]=p.focus_rect;
    const z=interpolate(f,[p.zoom_start_frame,p.zoom_start_frame+p.arrival_frames],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:Easing.inOut(Easing.cubic)}), mark=interpolate(f,[p.highlight_start_frame,p.highlight_start_frame+p.arrival_frames],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:EASE_PEN});
    const scale=Math.min(1540/pictureWidth,820/pictureHeight);
    const iw=pictureWidth*scale,ih=pictureHeight*scale;
    // A circle drawn by hand: it starts before the top, overshoots its own start and drifts outwards a little.
    const loop=Array.from({length:49},(_,n)=>{const t=-1.9+n/48*Math.PI*2.16,r=1+.035*n/48;return `${n?'L':'M'}${((x+w/2)*iw+Math.cos(t)*(w*iw/2+9)*r).toFixed(1)} ${((y+h/2)*ih+Math.sin(t)*(h*ih/2+9)*r).toFixed(1)}`;}).join(' ');
    const target=Math.min(3,Math.max(1,Math.min(1300/(iw*w),600/(ih*h))));
    const zoom=1+(target-1)*z,tx=(.5-(x+w/2))*iw*zoom*z,ty=(.5-(y+h/2))*ih*zoom*z;
    content=<>
      <AbsoluteFill style={{alignItems:'center',justifyContent:'center',opacity:a}}>
        <div style={{position:'relative',width:iw,height:ih,transform:`translate(${tx}px,${ty}px) scale(${zoom})`,boxShadow:CARD_SHADOW}}>
          <Img src={staticFile(picture)} style={{width:'100%',height:'100%'}}/>
          <svg viewBox={`0 0 ${iw} ${ih}`} style={{position:'absolute',inset:0,width:'100%',height:'100%',overflow:'visible'}}>
            {p.mark==='circle'?<path d={loop} fill="none" stroke={red} strokeWidth={6/zoom} strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1-mark} opacity={mark>0?1:0}/>:<rect x={x*iw-4} y={y*ih-2} width={(w*iw+8)*mark} height={h*ih+4} rx="3" fill="#ffd21f" opacity=".8" style={{mixBlendMode:'multiply'}}/>}
          </svg>
        </div>
      </AbsoluteFill>
      {p.caption&&<div style={{position:'absolute',left:150,right:150,bottom:55,textAlign:'center',fontSize:36,transform:'rotate(-1deg)'}}><LabelBar frame={f} start={p.highlight_start_frame} background="#e8e2d6" color="#17191b">{p.caption}</LabelBar></div>}
    </>;
  }
  return <AbsoluteFill style={{background:'#171b1d',overflow:'hidden',fontFamily:FONT.ui,fontWeight:500,color:ink}}>
    <VintageBackdrop />
    <Exit to="down">{content}</Exit>
  </AbsoluteFill>;
};
