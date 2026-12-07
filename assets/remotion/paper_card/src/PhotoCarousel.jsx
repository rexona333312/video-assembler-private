import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Img, staticFile, interpolate, Easing, useCurrentFrame, useVideoConfig, delayRender, continueRender} from 'remotion';
import {FONT, useChannelFonts} from './Fonts';
import {EASE_OUT, PRINT_SHADOW} from './TextKit';
import {useExit, VintageBackdrop} from './Theme';

const STYLES = {
  paper: {background: '#f0f0ed', border: '#ffffff', ink: '#222222', radius: 42},
  editorial: {background: '#eee8dd', border: '#fffdf8', ink: '#34312b', radius: 4},
  dark: {background: '#111820', border: '#263341', ink: '#f3f5f7', radius: 22},
  film: {background: '#d7c8b1', border: '#27251f', ink: '#27251f', radius: 8},
};

// Proportions of every picture, read from the files themselves, so each frame can be cut to its
// photo instead of leaving empty margins around portrait shots.
export const usePictureRatios = sources => {
  const [ratios, setRatios] = useState(null);
  const [handle] = useState(() => delayRender('Reading picture sizes'));
  const key = sources.join('|');
  useEffect(() => {
    let active = true;
    Promise.all(sources.map(source => new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve(image.naturalWidth / Math.max(1, image.naturalHeight));
      image.onerror = () => resolve(null);
      image.src = source;
    }))).then(result => {if (active) {setRatios(result); continueRender(handle);}});
    return () => {active = false;};
  }, [key, handle]);
  return ratios;
};

// Largest box of the given proportions inside a limit; without a known ratio the limit itself.
export const fitBox = (ratio, maxWidth, maxHeight) => !ratio ? [maxWidth, maxHeight]
  : ratio > maxWidth / maxHeight ? [maxWidth, maxWidth / ratio] : [maxHeight * ratio, maxHeight];

