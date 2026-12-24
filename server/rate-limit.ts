export const CHAT_MESSAGE_LIMIT=100;
export const WS_EVENT_LIMIT=500;
export const REPORT_SUBMISSION_LIMIT=10;
export const POLL_PER_VISITOR_LIMIT=600;
export const POLL_PER_NETWORK_LIMIT=6000;

export class RateLimiter {
  private buckets=new Map<string,{start:number;count:number}>();
  within(key:string,limit:number,windowMs:number,now=Date.now()){
    const previous=this.buckets.get(key);
    if(!previous||now-previous.start>=windowMs){this.buckets.set(key,{start:now,count:1});return true;}
    if(previous.count>=limit)return false;
    previous.count++;
    return true;
  }
  retryAfter(key:string,windowMs:number,now=Date.now()){
    const bucket=this.buckets.get(key);
    return bucket?Math.max(1,Math.ceil((bucket.start+windowMs-now)/1000)):1;
  }
  prune(now=Date.now()){
    for(const[key,bucket]of this.buckets)if(now-bucket.start>3600000)this.buckets.delete(key);
  }
  get size(){return this.buckets.size;}
}
