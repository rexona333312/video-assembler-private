import React from 'react';
import {AbsoluteFill, Easing, Img, Video, interpolate, staticFile} from 'remotion';
import {DISPLAY_SCALE, FONT, fitFont, textWidth} from './Fonts';
import {CurvedGrid} from './NarrativeText';
import {EASE_OUT, EASE_PEN, MarkerStroke, measureText} from './TextKit';
import {useTheme, VintageBackdrop} from './Theme';

const clamped = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
export const phase = (f, start, duration, easing = Easing.out(Easing.cubic)) =>
  interpolate(f, [start, start+duration], [0,1], {...clamped, easing});
export const Media = ({picture, isVideo, style = {}}) => {
  const Component = isVideo ? Video : Img;
  return <Component src={staticFile(picture)} {...(isVideo ? {muted: true, loop: true} : {})}
    style={{width: '100%', height: '100%', objectFit: 'cover', ...style}} />;
};
export const Shade = () => <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, transparent 28%, #0009 100%)'}} />;
export const Marker = ({progress, color = '#d52c3e'}) => <svg viewBox="0 0 1000 100" preserveAspectRatio="none"
  style={{position: 'absolute', inset: 0, width: '100%', height: '100%', clipPath: `inset(0 ${(1-progress)*100}% 0 0)`}}>
  <path d="M0 8 L180 3 L370 9 L580 4 L810 9 L1000 3 L1000 95 L780 99 L580 92 L370 97 L170 92 L0 98Z" fill={color} />
  {[20,45,70,90].map((y,i) => <path key={y} d={`M0 ${y} Q500 ${y-6} 1000 ${y+2}`} stroke={i%2 ? '#ff8990' : '#8e1122'} strokeWidth="2" opacity=".15" />)}
</svg>;

export const ObjectPointer = ({picture, isVideo, p, f, groupFrames, archivePhoto}) => {
  const appear = phase(f, p.start_frame, p.arrival_frames);
  const draw = phase(f, p.start_frame, p.line_frames, Easing.linear);
  const x = p.label_point[0]*1920, y = p.label_point[1]*1080;
  const [ax,ay] = p.anchor.map((v,i) => v*(i ? 1080 : 1920));
  const [cx,cy] = p.control_point.map((v,i) => v*(i ? 1080 : 1920));
  const label = p.label.toLowerCase(), size = fitFont(label, 48, 530, 'ui');
  const width = Math.min(590, Math.max(220, textWidth(label, size, 'ui')+48));
  const direction = ax < x ? -1 : 1;
  const rotation = Math.atan2(ay-cy, ax-cx)*180/Math.PI;
  return <AbsoluteFill>
    <AbsoluteFill style={{transform: archivePhoto ? undefined : `scale(${1+.035*phase(f,0,Math.max(1,groupFrames-1),Easing.linear)})`}}>
      <Media picture={picture} isVideo={isVideo} style={{filter: p.archival ? 'grayscale(1)' : undefined}} />
      <svg viewBox="0 0 1920 1080" style={{position:'absolute', inset:0, width:'100%', height:'100%'}}>
        <path d={`M${x+direction*width/2} ${y} Q${cx} ${cy} ${ax} ${ay}`} stroke="white" strokeWidth="5" fill="none"
          pathLength="1" strokeDasharray="1" strokeDashoffset={1-draw} opacity={draw>0 ? 1 : 0} />
        <path d="M0 0 L-19 -9 L-15 0 L-19 9 Z" fill="white" transform={`translate(${ax},${ay}) rotate(${rotation})`}
          opacity={phase(f,p.start_frame+p.line_frames-4,4)} />
      </svg>
      <div style={{position:'absolute',left:x-width/2,top:y-42,width,height:84,background:'#111',color:'#fff',
        borderRadius:6, display:'flex',alignItems:'center',justifyContent:'center',fontFamily:FONT.ui,fontWeight:500,fontSize:size,opacity:appear,
        transform:`translateY(${(1-appear)*14}px)`, boxShadow:'0 3px 14px #0005'}}>{label}</div>
    </AbsoluteFill>
  </AbsoluteFill>;
};

