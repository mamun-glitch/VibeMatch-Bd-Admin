import {useEffect,useRef,useState} from 'react';
import {Pause,Play,Volume2} from 'lucide-react';
import type {PublicAdvertisement} from '../../shared/advertisement';
import {countdownRemaining,VIDEO_AD_COUNTDOWN_SECONDS} from '../lib/ad-autoplay';
import {youtubeAPI,youtubeEmbedUrl,type YTPlayer} from '../lib/youtube-player';
import {api} from '../lib/api';
import './AdvertisementMedia.css';

type PlayerProps={visible:boolean;onPlaying:()=>void;onDone:()=>void};

// Release a genuinely unavailable creative automatically; do not treat browser
// autoplay permission denial or a user's pause as a completed ad.
function useFailureAdvance(problem:string,onDone:()=>void){
 const latest=useRef(onDone);latest.current=onDone;
 useEffect(()=>{
  if(!problem)return;
  const timer=window.setTimeout(()=>latest.current(),5000);
  return()=>window.clearTimeout(timer);
 },[problem]);
}

export function NativeAdVideo({url,title,visible,onPlaying,onDone}:PlayerProps&{url:string;title:string}){
 const player=useRef<HTMLVideoElement>(null);
 const [soundHelp,setSoundHelp]=useState(false),[problem,setProblem]=useState(''),[playing,setPlaying]=useState(false);
 const visibleRef=useRef(visible);visibleRef.current=visible;
 useFailureAdvance(problem,onDone);
 useEffect(()=>{
  const v=player.current;if(!v)return;
  let live=true;
  v.muted=false;v.volume=1;
  const watchdog=window.setTimeout(()=>{if(live&&v.readyState<2)setProblem('Video could not load. Moving to the next advertisement.');},25000);
  if(!visibleRef.current)setSoundHelp(true);
  else void v.play().catch(error=>{
   if(!live)return;
   if(error?.name==='NotAllowedError')setSoundHelp(true);
   else if(error?.name!=='AbortError')setProblem('Video unavailable. Moving to the next advertisement.');
  });
  return()=>{live=false;window.clearTimeout(watchdog);v.pause();};
 },[url]);
 useEffect(()=>{if(!visible)player.current?.pause();},[visible]);
 function playWithSound(){
  const v=player.current;if(!v||problem)return;
  // Only attempt audible playback. A browser that blocks it requires a real tap.
  v.muted=false;v.volume=1;setSoundHelp(false);
  void v.play().catch(error=>{
   if(error?.name==='NotAllowedError'||error?.name==='AbortError')setSoundHelp(true);
   else setProblem('Video unavailable. Moving to the next advertisement.');
  });
 }
 return <>
  <video className="vm-ad-player" ref={player} src={url} playsInline preload="auto"
    onPlaying={()=>{if(!visibleRef.current)player.current?.pause();else{setPlaying(true);setSoundHelp(false);setProblem('');onPlaying();}}}
    onPause={()=>setPlaying(false)} onEnded={onDone}
    onError={()=>setProblem('Video unavailable. Moving to the next advertisement.')} aria-label={title}/>
  {!problem&&<button type="button" className="vm-ad-sound" onClick={()=>{if(playing)player.current?.pause();else playWithSound();}}>
   {playing?<><Pause size={16}/> Pause ad</>:soundHelp?<><Volume2 size={16}/> Tap to play with sound</>:<><Play size={16}/> Play ad with sound</>}
  </button>}
  {problem&&<p role="status" className="vm-ad-help">{problem}</p>}
 </>;
}

