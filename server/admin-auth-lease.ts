import { createHash } from 'node:crypto';

export type VerifiedAdmin = {uid:string;email:string};
export type AdminVerification =
  | {status:'verified';admin:VerifiedAdmin}
  | {status:'denied'}
  | {status:'unavailable';retryAfter:number;diagnosticCode:string};

const READ_LEASE_MS = 90_000;
const SENSITIVE_LEASE_MS = 15_000;
const MAX_ENTRIES = 128;
const MAX_CONCURRENT = 8;

function expiryOfVerifiedToken(token:string):number|null {
  // This is NOT JWT verification. Only used to cap a lease for the exact
  // bearer token that the remote Firebase lookup has already accepted.
  try {
    const parts=token.split('.');
    if(parts.length!==3)return null;
    const exp=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8')).exp;
    return Number.isSafeInteger(exp)&&exp>0&&Number.isSafeInteger(exp*1000)?exp*1000:null;
  }catch{return null;}
}

type Lease={admin:VerifiedAdmin;verifiedAt:number;expiresAt:number};
type Failure={result:Extract<AdminVerification,{status:'unavailable'}>;until:number};
function boundedSet<T>(map:Map<string,T>,key:string,value:T){
  map.delete(key);
  while(map.size>=MAX_ENTRIES){const oldest=map.keys().next().value;if(oldest===undefined)break;map.delete(oldest);}
  map.set(key,value);
}

export class AdminAuthLease {
  private leases=new Map<string,Lease>();
  private failures=new Map<string,Failure>();
  private inFlight=new Map<string,Promise<AdminVerification>>();
  constructor(private now=()=>Date.now()){}

  async verify(token:string,sensitive:boolean,lookup:(token:string)=>Promise<AdminVerification>,allowed:(email:string)=>boolean):Promise<AdminVerification>{
    const key=createHash('sha256').update(token).digest('hex');
    const now=this.now();
    const lease=this.leases.get(key);
    if(lease&&!allowed(lease.admin.email)){this.leases.delete(key);return {status:'denied'};}
    if(lease&&now>=lease.expiresAt)this.leases.delete(key);
    else if(lease&&now-lease.verifiedAt<(sensitive?SENSITIVE_LEASE_MS:READ_LEASE_MS))return {status:'verified',admin:lease.admin};
    const failure=this.failures.get(key);
    if(failure&&failure.until>now)return {...failure.result,retryAfter:Math.max(1,Math.ceil((failure.until-now)/1000))};
    this.failures.delete(key);
    let pending=this.inFlight.get(key);
    if(!pending){
      if(this.inFlight.size>=MAX_CONCURRENT)return {status:'unavailable',retryAfter:5,diagnosticCode:'ADMIN_AUTH_BUSY'};
      pending=Promise.resolve().then(()=>lookup(token)).catch(():AdminVerification=>({status:'unavailable',retryAfter:30,diagnosticCode:'FIREBASE_LOOKUP_NETWORK'})).then(result=>{
        const checkedAt=this.now();
        if(result.status==='verified'){
          const expiry=expiryOfVerifiedToken(token);
          if(!allowed(result.admin.email)||(expiry!==null&&expiry<=checkedAt)){
            this.leases.delete(key);this.failures.delete(key);return {status:'denied'} as const;
          }
          this.failures.delete(key);
          if(expiry!==null)boundedSet(this.leases,key,{admin:result.admin,verifiedAt:checkedAt,expiresAt:Math.min(expiry,checkedAt+READ_LEASE_MS)});
        }else if(result.status==='denied'){
          this.leases.delete(key);this.failures.delete(key);
        }else{
          // A failed check never renews an authorization lease.
          boundedSet(this.failures,key,{result,until:checkedAt+result.retryAfter*1000});
        }
        return result;
      }).finally(()=>this.inFlight.delete(key));
      this.inFlight.set(key,pending);
    }
    const result=await pending;
    if(result.status==='verified'&&!allowed(result.admin.email)){this.leases.delete(key);return {status:'denied'};}
    return result;
  }
}
