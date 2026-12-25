// End-to-end policy integration using a fake face-screen subprocess and signed
// synthetic adult/liveness assertions. No real user, camera or provider.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { once } from 'node:events';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const work=await fs.mkdtemp(path.join(os.tmpdir(),'vm-concurrent-'));
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));
const port=probe.address().port;await new Promise(r=>probe.close(r));
const email='test-admin@example.invalid', key='test-assurance-key-only-for-this-test-00000000';
const token='test-header.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test-signature';
await fs.writeFile(path.join(work,'firebase-applet-config.json'),JSON.stringify({apiKey:'test-placeholder'}));
await fs.writeFile(path.join(work,'mock-auth.mjs'),`const original=globalThis.fetch;globalThis.fetch=async(url,init)=>String(url)==='https://challenges.cloudflare.com/turnstile/v0/siteverify'?Response.json({success:true}):String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?')?Response.json({users:JSON.parse(init.body).idToken===${JSON.stringify(token)}?[{localId:'test-admin',email:${JSON.stringify(email)},emailVerified:true}]:[]}):original(url,init);`);
await fs.mkdir(path.join(work,'server'));
// Intentional isolated test double executed with Node; .py is just the expected
// entrypoint suffix. Production script and classifier remain unchanged.
await fs.writeFile(path.join(work,'server','selfie_screen.py'),"process.stdin.resume();process.stdin.on('end',()=>console.log('passed'));");
const child=spawn(process.execPath,['--import',pathToFileURL(path.join(work,'mock-auth.mjs')).href,path.join(root,'server.js')],{cwd:work,env:{...process.env,PORT:String(port),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:email,VISITOR_SESSION_SECRET:'test-session-secret-123456789',TURNSTILE_SITE_KEY:'test-site',TURNSTILE_SECRET_KEY:'test-secret',DATA_DIR:path.join(work,'data'),LOCAL_SELFIE_SCREEN:'true',LOCAL_SELFIE_PYTHON:process.execPath,VERIFICATION_ASSURANCE_SECRET:key,VERIFICATION_PROVIDER_URL:'https://verifier.example.invalid/start',COUNTRY_IP_LOOKUP:'false'},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
async function request(route,{method='GET',body,cookie='',admin=false}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(cookie?{Cookie:cookie}:{}),...(admin?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.arrayBuffer(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}
try {
  for(let i=0;i<100;i++){try{if((await request('/api/health')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  const online=process.argv[2]!=='offline';
  const presence=await request('/api/admin/verification-presence',{method:'POST',admin:true,body:{tab:'test-tab-id-123456789',active:online}});
  assert.equal(presence.status,200);assert.equal(presence.data.adminOnline,online);
  const cfg=await request('/api/admin/config',{method:'PATCH',admin:true,body:{verificationMode:'hybrid'}});assert.equal(cfg.status,200);
  const session=await request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'}});
  assert.equal(session.status,200);const cookie=session.cookie,id=session.data.profile.visitorId;
  const consent=await request('/api/chat/text-review-consent',{method:'POST',cookie,body:{accepted:true,version:'2026-12-21-text-review-v1'}});assert.equal(consent.status,200);
  // Test-only synthetic header to exercise server policy with mocked screening.
  const image='data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(180)]).toString('base64');
  const submission=await request('/api/verify/selfie',{method:'POST',cookie,body:{gender:'female',imageDataUrl:image,consentConfirmed:true,retentionConsentConfirmed:true,localScreenConsentConfirmed:true,turnstileToken:'valid'}});
  assert.equal(submission.status,202);const requestId=submission.data.profile.verificationRequestId;assert.ok(requestId);
  // A quality-only result never opens chat, even if the admin is off-line.
  for(let i=0;i<100;i++){const r=await request('/api/verify/status',{cookie});if(r.data.automaticVerificationAvailable)break;await new Promise(r=>setTimeout(r,100));}
  const ready=await request('/api/verify/status',{cookie});
  assert.equal(ready.data.automaticVerificationAvailable,true);assert.equal(ready.data.profile.verified,false);
  assert.equal((await request('/api/verify/assurance/start',{method:'POST',cookie,body:{consent:false}})).status,409);
  const handoff=await request('/api/verify/assurance/start',{method:'POST',cookie,body:{consent:true}});
  assert.equal(handoff.status,200);const url=new URL(handoff.data.url);assert.equal(url.host,'verifier.example.invalid');
  const challenge=url.searchParams.get('challenge');assert.ok(challenge);
  const signature=createHmac('sha256',key).update('vibematch-photo:'+challenge).digest('hex');
  assert.equal((await request('/api/verify/assurance/photo',{method:'POST',body:{challenge,signature:'a'.repeat(64)}})).status,403);
  const photo=await request('/api/verify/assurance/photo',{method:'POST',body:{challenge,signature}});assert.equal(photo.status,200);
  const {createHash}=await import('node:crypto');const digest=createHash('sha256').update(Buffer.from(photo.data)).digest('hex');
  const now=Date.now();
  const signed=(extra={})=>{const payload=Buffer.from(JSON.stringify({aud:'vibematch-bd-verification',visitorId:id,requestId,adult:true,liveness:true,subjectMatched:true,challenge,photoDigest:digest,iat:now,exp:now+120000,...extra})).toString('base64url');return payload+'.'+createHmac('sha256',key).update(payload).digest('base64url');};
  for(const extra of [{adult:false},{liveness:false},{subjectMatched:false},{requestId:'wrong'},{photoDigest:'wrong'},{challenge:'wrong'},{exp:now-1}]){
    assert.equal((await request('/api/verify/assurance/complete',{method:'POST',body:{challenge,proof:signed(extra)}})).status,403);
  }
  const proof=signed();
  assert.equal((await request('/api/verify/assurance',{method:'POST',cookie,body:{proof}})).status,409);
  const assurance=await request('/api/verify/assurance/complete',{method:'POST',body:{challenge,proof}});assert.equal(assurance.status,202);
  assert.equal((await request('/api/verify/assurance/complete',{method:'POST',body:{challenge,proof}})).status,409);
  let profile;
  for(let i=0;i<100;i++){const r=await request('/api/verify/status',{cookie});profile=r.data.profile;if(profile.verified)break;await new Promise(r=>setTimeout(r,100));}
  assert.equal(profile.verified,true);
  const dash=await request('/api/admin/dashboard',{admin:true});assert.equal(dash.data.verificationEngine.adminOnline,online);
  const review=dash.data.verificationRequests.find(x=>x.visitorId===id);
  assert.equal(review.reviewMethod,'automatic');assert.equal(review.assuranceConfirmed,true);
  const photoRoute='/api/admin/visitors/'+id+'/photo?requestId='+requestId;
  assert.equal((await request(photoRoute,{cookie})).status,401);
  assert.equal((await request(photoRoute,{admin:true})).status,200);
  assert.equal((await request('/api/verify/status',{cookie})).data.profile.verified,true);
  const reupload='/api/admin/support/'+id+'/reupload';
  assert.equal((await request(reupload,{method:'POST',admin:true,body:{reason:'Review safety concern',pauseChat:true,expectedRequestId:'wrong'}})).status,409);
  assert.equal((await request(reupload,{method:'POST',admin:true,body:{reason:'Review safety concern',pauseChat:true,expectedRequestId:requestId}})).status,200);
  const blocked=await request('/api/verify/status',{cookie});assert.equal(blocked.data.profile.verified,false);assert.equal(blocked.data.profile.verificationStatus,'reupload_required');
  assert.equal((await request(photoRoute,{admin:true})).status,404);
  assert.equal((await request('/api/verify/assurance',{method:'POST',cookie,body:{proof}})).status,409);
  console.log('PASS: consented verifier handoff, photo authorization, signed subject binding, replay protection, online admin does not block automatic approval; authorized inspection does not interrupt verified status; stale review cannot pause new request; re-verification revokes access and old proof.');
}catch(e){console.error(logs);throw e;}finally{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'close').catch(()=>{});}await fs.rm(work,{recursive:true,force:true});}