function YouTubeAdVideo({videoId,title,visible,onPlaying,onDone}:PlayerProps&{videoId:string;title:string}){
 const container=useRef<HTMLDivElement>(null),player=useRef<YTPlayer|null>(null);
 const visibleRef=useRef(visible);visibleRef.current=visible;
 const handlers=useRef({onPlaying,onDone});handlers.current={onPlaying,onDone};
 const [soundHelp,setSoundHelp]=useState(false),[problem,setProblem]=useState(''),[ready,setReady]=useState(false);
 useFailureAdvance(problem,onDone);
 useEffect(()=>{
  const el=container.current;if(!el)return;
  let live=true;
  setReady(false);setProblem('');setSoundHelp(false);
  const frame=document.createElement('iframe');
  frame.className='vm-ad-youtube';frame.title=title;
  frame.src=youtubeEmbedUrl(videoId,window.location.origin);
  frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
  el.replaceChildren(frame);
  const timeout=window.setTimeout(()=>{if(live)setProblem('YouTube could not load. Moving to the next advertisement.');},22000);
  void youtubeAPI().then(YT=>{
   if(!live)return;
   player.current=new YT.Player(frame,{events:{
    onReady:e=>{
     if(!live)return;
     window.clearTimeout(timeout);player.current=e.target;setReady(true);setProblem('');
     try{
      e.target.unMute();e.target.setVolume(100);
      if(visibleRef.current)e.target.playVideo();else setSoundHelp(true);
     }catch{setSoundHelp(true);}
    },
    onAutoplayBlocked:()=>{
     if(!live)return;
     setSoundHelp(true);
     // No silent autoplay fallback. Keep YouTube's own controls accessible.
    },
    onStateChange:e=>{
     if(!live)return;
     if(e.data===1){
      if(!visibleRef.current){e.target.pauseVideo();return;}
      handlers.current.onPlaying();
      setSoundHelp(e.target.isMuted());setProblem('');
     }else if(e.data===0)handlers.current.onDone();
    },
    onError:()=>{if(live){window.clearTimeout(timeout);setProblem('This YouTube video is unavailable or does not allow embedding. Moving to the next advertisement.');}}
   }});
  }).catch(()=>{if(live){window.clearTimeout(timeout);setProblem('YouTube player could not load. Moving to the next advertisement.');}});
  return()=>{live=false;window.clearTimeout(timeout);try{player.current?.destroy();}catch{}player.current=null;el.replaceChildren();};
 },[videoId]);
 useEffect(()=>{if(!visible){try{player.current?.pauseVideo();}catch{}}},[visible]);
 function enableSound(){
  try{player.current?.unMute();player.current?.setVolume(100);player.current?.playVideo();setSoundHelp(false);}catch{setSoundHelp(true);}
 }
 return <>
  <div ref={container} className="vm-ad-youtube-slot"/>
  {soundHelp&&ready&&<button type="button" className="vm-ad-sound" onClick={enableSound}><Volume2 size={16}/> Tap to play with sound</button>}
  {problem&&<p role="status" className="vm-ad-help">{problem}</p>}
 </>;
}

/** A single visible video campaign at a time. A hidden tab or off-screen countdown
 * never starts audio. Uploaded ads retain a pause control; YouTube retains its standard controls. */
export function VideoAdvertisement({ad,onStarted,onDone}:{ad:PublicAdvertisement;onStarted:()=>void;onDone:()=>void}){
 const slot=useRef<HTMLElement>(null),reported=useRef(false);
 const [visible,setVisible]=useState(false);
 const [seconds,setSeconds]=useState(VIDEO_AD_COUNTDOWN_SECONDS),[started,setStarted]=useState(false);
 useEffect(()=>{
  const el=slot.current;if(!el)return;
  let inView=false;
  const update=()=>setVisible(inView&&!document.hidden);
  if(typeof IntersectionObserver==='undefined'){inView=true;update();document.addEventListener('visibilitychange',update);return()=>document.removeEventListener('visibilitychange',update);}
  const observer=new IntersectionObserver(([entry])=>{inView=!!entry?.isIntersecting&&entry.intersectionRatio>=.5;update();},{threshold:[0,.5]});
  observer.observe(el);document.addEventListener('visibilitychange',update);
  return()=>{observer.disconnect();document.removeEventListener('visibilitychange',update);};
 },[]);
 useEffect(()=>{
  if(started)return;
  setSeconds(VIDEO_AD_COUNTDOWN_SECONDS);
  if(!visible)return;
  const deadline=performance.now()+VIDEO_AD_COUNTDOWN_SECONDS*1000;
  const tick=()=>{
   if(document.hidden)return;
   const remaining=countdownRemaining(deadline,performance.now());setSeconds(remaining);
   if(remaining===0)setStarted(true);
  };
  const timer=window.setInterval(tick,100);
  return()=>window.clearInterval(timer);
 },[visible,started]);
 const onPlaying=()=>{
  if(reported.current)return;
  reported.current=true;onStarted();
  void api.recordAdInteraction(ad.id,'media').catch(()=>{});
 };
 const media=ad.media;
 if(media?.kind!=='video'&&media?.kind!=='youtube')return null;
 return <article ref={slot} className="vm-video-ad" data-ad-id={ad.id} data-display-source="advertisement" data-display-id={ad.id} aria-label="Video advertisement">
  <header className="vm-ad-player-heading"><div><span className="vm-ad-tag">ADVERTISEMENT</span><strong>{ad.title}</strong></div></header>
  {!started?<div className="vm-ad-countdown" role="status" aria-live="polite"><Play size={23} aria-hidden="true"/> <span>Ad will start in <strong>{seconds}</strong> second{seconds===1?'':'s'}</span><div className="vm-ad-countdown-track" aria-hidden="true"><div style={{width:((VIDEO_AD_COUNTDOWN_SECONDS-seconds)/VIDEO_AD_COUNTDOWN_SECONDS*100)+'%'}}/></div></div>:
   media.kind==='youtube'?<YouTubeAdVideo videoId={media.videoId} title={ad.title} visible={visible} onPlaying={onPlaying} onDone={onDone}/>:<NativeAdVideo url={'/api/advertisements/media/'+media.assetId} title={ad.title} visible={visible} onPlaying={onPlaying} onDone={onDone}/>}
  {ad.destination&&<a className="vm-ad-cta" href={ad.destination} target="_blank" rel="noopener noreferrer sponsored" onClick={()=>void api.recordAdInteraction(ad.id,'click').catch(()=>{})}>Visit sponsor</a>}
 </article>;
}
