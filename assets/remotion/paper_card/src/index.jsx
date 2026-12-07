import React from 'react';
import {MOTIONS, TextScene, TransitionWindow} from './V2';
import {PersonIntro} from './PersonIntro';
import {HistoryTimeline} from './HistoryTimeline';
import {PhotoCarousel} from './PhotoCarousel';
import {ReferenceScene} from './ReferenceScene';
import {PhotoCamera} from './PhotoCamera';
import {AvatarScene} from './AvatarScene';
import {DocumentaryScene} from './DocumentaryScene';
import {GeographicMap} from './GeographicMap';
import {PaperCard} from './PaperCard';
import {PhotoStill} from './PhotoStill';
import {DissectionScene} from './DissectionScene';
import {SplitCompare} from './SplitCompare';
import {Composition, registerRoot} from 'remotion';
import {withStage} from './Theme';

// Themed scenes. Avatars, maps, the photo camera and transition windows are left as they were.
const Themed = {DocumentaryScene: withStage(DocumentaryScene), ReferenceScene: withStage(ReferenceScene),
  PhotoCarousel: withStage(PhotoCarousel), HistoryTimeline: withStage(HistoryTimeline), PersonIntro: withStage(PersonIntro),
  PaperCard: withStage(PaperCard), PhotoStill: withStage(PhotoStill), TextScene: withStage(TextScene, {film: false, drift: false}),
  // Full-screen documentary modules: the camera inside the dissection and the side drift of the split replace the stage drift.
  DissectionScene: withStage(DissectionScene, {drift: false}), SplitCompare: withStage(SplitCompare, {drift: false})};
// The map reads its skin from the `theme` prop itself: its props carry the whole country layer, too large to hash per frame.

const Root = () => (<>
  <Composition id="DocumentaryScene" component={Themed.DocumentaryScene} width={1920} height={1080} fps={30}
    durationInFrames={180} calculateMetadata={({props})=>({durationInFrames:props.frames??180})}/>
  <Composition id="DissectionScene" component={Themed.DissectionScene} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{motionParams: {focus_box: [.3, .28, .4, .44], tag: 'detail', arrival_frames: 14,
      push_start: 24, push_frames: 40, mark_start: 56, mark_frames: 16, tag_start: 64, tag_frames: 12}, pictureWidth: 1600, pictureHeight: 1000}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})} />
  <Composition id="SplitCompare" component={Themed.SplitCompare} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{labels: ['', ''], kinds: [], motionParams: {layout: '50/50', mode: 'pair', split_frame: 60, split_frames: 14},
      frameOffset: 0, groupFrames: 150}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})} />
  <Composition id="GeographicMap" component={GeographicMap} width={1920} height={1080} fps={30}
    durationInFrames={180} calculateMetadata={({props})=>({durationInFrames:props.frames??180})}/>
  <Composition id="AvatarScene" component={AvatarScene} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{placement: 'full', avatarStart: 0, motionParams: {}}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})}/>
  <Composition id="PhotoCamera" component={PhotoCamera} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{cameraParams:{layout:'cover',zoom_start:0,zoom_end:.06,blur:28}}}
    calculateMetadata={({props})=>({durationInFrames:props.frames??150})}/>
  <Composition id="ReferenceScene" component={Themed.ReferenceScene} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{variant: 'chapter_heading', motionParams: {text: 'chapter', arrival_frames: 12, underline_start: 9, underline_frames: 15}, groupFrames: 150}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})} />
  <Composition id="PhotoCarousel" component={Themed.PhotoCarousel} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{starts: [0, 75], captions: ['', ''], frameOffset: 0, style: 'paper', archival: false}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})} />
  <Composition id="HistoryTimeline" component={Themed.HistoryTimeline} width={1920} height={1080} fps={30}
    durationInFrames={210} defaultProps={{year: 1918, fromYear: 1913, label: 'fishing trap', scrollFrames: 72}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 210})} />
  <Composition id="PersonIntro" component={Themed.PersonIntro} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{placement: 'left', personName: 'Person', personRole: '',
      pictureWidth: 600, pictureHeight: 1000}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})} />
  <Composition
    id="PaperCard"
    component={Themed.PaperCard}
    width={1920}
    height={1080}
    fps={30}
    durationInFrames={150}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})}
    defaultProps={{
      picture: 'picture.jpeg',
      from: 'top-right',
      isVideo: false,
      pictureWidth: 1920,
      pictureHeight: 1080,
    }}
  />
  <Composition id="PhotoStill" component={Themed.PhotoStill} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{variant: 'dark_mat', motionParams: {}, pictureWidth: 1600, pictureHeight: 1000}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})} />
  <Composition id="TextScene" component={Themed.TextScene} width={1920} height={1080} fps={30}
    durationInFrames={150} defaultProps={{cues: []}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 150})} />
  <Composition id="TransitionWindow" component={TransitionWindow} width={1920} height={1080} fps={30}
    durationInFrames={24} defaultProps={{kind: 'transition-fade'}}
    calculateMetadata={({props}) => ({durationInFrames: props.frames ?? 24})} />
</>);

registerRoot(Root);