export const PhotoCarousel = props => {
  useChannelFonts();
  const frame = useCurrentFrame() + props.frameOffset;
  const {width, height, durationInFrames} = useVideoConfig();
  const leaving = useExit();
  const ratios = usePictureRatios(props.starts.map((_, i) => staticFile(props[`picture${i}`])));
  if(props.style==='board'){
    const count=props.starts.length,columns=count<=3?count:3,rows=Math.ceil(count/columns);
    const cw=Math.min(650,(width-220)/columns-36),ch=rows===1?560:365;
    return <AbsoluteFill style={{background:'#191d20',fontFamily:FONT.ui,fontWeight:500,overflow:'hidden'}}>
      <VintageBackdrop />
      {props.starts.map((s,i)=>{
        const a=interpolate(frame,[s,s+18],[0,1],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:EASE_OUT});
        const tilt=(i%2?1.2:-1.2)*(1+2.5*(1-a));
        const row=Math.floor(i/columns),colsInRow=Math.min(columns,count-row*columns);
        const [pw,ph]=fitBox(ratios?.[i],cw-28,ch-28);
        return <div key={i} style={{position:'absolute',left:(width-colsInRow*(cw+36))/2+(i%columns)*(cw+36),top:(height-rows*(ch+68))/2+row*(ch+68),width:cw,opacity:Math.min(1,a*2.5)*(1-Math.min(1,leaving*1.4)),transform:`translateY(${-60*(1-a)+(120+i*40)*leaving}px) rotate(${tilt+(i%2?9:-9)*leaving}deg) scale(${1.12-.12*a})`}}>
          <div style={{position:'absolute',left:'50%',top:(ch-ph-28)/2-16,width:120,height:34,marginLeft:-60,background:'rgba(226,214,180,.82)',transform:`rotate(${i%2?-3:2.5}deg)`,boxShadow:'0 2px 4px #0005',zIndex:1}}/>
          <div style={{height:ch,display:'flex',alignItems:'center',justifyContent:'center'}}><div style={{width:pw+28,height:ph+28,border:'14px solid #eee9df',boxSizing:'border-box',background:'#eee9df',boxShadow:`0 ${4+26*(1-a)}px ${12+50*(1-a)}px #0009, 0 20px 50px #0006`}}><Img src={staticFile(props[`picture${i}`])} style={{width:'100%',height:'100%',objectFit:'cover',display:'block',filter:props.archival?'grayscale(1)':undefined}}/></div></div>
          <div style={{textAlign:'center',marginTop:18-(ch-ph-28)/2,color:'#ede5d8',fontSize:28,lineHeight:1.22}}>{props.captions[i]}</div>
        </div>;
      })}
    </AbsoluteFill>;
  }
  const config = STYLES[props.style];
  const opts = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)};
  let position = 0;
  props.starts.slice(1).forEach(start => {position += interpolate(frame, [start, start+21], [0, 1], opts);});
  const entrance = interpolate(frame, [0, 21], [0, 1], {...opts, easing: EASE_OUT});
  const life = Math.min(1, frame / Math.max(1, durationInFrames - 1));
  const cardWidth = width * .86, cardHeight = height * .79, gap = width * .1;
  const index = Math.min(props.starts.length-1, Math.floor(position+.5));
  return <AbsoluteFill style={{background: config.background, overflow: 'hidden', fontFamily: FONT.ui, fontWeight: 500}}>
    <VintageBackdrop />
    {props.style === 'editorial' && <div style={{position: 'absolute', top: '3%', left: '7%', right: '7%', color: '#f4eee3',
      display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #9c958a', paddingBottom: 12, fontSize: 25}}>
      <span>{(props.captions[index] ?? '').toLowerCase()}</span><span style={{fontFamily: FONT.mono, fontWeight: 400}}>{String(index+1).padStart(2, '0')} / {String(props.starts.length).padStart(2, '0')}</span>
    </div>}
    {props.style === 'dark' && <div style={{position: 'absolute', bottom: height*.035, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 12}}>
      {props.starts.map((_, i) => <div key={i} style={{height: 4, width: i === index ? 48 : 24,
        borderRadius: 4, background: i === index ? '#f2f6fc' : '#43515f'}} />)}
    </div>}
    {props.starts.map((_, i) => {
      const x = (width-cardWidth)/2 + (i-position)*(cardWidth+gap);
      const y = height*.12 + (1-entrance)*height + leaving*height;
      // Cards off to the side sit a little smaller and turned, and straighten as they take the centre.
      const away = i - position, near = Math.min(1, Math.abs(away));
      const film = props.style === 'film', padX = film ? 16 : 12, padTop = film ? 30 : 12, padBottom = film ? 38 : 12;
      const [pw, ph] = fitBox(ratios?.[i], cardWidth - padX * 2, cardHeight - padTop - padBottom);
      const frameWidth = pw + padX * 2, frameHeight = ph + padTop + padBottom;
      return <div key={i} style={{position: 'absolute', left: x + (cardWidth - frameWidth) / 2, top: y + (cardHeight - frameHeight) / 2,
        width: frameWidth, height: frameHeight,
        transform: `rotate(${away * 1.6 + (1 - entrance) * 3}deg) scale(${(1 - .07 * near) * (1 + .018 * life)})`,
        background: config.border, padding: props.style === 'film' ? '30px 16px 38px' : 12, boxSizing: 'border-box',
        borderRadius: Math.min(config.radius, frameWidth * .05), boxShadow: props.style === 'dark' ? '0 4px 10px #0009, 0 30px 70px #0009' : PRINT_SHADOW}}>
        <Img src={staticFile(props[`picture${i}`])} style={{display: 'block', width: '100%', height: '100%', objectFit: 'cover',
          borderRadius: Math.max(0, config.radius-10), filter: props.archival ? 'grayscale(1)' : undefined}} />
        {props.style === 'film' && <>
          {[0, 1].map(row => <div key={row} style={{position: 'absolute', top: row ? undefined : 8, bottom: row ? 12 : undefined,
            left: 18, right: 18, display: 'flex', justifyContent: 'space-between'}}>
            {Array.from({length: Math.max(6, Math.round(frameWidth / 68))}, (_, p) => <div key={p} style={{width: 18, height: 10, background: config.background, borderRadius: 2}} />)}
          </div>)}
          <div style={{position: 'absolute', bottom: 12, right: 34, padding: '0 8px', background: config.border,
            fontFamily: FONT.mono, fontSize: 15, color: '#d7bd85'}}>{String(i+1).padStart(2, '0')}</div>
        </>}
      </div>;
    })}
  </AbsoluteFill>;
};