export const CornerSection = ({picture, isVideo, p, f, groupFrames, archivePhoto}) => {
  const theme = useTheme();
  const right = (p.corner ?? 'top_left').endsWith('right');
  const bottom = (p.corner ?? 'top_left').startsWith('bottom');
  return <AbsoluteFill>
    <AbsoluteFill style={{transform:archivePhoto ? undefined : `scale(${1+.06*phase(f,0,Math.max(1,groupFrames-1),Easing.linear)})`}}>
      <Media picture={picture} isVideo={isVideo} style={{filter: `${p.archival ? 'grayscale(1) ' : ''}brightness(.73)`}} />
    </AbsoluteFill><Shade />
    <div style={{position:'absolute', [right ? 'right' : 'left']:110, [bottom ? 'bottom' : 'top']:85,
      display:'flex',flexDirection:'column',alignItems:right ? 'flex-end' : 'flex-start', gap:6,
      [right ? 'paddingRight' : 'paddingLeft']:30}}>
      <div style={{position:'absolute',top:6,bottom:8,[right ? 'right' : 'left']:0,width:8,background:theme.accent,
        transform:`scaleY(${phase(f,p.lines[0]?.start_frame ?? 0,Math.max(10,(p.lines[0]?.reveal_frames ?? 10)+6),EASE_OUT)})`,transformOrigin:'top'}} />
      {p.lines.map((line,i) => {
        const amount = phase(f,line.start_frame,Math.max(10,line.reveal_frames),EASE_OUT);
        const label = line.text.toLowerCase(), size = i ? fitFont(label,46,710,'ui') : fitFont(label,72*DISPLAY_SCALE,710);
        return <div key={i} style={{overflow:'hidden',padding:'0 0 .14em',marginBottom:'-.14em',whiteSpace:'nowrap'}}>
          <div style={{color:i ? '#e2ddd2' : '#fff',...(i ? {fontFamily:FONT.ui,fontWeight:500} : {}),fontSize:size,lineHeight:i ? 1.2 : 1.08,transform:`translateY(${(1-amount)*112}%)`,
            textShadow:'0 3px 4px rgba(0,0,0,.6), 0 8px 26px rgba(0,0,0,.55)'}}>{label}</div>
        </div>;
      })}
    </div>
  </AbsoluteFill>;
};

export const DateInterval = ({picture, isVideo, p, f, groupFrames}) => {
  const grid = phase(f,p.grid_start,p.arrival_frames);
  const line = phase(f,p.line_start,p.line_frames,EASE_PEN);
  const drift = phase(f,p.grid_start,Math.max(1,groupFrames-p.grid_start-1),Easing.linear);
  const years = [p.from_year,p.to_year], labels=[p.from_label,p.to_label];
  return <AbsoluteFill style={{background:'#050505'}}>
    <AbsoluteFill style={{opacity:1-grid}}><Media picture={picture} isVideo={isVideo} /></AbsoluteFill>
    <AbsoluteFill style={{opacity:grid,transform:`rotate(${drift*1.8}deg) scale(${1+drift*.08})`}}>
      <CurvedGrid />
      <svg viewBox="0 0 1920 1080" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>
        <path d="M310 680 L1610 680" stroke="#d8c2bd" strokeWidth="2" pathLength="1" strokeDasharray="1" strokeDashoffset={1-line} />
        {[620,950,1280].map((x,i) => <circle key={x} cx={x} cy={680} r="7" fill="#fff" opacity={phase(f,p.line_start+i*12,10)} />)}
      </svg>
      {[350,1570].map((x,i) => {
        const appear = phase(f,[p.from_start,p.to_start][i],p.arrival_frames,EASE_OUT);
        return <div key={x} style={{position:'absolute',left:x-240,top:574+(1-appear)*35,width:480,textAlign:'center',opacity:appear}}>
          <div style={{display:'inline-block',padding:'4px 26px 8px',background:'#efeae0',color:'#16130f',fontFamily:FONT.mono,fontWeight:500,fontSize:50,transform:`rotate(${i?1.2:-1.2}deg)`,boxShadow:'6px 6px 0 rgba(0,0,0,.45)'}}>{years[i]}</div>
          <div style={{marginTop:25,color:'white',fontFamily:FONT.ui,fontWeight:500,fontSize:fitFont(labels[i].toLowerCase(),34,460,'ui'),textShadow:'0 2px 6px rgba(0,0,0,.7)',padding:'7px 10px'}}>{labels[i].toLowerCase()}</div>
        </div>;
      })}
      <div style={{position:'absolute',left:600,top:486,width:720,textAlign:'center',fontSize:Math.round(84*DISPLAY_SCALE),color:'white',
        opacity:phase(f,p.difference_start,p.arrival_frames),textShadow:'0 4px 24px rgba(0,0,0,.7)',
        transform:`translateY(${(1-phase(f,p.difference_start,p.arrival_frames,EASE_OUT))*28}px) scale(${1.12-.12*phase(f,p.difference_start,p.arrival_frames,EASE_OUT)})`}}>
        {p.difference} {p.unit ?? 'years'}
      </div>
    </AbsoluteFill>
  </AbsoluteFill>;
};

