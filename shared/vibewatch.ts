import type {Seat} from './vibeplay';
export const WATCH_MAX_SECONDS=12*60*60;
export const YOUTUBE_VIDEO_ID=/^[A-Za-z0-9_-]{11}$/;
export function parseYouTubeVideo(value:string):string|null{
 try{
  const u=new URL(value.trim());
  if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
  const hosts=['youtube.com','www.youtube.com','m.youtube.com'];
  let id:string|null=null;
  if(u.hostname==='youtu.be'&&/^\/[A-Za-z0-9_-]{11}\/?$/.test(u.pathname))id=u.pathname.split('/')[1];
  else if(hosts.includes(u.hostname)){
   if(u.pathname==='/watch'&&u.searchParams.getAll('v').length===1)id=u.searchParams.get('v');
   else if(/^\/(shorts|live|embed)\/[A-Za-z0-9_-]{11}\/?$/.test(u.pathname))id=u.pathname.split('/')[2];
  }
  return id&&YOUTUBE_VIDEO_ID.test(id)?id:null;
 }catch{return null;}
}
export type WatchAction={action:'invite';url:string}|{action:'accept'|'decline'|'exit';id:string;revision:number}|{action:'sync';id:string;revision:number;playing:boolean;position:number};
export type WatchView={id:string;videoId:string;status:'invited'|'active'|'closed';inviter:Seat;you:Seat;revision:number;playing:boolean;position:number;changedAt:number;reason:string};
export type WatchResponse={watch:WatchView|null;enabled:boolean;peerOnline:boolean;serverNow:number};
export function watchPosition(w:Pick<WatchView,'position'|'playing'|'changedAt'>,now:number){
 return Math.max(0,Math.min(WATCH_MAX_SECONDS,w.position+(w.playing?Math.max(0,now-w.changedAt)/1000:0)));
}
