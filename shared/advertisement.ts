export const MAX_AD_DURATION_MINUTES=365*24*60;
export const MAX_ADS=50;
export const MAX_ACTIVE_ADS=10;
export type AdMedia={kind:'image'|'video';assetId:string}|{kind:'youtube';videoId:string};
export type AdCreative={media?:AdMedia|null;destination?:string|null};
export function validAdDestination(value:string){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&value.length<=2048;}catch{return false;}}
export type Advertisement={
  id:string;
  title:string;
  message:string;
  createdAt:number;
  updatedAt:number;
  startsAt:number;
  endsAt:number;
  stoppedAt:number|null;
  pausedRemainingMs?:number;
  impressions?:number;
  uniqueReach?:number;
  clicks?:number;
  mediaViews?:number;
  media?:AdMedia;
  destination?:string;
};
export type PublicAdvertisement=Pick<Advertisement,'id'|'title'|'message'|'endsAt'|'media'|'destination'>;
export type AdsAdminResponse={advertisements:Advertisement[];serverNow:number;deliveryPaused:boolean};
export type AdsPublicResponse={advertisements:PublicAdvertisement[];serverNow:number};
export type AdvertisementAction=
  | ({action:'edit';title:string;message:string;allAudiencesConfirmed:true}&AdCreative)
  | {action:'publish';durationMinutes:number;startsAt?:number;allAudiencesConfirmed:true}
  | {action:'stop'|'pause'|'resume'};
export function adStatus(ad:Advertisement,now=Date.now()):'active'|'expired'|'stopped'|'paused'|'scheduled'{
  if(ad.stoppedAt!==null)return 'stopped';
  if(ad.pausedRemainingMs!==undefined)return 'paused';
  if(ad.startsAt>now)return 'scheduled';
  if(ad.endsAt<=now)return 'expired';
  return 'active';
}
export function durationMinutes(value:number,unit:'minutes'|'hours'|'days'){
  const multiplier=unit==='minutes'?1:unit==='hours'?60:1440;
  const total=value*multiplier;
  return Number.isSafeInteger(value)&&value>0&&total<=MAX_AD_DURATION_MINUTES?total:null;
}
