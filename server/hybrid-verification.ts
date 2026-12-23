import { createHmac, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import type { VerificationMode, SelfieScreen } from '../shared/types.ts';

export const PRESENCE_TTL = 150_000;
export const screenEnabled = () => process.env.LOCAL_SELFIE_SCREEN === 'true';
export const assuranceConfigured = () => (process.env.VERIFICATION_ASSURANCE_SECRET || '').length >= 32;

// A lease lasts only while the authenticated admin explicitly keeps manual
// review available. Multiple signed-in tabs cannot release each other's leases.
export class ReviewPresence {
  private leases = new Map<string, number>();
  touch(uid: string, tab: string, active: boolean, now=Date.now()) {
    this.active(now);
    const key = uid + ':' + tab;
    if (!active) this.leases.delete(key);
    else if (this.leases.size < 100 || this.leases.has(key)) this.leases.set(key, now + PRESENCE_TTL);
  }
  active(now=Date.now()) {
    for (const [key, expiry] of this.leases) if (expiry <= now) this.leases.delete(key);
    return this.leases.size > 0;
  }
}

// Presence is informational only. Preserve the second parameter for older callers,
// but never make an eligible submission wait just because an admin is signed in.
export function autoReviewAllowed(mode: VerificationMode, _adminOnline?: boolean) {
  return mode === 'automatic' || mode === 'hybrid';
}

// Signed independent proof is issued only by a trusted age/liveness verifier,
// not by the browser, the selfie classifier or the self-declaration checkbox.
export function validateAssurance(token: string, visitorId: string, requestId: string, secret: string, now=Date.now(), binding?:{challenge:string;digest:string}): number | null {
  if (secret.length < 32 || token.length > 2048) return null;
  const parts=token.split('.');
  if (parts.length!==2 || !parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p))) return null;
  const [payload,signature]=parts;
  const expected=createHmac('sha256',secret).update(payload).digest();
  const actual=Buffer.from(signature,'base64url');
  if(actual.length!==expected.length || !timingSafeEqual(actual,expected))return null;
  try {
    const p=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
    if(p.aud!=='vibematch-bd-verification'||p.visitorId!==visitorId||p.requestId!==requestId||p.adult!==true||p.liveness!==true||
      !Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat>now+5000||p.iat<now-300000||p.exp<=now||p.exp-p.iat>300000)return null;
    if(binding && (p.challenge!==binding.challenge || p.photoDigest!==binding.digest || p.subjectMatched!==true))return null;
    return p.exp;
  }catch{return null;}
}

// One subprocess at a time, bounded memory/image size, no network or image files.
// Missing model, timeouts, malformed output all fail closed to manual review.
export function screenSelfie(image: Buffer): Promise<SelfieScreen> {
  if (!screenEnabled() || image.length > 4_200_000) return Promise.resolve('unavailable');
  return new Promise(resolve => {
    const cmd=process.env.LOCAL_SELFIE_PYTHON || (process.platform==='win32'?'python':'python3');
    const script=path.resolve('server','selfie_screen.py');
    const child=spawn(cmd,[script],{stdio:['pipe','pipe','ignore'],windowsHide:true,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:process.env.HOME,OPENCV_IO_MAX_IMAGE_PIXELS:'4000000',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1'}});
    let done=false, output='';
    const finish=(result:SelfieScreen)=>{if(done)return;done=true;clearTimeout(timer);resolve(result);};
    const timer=setTimeout(()=>{child.kill('SIGKILL');finish('unavailable');},12000);
    child.on('error',()=>finish('unavailable'));
    child.stdin.on('error',()=>{});
    child.stdout.on('data',chunk=>{output+=String(chunk);if(output.length>1000){child.kill('SIGKILL');finish('unavailable');}});
    child.on('close',code=>{
      if(code!==0)return finish('unavailable');
      const result=output.trim();
      finish(result==='passed'||result==='review_required'?result:'unavailable');
    });
    child.stdin.end(image);
  });
}
