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
import {WebSocket} from 'ws';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const work=await fs.mkdtemp(path.join(os.tmpdir(),'vm-concurrent-'));
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));
const port=probe.address().port;await new Promise(r=>probe.close(r));
const email='test-admin@example.invalid', key='test-assurance-key-only-for-this-test-00000000';
const token='test-header.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test-signature';
await fs.writeFile(path.join(work,'firebase-applet-config.json'),JSON.stringify({apiKey:'test-placeholder'}));
await fs.writeFile(path.join(work,'mock-auth.mjs'),`const original=globalThis.fetch;globalThis.fetch=async(url,init)=>String(url)==='https://challenges.cloudflare.com/turnstile/v0/siteverify'?Response.json({success:true}):String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?')?Response.json({users:JSON.parse(init.body).idToken===${JSON.stringify(token)}?[{localId:'test-admin',email:${JSON.stringify(email)},emailVerified:true}]:[]}):String(url)==='http://127.0.0.1:11434/api/tags'?Response.json({models:[{name:'gemma3:4b'}]}):String(url)==='http://127.0.0.1:11434/api/chat'?new Promise((resolve,reject)=>{const request=JSON.parse(init.body),slow=request.messages.at(-1).content.includes('cricket');const timer=setTimeout(()=>resolve(Response.json({message:{content:'Nice to meet you!'}})),slow?4000:10);init.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(new Error('cancelled'));},{once:true});}):original(url,init);`);
await fs.mkdir(path.join(work,'server'));
// Intentional isolated test double executed with Node; .py is just the expected
// entrypoint suffix. Production script and classifier remain unchanged.
await fs.writeFile(path.join(work,'server','selfie_screen.py'),"process.stdin.resume();process.stdin.on('end',()=>console.log('passed'));");
const child=spawn(process.execPath,['--import',pathToFileURL(path.join(work,'mock-auth.mjs')).href,path.join(root,'server.js')],{cwd:work,env:{...process.env,PORT:String(port),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:email,VISITOR_SESSION_SECRET:'test-session-secret-123456789',TURNSTILE_SITE_KEY:'test-site',TURNSTILE_SECRET_KEY:'test-secret',DATA_DIR:path.join(work,'data'),LOCAL_SELFIE_SCREEN:'false',LOCAL_SELFIE_PYTHON:process.execPath,VERIFICATION_ASSURANCE_SECRET:'',VERIFICATION_PROVIDER_URL:'',COUNTRY_IP_LOOKUP:'false',TRUSTED_PROXY_CIDRS:'127.0.0.1/32'},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
async function request(route,{method='GET',body,cookie='',admin=false,extraHeaders={}}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(cookie?{Cookie:cookie}:{}),...(admin?{Authorization:'Bearer '+token}:{}),...extraHeaders},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.arrayBuffer(),cookie:r.headers.get('set-cookie')?.split(';')[0],retryAfter:r.headers.get('retry-after')};
}