// Bullet panels. A clean panel opens from its edge, the title rises into it and is underlined, and
// every row arrives on its own cue: marker first, then the line of text, then a hairline under it.
const Row = ({text, f, start, frames, size, accent, right, index}) => {
  const mark = phase(f, start, 8, EASE_OUT);
  const rise = phase(f, start + 2, Math.max(8, Math.min(16, frames)), EASE_OUT);
  const rule = phase(f, start + 4, Math.max(10, frames), EASE_PEN);
  return <div style={{position: 'relative', display: 'flex', alignItems: 'center', gap: 24, height: '100%'}}>
    <div style={{width: 58, flexShrink: 0, fontFamily: FONT.mono, fontWeight: 500, fontSize: size * .62, color: accent, opacity: mark, fontVariantNumeric: 'tabular-nums',
      transform: `translateX(${(1 - mark) * (right ? 14 : -14)}px)`}}>{String(index + 1).padStart(2, '0')}</div>
    <div style={{overflow: 'hidden', padding: '0 0 .14em', marginBottom: '-.14em', whiteSpace: 'nowrap'}}>
      <div style={{fontFamily: FONT.ui, fontWeight: 500, fontSize: size, lineHeight: 1.16, transform: `translateY(${(1 - rise) * 112}%)`}}>{text}</div>
    </div>
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, background: '#ffffff', opacity: .16,
      transform: `scaleX(${rule})`, transformOrigin: right ? 'right center' : 'left center'}} />
  </div>;
};

