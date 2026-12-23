import {useEffect,useRef,useState} from 'react';
import {ExternalLink,Play,Youtube} from 'lucide-react';
import type {PublicAdvertisement} from '../../shared/advertisement';
import {api} from '../lib/api';
import './AdvertisementMedia.css';

export function AdvertisementMedia({ad,preview=false,previewUrl}:{ad:PublicAdvertisement;preview?:boolean;previewUrl?:string}){
 const [youtubeOpen,setYoutubeOpen]=useState(false);
 const opened=useRef(false);
 const media=ad.media,url=previewUrl||(!preview&&media&&media.kind!=='youtube'?'/api/advertisements/media/'+media.assetId:undefined);
 useEffect(()=>{setYoutubeOpen(false);opened.current=false;},[media?.kind,media&&media.kind==='youtube'?media.videoId:media?.assetId]);
 const interaction=(kind:'click'|'media')=>{if(!preview)void api.recordAdInteraction(ad.id,kind).catch(()=>{});};
 const recordPlay=()=>{if(!opened.current){opened.current=true;interaction('media');}};
 return <article className="vm-ad-card" {...(!preview?{'data-ad-id':ad.id,'data-display-source':'advertisement','data-display-id':ad.id}:{})}>
  {media?.kind==='image'&&url&&<img className="vm-ad-visual" src={url} alt={ad.title} loading="lazy"/>}
  {media?.kind==='video'&&url&&<video className="vm-ad-visual" src={url} muted={!preview} controls playsInline preload="metadata" onPlay={recordPlay} aria-label={ad.title}/>}
  {media?.kind==='youtube'&&(youtubeOpen?<iframe className="vm-ad-youtube" title={ad.title} src={'https://www.youtube.com/embed/'+media.videoId+'?autoplay=0&mute='+(preview?'0':'1')+'&playsinline=1'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:<button type="button" className="vm-ad-youtube-launch" onClick={()=>{setYoutubeOpen(true);recordPlay();}}><Youtube size={26}/><span><strong>Watch sponsored video</strong><small>Loads YouTube · tap to play</small></span><Play size={17}/></button>)}
  {media&&media.kind!=='youtube'&&!url&&<div className="vm-ad-youtube-launch">Saved {media.kind} · preview loading</div>}
  <div className="vm-ad-copy"><span className="vm-ad-tag">ADVERTISEMENT</span><strong>{ad.title}</strong><p>{ad.message}</p>{ad.destination&&(preview?<span className="vm-ad-cta">Visit sponsor <ExternalLink size={13}/></span>:<a className="vm-ad-cta" href={ad.destination} target="_blank" rel="noopener noreferrer sponsored" onClick={()=>interaction('click')}>Visit sponsor <ExternalLink size={13}/></a>)}</div>
 </article>;
}
