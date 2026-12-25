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
await fs.writeFile(path.join(work,'mock-auth.mjs'),`const original=globalThis.fetch;globalThis.fetch=async(url,init)=>String(url)==='https://challenges.cloudflare.com/turnstile/v0/siteverify'?Response.json({success:true}):String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?')?Response.json({users:JSON.parse(init.body).idToken===${JSON.stringify(token)}?[{localId:'test-admin',email:${JSON.stringify(email)},emailVerified:true}]:[]}):original(url,init);`);
await fs.mkdir(path.join(work,'server'));
// Intentional isolated test double executed with Node; .py is just the expected
// entrypoint suffix. Production script and classifier remain unchanged.
await fs.writeFile(path.join(work,'server','selfie_screen.py'),"process.stdin.resume();process.stdin.on('end',()=>console.log('passed'));");
const child=spawn(process.execPath,['--import',pathToFileURL(path.join(work,'mock-auth.mjs')).href,path.join(root,'server.js')],{cwd:work,env:{...process.env,PORT:String(port),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:email,VISITOR_SESSION_SECRET:'test-session-secret-123456789',TURNSTILE_SITE_KEY:'test-site',TURNSTILE_SECRET_KEY:'test-secret',DATA_DIR:path.join(work,'data'),LOCAL_SELFIE_SCREEN:'false',LOCAL_SELFIE_PYTHON:process.execPath,VERIFICATION_ASSURANCE_SECRET:'',VERIFICATION_PROVIDER_URL:'',COUNTRY_IP_LOOKUP:'false'},stdio:['ignore','pipe','pipe']});
let logs='';child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
async function request(route,{method='GET',body,cookie='',admin=false}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(cookie?{Cookie:cookie}:{}),...(admin?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.arrayBuffer(),cookie:r.headers.get('set-cookie')?.split(';')[0],retryAfter:r.headers.get('retry-after')};
}


