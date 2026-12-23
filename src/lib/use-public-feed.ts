import {useEffect,useRef,useState} from 'react';
import {ApiError} from './api';

/** Public displays are refreshed immediately on server events, with a poll fallback.
 * Keep the last successful feed briefly during a transport failure, not indefinitely.
 */
export function usePublicFeed<T extends {serverNow:number}>(load:(signal:AbortSignal)=>Promise<T>,onLoaded:(feed:T)=>void){
  const [feed,setFeed]=useState<T|null>(null);
  const [now,setNow]=useState(Date.now());
  const [fresh,setFresh]=useState(false);
  const clock=useRef({server:Date.now(),local:performance.now()});
  const successful=useRef(0);
  const onLoadedRef=useRef(onLoaded);onLoadedRef.current=onLoaded;
  useEffect(()=>{
    const controller=new AbortController();
    let busy=false,pending=false,backoffUntil=0;
    async function refresh(urgent=false){
      if(controller.signal.aborted||performance.now()<backoffUntil)return;
      if(busy){if(urgent)pending=true;return;}
      busy=true;
      try{
        const r=await load(AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]));
        if(controller.signal.aborted)return;
        const local=performance.now();
        clock.current={server:r.serverNow,local};successful.current=local;
        setNow(r.serverNow);setFeed(r);setFresh(true);onLoadedRef.current(r);
      }catch(e){
        if(!controller.signal.aborted)backoffUntil=performance.now()+Math.max(5000,e instanceof ApiError?e.retryAfterMs||0:0);
      }finally{
        busy=false;
        if(pending){pending=false;void refresh();}
      }
    }
    const onRefresh=()=>void refresh(true);
    const onVisible=()=>{if(!document.hidden)onRefresh();};
    void refresh();
    const poll=window.setInterval(()=>void refresh(),5000);
    const timer=window.setInterval(()=>{
      const local=performance.now();
      setNow(clock.current.server+local-clock.current.local);
      setFresh(successful.current>0&&local-successful.current<=30000);
    },500);
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('vibedisplay:refresh',onRefresh);
    return()=>{controller.abort();window.clearInterval(poll);window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('vibedisplay:refresh',onRefresh);};
  },[load]);
  return {feed,now,fresh};
}
