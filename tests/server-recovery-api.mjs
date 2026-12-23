// Advertisement API integration; synthetic admin identity only.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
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
await fs.writeFile(path.join(work,'mock-auth.mjs'),`const original=globalThis.fetch;globalThis.fetch=async(url,init)=>String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?')?Response.json({users:JSON.parse(init.body).idToken===${JSON.stringify(token)}?[{localId:'test-admin',email:${JSON.stringify(email)},emailVerified:true}]:[]}):original(url,init);`);
await fs.mkdir(path.join(work,'server'));
// Intentional isolated test double executed with Node; .py is just the expected
// entrypoint suffix. Production script and classifier remain unchanged.
await fs.writeFile(path.join(work,'server','selfie_screen.py'),"process.stdin.resume();process.stdin.on('end',()=>console.log('passed'));");
await fs.symlink(path.join(root,'server.js'),path.join(work,'server.js'));
const start=()=>spawn(process.execPath,[path.join(root,'scripts/run-server.mjs'),'start'],{cwd:work,env:{...process.env,NODE_OPTIONS:'--import='+pathToFileURL(path.join(work,'mock-auth.mjs')).href,PORT:String(port),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:email,VISITOR_SESSION_SECRET:'test-session-secret-123456789',DATA_DIR:path.join(work,'data'),LOCAL_SELFIE_SCREEN:'false',LOCAL_SELFIE_PYTHON:process.execPath,VERIFICATION_ASSURANCE_SECRET:'',VERIFICATION_PROVIDER_URL:'',COUNTRY_IP_LOOKUP:'false'},stdio:['ignore','pipe','pipe']});
let child=start(),logs='';
const wire=()=>{child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);};wire();
async function request(route,{method='GET',body,cookie='',admin=false}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(cookie?{Cookie:cookie}:{}),...(admin?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.arrayBuffer(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}

async function ready(){for(let i=0;i<100;i++){try{if((await request('/api/health')).status===200)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Test server did not start');}
const admin=(route,method='GET',body)=>request('/api/admin/'+route,{method,body,admin:true});
const config=body=>admin('config','PATCH',body);
const publicNotices=()=>request('/api/platform/notices');
const boot=(cookie='')=>request('/api/session/bootstrap',{method:'POST',cookie,body:{timezone:'Asia/Dhaka'}});
try{
 await ready();
 const preserved=await boot(),removed=await boot(),banned=await boot();
 const id=removed.data.profile.visitorId,bid=banned.data.profile.visitorId;
 assert.equal((await admin('restrictions','POST',{visitorId:bid,action:'perm_ban',reason:'Safety test fixture'})).status,201);
 assert.equal((await admin('visitors/'+id,'DELETE')).status,200);
 assert.equal((await admin('visitors/'+bid,'DELETE')).status,200);
 assert.equal((await boot(removed.cookie)).status,410);
 assert.equal((await boot(banned.cookie)).status,410);
 // Emulate a pre-update database: previous versions logged deletions but had no recovery field.
 const stopped=once(child,'close');child.kill();await stopped;
 const db=new DatabaseSync(path.join(work,'data','vibematch.sqlite'));
 const snapshot=JSON.parse(db.prepare('SELECT snapshot FROM state WHERE id=1').get().snapshot);
 delete snapshot.removedVisitorRecovery;db.prepare('UPDATE state SET snapshot=? WHERE id=1').run(JSON.stringify(snapshot));db.close();
 child=start();wire();await ready();
 assert.equal((await request('/api/admin/system/recover-removed',{method:'POST',body:{confirm:'REOPEN REMOVED'}})).status,401);
 assert.equal((await admin('system/recover-removed','POST',{confirm:'wrong'})).status,400);
 const release=await admin('system/recover-removed','POST',{confirm:'REOPEN REMOVED'});
 assert.equal(release.data.authorized,1);assert.equal(release.data.skipped,1);
 assert.equal((await config({newEntryDisabled:true})).status,200);
 assert.equal((await boot(removed.cookie)).status,503);
 assert.equal((await config({newEntryDisabled:false,matchingPaused:true})).status,200);
 const oldBoot=(await request('/api/health')).data.bootId;
 assert.equal((await request('/api/admin/system/restart',{method:'POST',body:{confirm:'RESTART'}})).status,401);
 assert.equal((await admin('system/restart','POST',{confirm:'wrong'})).status,400);
 assert.equal((await admin('system/restart','POST',{confirm:'RESTART'})).status,202);
 let restarted=false;
 for(let i=0;i<100;i++){
  await new Promise(r=>setTimeout(r,100));
  try{const h=await request('/api/health');if(h.status===200&&h.data.bootId!==oldBoot){restarted=true;break;}}catch{}
 }
 assert.ok(restarted,'Supervisor must start a fresh process');
 assert.equal((await boot(preserved.cookie)).data.profile.visitorId,preserved.data.profile.visitorId);
 assert.equal((await admin('dashboard')).data.config.matchingPaused,true);
 const newVisitor=await boot(removed.cookie);
 assert.equal(newVisitor.status,200);assert.notEqual(newVisitor.data.profile.visitorId,id);
 assert.equal(newVisitor.data.profile.verified,false);assert.equal(newVisitor.data.profile.verificationStatus,'not_submitted');
 assert.equal((await boot(removed.cookie)).status,410,'Consumed recovery cannot be replayed');
 assert.equal((await boot(banned.cookie)).status,410);
 assert.equal((await admin('system/recover-removed','POST',{confirm:'REOPEN REMOVED'})).data.authorized,0);
 // Clearing report records must not make a previously reported removed
 // account eligible for the recovery shortcut.
 const reported=await boot();
 const rid=reported.data.profile.visitorId;
 assert.equal((await request('/api/reports',{method:'POST',cookie:preserved.cookie,body:{reportedId:rid,reason:'Recovery safety fixture',contextType:'stranger_text'}})).status,201);
 assert.equal((await admin('reports/reset','POST',{confirm:'RESET_ALL_REPORTS'})).data.removed,1);
 assert.equal((await admin('visitors/'+rid,'DELETE')).status,200);
 assert.equal((await admin('system/recover-removed','POST',{confirm:'REOPEN REMOVED'})).data.authorized,0);
 assert.equal((await boot(reported.cookie)).status,410);
 console.log('PASS: admin-only restart, supervised fresh boot, persistent settings and existing identity, explicit one-time recovery, entry gate, new unverified identity, banned-account protection.');
}catch(e){console.error(logs);throw e;}finally{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'close').catch(()=>{});}await fs.rm(work,{recursive:true,force:true});}
