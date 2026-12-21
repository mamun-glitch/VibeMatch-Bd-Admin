import type { PlatformConfig, TurnBudgetStatus } from '../shared/types.ts';

const GB = 1_000_000_000;
const FRESH_FOR_MS = 180_000;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || '';
const analyticsToken = process.env.CLOUDFLARE_ANALYTICS_API_TOKEN?.trim() || '';
export const analyticsConfigured = () => /^[0-9a-f]{32}$/i.test(accountId) && Boolean(analyticsToken);
let lastSample: {bytes:number; checkedAt:number; from:string; through:string} | null = null;
let failed = false;
let failureDetail = "";
let inflight: Promise<void> | null = null;
let lastAttempt = 0;

// Include the UTC day 31 days ago. This conservative rolling window avoids
// guessing the billing-cycle start, at the cost of retaining usage longer.
// Only TURN egress is covered; other Cloudflare products share the allowance.
function range(now:number){
  return { from:new Date(now-31*86400000).toISOString().slice(0,10), through:new Date(now).toISOString().slice(0,10) };
}
export function turnBudgetStatus(config:PlatformConfig, activeCalls=0, now=Date.now()):TurnBudgetStatus {
  const currentRange=range(now);
  const fresh=Boolean(lastSample && !failed && now-lastSample.checkedAt<=FRESH_FOR_MS && lastSample.from===currentRange.from && lastSample.through===currentRange.through);
  const usedGB=lastSample ? lastSample.bytes/GB : null;
  let state:TurnBudgetStatus['state']='ok', reason='TURN usage check is current and below the configured limit.';
  if(!analyticsConfigured()){state='unconfigured';reason='Add the Cloudflare account ID and a separate Account Analytics Read token in .env.';}
  else if(!fresh){state='unavailable';reason=failed?(failureDetail||'Cloudflare usage query failed.')+' Calls stay locked until a successful usage check.':'Waiting for a fresh Cloudflare TURN usage sample. Use Check & enable audio or Refresh usage.';}
  else if(usedGB!==null && usedGB>=config.turnCutoffGB){state='limit';reason='TURN stop threshold reached. Calls are blocked.';}
  else if(config.turnBudgetPaused){state='paused';reason='Budget cutoff is latched. Review usage and manually reset when below the threshold.';}
  else if(usedGB!==null && usedGB>=config.turnWarningGB){state='warning';reason='Warning threshold reached. Check billing and remaining headroom.';}
  return {state,reason,allowed:state==='ok'||state==='warning',usedGB,lastCheckedAt:lastSample?new Date(lastSample.checkedAt).toISOString():null,
    windowFrom:lastSample?.from||currentRange.from,windowThrough:lastSample?.through||currentRange.through,
    activeCalls,estimatedOverageUSD:usedGB===null?null:Math.max(0,usedGB-1000)*0.05};
}

export async function refreshTurnBudget():Promise<void>{
  if(!analyticsConfigured())return;
  if(inflight)return inflight;
  // Avoid parallel or repeated queries from multiple admin sessions.
  if(Date.now()-lastAttempt<15_000)return;
  lastAttempt=Date.now();
  inflight=(async()=>{
    const {from,through}=range(Date.now());
    try{
      // Query a single aggregate first. Some plans limit query windows; on a
      // range-specific error retry non-overlapping eight-day portions.
      async function queryBytes(start:string,end:string):Promise<number>{
        const query=`query { viewer { accounts(filter:{accountTag:"${accountId}"}) { callsTurnUsageAdaptiveGroups(filter:{date_geq:"${start}",date_leq:"${end}"},limit:1) { sum { egressBytes } } } } }`;
        const response=await fetch('https://api.cloudflare.com/client/v4/graphql',{
          method:'POST',headers:{Authorization:'Bearer '+analyticsToken,'Content-Type':'application/json'},
          body:JSON.stringify({query}),signal:AbortSignal.timeout(10_000),
        });
        if(response.status===401||response.status===403)throw new Error('permission');
        if(response.status===429)throw new Error('rate');
        if(!response.ok)throw new Error('provider');
        const data=await response.json() as {errors?:Array<{message?:string}>;data?:{viewer?:{accounts?:Array<{callsTurnUsageAdaptiveGroups?:Array<{sum?:{egressBytes?:number}}>} >}}};
        if(data.errors?.length){
          const errors=data.errors.map(e=>String(e.message||'')).join(' ').toLowerCase();
          if(/not authorized|permission|access denied|authentication|forbidden|not allowed to access/.test(errors))throw new Error('permission');
          if(/time range|date range|range too|query too large|maximum.*(days|range)|interval.*(large|long)/.test(errors))throw new Error('range');
          throw new Error('query');
        }
        const accounts=data.data?.viewer?.accounts;
        if(!accounts||accounts.length!==1)throw new Error('account');
        const groups=accounts[0].callsTurnUsageAdaptiveGroups;
        if(!Array.isArray(groups)||groups.length>1)throw new Error('query');
        const bytes=groups.length===0?0:groups[0].sum?.egressBytes;
        if(typeof bytes!=='number'||!Number.isFinite(bytes)||bytes<0)throw new Error('query');
        return bytes;
      }
      let bytes:number;
      try{bytes=await queryBytes(from,through);}
      catch(err){
        if(!(err instanceof Error)||err.message!=='range')throw err;
        bytes=0;const end=Date.parse(through);
        for(let start=Date.parse(from);start<=end;start+=8*86400000){
          const partEnd=Math.min(end,start+7*86400000);
          bytes+=await queryBytes(new Date(start).toISOString().slice(0,10),new Date(partEnd).toISOString().slice(0,10));
        }
      }
      lastSample={bytes,checkedAt:Date.now(),from,through};failed=false;failureDetail="";
    }catch(error){
      const code=error instanceof Error?error.message:"";
      failureDetail=code==="permission"?"Cloudflare rejected the analytics token. Check Account Analytics Read and account scope.":code==="account"?"Cloudflare did not return the selected account. Check the account ID and token scope.":code==="rate"?"Cloudflare rate limited usage checks. Wait and retry.":code==="range"||code==="query"?"Cloudflare could not return the requested TURN usage. Verify analytics access and retry.":"Unable to reach Cloudflare usage analytics. Check server connectivity and retry.";
      // Never log secrets, raw provider responses or pretend missing usage is zero.
      failed=true;
      console.warn('TURN usage sample unavailable; media calls will be blocked.');
    }
  })();
  try{await inflight;}finally{inflight=null;}
}
