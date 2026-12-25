import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {WebSocket} from 'ws';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const work=await fs.mkdtemp(path.join(os.tmpdir(),'vm-admin-rejection-'));
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));
const port=probe.address().port;await new Promise(r=>probe.close(r));
const email='test-admin@example.invalid';
const token='test-header.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test-signature';
await fs.writeFile(path.join(work,'firebase-applet-config.json'),JSON.stringify({apiKey:'test-placeholder'}));
await fs.writeFile(path.join(work,'mock-auth.mjs'),`const original=globalThis.fetch;globalThis.fetch=async(url,init)=>String(url)==='https://challenges.cloudflare.com/turnstile/v0/siteverify'?Response.json({success:true}):String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?')?Response.json({users:JSON.parse(init.body).idToken===${JSON.stringify(token)}?[{localId:'test-admin',email:${JSON.stringify(email)},emailVerified:true}]:[]}):original(url,init);`);
const child=spawn(process.execPath,['--import',pathToFileURL(path.join(work,'mock-auth.mjs')).href,path.join(root,'server.js')],{cwd:work,env:{...process.env,PORT:String(port),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:email,VISITOR_SESSION_SECRET:'test-session-secret-123456789',TRUSTED_PROXY_CIDRS:'127.0.0.1/32',TURNSTILE_SITE_KEY:'test-site',TURNSTILE_SECRET_KEY:'test-secret',DATA_DIR:path.join(work,'data'),LOCAL_SELFIE_SCREEN:'false',COUNTRY_IP_LOOKUP:'false'},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
const request=async(route,{method='GET',body,cookie='',admin=false}={})=>{
  const response=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(cookie?{Cookie:cookie}:{}),...(admin?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:response.headers.get('content-type')?.includes('application/json')?await response.json():await response.arrayBuffer(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
};
const event=(ws,type)=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{ws.off('message',listen);reject(Error('Timed out: '+type));},5000);
  const listen=raw=>{const data=JSON.parse(String(raw));if(data.type===type){clearTimeout(timer);ws.off('message',listen);resolve(data);}};
  ws.on('message',listen);
});
const connect=async(ticket)=>{
  const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws?ticket='+ticket);await once(ws,'open');await event(ws,'connected');return ws;
};
const image='data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(180)]).toString('base64');
const submit=async(cookie)=>{
  assert.equal((await request('/api/chat/text-review-consent',{method:'POST',cookie,body:{accepted:true,version:'2026-12-21-text-review-v1'}})).status,200);
  return request('/api/verify/selfie',{method:'POST',cookie,body:{gender:'prefer_not_to_say',imageDataUrl:image,consentConfirmed:true,retentionConsentConfirmed:true,localScreenConsentConfirmed:false,turnstileToken:'valid'}});
};
try{
  for(let i=0;i<100;i++){try{if((await request('/api/health')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  const pending=await request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'}});
  const approved=await request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'}});
  const pendingSubmission=await submit(pending.cookie);
  const approvedSubmission=await submit(approved.cookie);
  assert.equal(pendingSubmission.status,202);assert.equal(approvedSubmission.status,202);
  assert.equal((await request('/api/admin/verifications/'+approved.data.profile.visitorId,{method:'PATCH',admin:true,body:{requestId:approvedSubmission.data.profile.verificationRequestId,action:'approve',ageAssuranceConfirmed:true,displayName:'Approved User',reason:'Test approval'}})).status,200);
  const pendingWs=await connect(pending.data.wsTicket),approvedWs=await connect(approved.data.wsTicket);
  const pendingMatch=event(pendingWs,'room:matched'),approvedMatch=event(approvedWs,'room:matched');
  pendingWs.send(JSON.stringify({type:'queue:join',mode:'text'}));approvedWs.send(JSON.stringify({type:'queue:join',mode:'text'}));
  await pendingMatch;await approvedMatch;
  const pendingEnded=event(pendingWs,'room:ended'),approvedEnded=event(approvedWs,'room:ended');
  assert.equal((await request('/api/admin/verifications/'+pending.data.profile.visitorId,{method:'PATCH',admin:true,body:{requestId:pendingSubmission.data.profile.verificationRequestId,action:'reject',reason:'Active conversation rejection test.',rejectionReason:'Blurry Image'}})).status,200);
  await pendingEnded;await approvedEnded;
  assert.equal((await request('/api/verify/status',{cookie:pending.cookie})).data.profile.verificationStatus,'rejected');
  const denied=event(pendingWs,'error');pendingWs.send(JSON.stringify({type:'queue:join',mode:'text'}));await denied;
  console.log('PASS: admin rejection terminates an active conversation, revokes provisional access and leaves the rejected visitor unable to queue.');
}finally{
  child.kill();await once(child,'exit').catch(()=>{});await fs.rm(work,{recursive:true,force:true});
}