const admin=(route,method='GET',body)=>request('/api/admin/'+route,{method,body,admin:true});
const boot=()=>request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'}});
const sockets=[];
const event=(ws,type)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.off('message',handler);reject(Error('Timed out: '+type));},6000);function handler(raw){const data=JSON.parse(String(raw));if(data.type===type){clearTimeout(timer);ws.off('message',handler);resolve(data);}}ws.on('message',handler);});
const connect=async(ticket)=>{const ws=new WebSocket('ws://127.0.0.1:'+port+'/ws?ticket='+ticket);sockets.push(ws);await event(ws,'connected');return ws;};
const send=(ws,data)=>ws.send(JSON.stringify(data));
try{
 for(let i=0;i<100;i++){try{if((await request('/api/health')).status===200)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 const a=await boot(),b=await boot(),c=await boot(),id=a.data.profile.visitorId,aid=a.cookie,bid=b.cookie,cid=c.cookie;
 const image='data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(180)]).toString('base64');
 async function verify(v,name){
  assert.equal((await request('/api/chat/text-review-consent',{method:'POST',cookie:v.cookie,body:{accepted:true,version:'2026-12-21-text-review-v1'}})).status,200);
  const sub=await request('/api/verify/selfie',{method:'POST',cookie:v.cookie,body:{gender:'prefer_not_to_say',imageDataUrl:image,consentConfirmed:true,retentionConsentConfirmed:true,localScreenConsentConfirmed:false,turnstileToken:'valid'}});assert.equal(sub.status,202);
  assert.equal((await admin('verifications/'+v.data.profile.visitorId,'PATCH',{requestId:sub.data.profile.verificationRequestId,action:'approve',ageAssuranceConfirmed:true,displayName:name,reason:'Test only'})).status,200);
 }
 await verify(a,'Player Alpha');await verify(b,'Player Beta');
 const saveProfile=(cookie,value)=>request('/api/profile/vibe',{method:'PATCH',cookie,body:value});
 assert.equal((await saveProfile('',{avatar:'fox',interests:['gaming']})).status,401);
 assert.equal((await saveProfile(cid,{avatar:'fox',interests:['gaming']})).status,403);
 assert.equal((await saveProfile(aid,{avatar:'unknown',interests:['gaming']})).status,400);
 assert.equal((await saveProfile(aid,{avatar:'fox',interests:['gaming'],displayHandle:'Forged nickname'})).status,400);
 const pa=await saveProfile(aid,{avatar:'fox',interests:['gaming','music']});assert.equal(pa.status,200);assert.equal(pa.data.profile.displayHandle,'Player Alpha');
 assert.equal((await saveProfile(bid,{avatar:'robot',interests:['gaming','movies']})).status,200);
 assert.deepEqual((await request('/api/verify/status',{cookie:aid})).data.profile.interests,['gaming','music']);

 let sa=await connect(a.data.wsTicket),sb=await connect(b.data.wsTicket);
 let queued=event(sa,'queue:waiting');send(sa,{type:'queue:join',mode:'text'});await queued;
 const matchA=event(sa,'room:matched'),matchB=event(sb,'room:matched');send(sb,{type:'queue:join',mode:'text'});
 const match=await matchA,room=match.roomId;const otherMatch=await matchB;
 assert.deepEqual(match.peer.sharedInterests,['gaming']);assert.equal(match.peer.avatar,'robot');assert.equal(otherMatch.peer.avatar,'fox');
 const strA=event(sa,'chat:message'),strB=event(sb,'chat:message');
 send(sa,{type:'chat:send',text:'Good to meet you',clientMessageId:'qa-receipt'});
 const strMsg=(await strA).message;assert.equal((await strB).message.id,strMsg.id);assert.equal(strMsg.receipt,'sent');
 const receiptA=event(sa,'chat:receipt'),receiptB=event(sb,'chat:receipt');
 send(sb,{type:'chat:receipt',roomId:room,ids:[strMsg.id],stage:'delivered'});
 assert.equal((await receiptA).stage,'delivered');await receiptB;
 const readA=event(sa,'chat:receipt'),readB=event(sb,'chat:receipt');
 send(sb,{type:'chat:receipt',roomId:room,ids:[strMsg.id],stage:'seen'});
 assert.equal((await readA).stage,'seen');await readB;
 const query=(ctx)=>'/api/games?'+new URLSearchParams(ctx);
 let context={roomId:room};
 const watchGet=cookie=>request('/api/watch?'+new URLSearchParams(context),{cookie});
 const watchCmd=(cookie,command)=>request('/api/watch',{method:'POST',cookie,body:{context,command}});
 assert.equal((await watchGet(cid)).status,403);
 assert.equal((await watchCmd(aid,{action:'invite',url:'https://youtube.com.invalid/watch?v=AaBbCcDdEeF'})).status,409);
 const watchInviteEvent=event(sb,'watch:update');
 const wi=await watchCmd(aid,{action:'invite',url:'https://youtu.be/AaBbCcDdEeF?si=test'});
 assert.equal(wi.status,200);await watchInviteEvent;
 assert.equal(wi.data.watch.status,'invited');assert.equal(wi.data.watch.videoId,'AaBbCcDdEeF');
 assert.equal((await watchCmd(aid,{action:'accept',id:wi.data.watch.id,revision:wi.data.watch.revision})).status,409);
 assert.equal((await watchCmd(cid,{action:'accept',id:wi.data.watch.id,revision:wi.data.watch.revision})).status,403);
 const wa=await watchCmd(bid,{action:'accept',id:wi.data.watch.id,revision:wi.data.watch.revision});
 assert.equal(wa.data.watch.status,'active');assert.equal(wa.data.watch.playing,false);
 const wp=await watchCmd(aid,{action:'sync',id:wa.data.watch.id,revision:wa.data.watch.revision,playing:true,position:14});
 assert.equal(wp.status,200);assert.equal((await watchGet(bid)).data.watch.position,14);assert.equal((await watchGet(bid)).data.watch.playing,true);
 assert.equal((await watchCmd(bid,{action:'sync',id:wa.data.watch.id,revision:wa.data.watch.revision,playing:false,position:14})).status,409);
 const wsMove=event(sa,'watch:update');const seek=await watchCmd(bid,{action:'sync',id:wp.data.watch.id,revision:wp.data.watch.revision,playing:true,position:83});assert.equal(seek.status,200);await wsMove;assert.equal((await watchGet(aid)).data.watch.position,83);
 const rewind=await watchCmd(aid,{action:'sync',id:seek.data.watch.id,revision:seek.data.watch.revision,playing:true,position:11});assert.equal(rewind.status,200);assert.equal((await watchGet(bid)).data.watch.position,11);
 const wt=await watchCmd(bid,{action:'sync',id:rewind.data.watch.id,revision:rewind.data.watch.revision,playing:false,position:15});
 assert.equal(wt.status,200);assert.equal((await watchGet(aid)).data.watch.playing,false);
 assert.equal((await admin('config','PATCH',{watchTogether:false})).status,200);
 assert.equal((await watchGet(aid)).data.enabled,false);assert.equal((await watchGet(bid)).data.watch,null);
 assert.equal((await watchCmd(aid,{action:'invite',url:'https://youtu.be/AaBbCcDdEeF'})).status,409);
 assert.equal((await admin('config','PATCH',{watchTogether:true})).status,200);
 const get=cookie=>request(query(context),{cookie});
 const cmd=(cookie,command)=>request('/api/games',{method:'POST',cookie,body:{context,command}});
 assert.equal((await get(cid)).status,403);
 assert.equal((await get(aid)).status,200);
 let inv=await cmd(aid,{action:'invite',kind:'tic_tac_toe'});assert.equal(inv.status,200);let game=inv.data.game;
 assert.equal((await cmd(aid,{action:'accept',id:game.id,revision:game.revision})).status,409);
 assert.equal((await cmd(cid,{action:'accept',id:game.id,revision:game.revision})).status,403);
 assert.equal((await cmd(bid,{action:'accept',id:game.id,revision:game.revision})).data.game.status,'playing');
 const ga=(await get(aid)).data.game,gb=(await get(bid)).data.game;
 const turn=ga.you===ga.board.turn?aid:bid,other=turn===aid?bid:aid;
 assert.equal((await cmd(other,{action:'move',id:ga.id,revision:ga.revision,index:0})).status,409);
 let m=await cmd(turn,{action:'move',id:ga.id,revision:ga.revision,index:0});assert.equal(m.status,200);
 assert.notEqual((await get(other)).data.game.board.cells[0],null);
 assert.equal((await cmd(turn,{action:'move',id:ga.id,revision:ga.revision,index:2})).status,409);
 assert.equal((await admin('config','PATCH',{gameTicTacToe:false})).status,200);
 assert.ok(!(await get(aid)).data.enabled.includes('tic_tac_toe'));assert.equal((await get(aid)).data.game,null);
 assert.equal((await cmd(aid,{action:'invite',kind:'tic_tac_toe'})).status,409);
 assert.equal((await admin('config','PATCH',{gameTicTacToe:true})).status,200);
 // Existing friendship flow powers independent private games. Friend match
 // remains intact when a transient WebSocket disconnect ends the random room.
 const asked=event(sb,'friend:request_received');send(sa,{type:'friend:request'});await asked;
 const matched=event(sb,'friend:matched');send(sb,{type:'friend:request'});await matched;
 const friends=(await request('/api/friends',{cookie:aid})).data.friends;assert.equal(friends.length,1);context={friendshipId:friends[0].friendshipId};
 const fid=context.friendshipId,history='/api/friends/'+encodeURIComponent(fid)+'/messages';
 assert.equal(friends[0].online,true);
 async function friendMessage(from,to,text,clientMessageId){
  const sent=event(from,'friend_chat:message'),received=event(to,'friend_chat:message');
  send(from,{type:'friend_chat:send',friendshipId:fid,text,clientMessageId});
  const own=await sent,peer=await received;
  assert.equal(own.clientMessageId,clientMessageId);assert.deepEqual(own.message,peer.message);
  assert.equal(peer.message.friendshipId,fid);assert.equal(peer.message.text,text);
 }
 await friendMessage(sa,sb,'Hello my friend','qa-friend-a');
 await friendMessage(sb,sa,'Nice to see you','qa-friend-b');
 const firstMessage=(await request(history,{cookie:bid})).data.messages[0];
 assert.equal(firstMessage.receipt,'sent');
 // Sending account cannot claim the recipient saw its own message.
 send(sa,{type:'friend_chat:receipt',friendshipId:fid,ids:[firstMessage.id],stage:'seen'});
 await new Promise(r=>setTimeout(r,70));
 assert.equal((await request(history,{cookie:aid})).data.messages[0].receipt,'sent');
 const typing=event(sb,'friend_chat:typing');send(sa,{type:'friend_chat:typing',friendshipId:fid,isTyping:true});assert.equal((await typing).isTyping,true);
 const stoppedTyping=event(sb,'friend_chat:typing');send(sa,{type:'friend_chat:typing',friendshipId:fid,isTyping:false});assert.equal((await stoppedTyping).isTyping,false);
 const drA=event(sa,'friend_chat:receipt'),drB=event(sb,'friend_chat:receipt');send(sb,{type:'friend_chat:receipt',friendshipId:fid,ids:[firstMessage.id],stage:'delivered'});
 assert.equal((await drA).stage,'delivered');await drB;
 const srA=event(sa,'friend_chat:receipt'),srB=event(sb,'friend_chat:receipt');send(sb,{type:'friend_chat:receipt',friendshipId:fid,ids:[firstMessage.id],stage:'seen'});
 assert.equal((await srA).stage,'seen');await srB;
 send(sb,{type:'friend_chat:receipt',friendshipId:fid,ids:[firstMessage.id],stage:'delivered'});
 assert.equal((await request(history,{cookie:aid})).data.messages[0].receipt,'seen');
 const peerUpdate=event(sb,'visitor:renamed');
 assert.equal((await saveProfile(aid,{avatar:'panda',interests:['gaming','music']})).status,200);
 const updated=await peerUpdate;assert.equal(updated.avatar,'panda');assert.equal(updated.trustScore,50);
 assert.equal((await request('/api/friends',{cookie:bid})).data.friends[0].avatar,'panda');
 console.log('PASS: secure allowlisted profile, shared interest matching, live stranger/friend receipts, monotonic status and authenticated friend typing.');

 assert.equal((await request(history,{cookie:aid})).data.messages.length,2);
 assert.equal((await request(history,{cookie:bid})).data.messages.length,2);
 assert.equal((await request(history,{cookie:cid})).status,403);

 inv=await cmd(aid,{action:'invite',kind:'rock_paper_scissors'});assert.equal(inv.status,200);
 game=inv.data.game;assert.equal((await cmd(bid,{action:'accept',id:game.id,revision:game.revision})).status,200);
 game=(await get(aid)).data.game;
 assert.equal((await cmd(aid,{action:'pick',id:game.id,revision:game.revision,pick:'rock'})).status,200);
 assert.equal((await get(bid)).data.game.board.myPick,null);
 assert.equal((await cmd(bid,{action:'pick',id:game.id,revision:game.revision,pick:'scissors'})).status,200);
 const fw=await watchCmd(bid,{action:'invite',url:'https://www.youtube.com/watch?v=AaBbCcDdEeF'});assert.equal(fw.status,200);
 const fwAccept=await watchCmd(aid,{action:'accept',id:fw.data.watch.id,revision:fw.data.watch.revision});assert.equal(fwAccept.status,200);
 const watchEnd=event(sb,'watch:update');
 const saved=(await get(aid)).data.game;
 const offline=event(sb,'friend:presence');sa.close();await once(sa,'close');await watchEnd;
 const offlineEvent=await offline;assert.equal(offlineEvent.online,false);assert.ok(Date.now()-Date.parse(offlineEvent.lastSeenAt)<10000);
 const offlineFriend=(await request('/api/friends',{cookie:bid})).data.friends[0];assert.equal(offlineFriend.online,false);assert.equal(offlineFriend.lastSeenAt,offlineEvent.lastSeenAt);
 assert.equal((await watchGet(bid)).data.watch,null);
 const unavailable=event(sb,'friend_chat:unavailable');
 send(sb,{type:'friend_chat:send',friendshipId:fid,text:'See you later',clientMessageId:'qa-offline'});
 const failure=await unavailable;assert.equal(failure.clientMessageId,'qa-offline');assert.match(failure.reason,/offline/i);
 assert.equal((await request(history,{cookie:bid})).data.messages.length,2);
 const back=event(sb,'friend:presence');
 const ticket=(await request('/api/session/ws-ticket',{method:'POST',cookie:aid})).data.wsTicket;sa=await connect(ticket);
 assert.equal((await back).online,true);assert.equal((await request('/api/friends',{cookie:bid})).data.friends[0].online,true);
 await friendMessage(sb,sa,'Welcome back friend','qa-friend-reconnect');
 assert.equal((await request(history,{cookie:aid})).data.messages[0].receipt,'seen');
 assert.equal((await request(history,{cookie:aid})).data.messages.length,3);
 console.log('PASS: mutual friend live messaging both ways, private history, offline status and server rejection, reconnect and resumed conversation outside the stranger room.');
 assert.equal((await get(aid)).data.game.id,saved.id);assert.deepEqual((await get(aid)).data.game.board.scores,saved.board.scores);
 const latest=(await get(aid)).data.game;assert.equal((await cmd(aid,{action:'exit',id:latest.id,revision:latest.revision})).status,200);
 const ludo=await cmd(bid,{action:'invite',kind:'ludo',mode:'quick'});assert.equal(ludo.status,200);assert.equal(ludo.data.game.board.positions[0].length,2);
 assert.equal((await cmd(aid,{action:'accept',id:ludo.data.game.id,revision:ludo.data.game.revision})).status,200);
 const l=(await get(aid)).data.game;const ld=l.you===l.board.turn?aid:bid;
 const rolled=await cmd(ld,{action:'roll',id:l.id,revision:l.revision});assert.equal(rolled.status,200);
 const result=rolled.data.game.board.lastRoll;
 assert.ok(Number.isInteger(result.value)&&result.value>=1&&result.value<=6);
 assert.equal(result.seat,l.board.turn);assert.equal(result.sequence,1);
 assert.deepEqual((await get(aid)).data.game.board.lastRoll,result);assert.deepEqual((await get(bid)).data.game.board.lastRoll,result);
 if(rolled.data.game.board.dice!==null){
  assert.equal((await cmd(ld,{action:'move',id:l.id,revision:rolled.data.game.revision,index:rolled.data.game.board.legalMoves[0]})).status,200);
  assert.deepEqual((await get(aid)).data.game.board.lastRoll,result);assert.equal((await get(bid)).data.game.board.dice,null);
 }

 // Monitor: actual admin-generated notice, announcement and advertisement.
 assert.equal((await request('/api/admin/display-monitor/'+id,{cookie:aid})).status,401);
 assert.equal((await admin('support/'+id,'POST',{text:'Test warning',kind:'warning',placement:'top'})).status,201);
 const announcementRefresh=event(sa,'display:refresh');
 const ann=(await admin('announcements','POST',{text:'QA notice',emergency:false,startsAt:Date.now(),endsAt:Date.now()+60000})).data.announcement;
 await announcementRefresh;
 const adRefresh=event(sb,'display:refresh');
 const ad=(await admin('advertisements','POST',{title:'QA advertisement',message:'Test campaign',durationMinutes:2,allAudiencesConfirmed:true})).data.advertisements[0];
 await adRefresh;
 let snap=(await admin('display-monitor/'+id)).data;
 assert.ok(snap.items.some(x=>x.kind==='warning'&&!x.sentAt));
 const notices=(await request('/api/notices',{cookie:aid})).data.notices;
 const n=notices.find(n=>n.kind==='warning');assert.ok(n);
 await request('/api/platform/notices',{cookie:aid});await request('/api/advertisements',{cookie:aid});
 const receipts=[{source:'notice',id:n.id,stage:'displayed'},{source:'announcement',id:ann.id,stage:'delivered'},{source:'advertisement',id:ad.id,stage:'displayed'}];
 const ack=(cookie,rs)=>request('/api/display/receipts',{method:'POST',cookie,body:{receipts:rs}});
 assert.equal((await ack(cid,receipts)).data.acknowledged,0);
 assert.equal((await ack(aid,receipts)).data.acknowledged,3);
 snap=(await admin('display-monitor/'+id)).data;
 assert.ok(snap.items.find(x=>x.id===n.id).displayedAt);assert.ok(snap.items.find(x=>x.id===ann.id).deliveredAt);assert.ok(snap.items.find(x=>x.id===ad.id).displayedAt);
 assert.equal((await request('/api/notices/dismiss',{method:'POST',cookie:aid,body:{id:n.id}})).status,200);
 snap=(await admin('display-monitor/'+id)).data;assert.ok(snap.items.find(x=>x.id===n.id).dismissedAt);
 assert.equal((await admin('display-monitor/'+id+'/refresh','POST')).status,200);
 const resetRefresh=event(sb,'display:refresh');
 assert.equal((await admin('announcements/reset','POST',{confirm:'RESET_ALL_MESSAGES'})).data.removed,1);
 await resetRefresh;
 assert.equal((await request('/api/platform/notices',{cookie:aid})).data.announcements.length,0);
 assert.equal((await request('/api/advertisements',{cookie:aid})).data.advertisements.length,1);
 // Flood normal HTTP traffic on the same IP used by both players. In the
 // previous release this shared 240/min bucket also stopped game moves.
 async function exhaust(getRequest,maximum){
  for(let i=0;i<=maximum;i++){
   const r=await getRequest();
   if(r.status===429){assert.ok(Number(r.retryAfter)>0);assert.ok(r.data.retryAfter>0);return r;}
   assert.equal(r.status,200);
  }
  throw Error('Expected bounded HTTP traffic');
 }
 await exhaust(()=>request('/api/health'),240);
 assert.equal((await request('/api/health',{cookie:'vibematch=invalid'})).status,429);
 assert.equal((await get(aid)).status,200);
 assert.equal((await get(bid)).status,200);
 await exhaust(()=>request('/api/health',{cookie:aid}),240);
 assert.equal((await request('/api/health',{cookie:bid})).status,200);
 assert.equal((await get(aid)).status,200);
 let beforeLimit=(await get(aid)).data.game;
 const syncLimited=await exhaust(()=>get(aid),120);
 assert.equal(syncLimited.data.code,'GAME_RATE_LIMITED');
 assert.equal((await get(bid)).status,200);
 // State polling is separately bounded; a legal exit remains possible and
 // no game state is lost merely because a GET received a 429.
 assert.equal((await cmd(aid,{action:'exit',id:beforeLimit.id,revision:beforeLimit.revision})).status,200);
 assert.equal((await get(bid)).data.game.status,'closed');
 assert.equal((await admin('dashboard')).status,200);
 console.log('PASS: shared network flood, independent signed-session and game budgets, malformed-cookie denial, per-player polling cap, Retry-After and admin isolation.');
 assert.equal((await admin('config','PATCH',{textChatDisabled:true})).status,200);
 assert.equal((await get(aid)).status,403);
 console.log('PASS: two approved players and third-party denial; invitations, real game state, stale/illegal move rejection, persisted enable toggle, friend reconnect, Ludo, monitor auth, delivery stages, receipt isolation, dismissal, refresh, emergency text stop.');
}catch(e){console.error(logs);throw e;}finally{for(const s of sockets)s.terminate();if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'close').catch(()=>{});}await fs.rm(work,{recursive:true,force:true});}
