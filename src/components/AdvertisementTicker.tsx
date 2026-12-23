import {AdvertisementMedia} from './AdvertisementMedia';
import {VideoAdvertisement} from './VideoAdvertisement';
import {isVideoAd,currentOrNextVideoAd,playbackKey} from '../lib/ad-autoplay';
import {recordDelivered} from '../lib/display-receipts';
import {useEffect,useRef,useState} from 'react';
import {Megaphone,Pause,Play} from 'lucide-react';
import type {PublicAdvertisement} from '../../shared/advertisement';
import {api} from '../lib/api';
import {usePublicFeed} from '../lib/use-public-feed';

export function AdvertisementStrip({ads,compact=false}:{ads:PublicAdvertisement[];compact?:boolean}){
  const [paused,setPaused]=useState(false);
  if(!ads.length)return null;
  const duration=Math.min(180,Math.max(22,ads.reduce((n,a)=>n+a.title.length+a.message.length+25,0)*.2));
  const group=(duplicate:boolean)=><div className="ad-group" aria-hidden={duplicate||undefined}>
    {ads.map(a=><span key={a.id} data-ad-id={!a.media&&!a.destination?a.id:undefined} data-display-source={!a.media&&!a.destination?"advertisement":undefined} data-display-id={!a.media&&!a.destination?a.id:undefined} className="ad-copy"><span className="font-bold text-emerald-200">{a.title}</span><span className="mx-2 text-emerald-300/55">•</span><span>{a.message}</span><span aria-hidden="true" className="mx-4 text-emerald-300/40">✦</span></span>)}
  </div>;
  return <aside aria-label="Advertisements" className={'ad-banner flex items-center gap-2.5 border-b border-emerald-400/25 bg-[#10291f] px-3 py-2 text-emerald-50 sm:gap-4 sm:px-4'+(compact?' ad-banner-compact':'')}>
    <span className="flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-200 sm:text-xs"><Megaphone className="h-3.5 w-3.5"/><span className="ad-label">{compact?<><span className="ad-label-wide">Advertisement</span><span className="ad-label-small">Ad</span></>:'Advertisement'}</span></span>
    <div className={'ad-viewport min-w-0 flex-1'+(paused?' ad-paused':'')}>
      <div className="ad-track text-xs leading-relaxed sm:text-sm" style={{animationDuration:duration+'s'}}>{group(false)}{group(true)}</div>
    </div>
    <button type="button" onClick={()=>setPaused(v=>!v)} aria-pressed={paused} aria-label={paused?'Resume advertisement':'Pause advertisement'} title={paused?'Resume':'Pause'} className="ad-toggle shrink-0 rounded-md border border-emerald-300/30 p-1.5 text-emerald-100 hover:bg-emerald-500/20">{paused?<Play className="h-3.5 w-3.5"/>:<Pause className="h-3.5 w-3.5"/>}</button>
  </aside>;
}
// Remember played/finished ads for this browser tab across SPA navigation.
const seenVideoAds=new Set<string>();
function rememberVideo(key:string){
  seenVideoAds.add(key);
  if(seenVideoAds.size>500)seenVideoAds.delete(seenVideoAds.values().next().value!);
}
export function AdvertisementTicker({compact=false}:{compact?:boolean}){
  const {feed,now,fresh}=usePublicFeed(api.getAdvertisements,r=>recordDelivered("advertisement",r.advertisements));
  const active=fresh?(feed?.advertisements||[]).filter(a=>a.endsAt>now):[];
  const [completed,setCompleted]=useState(()=>new Set(seenVideoAds));
  const [selectedKey,setSelectedKey]=useState('');
  const video=currentOrNextVideoAd(active,selectedKey,completed,seenVideoAds);
  const videoKey=video?playbackKey(video):'';
  useEffect(()=>{if(videoKey!==selectedKey)setSelectedKey(videoKey);},[videoKey,selectedKey]);
  const cards=active.filter(a=>isVideoAd(a)?!!a.destination&&playbackKey(a)!==videoKey:!!(a.media||a.destination)).map(a=>isVideoAd(a)?{...a,media:undefined}:a);
  const finishVideo=()=>{if(!videoKey)return;rememberVideo(videoKey);setCompleted(previous=>new Set([...previous,videoKey]));};
  const impressionRef=useRef<HTMLDivElement>(null);
  const ids=active.map(a=>a.id+':'+JSON.stringify(a.media||null)+':'+(a.destination||'')).join(',');
  useEffect(()=>{
    if(!ids||!impressionRef.current||typeof IntersectionObserver==='undefined')return;
    const visible=new Map<Element,string>(),last=new Map<string,number>();
    const report=()=>{if(document.hidden)return;const now=Date.now(),seen=[...new Set(visible.values())].filter(id=>now-(last.get(id)||0)>=65_000);if(seen.length){seen.forEach(id=>last.set(id,now));void api.recordAdImpressions(seen).catch(()=>seen.forEach(id=>last.delete(id)));}};
    const observer=new IntersectionObserver(entries=>{for(const e of entries){const id=(e.target as HTMLElement).dataset.adId;if(id&&e.isIntersecting&&e.intersectionRect.width>0&&e.intersectionRect.height>0)visible.set(e.target,id);else visible.delete(e.target);}report();},{threshold:[0,.01,.05,.15]});
    impressionRef.current.querySelectorAll('[data-ad-id]').forEach(el=>observer.observe(el));
    const timer=window.setInterval(report,5000);
    document.addEventListener('visibilitychange',report);
    return()=>{observer.disconnect();window.clearInterval(timer);document.removeEventListener('visibilitychange',report);};
  },[ids,videoKey]);
  return active.length?<div ref={impressionRef} className={compact?'vibe-notice-ad':undefined}><AdvertisementStrip ads={active} compact={compact}/>{video&&<VideoAdvertisement key={videoKey} ad={video} onStarted={()=>rememberVideo(videoKey)} onDone={finishVideo}/>} {cards.length>0&&<div className="vm-ad-media-rail">{cards.map(a=><AdvertisementMedia key={a.id} ad={a}/>)}</div>}</div>:null;
}
