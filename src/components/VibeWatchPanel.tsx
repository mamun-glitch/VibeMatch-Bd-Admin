import {useExperience} from '../lib/experience';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Youtube,ChevronDown,Play,Pause,RefreshCw,Link2,X} from 'lucide-react';
import type {GameContext} from '../../shared/vibeplay';
import {parseYouTubeVideo,watchPosition,WATCH_MAX_SECONDS,type WatchAction,type WatchResponse,type WatchView} from '../../shared/vibewatch';
import {api,ApiError} from '../lib/api';
import {detectPlaybackChange,stablePlayer,WatchRevisionGate,type PlayerSample,type PlaybackChange} from '../lib/watch-sync';
import './VibeWatchPanel.css';

import {youtubeAPI,youtubeEmbedUrl,type YTPlayer} from '../lib/youtube-player';
export {youtubeEmbedUrl} from '../lib/youtube-player';
const formatTime=(value:number)=>{const total=Math.max(0,Math.floor(value)),h=Math.floor(total/3600),m=Math.floor(total/60)%60,s=total%60;return (h?h+':':'')+(h?String(m).padStart(2,'0'):m)+':'+String(s).padStart(2,'0');};
function WatchPlayer({watch,serverNow,onSync,busy}:{watch:WatchView;serverNow:()=>number;onSync:(playing:boolean,position:number)=>Promise<boolean>;busy:boolean}){
 const slot=useRef<HTMLDivElement>(null),player=useRef<YTPlayer|null>(null),latest=useRef(watch);
 latest.current=watch;
 const sync=useRef(onSync);sync.current=onSync;const busyRef=useRef(busy);busyRef.current=busy;
 const [ready,setReady]=useState(false),[problem,setProblem]=useState(''),[localTime,setLocalTime]=useState(0),[duration,setDuration]=useState(0),[waiting,setWaiting]=useState(false),[longBuffer,setLongBuffer]=useState(false),[blocked,setBlocked]=useState(false);
 const [retry,setRetry]=useState(0),[scrub,setScrub]=useState<number|null>(null);
 const draft=useRef<number|null>(null),dragging=useRef(false),timer=useRef<number|undefined>(undefined);
 const previous=useRef<PlayerSample|null>(null),candidate=useRef<{change:PlaybackChange;at:number}|null>(null),gate=useRef(new WatchRevisionGate()),lastSent=useRef(-Infinity),localBusy=useRef(false);
 const [seekPending,setSeekPending]=useState<number|null>(null);
 const guard=(target?:number)=>{gate.current.begin(performance.now(),1800,target);previous.current=null;candidate.current=null;};
 const apply=useCallback((explicit=false)=>{
  const p=player.current;if(!p)return;
  const w=latest.current;
  if(!explicit){
   const decision=gate.current.accept(w.revision,w.playing,w.position);
   if(decision!=='apply')return;
  }
  try{
   const d=p.getDuration(),state=p.getPlayerState();let target=watchPosition(w,serverNow());
   if(d>0)target=Math.min(target,Math.max(0,d-.1));
   const seek=Math.abs(p.getCurrentTime()-target)>1.0;
   const change=w.playing?state!==1&&state!==3:state===1||state===3;
   // Exactly one seek for this revision, then allow YouTube to finish loading.
   // Do not call playVideo again when a playing/buffering video seeks.
   if(seek||change||explicit){
    guard(seek?target:undefined);
    if(seek)p.seekTo(target,true);
    if(w.playing){if(change)p.playVideo();}
    else if(change||seek)p.pauseVideo();
   }
  }catch{setProblem('Player control unavailable. Use Resync when the video is ready.');}
 },[serverNow]);
 const publish=(playing:boolean,position:number,alreadyLocal=false)=>{
  if(busyRef.current||localBusy.current||!Number.isFinite(position))return;
  const pos=Math.min(WATCH_MAX_SECONDS,Math.max(0,position));
  lastSent.current=performance.now();guard();localBusy.current=true;
  if(alreadyLocal)gate.current.noteLocal(latest.current.revision,playing,pos);
  void Promise.resolve(sync.current(playing,pos)).then(ok=>{
   if(ok===false)gate.current.clearLocal();
  }).catch(()=>gate.current.clearLocal()).finally(()=>{localBusy.current=false;setSeekPending(null);});
 };
 const togglePlay=()=>{
  if(busyRef.current||localBusy.current)return;
  const p=player.current;if(!p)return;
  try{
   const playing=!latest.current.playing,pos=p.getCurrentTime();
   // Execute only play/pause during the actual click so browser autoplay
   // permission can be granted. No local seek or second echo seek.
   if(playing){p.playVideo();setBlocked(false);}else p.pauseVideo();
   publish(playing,pos,true);
  }catch{setProblem('Player control unavailable. Try Resync.');}
 };
 useEffect(()=>{
  let active=true,initialized=false;setReady(false);setProblem('');setBlocked(false);setWaiting(false);setLongBuffer(false);setDuration(0);setLocalTime(0);gate.current=new WatchRevisionGate();previous.current=null;candidate.current=null;
  const container=slot.current;if(!container)return;
  const frame=document.createElement('iframe');
  frame.title='YouTube video player';frame.src=youtubeEmbedUrl(watch.videoId,window.location.origin);
  frame.width='100%';frame.height='100%';frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';frame.allowFullscreen=true;
  frame.referrerPolicy='strict-origin-when-cross-origin';frame.setAttribute('frameborder','0');
  container.replaceChildren(frame);
  const watchdog=window.setTimeout(()=>{if(active&&!initialized)setProblem('YouTube player is taking too long. Check your internet connection or retry the player.');},22000);
  void youtubeAPI().then(YT=>{
   if(!active)return;
   player.current=new YT.Player(frame,{events:{
    onReady:e=>{if(!active)return;initialized=true;window.clearTimeout(watchdog);player.current=e.target;setReady(true);setProblem('');},
    onAutoplayBlocked:()=>{if(active){setBlocked(true);setWaiting(false);}},
    onError:e=>{if(active){initialized=false;setReady(false);setWaiting(false);setProblem(e.data===101||e.data===150?'This video does not allow embedding. End the session and choose another video.':e.data===153?'YouTube could not verify the website origin. Try the hosted HTTPS site.':'This YouTube video is unavailable or restricted. Try another video.');}}
   }});
  }).catch(e=>{if(active)setProblem(e instanceof Error?e.message:'Could not load YouTube.');});
  let bufferingSince:number|null=null;
  const sampleTimer=window.setInterval(()=>{
   const p=player.current;if(!active||!initialized||!p)return;
   try{
    const sample:PlayerSample={at:performance.now(),time:p.getCurrentTime(),duration:p.getDuration(),state:p.getPlayerState(),rate:p.getPlaybackRate()||1};
    if(Number.isFinite(sample.time))setLocalTime(Math.max(0,sample.time));
    if(Number.isFinite(sample.duration)&&sample.duration>0)setDuration(Math.min(WATCH_MAX_SECONDS,sample.duration));
    setWaiting(sample.state===3);
    if(sample.state===3){bufferingSince??=sample.at;setLongBuffer(sample.at-bufferingSince>=15000);}else{bufferingSince=null;setLongBuffer(false);}
    if(sample.state===1)setBlocked(false);
    // During a remote seek, even a 30-second buffer or delayed position jump
    // must never be reported back as a fresh user action. Re-baseline first.
    if(gate.current.suppress(sample)||busyRef.current||localBusy.current||draft.current!==null){
     previous.current=stablePlayer(sample)?sample:null;candidate.current=null;return;
    }
    if(!stablePlayer(sample)){candidate.current=null;return;}
    const w=latest.current;
    const change=detectPlaybackChange(previous.current,sample,w.playing);
    previous.current=sample;
    if(change)candidate.current={change,at:sample.at};
    if(candidate.current&&candidate.current.change.playing!==w.playing&&(sample.state===1)!==candidate.current.change.playing)candidate.current=null;
    const pending=candidate.current;
    if(pending&&sample.at-pending.at>=700&&sample.at-lastSent.current>=1200){
     candidate.current=null;
     publish(pending.change.playing,Math.min(WATCH_MAX_SECONDS,Math.max(0,sample.time)),true);
    }
    // No background drift seeking while YouTube is buffering. A new shared
    // revision syncs immediately; manual Resync is available for drift.
   }catch{/* a transient iframe or network state is not a shared command */}
  },350);
  return()=>{active=false;initialized=false;window.clearTimeout(watchdog);window.clearInterval(sampleTimer);window.clearTimeout(timer.current);try{player.current?.destroy();}catch{}player.current=null;container.replaceChildren();};
 },[watch.id,watch.videoId,retry,apply,serverNow]);
 useEffect(()=>{if(ready)apply();},[watch.revision,ready,apply]);
 const commit=()=>{
  window.clearTimeout(timer.current);dragging.current=false;const value=draft.current;draft.current=null;setScrub(null);
  if(value!==null&&!busyRef.current&&!localBusy.current){setSeekPending(value);publish(latest.current.playing,value);}
 };
 const scrubTo=(value:number)=>{draft.current=value;setScrub(value);window.clearTimeout(timer.current);if(!dragging.current)timer.current=window.setTimeout(commit,500);};
 const localPlay=()=>{try{guard();const p=player.current;if(!p)return;p.playVideo();setBlocked(false);setProblem('');}catch{setProblem('Use the YouTube player’s Play button.');}};
 return <div className="vw-player-section">
  <div ref={slot} className="vw-player" aria-label="Shared YouTube video"/>
  {problem&&<div className="vw-alert" role="status">{problem}{!ready&&<button type="button" onClick={()=>setRetry(v=>v+1)}>Retry player</button>}</div>}
  {longBuffer&&<div className="vw-alert" role="status">YouTube is still buffering. Wait for playback or reload this player.<button type="button" onClick={()=>setRetry(v=>v+1)}>Reload player</button></div>}
  {blocked&&<div className="vw-alert" role="status">Your browser needs a tap before playing.<button type="button" onClick={localPlay}>Play on this device</button></div>}
  <div className="vw-timing"><span>{watch.playing?'Shared playback':'Shared pause'} · {formatTime(localTime)}</span><span>{seekPending!==null?'Syncing timeline…':waiting?'Buffering…':ready?'YouTube ready':'Connecting to YouTube…'}</span></div>
  <label className="vw-seek"><span>Shared video timeline</span><input type="range" aria-label="Seek both videos" min={0} max={duration||1} step={0.5} disabled={busy||!ready||!duration} value={Math.min(duration||1,scrub??seekPending??localTime)} onPointerDown={()=>{dragging.current=true;window.clearTimeout(timer.current);}} onChange={e=>scrubTo(Number(e.target.value))} onPointerUp={commit} onPointerCancel={()=>{dragging.current=false;draft.current=null;setScrub(null);}} onKeyUp={commit} onBlur={commit}/><span>{formatTime(scrub??seekPending??localTime)} / {formatTime(duration)}</span></label>
  <div className="vw-actions">
   <button disabled={busy||!ready} onClick={togglePlay}>{watch.playing?<Pause size={16}/>:<Play size={16}/>} {watch.playing?'Pause together':'Play together'}</button>
   <button disabled={busy||!ready||waiting} onClick={()=>{setProblem('');apply(true);}}><RefreshCw size={14}/> Resync</button>
   <button disabled={busy||!ready} onClick={()=>publish(watch.playing,localTime,true)}><Link2 size={14}/> Share my time</button>
  </div>
  <p className="vw-muted">Shared timeline and Play/Pause update both viewers. Native player controls are detected when possible. Individual ads, buffering and browser playback restrictions can temporarily delay sync.</p>
 </div>;
}
export function VibeWatchPanel({context}:{context:GameContext}){
 const {t}=useExperience();
 const key=context.roomId?'room:'+context.roomId:'friend:'+context.friendshipId;
 const ctx=useCallback(():GameContext=>key.startsWith('room:')?{roomId:key.slice(5)}:{friendshipId:key.slice(7)},[key]);
 const [data,setData]=useState<WatchResponse|null>(null),[expanded,setExpanded]=useState(false),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[fresh,setFresh]=useState(false);
 const live=useRef(false),inFlight=useRef(false),writing=useRef(false),seq=useRef(0),retryAt=useRef(0),needed=useRef(false);
 const clock=useRef({server:Date.now(),local:performance.now()}),lastSuccess=useRef(0),current=useRef<WatchResponse|null>(null);
 const serverNow=useCallback(()=>clock.current.server+performance.now()-clock.current.local,[]);
 const apply=(r:WatchResponse)=>{
  const before=current.current?.watch,after=r.watch;
  if(before&&after&&before.id===after.id&&before.revision>after.revision)return;
  clock.current={server:r.serverNow,local:performance.now()};lastSuccess.current=performance.now();
  current.current=r;setData(r);setFresh(true);
  if(after&&after.status!=='closed'&&(before?.id!==after.id||before.status!==after.status))setExpanded(true);
 };
 const pause=(e:unknown)=>{
  const delay=e instanceof ApiError&&e.retryAfterMs?e.retryAfterMs:5000;
  retryAt.current=Date.now()+delay;
  setError(e instanceof ApiError?e.message:'Watch sync interrupted. Reconnecting automatically.');
 };
 const load=useCallback(async()=>{
  if(!live.current||Date.now()<retryAt.current)return;
  if(inFlight.current||writing.current){needed.current=true;return;}
  inFlight.current=true;needed.current=false;const version=++seq.current;
  try{
   const r=await api.watchState(ctx(),AbortSignal.timeout(8000));
   if(live.current&&version===seq.current){apply(r);setError('');retryAt.current=0;}
  }catch(e){if(live.current&&version===seq.current){
   if(e instanceof ApiError&&[400,401,403,410].includes(e.status)){current.current=null;setData(null);setFresh(false);}
   pause(e);
  }}finally{
   inFlight.current=false;
   if(live.current&&needed.current&&!writing.current){needed.current=false;void load();}
  }
 },[ctx]);
 useEffect(()=>{
  live.current=true;void load();
  const refresh=()=>void load();
  const poll=window.setInterval(refresh,4000);
  const expiry=window.setInterval(()=>{if(performance.now()-lastSuccess.current>20000)setFresh(false);},1000);
  window.addEventListener('vibewatch:update',refresh);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{live.current=false;seq.current++;window.clearInterval(poll);window.clearInterval(expiry);window.removeEventListener('vibewatch:update',refresh);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[load]);
 async function act(command:WatchAction){
  if(writing.current||Date.now()<retryAt.current)return false;
  writing.current=true;setBusy(true);setError('');const version=++seq.current;
  try{
   const r=await api.watchAction(ctx(),command);
   if(live.current&&version===seq.current){apply(r);retryAt.current=0;if(command.action==='invite')setDraft('');return true;}
   return false;
  }catch(e){
   if(live.current){if(e instanceof ApiError&&e.status===409){setError(e.message);needed.current=true;}
    else {if(e instanceof ApiError&&[400,401,403,410].includes(e.status)){current.current=null;setData(null);setFresh(false);}pause(e);}}
   return false;
  }finally{writing.current=false;if(live.current){setBusy(false);if(needed.current){needed.current=false;void load();}}}
 }
 const w=data?.watch,active=w?.status==='active',incoming=w?.status==='invited'&&w.inviter!==w.you;
 const show=expanded||incoming||active;
 const send=(action:'accept'|'decline'|'exit')=>{if(w)void act({action,id:w.id,revision:w.revision});};
 return <section className="vw-wrap" aria-label="VibeWatch">
  <button type="button" className="vw-trigger" aria-expanded={!!show} disabled={active} onClick={()=>{setExpanded(v=>!v);void load();}}><Youtube size={20}/><span>{t('Watch Together')}</span><span className="vw-sub">{incoming?'New invitation':active?'Watching together':'VibeWatch'}</span><ChevronDown size={16}/></button>
  {show&&<div className="vw-panel">
   <header className="vw-head"><img src="/assets/brand/vibematch-home-logo.webp" alt="VibeMatch BD" width={1600} height={533}/><span>VibeWatch</span></header>
   {error&&<p className="vw-alert" role="status">{error}</p>}
   {(!w||w.status==='closed')&&<>
    {w?.reason&&<p className="vw-muted">{w.reason}</p>}
    {!data?<p className="vw-muted">Connecting to VibeWatch…</p>:!data.enabled?<p className="vw-muted">VibeWatch is disabled by an administrator.</p>:<>
     <form className="vw-form" onSubmit={e=>{e.preventDefault();if(parseYouTubeVideo(draft))void act({action:'invite',url:draft.trim()});}}>
      <label htmlFor={'vw-link-'+key}>{t("YouTube video link")}</label>
      <input id={'vw-link-'+key} type="url" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={512} placeholder="https://www.youtube.com/watch?v=…" autoComplete="off" spellCheck={false}/>
      <p className="vw-muted">Only a YouTube video is allowed. Inviting means you agree to load the YouTube player and share playback data with YouTube if your partner accepts. YouTube ads and restrictions still apply.</p>
      <button type="submit" disabled={busy||!fresh||!data.peerOnline||!parseYouTubeVideo(draft)}><Youtube size={17}/> {t("Invite partner")}</button>
     </form>
     {!data.peerOnline&&<p className="vw-muted">{t("Partner is offline.")}</p>}
    </>}
   </>}
   {w?.status==='invited'&&<div className="vw-invitation">
    <strong>{incoming?'Your partner invited you to watch a YouTube video.':'Waiting for your partner to accept…'}</strong>
    <p className="vw-muted">Video ID: {w.videoId}</p>
    <p className="vw-muted">Accepting will load YouTube's player and may share playback/device data with YouTube. Its ads and restrictions still apply. <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google privacy policy</a></p>
    <div className="vw-actions">{incoming?<><button disabled={busy||!fresh||!data?.peerOnline} onClick={()=>send('accept')}>Accept &amp; load video</button><button disabled={busy} onClick={()=>send('decline')}>{t('Decline')}</button></>:<button disabled={busy} onClick={()=>send('exit')}>{t("Cancel invite")}</button>}</div>
   </div>}
   {active&&w&&<>
    <div className="vw-session-head"><span>{t("Shared video")}</span><button type="button" disabled={busy} onClick={()=>send('exit')}><X size={15}/> {t("End watch")}</button></div>
    {fresh&&data?.enabled&&data.peerOnline?<WatchPlayer key={w.id} watch={w} serverNow={serverNow} busy={busy} onSync={(playing,position)=>{const currentWatch=current.current?.watch;if(currentWatch?.id!==w.id||currentWatch.status!=='active')return Promise.resolve(false);return act({action:'sync',id:w.id,revision:currentWatch.revision,playing,position});}}/>:<p className="vw-alert">Playback paused while the shared session reconnects.</p>}
   </>}
  </div>}
 </section>;
}
