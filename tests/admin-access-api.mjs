// Isolated API integration test, with a synthetic Firebase lookup response.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {once} from 'node:events';
import {createAdminPasswordRecord} from '../scripts/admin-password-crypto.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vm-admin-access-'));
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
const users={
 owner:{email:'synthetic-owner-qa@gmail.com',emailVerified:true},
 legacy:{email:'synthetic-legacy-qa@gmail.com',emailVerified:true},
 delegate:{email:'delegate@gmail.com',emailVerified:true},
 unverified:{email:'unverified@gmail.com',emailVerified:false},
 stranger:{email:'stranger@gmail.com',emailVerified:true},
};
const tokens=Object.fromEntries(Object.keys(users).map(k=>[k,'test-header.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,sub:k})).toString('base64url')+'.test-signature']));
const identities=Object.fromEntries(Object.keys(users).map(k=>[tokens[k],{localId:k,...users[k]}]));
await fs.writeFile(path.join(dir,'firebase-applet-config.json'),JSON.stringify({apiKey:'test-key'}));
await fs.writeFile(path.join(dir,'mock-auth.mjs'),`const original=globalThis.fetch,identities=${JSON.stringify(identities)};globalThis.fetch=async(url,init)=>String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?')?Response.json({users:identities[JSON.parse(init.body).idToken]?[identities[JSON.parse(init.body).idToken]]:[]}):original(url,init);`);
const start=()=>spawn(process.execPath,['--import',pathToFileURL(path.join(dir,'mock-auth.mjs')).href,path.join(root,'server.js')],{cwd:dir,env:{...process.env,NODE_ENV:'production',PORT:String(port),ADMIN_ALLOWED_EMAILS:users.owner.email+','+users.legacy.email,VISITOR_SESSION_SECRET:'test-only-admin-access-secret-0000000',DATA_DIR:path.join(dir,'data'),LOCAL_SELFIE_SCREEN:'false',COUNTRY_IP_LOOKUP:'false'},stdio:['ignore','pipe','pipe']});
let child=start(),logs='';
function wire(){child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);}wire();
async function req(route,key,method='GET',body){
 const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(key?{Authorization:'Bearer '+tokens[key]}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {status:r.status,data:await r.json()};
}
const get=(key)=>req('/api/admin/access',key),dashboard=(key)=>req('/api/admin/dashboard',key);
let password='synthetic-test-password-only-2026';
const grant=(key,email,confirm='GRANT',secret=password)=>req('/api/admin/access',key,'POST',{email,confirm,password:secret});
const revoke=(key,email,secret=password)=>req('/api/admin/access/revoke',key,'POST',{email,confirm:'REVOKE',password:secret});
async function setupPassword(value){
 const record=createAdminPasswordRecord(value);
 await fs.writeFile(path.join(dir,'data/admin-access-password.key'),JSON.stringify(record),{mode:0o600});
 return record;
}
async function ready(){for(let i=0;i<100;i++){try{if((await req('/api/health')).status===200)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Server did not start');}
async function restart(){const stopped=once(child,'close');child.kill();await stopped;child=start();wire();await ready();}
try{
 await ready();
 assert.equal((await get()).status,401);assert.equal((await dashboard('stranger')).status,401);
 assert.equal((await dashboard('owner')).data.control.adminRole,'owner');
 assert.equal((await dashboard('legacy')).data.control.adminRole,'admin');
 assert.equal((await get('legacy')).status,403);
 assert.equal((await get('owner')).data.accounts.length,2);
 assert.equal((await get('owner')).data.passwordConfigured,false);
 assert.equal((await grant('owner',users.delegate.email)).status,409);
 const passwordRecord=await setupPassword(password);
 assert.equal((await get('owner')).data.passwordConfigured,true);
 const publicFile=await fetch('http://127.0.0.1:'+port+'/data/admin-access-password.key');
 assert.ok(!(await publicFile.text()).includes(passwordRecord.hash));
 assert.equal((await req('/api/admin/access','owner','POST',{email:users.delegate.email,confirm:'GRANT'})).status,400);
 assert.equal((await grant('owner',users.delegate.email,'GRANT','incorrect-password-test-value')).status,403);

 assert.equal((await dashboard('delegate')).status,401);
 assert.equal((await grant('owner','not-an-email')).status,400);
 assert.equal((await grant('owner','someone@example.org')).status,400);
 assert.equal((await grant('owner',users.delegate.email,'WRONG')).status,400);
 const added=await grant('owner',' Delegate@GMAIL.COM ');assert.equal(added.status,201);
 assert.equal(added.data.accounts.find(a=>a.email===users.delegate.email).role,'admin');
 assert.equal((await grant('owner',users.delegate.email)).status,409);
 assert.equal((await dashboard('delegate')).data.control.adminRole,'admin');
 assert.equal((await get('delegate')).status,403);
 assert.equal((await grant('delegate',users.stranger.email)).status,403);
 assert.equal((await revoke('delegate',users.owner.email)).status,403);
 // Managed admins receive established operational capabilities.
 assert.equal((await req('/api/admin/config','delegate','PATCH',{matchingPaused:true})).status,200);
 assert.equal((await grant('owner',users.unverified.email)).status,201);
 assert.equal((await dashboard('unverified')).status,401);
 // Protected owner and legacy accounts cannot be revoked even through direct API calls.
 assert.equal((await revoke('owner',users.owner.email)).status,409);
 assert.equal((await revoke('owner',users.legacy.email)).status,409);
 assert.equal((await get('owner')).status,200);
 // Restart proves grants and dedicated audit history survive SQLite reload.
 await restart();
 assert.equal((await dashboard('delegate')).status,200);
 assert.ok((await get('owner')).data.history.some(e=>e.email===users.delegate.email&&e.action==='grant'));
 // Revoke while the delegate's exact bearer token has a fresh identity lease.
 assert.equal((await revoke('owner',users.delegate.email,'wrong-password-for-revocation')).status,403);
 const removed=await revoke('owner',users.delegate.email);assert.equal(removed.status,200);
 assert.equal((await dashboard('delegate')).status,401);
 assert.equal((await req('/api/admin/config','delegate','PATCH',{matchingPaused:false})).status,401);
 assert.equal((await revoke('owner',users.delegate.email)).status,404);
 await restart();
 assert.equal((await dashboard('delegate')).status,401);
 assert.ok((await get('owner')).data.history.some(e=>e.email===users.delegate.email&&e.action==='revoke'));
 assert.equal((await dashboard('owner')).data.config.matchingPaused,true);
 // The owner can never add an admin with a stale or omitted password.
 for(let i=0;i<5;i++)assert.equal((await grant('owner',users.stranger.email,'GRANT','incorrect-password-test-value')).status,403);
 assert.equal((await grant('owner',users.stranger.email)).status,423);
 await restart();
 assert.equal((await grant('owner',users.stranger.email)).status,423);
 assert.equal((await dashboard('stranger')).status,401);
 const previousPassword=password;
 password='rotated-synthetic-password-2026';
 await setupPassword(password);
 assert.equal((await grant('owner',users.stranger.email,'GRANT',previousPassword)).status,403);
 assert.equal((await grant('owner',users.stranger.email)).status,201);
 console.log('PASS: fail-closed setup, separate owner password, both mutations protected, persistent lockout, rotation, password hash not publicly returned.');
 console.log('PASS: protected owner, legacy compatibility, Gmail validation, verified email, owner-only grant/revoke, operational admin, persistent access and audit, immediate cached-token revocation, restart persistence.');
}catch(e){console.error(logs);throw e;}finally{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'close');}await fs.rm(dir,{recursive:true,force:true});}
