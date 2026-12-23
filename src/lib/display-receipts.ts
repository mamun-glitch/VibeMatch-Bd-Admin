import {useEffect} from 'react';
import {retryAfterMs} from './admin-sync';
import type {DisplayAck,DisplaySource,DisplayStage} from '../../shared/display-monitor';
// Only publish IDs and lifecycle stages from this website. No screen capture,
// browser URLs, chat text, camera content, or raw device telemetry.
let visitor:string|null=null;
const pending=new Map<string,DisplayAck>(),lastSent=new Map<string,number>();
let flushing=false,retryAt=0,failures=0;
const receiptKey=(a:DisplayAck)=>a.source+':'+a.id+':'+a.stage;
export function recordDisplay(source:DisplaySource,id:string,stage:DisplayStage){
 if(!visitor||!id)return;
 const a:DisplayAck={source,id,stage},key=receiptKey(a);
 if(Date.now()-(lastSent.get(key)||0)<(stage==='displayed'?15000:60000))return;
 pending.set(key,a);
 while(pending.size>500){const first=pending.keys().next().value;if(first===undefined)break;pending.delete(first);}
}
export function recordDelivered(source:DisplaySource,items:{id:string}[]){for(const item of items)recordDisplay(source,item.id,'delivered');}
async function flush(){
 if(flushing||!visitor||!pending.size||Date.now()<retryAt)return;
 flushing=true;const identity=visitor,items=[...pending.values()].slice(0,100);
 try{
  const r=await fetch('/api/display/receipts',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch'},body:JSON.stringify({receipts:items}),signal:AbortSignal.timeout(7000)});
  if(identity!==visitor)return;
  if(r.ok){failures=0;retryAt=0;for(const item of items){const k=receiptKey(item);pending.delete(k);lastSent.set(k,Date.now());}}
  else if(r.status===429){retryAt=Date.now()+Math.max(1000,retryAfterMs(r.headers.get('Retry-After'))??15000);}
  else {failures++;retryAt=Date.now()+Math.min(30000,2000*2**Math.min(failures,4));}
 }catch{if(identity===visitor){failures++;retryAt=Date.now()+Math.min(30000,2000*2**Math.min(failures,4));}}finally{flushing=false;}
}
export function useDisplayReceipts(visitorId:string|null){
 useEffect(()=>{
  visitor=visitorId;pending.clear();lastSent.clear();retryAt=0;failures=0;
  if(!visitorId)return;
  const elements=new Map<Element,boolean>();
  const report=()=>{
   if(document.hidden)return;
   for(const [el,visible]of elements)if(visible&&el.isConnected){
    const node=el as HTMLElement;
    const source=node.dataset.displaySource as DisplaySource|undefined,id=node.dataset.displayId;
    if(source&&id)recordDisplay(source,id,'displayed');
   }
   void flush();
  };
  const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{for(const e of entries)elements.set(e.target,e.isIntersecting&&e.intersectionRatio>0);report();},{threshold:.1}):null;
  const scan=()=>{
   if(observer){
    for(const el of elements.keys())if(!el.isConnected){observer.unobserve(el);elements.delete(el);}
    document.querySelectorAll('[data-display-source][data-display-id]').forEach(el=>{if(!elements.has(el)){elements.set(el,false);observer.observe(el);}});
   }
   report();void flush();
   for(const [k,t] of lastSent)if(Date.now()-t>120000)lastSent.delete(k);
  };
  scan();const timer=window.setInterval(scan,1000);
  document.addEventListener('visibilitychange',scan);
  window.addEventListener('online',scan);
  return()=>{observer?.disconnect();window.clearInterval(timer);document.removeEventListener('visibilitychange',scan);window.removeEventListener('online',scan);visitor=null;pending.clear();lastSent.clear();};
 },[visitorId]);
}
