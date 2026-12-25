// Isolated limited-lobby policy test; no real visitor or authentication provider.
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
const child=spawn(process.execPath,['--import',pathToFileURL(path.join(work,'mock-auth.mjs')).href,path.join(root,'server.js')],{cwd:work,env:{...process.env,PORT:String(port),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:email,VISITOR_SESSION_SECRET:'test-session-secret-123456789',TURNSTILE_SITE_KEY:'test-site',TURNSTILE_SECRET_KEY:'test-secret',DATA_DIR:path.join(work,'data'),LOCAL_SELFIE_SCREEN:'false',LOCAL_SELFIE_PYTHON:process.execPath,VERIFICATION_ASSURANCE_SECRET:'',VERIFICATION_PROVIDER_URL:'',COUNTRY_IP_LOOKUP:'false'},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
async function request(route,{method='GET',body,cookie='',admin=false}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(cookie?{Cookie:cookie}:{}),...(admin?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.arrayBuffer(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}

try {
  for(let i=0;i<100;i++){try{if((await request('/api/health')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
  assert.equal((await request('/api/lobby')).status,401);
  const a=await request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'}});
  const b=await request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'}});
  assert.equal(a.status,200);assert.equal(b.status,200);
  const cookie=a.cookie, bc=b.cookie,id=a.data.profile.visitorId;
  assert.equal(a.data.profile.verified,false);
  assert.equal((await request('/api/verify/status',{cookie})).data.limitedLobbyAvailable,false);
  assert.equal((await request('/api/lobby',{cookie})).status,403);
  const post=(body,c=cookie)=>request('/api/lobby/messages',{method:'POST',cookie:c,body});
  assert.equal((await post({phraseId:'hello',acceptedRules:true})).status,403);
  const image='data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(180)]).toString('base64');
  async function submit(c){
    assert.equal((await request('/api/chat/text-review-consent',{method:'POST',cookie:c,body:{accepted:true,version:'2026-12-21-text-review-v1'}})).status,200);
    const r=await request('/api/verify/selfie',{method:'POST',cookie:c,body:{gender:'female',imageDataUrl:image,consentConfirmed:true,retentionConsentConfirmed:true,localScreenConsentConfirmed:false,turnstileToken:'valid'}});
    assert.equal(r.status,202);assert.equal(r.data.limitedLobbyAvailable,true);return r;
  }
  const submission=await submit(cookie);await submit(bc);
  assert.equal((await request('/api/verify/status',{cookie})).data.limitedLobbyAvailable,true);
  assert.equal((await request('/api/lobby',{cookie})).status,200);
  for(const bad of [{phraseId:'hello',acceptedRules:false},{phraseId:'https://example.invalid',acceptedRules:true},{phraseId:'hello',acceptedRules:true,text:'custom text'},{phraseId:'hello',acceptedRules:true,target:b.data.profile.visitorId},{phraseId:'hello',acceptedRules:true,image:'base64'}]){
    assert.equal((await post(bad)).status,400);
  }
  const sent=await post({phraseId:'hello',acceptedRules:true});
  assert.equal(sent.status,201);assert.equal(sent.data.messages[0].mine,true);
  assert.equal((await post({phraseId:'nice',acceptedRules:true})).status,429);
  const seen=await request('/api/lobby',{cookie:bc});assert.deepEqual(seen.data.messages,[{id:sent.data.messages[0].id,phraseId:'hello',mine:false}]);
  assert.equal((await post({phraseId:'music',acceptedRules:true},bc)).status,201);
  assert.equal((await request('/api/verify/status',{cookie})).data.profile.verified,false);
  assert.equal((await request('/api/admin/config',{method:'PATCH',cookie,body:{limitedLobbyEnabled:false}})).status,401);
  assert.equal((await request('/api/admin/dashboard',{admin:true})).data.limitedLobby.messages.length,2);
  assert.equal((await request('/api/admin/config',{method:'PATCH',admin:true,body:{limitedLobbyEnabled:false}})).status,200);
  assert.equal((await request('/api/lobby',{cookie})).status,403);
  assert.equal((await request('/api/verify/status',{cookie})).data.limitedLobbyAvailable,false);
  assert.equal((await request('/api/admin/config',{method:'PATCH',admin:true,body:{limitedLobbyEnabled:true}})).status,200);
  assert.equal((await request('/api/lobby',{cookie})).data.messages.length,0);
  assert.equal((await request('/api/verify/status',{cookie})).data.limitedLobbyAvailable,true);
  assert.equal((await request('/api/chat/text-review-consent',{method:'POST',cookie:bc,body:{accepted:false,version:'2026-12-21-text-review-v1'}})).status,200);
  assert.equal((await request('/api/lobby',{cookie:bc})).status,403);
  assert.equal((await request('/api/chat/text-review-consent',{method:'POST',cookie:bc,body:{accepted:true,version:'2026-12-21-text-review-v1'}})).status,200);
  const r=await request('/api/admin/verifications/'+id,{method:'PATCH',admin:true,body:{requestId:submission.data.profile.verificationRequestId,action:'approve',ageAssuranceConfirmed:true,displayName:'Test Lobby',gender:'female'}});
  assert.equal(r.status,200);assert.equal(r.data.profile.verified,true);
  assert.equal((await request('/api/lobby',{cookie})).status,403);
  assert.equal((await request('/api/verify/status',{cookie})).data.limitedLobbyAvailable,false);
  assert.equal((await request('/api/admin/support/'+id+'/reupload',{method:'POST',admin:true,body:{reason:'Test hold',pauseChat:true,expectedRequestId:submission.data.profile.verificationRequestId}})).status,200);
  assert.equal((await request('/api/lobby',{cookie})).status,403);
  assert.equal((await request('/api/admin/config',{method:'PATCH',admin:true,body:{maintenanceMode:true}})).status,200);
  assert.equal((await request('/api/lobby',{cookie:bc})).status,403);
  console.log('PASS: selfie required before lobby; anonymous prepared public messages during pending review; rejects arbitrary content, targeting, spam and unauthenticated requests; admin toggle clears feed; verified, held and maintenance sessions excluded.');
}catch(e){console.error(logs);throw e;}finally{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'close').catch(()=>{});}await fs.rm(work,{recursive:true,force:true});}
