import type { VisitorNotice } from '../../shared/types';

export const POPUP_LIFETIME_MS=5000;
// Every non-warning, non-reward notice is transient. Safety warnings remain
// manually acknowledged, including warnings that happen to use popup placement.
export const shouldAutoDismiss=(notice:VisitorNotice)=>notice.kind!=='warning'&&notice.kind!=='reward';
export function selectVisibleNotices(items:VisitorNotice[]){
  const visible=items.filter(n=>n.kind!=='reward');
  const top=visible.find(n=>n.kind==='warning')||visible.find(n=>n.placement==='top');
  const popup=visible.find(n=>n.placement==='popup'&&shouldAutoDismiss(n));
  return {top,popup};
}
export function startPopupTimer(id:string,onDismiss:(id:string)=>void){
  const timer=setTimeout(()=>onDismiss(id),POPUP_LIFETIME_MS);
  return ()=>clearTimeout(timer);
}
type StorageLike=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
export function noticeStorage():StorageLike|undefined{
  try{return window.localStorage;}catch{return undefined;}
}

// Optimistically hide immediately; acknowledge on the server separately.
// Keep only IDs of unacknowledged dismissals so a refresh or failed request
// cannot resurrect a popup. Never persist private message text in browser storage.
export class NoticeDismissalQueue {
  readonly key:string;
  private pending=new Set<string>();
  private hidden=new Set<string>();
  private flushing=false;
  private retryAt=0;
  constructor(visitorId:string,private storage?:StorageLike,private now=()=>Date.now()){
    this.key='vibematch:notice-dismissals:'+visitorId;
    try{
      const ids:unknown=JSON.parse(storage?.getItem(this.key)||'[]');
      if(Array.isArray(ids))for(const id of ids.slice(-1000)){
        if(typeof id==='string'&&id.length>=5&&id.length<=100){this.pending.add(id);this.hidden.add(id);}
      }
    }catch{}
  }
  private persist(){
    try{
      if(this.pending.size)this.storage?.setItem(this.key,JSON.stringify([...this.pending]));
      else this.storage?.removeItem(this.key);
    }catch{}
  }
  hide(id:string){
    if(this.hidden.has(id))return false;
    this.hidden.add(id);this.pending.add(id);this.persist();return true;
  }
  visible(items:VisitorNotice[]){return items.filter(n=>!this.hidden.has(n.id));}
  async flush(send:(id:string)=>Promise<unknown>,shouldContinue=()=>true){
    if(this.flushing||this.now()<this.retryAt||!shouldContinue())return;
    this.flushing=true;
    try{
      for(const id of this.pending){
        if(!shouldContinue())break;
        try{await send(id);this.pending.delete(id);this.persist();}
        catch(e){
          const retry=(e as {retryAfterMs?:unknown}|null)?.retryAfterMs;
          this.retryAt=this.now()+Math.max(15000,typeof retry==='number'&&Number.isFinite(retry)?retry:0);
          break;
        }
      }
    }finally{this.flushing=false;}
  }
}
