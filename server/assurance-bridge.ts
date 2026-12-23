// Interface for a reviewed, independently validated age/liveness verifier.
// No age inference, gender inference or verification decision is made here.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const TTL=10*60_000;
export function verifierUrl() {
  try {
    const url=new URL(process.env.VERIFICATION_PROVIDER_URL||'');
    const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if(url.username||url.password||url.hash||!(url.protocol==='https:'||(process.env.NODE_ENV!=='production'&&local&&url.protocol==='http:')))return null;
    return url;
  } catch {return null;}
}
export const photoDigest=(photo:Buffer)=>createHash('sha256').update(photo).digest('hex');
export function photoAuthorization(challenge:string,signature:string,secret:string) {
  if(secret.length<32||!/^([a-f0-9]{64})$/.test(signature))return false;
  return timingSafeEqual(Buffer.from(signature,'hex'),createHmac('sha256',secret).update('vibematch-photo:'+challenge).digest());
}

export type Challenge={id:string;visitorId:string;requestId:string;digest:string;expires:number;photoRead:boolean};
export class AssuranceBridge {
  private items=new Map<string,Challenge>();
  private prune(now=Date.now()){for(const [id,c] of this.items)if(c.expires<=now)this.items.delete(id);}
  start(visitorId:string,requestId:string,digest:string,now=Date.now()){
    this.prune(now);
    for(const [id,c] of this.items)if(c.visitorId===visitorId)this.items.delete(id);
    if(this.items.size>=1000)return null;
    const c={id:randomBytes(32).toString('base64url'),visitorId,requestId,digest,expires:now+TTL,photoRead:false};
    this.items.set(c.id,c);
    return c;
  }
  get(id:string,now=Date.now()){this.prune(now);return this.items.get(id);}
  consume(id:string){this.items.delete(id);}
}