const PanelTitle = ({text, f, start, size, accent}) => {
  const words = text.split(/\s+/);
  const line = phase(f, start + 8, 14, EASE_PEN);
  return <div>
    <div style={{fontSize: size, lineHeight: 1.08, whiteSpace: 'nowrap'}}>
      {words.map((word, i) => {
        const rise = phase(f, start + i * 2, 14, EASE_OUT);
        return <React.Fragment key={i}>{i > 0 && ' '}
          <span style={{display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', padding: '0.08em 0.03em 0.16em', margin: '-0.08em -0.03em -0.16em'}}>
            <span style={{display: 'inline-block', transform: `translateY(${(1 - rise) * 112}%)`}}>{word}</span>
          </span>
        </React.Fragment>;
      })}
    </div>
    <div style={{width: 120, height: 7, marginTop: 16, background: accent, transform: `scaleX(${line})`, transformOrigin: 'left center'}} />
  </div>;
};

export const BulletPanel = ({picture, isVideo, p, f, groupFrames}) => {
  const theme = useTheme();
  if(p.style==='torn_sidebar') return <Sidebar picture={picture} isVideo={isVideo} p={p} f={f} groupFrames={groupFrames}/>;
  const arrival=phase(f,p.panel_start,p.arrival_frames,EASE_OUT);
  const report=p.style==='report', accent=report ? '#efbc64' : theme.accent;
  const right=p.side==='right', x=right ? 1080 : 90;
  const size=p.items.length>4 ? 44 : 52, gap=p.items.length>4 ? 78 : 100;
  const height=Math.max(620,200+p.items.length*gap),top=(1080-height)/2;
  const title=p.title.toLowerCase();
  return <AbsoluteFill>
    <AbsoluteFill style={{transform:`scale(${1+.04*phase(f,0,Math.max(1,groupFrames-1),Easing.linear)})`}}>
      <Media picture={picture} isVideo={isVideo} style={{filter:`${p.archival ? 'grayscale(1) ' : ''}brightness(.8)`}} />
    </AbsoluteFill><Shade />
    <div style={{position:'absolute',left:x,top,width:750,height,boxSizing:'border-box',background:report ? '#1e2c36' : theme.block,
      transform:`translateX(${(1-arrival)*(right ? 70 : -70)}px)`,
      clipPath:`inset(-60px ${right ? -60 : (1-arrival)*100}% -60px ${right ? (1-arrival)*100 : -60}%)`,
      borderRadius:4,boxShadow:'0 4px 10px #0007, 0 24px 60px #0008',padding:'54px 50px',color:'#fff'}}>
      <div style={{position:'absolute',top:0,bottom:0,[right ? 'left' : 'right']:0,width:8,background:accent,
        transform:`scaleY(${phase(f,p.panel_start+4,p.arrival_frames,EASE_OUT)})`,transformOrigin:'top'}} />
      <div style={{height:116}}><PanelTitle text={title} f={f} start={p.panel_start+5} size={fitFont(title,58*DISPLAY_SCALE,650)} accent={accent} /></div>
      {p.items.map((row,i) => <div key={i} style={{height:gap}}>
        <Row text={row.text.toLowerCase()} f={f} start={row.start_frame} frames={row.reveal_frames} index={i} right={false}
          size={fitFont(row.text.toLowerCase(),size*.9,560,'ui')} accent={accent} />
      </div>)}
    </div>
  </AbsoluteFill>;
};

// The `torn_sidebar` style keeps its name for existing jobs but is drawn with a straight edge:
// a solid column opens from the top beside the picture, with an accent line down its inner edge.
const Sidebar = ({picture,isVideo,p,f,groupFrames}) => {
  const theme = useTheme();
  const right=p.side!=='left';
  const open=phase(f,p.panel_start,p.arrival_frames,t=>Math.log1p(31.48*t)/Math.log1p(31.48));
  const count=p.items.length, gap=Math.min(166,620/count), rowHeight=gap-24;
  const title=p.title.toLowerCase();
  return <AbsoluteFill style={{background:'#131218'}}>
    <AbsoluteFill style={{transform:`scale(${1+.055*phase(f,0,Math.max(1,groupFrames-1),Easing.linear)})`,transformOrigin:right?'left center':'right center'}}>
      <Media picture={picture} isVideo={isVideo} style={{filter:`${p.archival?'grayscale(1) ':''}brightness(.78)`}}/>
    </AbsoluteFill><Shade/>
    <div style={{position:'absolute',top:0,bottom:0,[right?'right':'left']:0,width:760,background:theme.surface==='#efeeea'?'#131218':theme.block,
      clipPath:`inset(0 0 ${(1-open)*100}% 0)`,boxShadow:'0 0 60px #000a'}}>
      <div style={{position:'absolute',top:0,bottom:0,[right?'left':'right']:0,width:10,background:theme.accent}}/>
    </div>
    <div style={{position:'absolute',left:right?1218:55,top:190,width:630,color:'white'}}>
      <div style={{height:174,paddingRight:15}}>
        <PanelTitle text={title} f={f} start={p.title_start} size={fitFont(title,72*DISPLAY_SCALE,600)} accent={theme.accent} />
      </div>
      {p.items.map((row,i)=>{
        const text=row.text.toLowerCase();
        const size=fitFont(text,(count>4?36:count>3?44:54)*.9,520,'ui');
        return <div key={i} style={{height:rowHeight,marginBottom:24}}>
          <Row text={text} f={f} start={row.start_frame} frames={row.reveal_frames} index={i} right={false} size={size} accent={theme.accent} />
        </div>;
      })}
    </div>
  </AbsoluteFill>;
};

export const EchoStatement = ({p, f, groupFrames}) => {
  const arrival=phase(f,p.start_frame,p.arrival_frames);
  const camera=phase(f,p.start_frame,p.camera_frames,Easing.out(Easing.cubic));
  const scale=p.camera_scale_start+(p.camera_scale_end-p.camera_scale_start)*camera;
  const echo=p.echo.toLowerCase(), words=p.text.toLowerCase().split(/\s+/), split=Math.ceil(words.length*.65);
  const lines=[words.slice(0,split).join(' '),words.slice(split).join(' ')].filter(Boolean);
  const size=Math.min(...lines.map(line => fitFont(line,122*DISPLAY_SCALE,1670)));
  return <AbsoluteFill style={{background:'#151212'}}>
    <AbsoluteFill style={{transform:`scale(${scale})`,filter:`blur(${(1-arrival)*13}px)`}}>
      <VintageBackdrop />
      <div style={{position:'absolute',left:-210,top:-150,width:2450,color:'#923737',fontSize:200,lineHeight:1.05,opacity:.65}}>
        {Array.from({length:7},(_,i) => <div key={i} style={{whiteSpace:'nowrap',transform:`translateX(${(i%2 ? -160 : 0)+(i%2 ? 1 : -1)*70*phase(f,0,Math.max(1,groupFrames-1),Easing.linear)}px)`}}>{Array(4).fill(echo).join(' · ')}</div>)}
      </div>
      <Shade />
      <AbsoluteFill style={{alignItems:'center',justifyContent:'center'}}>
        <div style={{textAlign:'center',fontSize:size,lineHeight:1.15,color:'white',textShadow:'0 5px 20px #0008',opacity:1}}>
          {lines.map((line,i) => <div key={i} style={{overflow:'hidden',padding:'0 0 .12em',marginBottom:'-.12em'}}>
            <div style={{transform:`translateY(${(1-phase(f,p.start_frame+i*4,p.arrival_frames+6,EASE_OUT))*110}%)`}}>{line}</div>
          </div>)}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  </AbsoluteFill>;
};

export const nextComponents = {object_pointer:ObjectPointer,corner_section:CornerSection,
  date_interval:DateInterval,bullet_panel:BulletPanel,echo_statement:EchoStatement};
