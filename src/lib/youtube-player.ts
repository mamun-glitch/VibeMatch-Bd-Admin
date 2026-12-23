import {YOUTUBE_VIDEO_ID} from '../../shared/vibewatch';

export type YTPlayer={getCurrentTime:()=>number;getDuration:()=>number;getPlayerState:()=>number;getPlaybackRate:()=>number;seekTo:(n:number,allow:boolean)=>void;playVideo:()=>void;pauseVideo:()=>void;destroy:()=>void;mute:()=>void;unMute:()=>void;isMuted:()=>boolean;setVolume:(n:number)=>void};
type YTEvent={target:YTPlayer;data?:number};
type YTAPI={Player:new(element:HTMLIFrameElement,config:{events:{onReady:(e:YTEvent)=>void;onError:(e:YTEvent)=>void;onAutoplayBlocked:()=>void;onStateChange?:(e:YTEvent)=>void}})=>YTPlayer};
type YouTubeWindow=Window&{YT?:YTAPI;onYouTubeIframeAPIReady?:()=>void};
let apiLoader:Promise<YTAPI>|null=null;
export function youtubeAPI():Promise<YTAPI>{
 const w=window as YouTubeWindow;
 if(w.YT?.Player)return Promise.resolve(w.YT);
 if(apiLoader)return apiLoader;
 apiLoader=new Promise<YTAPI>((resolve,reject)=>{
  const previous=w.onYouTubeIframeAPIReady;
  let done=false;
  const script=document.createElement('script');
  const finish=(error?:Error)=>{
   if(done)return;done=true;clearTimeout(timeout);w.onYouTubeIframeAPIReady=previous;
   if(error){script.remove();reject(error);}
   else if(w.YT?.Player)resolve(w.YT);else reject(new Error('YouTube player API unavailable.'));
  };
  const timeout=window.setTimeout(()=>finish(new Error('YouTube player took too long to load.')),15000);
  w.onYouTubeIframeAPIReady=()=>{try{previous?.();}finally{finish();}};
  script.src='https://www.youtube.com/iframe_api';script.async=true;script.referrerPolicy='strict-origin-when-cross-origin';
  script.onerror=()=>finish(new Error('YouTube player could not load. Check your connection.'));
  document.head.appendChild(script);
 }).catch(e=>{apiLoader=null;throw e;});
 return apiLoader;
}
export function youtubeEmbedUrl(videoId:string,origin:string){
 if(!YOUTUBE_VIDEO_ID.test(videoId))throw new Error('Invalid YouTube video ID.');
 return 'https://www.youtube.com/embed/'+encodeURIComponent(videoId)+'?'+new URLSearchParams({enablejsapi:'1',origin,playsinline:'1',autoplay:'0',controls:'1',rel:'0'});
}