const admin=(route,method='GET',body)=>request('/api/admin/'+route,{method,body,admin:true});
const boot=(extraHeaders={})=>request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'},extraHeaders});
const sockets=[];
const event=(ws,type,predicate=()=>true,ms=22000)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.off('message',handler);reject(Error('Timed out: '+type));},ms);function handler(raw){const data=JSON.parse(String(raw));if(data.type===type&&predicate(data)){clearTimeout(timer);ws.off('message',handler);resolve(data);}}ws.on('message',handler);});
const connect=async(ticket)=>{const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws?ticket='+ticket);sockets.push(ws);await event(ws,'connected');return ws;};
const send=(ws,data)=>ws.send(JSON.stringify(data));
try{
 for(let i=0;i<100;i++){try{if((await request('/api/health')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const a=await boot({'X-Forwarded-For':'104.16.1.20','CF-IPCountry':'BD','CF-IPCity':'Dhaka'}),b=await boot(),c=await boot();assert.equal(Object.hasOwn(a.data.profile,'adminArea'),false);assert.equal(Object.hasOwn(a.data.profile.country,'area'),false);const image='data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(180)]).toString('base64');
 const consentVersion='2026-12-21-text-review-v1';
 const entry={gender:'male',localScreenConsent:false,adultConfirmed:true,retentionConfirmed:true};
 const accept=(cookie,entry)=>request('/api/chat/text-review-consent',{method:'POST',cookie,body:{accepted:true,version:consentVersion,entry}});
 const location={countryCode:'BD',district:'Dhaka',area:'Mugda'};
 const saveArea=(cookie,body)=>request('/api/session/declared-area',{method:'POST',cookie,body});
 assert.equal((await accept(a.cookie,entry)).status,400);
 assert.equal((await accept(a.cookie,{...entry,location:{...location,area:'22 Example Road'}})).status,400);
 assert.equal((await saveArea('',location)).status,401);
 assert.equal((await saveArea(b.cookie,location)).status,403);
 const accepted=await accept(a.cookie,{...entry,location});
 assert.equal(accepted.status,200);
 assert.equal(Object.hasOwn(accepted.data.profile,'declaredArea'),false);
 assert.equal(Object.hasOwn(accepted.data.profile.entryAcceptance,'location'),false);
 assert.equal((await saveArea(a.cookie,{...location,visitorId:b.data.profile.visitorId})).status,400);
 assert.equal((await saveArea(a.cookie,{...location,area:'Badda'})).status,200);
 console.log('PASS: new entry requires a valid declared neighbourhood, cookies scope updates, full street addresses rejected.');
 async function verify(v,gender){assert.equal((await request('/api/chat/text-review-consent',{method:'POST',cookie:v.cookie,body:{accepted:true,version:'2026-12-21-text-review-v1'}})).status,200);
 const sub=await request('/api/verify/selfie',{method:'POST',cookie:v.cookie,body:{gender,imageDataUrl:image,consentConfirmed:true,retentionConsentConfirmed:true,localScreenConsentConfirmed:false,turnstileToken:'valid'}});assert.equal(sub.status,202);assert.equal((await admin('verifications/'+v.data.profile.visitorId,'PATCH',{requestId:sub.data.profile.verificationRequestId,action:'approve',ageAssuranceConfirmed:true,displayName:gender==='male'?'Test Alpha':'Test Beta',reason:'Test only'})).status,200);}
 await verify(a,'male');await verify(b,'female');const adminVisitor=(await admin('dashboard')).data.visitors.find(v=>v.visitorId===a.data.profile.visitorId);assert.equal(adminVisitor.adminArea.name,'Dhaka');assert.equal(adminVisitor.declaredArea.area,'Badda');assert.equal(adminVisitor.declaredArea.district,'Dhaka');assert.equal(adminVisitor.declaredArea.countryCode,'BD');assert.equal(Object.hasOwn((await request('/api/verify/status',{cookie:a.cookie})).data.profile,'declaredArea'),false);assert.equal((await request('/api/admin/dashboard',{cookie:a.cookie})).status,401);console.log('PASS: verified admin sees coarse estimated area; public bootstrap and nonadmin access do not expose it.');
 assert.equal((await admin('dashboard')).data.config.vibeMateProEnabled,false);
 assert.equal((await request('/api/admin/config',{method:'PATCH',cookie:a.cookie,body:{vibeMateProEnabled:true}})).status,401);
 assert.equal((await admin('config','PATCH',{vibeMateProEnabled:true})).status,200);
 const sa=await connect(a.data.wsTicket),sb=await connect(b.data.wsTicket),sc=await connect(c.data.wsTicket);
 let invalid=event(sc,'error');send(sc,{type:'queue:join',mode:'text'});await invalid;
 const profile=await request('/api/verify/status',{cookie:a.cookie});const trust=profile.data.profile.trustScore;
 let queued=event(sa,'queue:waiting'),opened=event(sa,'pro:state',e=>e.state.messages.length===1);const started=Date.now();send(sa,{type:'queue:join',mode:'text'});await queued;
 const openedEvent=await opened;assert.ok(Date.now()-started>=4900);assert.ok(Date.now()-started<9500);let sid=openedEvent.state.sessionId;assert.equal(openedEvent.state.persona,'female');assert.equal(openedEvent.state.messages[0].content,'Hey! 👋');
 console.log('PASS: real 5-second timer, admin default off + authenticated enable, unverified access blocked and male-to-female persona.');
 let instant=event(sa,'pro:state',e=>!e.state.busy&&e.state.messages.at(-1)?.content==='Hey! Ki obostha? 😊');send(sa,{type:'pro:chat',sessionId:sid,text:'Hi'});await instant;
 let replied=event(sa,'pro:state',e=>!e.state.busy&&e.state.messages.at(-1)?.content==='Nice to meet you!');send(sa,{type:'pro:chat',sessionId:sid,text:'Tell me about movies'});await replied;
 let rps=event(sa,'pro:state',e=>!e.state.busy&&e.state.messages.at(-1)?.content.includes('Rock Paper Scissors'));send(sa,{type:'pro:chat',sessionId:sid,text:'RPS'});await rps;
 const getGame=(cookie,sessionId)=>request('/api/pro/games?'+new URLSearchParams({sessionId}),{cookie});
 const action=(cookie,sessionId,command)=>request('/api/pro/games',{method:'POST',cookie,body:{sessionId,command}});
 let game=(await getGame(a.cookie,sid)).data.game;assert.equal(game.status,'playing');assert.equal(game.kind,'rock_paper_scissors');assert.equal((await getGame(b.cookie,sid)).status,403);
 const round=await action(a.cookie,sid,{action:'pick',id:game.id,revision:game.revision,pick:'rock'});assert.equal(round.status,200);assert.ok(round.data.game.board.lastRound);
 assert.equal((await request('/api/verify/status',{cookie:a.cookie})).data.profile.trustScore,trust);
 console.log('PASS: local model transport (mock), existing game engine, other visitor denied, trust unchanged.');
 let busy=event(sa,'pro:state',e=>e.state.busy);send(sa,{type:'pro:chat',sessionId:sid,text:'Tell me about cricket'});await busy;
 let ended=event(sa,'pro:ended'),ma=event(sa,'room:matched'),mb=event(sb,'room:matched');send(sb,{type:'queue:join',mode:'text'});await ended;const real=await ma;assert.equal((await mb).roomId,real.roomId);assert.equal(real.peer.visitorId,b.data.profile.visitorId);assert.equal(Object.hasOwn(real.peer,'declaredArea'),false);assert.equal((await getGame(a.cookie,sid)).status,403);
 let stale=false;const onLate=raw=>{const e=JSON.parse(String(raw));if(e.type==='pro:state'&&e.state.sessionId===sid)stale=true};sa.on('message',onLate);
 const chat=event(sa,'chat:message');send(sb,{type:'chat:send',roomId:real.roomId,text:'Hello from human'});assert.equal((await chat).message.text,'Hello from human');await new Promise(r=>setTimeout(r,450));sa.off('message',onLate);assert.equal(stale,false);
 console.log('PASS: human match supersedes AI, AI game inaccessible after handoff, real human chat works.');
 let roomEnded=event(sb,'room:ended');send(sa,{type:'room:leave'});await roomEnded;
 let q2=event(sb,'queue:waiting'),p2=event(sb,'pro:state');send(sb,{type:'queue:join',mode:'text'});await q2;const female=await p2;assert.equal(female.state.persona,'male');sid=female.state.sessionId;
 let close=event(sb,'pro:ended');assert.equal((await admin('config','PATCH',{vibeMateProEnabled:false})).status,200);await close;assert.equal((await getGame(b.cookie,sid)).status,403);
 assert.equal((await admin('dashboard')).data.vibeMatePro.activeSessions,0);
 console.log('PASS: female-to-male persona, disabling companion closes session and games.');
 assert.equal((await request('/api/chat/text-review-consent',{method:'POST',cookie:a.cookie,body:{accepted:false,version:consentVersion}})).status,200);
 assert.equal(Object.hasOwn((await admin('dashboard')).data.visitors.find(v=>v.visitorId===a.data.profile.visitorId),'declaredArea'),false);
 console.log('PASS: withdrawing consent clears declared neighbourhood.');
}catch(e){console.error(logs);throw e;}finally{for(const s of sockets)s.close();if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'close').catch(()=>{});}await fs.rm(work,{recursive:true,force:true});}
