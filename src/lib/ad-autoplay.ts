import type {PublicAdvertisement} from '../../shared/advertisement';

export const VIDEO_AD_COUNTDOWN_SECONDS=5;
export function isVideoAd(ad:PublicAdvertisement){
 return ad.media?.kind==='video'||ad.media?.kind==='youtube';
}
// Republished campaigns and replaced creatives receive their own countdown.
export function playbackKey(ad:PublicAdvertisement){
 return JSON.stringify([ad.id,ad.endsAt,ad.media||null]);
}
export function nextVideoAd(ads:PublicAdvertisement[],completed:ReadonlySet<string>){
 return ads.find(ad=>isVideoAd(ad)&&!completed.has(playbackKey(ad)));
}
export function currentOrNextVideoAd(ads:PublicAdvertisement[],currentKey:string,completed:ReadonlySet<string>,seen:ReadonlySet<string>){
 const current=ads.find(ad=>isVideoAd(ad)&&playbackKey(ad)===currentKey&&!completed.has(currentKey));
 return current??nextVideoAd(ads,new Set([...completed,...seen]));
}
export function countdownRemaining(deadline:number,now:number){
 return Math.max(0,Math.min(VIDEO_AD_COUNTDOWN_SECONDS,Math.ceil((deadline-now)/1000)));
}
