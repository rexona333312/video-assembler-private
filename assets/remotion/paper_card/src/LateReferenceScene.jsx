import React from 'react';
import {AbsoluteFill, Easing} from 'remotion';
import {DISPLAY_SCALE, FONT, fitFont, textWidth} from './Fonts';
import {phase, Media, Shade} from './NextReferenceScene';
import {EASE_OUT, EASE_PEN, MarkerStroke, PRINT_SHADOW, RisingWords, measureText} from './TextKit';
import {useTheme, VintageBackdrop} from './Theme';
import {fitBox, usePictureRatios} from './PhotoCarousel';
import {staticFile} from 'remotion';

// Large statement that steps aside for a picture. The lettering is plain: no marker, no boxes.
const TextHighlightSplit = ({picture,isVideo,p,f}) => {
  const theme=useTheme();
  const split=phase(f,p.split_start,p.split_frames,Easing.bezier(.65,0,.35,1));
  const words=p.text.toLowerCase().split(/\s+/), middle=Math.ceil(words.length/2);
  const lines=[words.slice(0,middle).join(' '),words.slice(middle).join(' ')].filter(Boolean);
  const size=Math.min(...lines.map(t=>fitFont(t,150*DISPLAY_SCALE,1460)));
  const caption=phase(f,p.caption_start??0,p.caption_frames??10,EASE_OUT);
  return <AbsoluteFill style={{background:'#141414'}}>
    <AbsoluteFill style={{background:'radial-gradient(ellipse at 40% 50%, #2a2a2a 0%, #141414 70%)'}}/>
    <AbsoluteFill style={{width:1920-960*split,alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
      <div style={{width:1540,flexShrink:0,textAlign:'center',transform:`scale(${1-.47*split})`}}>
        {lines.map((line,i)=><div key={i} style={{color:'#fff',fontSize:size,lineHeight:1.12,whiteSpace:'nowrap',letterSpacing:'0.004em',
          textShadow:'0 4px 6px #0008, 0 14px 40px #0008'}}>
          <RisingWords text={line} frame={f} start={p.text_start+i*4} duration={p.arrival_frames+4} stagger={2}/>
        </div>)}
        {p.caption && <div style={{marginTop:50,color:'#d8d2c6',fontFamily:FONT.ui,fontWeight:400,fontSize:54,opacity:caption,transform:`translateY(${(1-caption)*24}px)`}}>{p.caption.toLowerCase()}</div>}
      </div>
    </AbsoluteFill>
    <div style={{position:'absolute',left:1920-960*split,top:0,width:960,height:1080,overflow:'hidden',boxShadow:'-30px 0 60px #000a'}}>
      <AbsoluteFill style={{transform:`scale(${1.12-.08*split})`}}>
        <Media picture={picture} isVideo={isVideo} style={{filter:p.archival?'grayscale(1)':undefined}}/>
      </AbsoluteFill>
      <div style={{position:'absolute',left:0,top:0,bottom:0,width:8,background:theme.accent}}/>
    </div>
  </AbsoluteFill>;
};

// Two prints set against each other; the accent half of the frame slides in behind the second one.
const SplitVerdict = ({left,right,labels,p,f}) => {
  const theme=useTheme();
  const divide=phase(f,p.split_start,p.split_frames,Easing.bezier(.65,0,.35,1));
  const centers=[960-442*divide,1402];
  // Each print is cut to its own photo, so nothing is cropped away.
  const ratios=usePictureRatios([staticFile(left),staticFile(right)]);
  return <AbsoluteFill style={{background:'radial-gradient(ellipse at center,#1d1915,#0a0806 75%)'}}>
    <VintageBackdrop />
    <div style={{position:'absolute',left:1920-960*divide,top:0,width:960,height:1080,
      background:`radial-gradient(ellipse at center, color-mix(in srgb, ${theme.accent} 62%, #000), color-mix(in srgb, ${theme.accentEdge} 30%, #000) 90%)`,
      boxShadow:'-24px 0 50px #0009'}}>
      <div style={{position:'absolute',left:0,top:0,bottom:0,width:3,background:'#ffffff',opacity:.35}}/>
    </div>
    {[left,right].map((picture,i)=>{
      const arrival=phase(f,i?p.right_start:p.left_start,i?p.right_frames:p.left_frames,EASE_OUT);
      const start=i?p.right_label_start:p.left_label_start, frames=i?p.right_label_frames:p.label_frames;
      const label=labels[i].toLowerCase(), letters=Array.from(label);
      const rule=phase(f,start+frames*.6,Math.max(8,frames*.6),EASE_PEN);
      const tilt=i?1.4:-1.4;
      const [pw,ph]=fitBox(ratios?.[i],660,480);
      return <React.Fragment key={i}>
        <div style={{position:'absolute',left:centers[i]-pw/2-15,top:515-ph/2-15,width:pw+30,height:ph+30,padding:15,boxSizing:'border-box',
          background:theme.paper,borderRadius:6,opacity:Math.min(1,arrival*2.5),boxShadow:PRINT_SHADOW,
          transform:`translateY(${(1-arrival)*90}px) rotate(${tilt*(1+3*(1-arrival))}deg) scale(${.9+.1*arrival})`}}>
          <div style={{width:'100%',height:'100%',overflow:'hidden',borderRadius:2}}>
            <Media picture={picture} style={{filter:p.archival?'grayscale(1)':undefined}}/>
          </div>
        </div>
        <div style={{position:'absolute',top:812,left:centers[i]-380,width:760,textAlign:'center',color:'white',
          fontFamily:FONT.ui,fontWeight:500,fontSize:fitFont(label,46,700,'ui'),letterSpacing:0,textShadow:'0 3px 12px #000a'}}>
          {/* Every letter keeps its place from the start, so the line does not slide while it is typed. */}
          {letters.map((char,n)=>{
            const struck=start+frames*n/Math.max(1,letters.length), age=Math.min(1,Math.max(0,(f-struck)/3));
            return <span key={n} style={{display:'inline-block',whiteSpace:'pre',visibility:f>=struck?'visible':'hidden',
              transform:`scale(${1.2-.2*(1-Math.pow(1-age,3))})`}}>{char}</span>;
          })}
          <div style={{width:90,height:6,margin:'16px auto 0',background:i?'#ffffff':theme.accent,transform:`scaleX(${rule})`}}/>
        </div>
      </React.Fragment>;
    })}
  </AbsoluteFill>;
};

const DetailCallouts = ({picture,isVideo,p,f}) => {
  const arrival=phase(f,p.media_start,p.arrival_frames);
  return <AbsoluteFill style={{background:'#160a0c'}}>
    <AbsoluteFill style={{opacity:arrival,transform:`scale(${.88+.12*arrival})`}}>
      <Media picture={picture} isVideo={isVideo} style={{filter:`${p.archival?'grayscale(1) ':''}brightness(.72)`}}/>
      <Shade/>
      <svg viewBox="0 0 1920 1080" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>
        {p.annotations.map((a,i)=>{
          const line=phase(f,a.start_frame,a.draw_frames,Easing.linear);
          const [ax,ay]=a.anchor.map((v,n)=>v*(n?1080:1920));
          const [lx,ly]=a.label_point.map((v,n)=>v*(n?1080:1920));
          const tagFrames=Math.min(8,a.draw_frames);
          const tag=phase(f,a.start_frame+a.draw_frames-tagFrames,tagFrames);
          const label=a.label.toLowerCase(),size=fitFont(label,38,450,'ui'),width=Math.min(500,Math.max(180,textWidth(label,size,'ui')+48));
          const edge=lx+(ax>lx?width/2:-width/2);
          return <g key={i}>
            <circle cx={ax} cy={ay} r={6} fill="#fff" opacity={line} style={{filter:'drop-shadow(0 0 12px #ffb390)'}}/>
            <path d={`M${ax} ${ay} L${ax} ${ly} L${edge} ${ly}`} fill="none" stroke="#ffb4a7" strokeWidth="3"
              pathLength="1" strokeDasharray="1" strokeDashoffset={1-line} opacity={line>0?1:0}/>
            <g opacity={tag} transform={`translate(${lx},${ly+(1-tag)*12})`}>
              <rect x={-width/2} y={-36} width={width} height={72} rx="17" fill="#08090d" stroke="#c9c9c9" strokeWidth="2"/>
              <text fill="#fff" fontSize={size} fontFamily={FONT.ui} fontWeight={500} textAnchor="middle" dominantBaseline="central">{label}</text>
            </g>
          </g>;
        })}
      </svg>
    </AbsoluteFill>
  </AbsoluteFill>;
};

// Lower third: a short accent rule, the heading rising above it, then the statement set segment by
// segment. Highlighted segments are struck through with the accent marker as they arrive.
const LowerThirdContrast = ({picture,isVideo,p,f,groupFrames=150}) => {
  const theme=useTheme();
  const right=p.side==='right';
  const row=p.segments.map(a=>a.text.toLowerCase()).join(' ');
  const size=fitFont(row,56,1600,'ui',600);
  const heading=p.heading.toLowerCase(), headingSize=fitFont(heading,74*DISPLAY_SCALE,1660);
  const rule=phase(f,p.heading_start,p.arrival_frames+6,EASE_PEN);
  const life=phase(f,0,Math.max(1,groupFrames-1),Easing.linear);
  return <AbsoluteFill>
    <AbsoluteFill style={{transform:`scale(${1.02+.04*life})`}}>
      <Media picture={picture} isVideo={isVideo} style={{filter:`${p.archival?'grayscale(1) ':''}brightness(.72)`}}/>
    </AbsoluteFill>
    <AbsoluteFill style={{background:'linear-gradient(transparent 42%,#000c 100%)'}}/>
    <div style={{position:'absolute',bottom:140,[right?'right':'left']:90,color:'white',maxWidth:1740,
      display:'flex',flexDirection:'column',alignItems:right?'flex-end':'flex-start'}}>
      <div style={{width:110,height:7,background:theme.accent,marginBottom:18,transform:`scaleX(${rule})`,transformOrigin:right?'right center':'left center'}}/>
      <div style={{fontSize:headingSize,marginBottom:18,whiteSpace:'nowrap',textShadow:'0 3px 4px #0009, 0 8px 26px #0009'}}>
        <RisingWords text={heading} frame={f} start={p.heading_start} duration={p.arrival_frames+6} stagger={2}/>
      </div>
      <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',justifyContent:right?'flex-end':'flex-start'}}>
        {p.segments.map((a,i)=>{
          const text=a.text.toLowerCase();
          const rise=phase(f,a.start_frame,Math.max(8,Math.min(14,a.reveal_frames)),EASE_OUT);
          const mark=phase(f,a.start_frame+2,Math.max(8,a.reveal_frames),EASE_PEN);
          return <div key={i} style={{position:'relative',padding:'8px 0',fontFamily:FONT.ui,fontSize:size,whiteSpace:'nowrap',
            fontWeight:a.highlight?600:400,textShadow:'0 3px 5px #0008'}}>
            <span style={{position:'relative',display:'block',overflow:'hidden',padding:'0 .06em .14em',margin:'0 -.06em -.14em'}}>
              <span style={{display:'block',color:a.highlight?`color-mix(in srgb, ${theme.accentText} ${Math.round(mark*100)}%, #fff)`:'#fff',transform:`translateY(${(1-rise)*112}%)`}}>{text}</span>
            </span>
          </div>;
        })}
      </div>
    </div>
  </AbsoluteFill>;
};

export const lateComponents={detail_callouts:DetailCallouts,text_highlight_split:TextHighlightSplit,
  split_verdict:SplitVerdict,lower_third_contrast:LowerThirdContrast};
