export interface TurnstileResult {
  success:boolean;
  errorCodes:string[];
}

export async function validateTurnstileToken(token:string,secret:string,remoteip:string):Promise<TurnstileResult>{
  if(!token||!secret)return {success:false,errorCodes:['missing-input']};
  const body=new URLSearchParams({secret,response:token});
  if(remoteip)body.set('remoteip',remoteip);
  const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',
    headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body,
    signal:AbortSignal.timeout(8000),
  });
  if(!response.ok)throw new Error('Turnstile verification unavailable.');
  const value=await response.json() as {success?:boolean;'error-codes'?:string[]};
  return {success:value.success===true,errorCodes:Array.isArray(value['error-codes'])?value['error-codes']:[]};
}
