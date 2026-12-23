// A failed network request is not an authorization decision.
export const ADMIN_SYNC_INTERVAL_MS=10_000;
export const ADMIN_RETRY_MAX_MS=300_000;
export function adminSyncFailure(status:number|undefined,retryAfterMs:number|undefined,previousDelay=0){
  if(status===401||status===403)return {kind:'denied' as const,delayMs:0};
  const delayMs=Math.max(Math.min(ADMIN_RETRY_MAX_MS,Math.max(ADMIN_SYNC_INTERVAL_MS,previousDelay*2)),Math.max(0,retryAfterMs||0));
  return {kind:'temporary' as const,delayMs};
}
export function retryAfterMs(header:string|null,bodySeconds?:number,now=Date.now()):number|undefined{
  const seconds=header!==null&&header.trim()!==''?Number(header):NaN;
  if(Number.isFinite(seconds)&&seconds>=0)return Math.ceil(seconds*1000);
  const date=header?Date.parse(header):NaN;
  if(Number.isFinite(date))return Math.max(0,date-now);
  if(typeof bodySeconds==='number'&&Number.isFinite(bodySeconds)&&bodySeconds>=0)return Math.ceil(bodySeconds*1000);
  return undefined;
}

// Only allow short diagnostic codes, never credentials or raw provider errors.
export function adminSyncDiagnostic(error:unknown):string{
  const err=(error&&typeof error==='object'?error:{}) as {status?:unknown;code?:unknown;diagnosticCode?:unknown;name?:unknown};
  const safe=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_/-]{1,80}$/.test(v)?v:undefined;
  const code=safe(err.diagnosticCode)||safe(err.code);
  if(typeof err.status==='number'&&Number.isInteger(err.status)&&err.status>=100&&err.status<=599)return 'HTTP '+err.status+(code?' / '+code:'');
  return code||(err.name==='AbortError'?'ADMIN_REQUEST_TIMEOUT':err.name==='TypeError'?'BROWSER_NETWORK_ERROR':'ADMIN_CLIENT_ERROR');
}
