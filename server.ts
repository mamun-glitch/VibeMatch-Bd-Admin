import {AVATARS,INTERESTS,DEFAULT_AVATAR,advanceReceipts,selectInterestPeer,sharedInterests} from './shared/experience';
import {DisplayMonitor} from './server/display-monitor';
import {DISPLAY_SOURCES,type DisplayItem} from './shared/display-monitor';
import {SELFIE_REJECTION_REASONS,type VisitorNotice,type AdminSupportMessage} from './shared/types';
import {VibePlay,GameError} from './server/vibeplay';
import {VibeMatePro,PRO_WAIT_MS} from './server/vibemate-pro';
import {VibeWatch,WatchError} from './server/vibewatch';
import {WATCH_MAX_SECONDS,YOUTUBE_VIDEO_ID,type WatchAction} from './shared/vibewatch';
import {GAME_KINDS,type GameKind,type GameContext,type GameAction} from './shared/vibeplay';
import {MANUAL_BADGES,platformClosed,reportPriority,type AdminAccessState} from './shared/control.ts';
import {systemHealth} from './server/system-health.ts';
import fs from 'node:fs';
import {assetPath,assetType,mediaExists,saveAsset,deleteUnusedAsset,pruneAssets} from './server/ad-media';
import { MAX_AD_DURATION_MINUTES,validAdDestination } from './shared/advertisement.ts';
import { LimitedLobby } from './server/limited-lobby.ts';
import { LOBBY_PHRASES } from './shared/limited-lobby.ts';
import { AssuranceBridge, verifierUrl, photoAuthorization, photoDigest, type Challenge } from './server/assurance-bridge.ts';
import { ReviewPresence, autoReviewAllowed, assuranceConfigured, screenEnabled, screenSelfie, validateAssurance } from './server/hybrid-verification.ts';
import { recordReciprocalText, recordConnectedHeartbeat, durationProgress, TRUST_DURATION_MS, type TextActivity, type CallActivity } from './server/trust-rewards.ts';
import {RateLimiter,CHAT_MESSAGE_LIMIT,WS_EVENT_LIMIT,REPORT_SUBMISSION_LIMIT,POLL_PER_VISITOR_LIMIT,POLL_PER_NETWORK_LIMIT} from './server/rate-limit.ts';
import {createTrustedProxy} from './server/proxy.ts';
import {validateTurnstileToken} from './server/turnstile.ts';
import { TEXT_REVIEW_POLICY_VERSION } from './shared/types.ts';
import {COUNTRY_CODES,validLocality} from './shared/declared-area.ts';
import { GENDER_OPTIONS } from './shared/types.ts';
import cookieParser from 'cookie-parser';
import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import {isValidOwnerPassword,readAdminPasswordRecord,verifyAdminPassword} from './scripts/admin-password-crypto.mjs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { isValidDisplayName, normalizeDisplayName } from './shared/display-name.ts';
import type {
  ActiveRoomSummary,
  LiveReviewStatus,
  ChatMessage,
  ChatMode,
  CallMode,
  CallApprovalView,
  ReportAction, RestrictionAction,
  ContextType,
  FriendSummary,
  Gender,
  LiveSpectatorRecord,
  VisitorLiveStatus,
  VisitorPublicProfile, TrustReview,
} from './shared/types.ts';
import {
  consumeWsTicket,
  extractVisitorIdFromRequest,
  issueWsTicket,
  requireAdmin,
  requireOwner,
  configuredAdminEmails,
  getAdminRole,
  setVisitorCookie,
  verifySameOriginOrHeader,
  type VerifiedAdmin,
} from './server/auth.ts';
import { turnConfigured, getTurnCredentials, revokeTurnCredentials } from './server/turn.ts';
import { turnBudgetStatus, refreshTurnBudget } from './server/turn-budget.ts';
import { detectVisitorNetworkPlace, visitorNetworkIp, UNKNOWN_COUNTRY } from './server/geo.ts';
import { evaluateMessageSafety } from './server/moderation.ts';
import { generateId, store, type StoredVisitor } from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const serverBootId=generateId('boot');
const restartAvailable=process.env.VIBEMATCH_RESTART_SUPERVISED==='1';
const isProd = process.env.NODE_ENV === 'production';
const trustedProxy=createTrustedProxy(process.env.TRUSTED_PROXY_CIDRS||'');
const turnstileSiteKey=process.env.TURNSTILE_SITE_KEY?.trim()||process.env.CLOUDFLARE_TURNSTILE_SITE_KEY?.trim()||'';
const turnstileSecret=process.env.TURNSTILE_SECRET_KEY?.trim()||process.env.CLOUDFLARE_TURNSTILE_SECRET_KEY?.trim()||'';
const turnstileConfigured=()=>Boolean(turnstileSiteKey&&turnstileSecret);
if(isProd && (!process.env.VISITOR_SESSION_SECRET || process.env.VISITOR_SESSION_SECRET.length < 24 || !process.env.ADMIN_ALLOWED_EMAILS)) throw new Error('Production requires stable VISITOR_SESSION_SECRET (24+ characters) and ADMIN_ALLOWED_EMAILS.');
function modeAllowed(mode:ChatMode, id:string):boolean {
  const v=store.getVisitor(id);
  if(!v||v.verificationHold||store.isVisitorBanned(id).banned||platformClosed(store.getConfig()))return false;
  const approved=v.verified&&v.verificationStatus==='approved';
  const provisional=mode==='text'&&v.provisionalChatAllowed===true&&v.verificationStatus==='pending';
  if(!approved&&!provisional)return false;
  if(store.getTrustScore(id)<40)return false;
  if(store.getConfig().textChatDisabled)return false;
  if(mode==='text')return true;
  if(!turnConfigured() || process.env.MEDIA_SAFETY_READY!=='true' || !turnBudgetStatus(store.getConfig()).allowed)return false;
  if(mode==='voice')return store.getConfig().voiceCallsEnabled;
  return process.env.VIDEO_SAFETY_READY==='true' && store.getConfig().videoCallsEnabled && store.getTrustScore(id)>=80;
}
function pairCallAllowed(a:string,b:string,mode:CallMode,sessionId?:string):boolean {return modeAllowed(mode,a)&&modeAllowed(mode,b)&&store.isCallApproved(a,b,mode,sessionId);}
const rateLimiter=new RateLimiter();
function withinRate(key:string,limit:number,windowMs:number){return rateLimiter.within(key,limit,windowMs);}
setInterval(()=>rateLimiter.prune(),60000).unref();
function rateLimitReply(res:Response,key:string,message='Too many requests. Please retry shortly.',code='RATE_LIMITED'){
  const retryAfter=rateLimiter.retryAfter(key,60000);
  res.setHeader('Retry-After',String(retryAfter));
  res.setHeader('Cache-Control','private, no-store');
  res.status(429).json({error:message,code,retryAfter});
}



// Real-time connection tracking
interface ActiveRoom {
  id: string;
  mode: ChatMode;
  userA: string;
  userB: string;
  createdAt: string;
  messages: ChatMessage[];
  historyByUser: Map<string, string[]>;
  friendPromptedBy: Set<string>;
  activity:TextActivity;
  rewardChecked?:boolean;
  reviewLastRequestedAt?:number;
  reviewWithdrawn?:boolean;
  liveReview?: {id:string;adminUid:string;consents:Set<string>;expiresAt:number;messages:ChatMessage[];state:'pending'|'active'};

}

interface PresenceMeta {
  currentView: string;
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  connectedAt: string;
  lastActiveAt: string;
}

const clients = new Map<string, Set<WebSocket>>();
const presenceMeta = new Map<string, PresenceMeta>();
const queues: Record<ChatMode, string[]> = { text: [], voice: [], video: [] };
const queueJoinedAt=new Map<string,number>();
const userRoom = new Map<string, string>();
const rooms = new Map<string, ActiveRoom>();
const vibePlay=new VibePlay();
const vibeWatch=new VibeWatch();
const watchEnabled=()=>store.getConfig().watchTogether!==false;
function notifyWatch(ids:Iterable<string>){for(const id of new Set(ids))sendToVisitor(id,{type:'watch:update'});}
const displays=new DisplayMonitor();
function noticeDisplay(n:VisitorNotice):DisplayItem{return {source:'notice',id:n.id,kind:n.kind,title:n.title,text:n.text,placement:n.placement,createdAt:Date.parse(n.createdAt),delta:n.delta,score:n.score};}
function supportDisplay(n:AdminSupportMessage):DisplayItem{return {source:'support',id:n.id,kind:n.kind,title:n.kind==='warning'?'Official Admin warning':'Admin message (support inbox)',text:n.text,createdAt:Date.parse(n.createdAt)};}
function publicDisplayItems(){
 const ads=store.activeAdvertisements(),announcements=store.activeAnnouncements();
 const createdAt=new Map(store.getAdvertisements().map(a=>[a.id,a.startsAt]));
 return [...ads.map(a=>({source:'advertisement' as const,id:a.id,kind:'advertisement',title:a.title,text:a.message,createdAt:createdAt.get(a.id)??Date.now()})),...announcements.map(a=>({source:'announcement' as const,id:a.id,kind:a.emergency?'emergency':'announcement',title:a.emergency?'Emergency update':'Community announcement',text:a.text,createdAt:a.startsAt,placement:'top' as const}))];
}
function recordServed(req:Request,items:DisplayItem[]){
 const id=extractVisitorIdFromRequest(req);if(id&&store.getVisitor(id))displays.served(id,items);
}
setInterval(()=>displays.sweep(id=>!!store.getVisitor(id)),60000).unref();
const enabledGames=():GameKind[]=>GAME_KINDS.filter(k=>store.getConfig()[k==='tic_tac_toe'?'gameTicTacToe':k==='rock_paper_scissors'?'gameRockPaperScissors':'gameLudo']!==false);
// AI companions are not real visitor accounts or human rooms. Keep them in
// the text queue and never call human trust, feedback, call or friend logic.
const proEligible=(id:string)=>store.getConfig().vibeMateProEnabled===true&&!store.getConfig().matchingPaused&&queues.text.includes(id)&&!userRoom.has(id)&&!!clients.get(id)?.size&&modeAllowed('text',id)&&store.hasTextReviewConsent(id);
const pro=new VibeMatePro({
 eligible:proEligible,games:enabledGames,send:sendToVisitor,
 moderate:async(text,recent,id,direction)=>{
  const result=await evaluateMessageSafety({text,recentSenderMessages:recent,channel:'text',strictness:store.getConfig().strictness,customRules:store.getCustomRules()});
  // Do not create a fabricated peer/account or a trust event. Apply existing
  // moderation penalties to real visitor attempts, never to model output.
  if(direction==='input'&&!result.decision.allowed&&result.decision.detectedBy!=='unavailable'&&proEligible(id)){
   const penalty=store.recordViolation(id,result.decision.severity==='none'?'medium':result.decision.severity,result.decision.reason);
   if(penalty.autoSuspended){stopParticipantChat(id);sendToVisitor(id,{type:'safety:terminated',reason:result.decision.reason,autoSuspended:true,bannedUntil:penalty.banUntil});}
  }
  return result.decision.allowed;
 }
});
const friendChatHistory = new Map<string, Map<string, string[]>>(); // friendshipId -> senderId -> recent texts
const activeFriendCalls = new Map<string, ManagedCall & {friendshipId:string}>();
const activeRoomCalls = new Map<string, ManagedCall>();

type ManagedCall = {callerId:string;calleeId:string;mode:'voice'|'video';accepted:boolean;createdAt:number;acceptedAt?:number;relayReady?:Set<string>;activity?:CallActivity;rewardChecked?:boolean;sessionId?:string};
type RelayCredentials = Awaited<ReturnType<typeof getTurnCredentials>>;
type CredentialSlot = {promise:Promise<RelayCredentials>;expiresAt:number;revoking:boolean;retryAt:number};
const issuedCredentials = new Map<ManagedCall,Map<string,CredentialSlot>>();
const allCalls = ():ManagedCall[] => [...activeRoomCalls.values(),...activeFriendCalls.values()];
const callIsCurrent = (call:ManagedCall) => allCalls().includes(call);
function canInvite(a:string,b:string) {
  const calls=allCalls();
  return calls.length<store.getConfig().maxConcurrentCalls && !calls.some(c=>[c.callerId,c.calleeId].includes(a)||[c.callerId,c.calleeId].includes(b));
}
function currentBudget(){return {...turnBudgetStatus(store.getConfig(),allCalls().filter(c=>c.accepted).length),turnConfigured:turnConfigured(),mediaSafetyReady:process.env.MEDIA_SAFETY_READY==='true',videoSafetyReady:process.env.VIDEO_SAFETY_READY==='true'};}
function publishMediaAvailability(){
  for(const id of getOnlineSet()){const v=store.getVisitor(id);if(v)sendToVisitor(id,{type:'profile:update',profile:toPublicProfile(v)});}
}
function getCallRelay(call:ManagedCall,id:string):Promise<RelayCredentials>{
  let slots=issuedCredentials.get(call);
  if(!slots){slots=new Map();issuedCredentials.set(call,slots);}
  const prior=slots.get(id);if(prior)return prior.promise;
  const remaining=Math.ceil((call.createdAt+store.getConfig().maxCallMinutes*60000-Date.now())/1000);
  const ttl=Math.max(60,Math.min(3600,remaining+30));
  const slot:CredentialSlot={promise: getTurnCredentials(id,ttl),expiresAt:Date.now()+(ttl+15)*1000,revoking:false,retryAt:0};
  slots.set(id,slot);
  void slot.promise.catch(()=>{if(slots!.get(id)===slot)slots!.delete(id);});
  return slot.promise;
}
function revokeInactiveCredentials(){
  const now=Date.now();
  for(const [call,slots] of issuedCredentials){
    for(const [id,slot] of slots){
      if(slot.expiresAt<=now){slots.delete(id);continue;}
      if(callIsCurrent(call)||slot.revoking||slot.retryAt>now)continue;
      slot.revoking=true;
      void slot.promise.then(async creds=>{
        const users=creds.iceServers.map(s=>s.username).filter((u):u is string=>typeof u==='string' && !!u);
        const ok=users.length>0 && await revokeTurnCredentials(users);
        if(ok)slots.delete(id);
        else slot.retryAt=Date.now()+15_000;
      }).catch(()=>slots.delete(id)).finally(()=>{slot.revoking=false;});
    }
    if(!slots.size)issuedCredentials.delete(call);
  }
}
let priorBudgetState:string|null=null;
function enforceMediaPolicy(){
  const budget=currentBudget();
  let config=store.getConfig();
  // A cutoff stays latched in SQLite even if a later sample drops or server restarts.
  if(budget.state==='limit' && !config.turnBudgetPaused){
    config=store.updateConfig({turnBudgetPaused:true,voiceCallsEnabled:false,videoCallsEnabled:false});
  }
  if(!budget.allowed || platformClosed(config)){
    for(const id of [...queues.voice,...queues.video])sendToVisitor(id,{type:'queue:left'});
    queues.voice.length=0;queues.video.length=0;
  }
  const calls=allCalls();
  for(const c of calls){
    if(!pairCallAllowed(c.callerId,c.calleeId,c.mode,c.sessionId)||
       calls.length>config.maxConcurrentCalls||Date.now()-c.createdAt>config.maxCallMinutes*60000){
      endCallsFor(c.callerId);
    }
  }
  revokeInactiveCredentials();
  if(priorBudgetState!==budget.state){
    priorBudgetState=budget.state;publishMediaAvailability();broadcastOnlineStats();
    const bot=process.env.ADMIN_TELEGRAM_BOT_TOKEN?.trim(),chat=process.env.ADMIN_TELEGRAM_CHAT_ID?.trim();
    if((budget.state==='warning'||budget.state==='limit')&&bot&&chat&&/^\d+:[A-Za-z0-9_-]+$/.test(bot)&&/^-?\d+$/.test(chat)){
      const message=budget.state==='limit'?'VibeMatch BD: TURN cutoff reached; media calls are paused.':'VibeMatch BD: TURN warning threshold reached. Review usage.';
      void fetch('https://api.telegram.org/bot'+bot+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:message}),signal:AbortSignal.timeout(8000)}).catch(()=>{});
    }
  }
}
async function pollMediaBudget(){await refreshTurnBudget();enforceMediaPolicy();}

function parseDeviceType(uaHeader: string | undefined): 'Mobile' | 'Tablet' | 'Desktop' {
  const ua = (uaHeader || '').toLowerCase();
  if (/ipad|tablet/.test(ua)) return 'Tablet';
  if (/mobi|android|iphone|ipod/.test(ua)) return 'Mobile';
  return 'Desktop';
}

function isVisitorInQueue(visitorId: string): boolean {
  return queues.text.includes(visitorId) || queues.voice.includes(visitorId) || queues.video.includes(visitorId);
}

function buildLivePresenceSnapshot() {
  const onlineSet = getOnlineSet();
  const spectators: LiveSpectatorRecord[] = [];
  const statusByVisitor = new Map<string, { status: VisitorLiveStatus; currentView: string }>();

  for (const id of onlineSet) {
    const visitor = store.getVisitor(id);
    if (!visitor) continue;
    const meta = presenceMeta.get(id) || {
      currentView: 'landing',
      deviceType: 'Desktop' as const,
      connectedAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };

    let status: VisitorLiveStatus = 'spectator';
    if (userRoom.has(id)) status = 'in_chat';
    else if (isVisitorInQueue(id)) status = 'queued';
    else if (meta.currentView === 'admin') status = 'admin';
    else status = 'spectator';

    statusByVisitor.set(id, { status, currentView: meta.currentView });

    if (status === 'spectator' || status === 'queued' || status === 'admin') {
      spectators.push({
        visitorId: id,
        displayHandle: visitor.displayHandle,
        country: visitor.country,
        adminArea: store.getAdminArea(id),
        declaredArea: visitor.declaredArea,
        gender: visitor.gender,
        verified: visitor.verified,
        currentView: meta.currentView,
        status,
        deviceType: meta.deviceType,
        connectedAt: meta.connectedAt,
        lastActiveAt: meta.lastActiveAt,
      });
    }
  }

  spectators.sort((a, b) => b.lastActiveAt.localeCompare(a.lastActiveAt));

  const activeRoomsList: ActiveRoomSummary[] = Array.from(rooms.values()).map((r) => {
    const va = store.getVisitor(r.userA);
    const vb = store.getVisitor(r.userB);
    return {
      roomId: r.id,
      userAId:r.userA,userBId:r.userB,
      liveReview:liveReviewStatus(r),
      ...(activeRoomCalls.get(r.id)?.accepted?{callStartedAt:new Date(activeRoomCalls.get(r.id)?.acceptedAt||activeRoomCalls.get(r.id)!.createdAt).toISOString(),callMode:activeRoomCalls.get(r.id)!.mode}:{}),
      mode: r.mode,
      userAHandle: va?.displayHandle || 'Member A',
      userACountry: va?.country || {...UNKNOWN_COUNTRY},
      userBHandle: vb?.displayHandle || 'Member B',
      userBCountry: vb?.country || {...UNKNOWN_COUNTRY},
      messageCount: r.messages.length,
      startedAt: r.createdAt,
    };
  });

  return { onlineSet, spectators, activeRoomsList, statusByVisitor };
}

function publishTrust(review:TrustReview){
  const v=store.getVisitor(review.visitorId);if(!v)return;
  sendToVisitor(v.visitorId,{type:'profile:update',profile:toPublicProfile(v)});
  const peers=new Set(store.getFriendshipsForVisitor(v.visitorId).map(f=>f.userA===v.visitorId?f.userB:f.userA));
  const room=rooms.get(userRoom.get(v.visitorId)||'');if(room)peers.add(room.userA===v.visitorId?room.userB:room.userA);
  for(const peerId of peers)if(!store.isBlockedEitherWay(v.visitorId,peerId))sendToVisitor(peerId,{type:'visitor:renamed',visitorId:v.visitorId,displayHandle:v.displayHandle,badges:store.badgesFor(v.visitorId),avatar:v.avatar||DEFAULT_AVATAR,interests:v.interests||[],trustScore:store.getTrustScore(v.visitorId)});
  sendToVisitor(v.visitorId,{type:'notice:update'});
}
function rewardRoom(room:ActiveRoom){
  if(room.rewardChecked)return;
  room.rewardChecked=true;
  for(const reward of store.rewardConversation(room.userA,room.userB,'room:'+room.id))publishTrust(reward);
}
function maybeRewardCall(id:string,c:ManagedCall,friend:boolean){
  if(c.rewardChecked||!c.accepted||(c.activity?.activeMs??0)<TRUST_DURATION_MS)return;
  c.rewardChecked=true;
  if(friend){for(const reward of store.rewardConversation(c.callerId,c.calleeId,'call:'+id+':'+c.createdAt))publishTrust(reward);}
  else {const room=rooms.get(id);if(room)rewardRoom(room);else for(const reward of store.rewardConversation(c.callerId,c.calleeId,'room:'+id))publishTrust(reward);}
}
function endedCallFeedback(id:string,c:ManagedCall|undefined,friend:boolean){
  if(!c?.accepted)return;
  maybeRewardCall(id,c,friend);
  const kind=c.mode==='video'?'video_call':'audio_call';
  const context=friend?'friend_call':c.mode==='video'?'stranger_video':'stranger_voice';
  for(const {visitorId,prompt} of store.registerChatFeedback(id,c.callerId,c.calleeId,kind,context,'call:'+id+':'+c.createdAt))sendToVisitor(visitorId,{type:'chat:feedback',prompt});
}
function finishLiveRoomReview(room:ActiveRoom,reason:string){
  const r=room.liveReview;if(!r)return;
  delete room.liveReview;
  store.finishLiveTextReview(r.id,reason);
  for(const id of [room.userA,room.userB])sendToVisitor(id,{type:'live-review:state',roomId:room.id,review:null});
}
function liveReviewStatus(room:ActiveRoom,visitorId?:string):LiveReviewStatus|null {
  const r=room.liveReview;
  if(!r)return null;
  if(Date.now()>=r.expiresAt){finishLiveRoomReview(room,'Review expired');return null;}
  return {id:r.id,state:r.state,expiresAt:r.expiresAt,consents:r.consents.size,...(visitorId?{ownConsent:r.consents.has(visitorId)}:{})};
}
function endCallsFor(id:string){
  for(const [fid,c] of activeFriendCalls) if(c.callerId===id||c.calleeId===id){endedCallFeedback(fid,c,true);activeFriendCalls.delete(fid);for(const p of [c.callerId,c.calleeId])sendToVisitor(p,{type:'friend_call:ended',friendshipId:fid});}
  for(const [rid,c] of activeRoomCalls) if(c.callerId===id||c.calleeId===id){endedCallFeedback(rid,c,false);activeRoomCalls.delete(rid);for(const p of [c.callerId,c.calleeId])sendToVisitor(p,{type:'room_call:ended',roomId:rid});}
}
function isVisitorOnline(id:string):boolean {
  return Array.from(clients.get(id) || []).some(socket => socket.readyState === WebSocket.OPEN);
}
function getOnlineSet(): Set<string> {
  const s = new Set<string>();
  for (const [id, sockets] of clients.entries()) {
    if (isVisitorOnline(id)) s.add(id);
  }
  return s;
}

function sendToVisitor(visitorId: string, event: Record<string, unknown>) {
  const sockets = clients.get(visitorId);
  if (!sockets) return;
  const payload = JSON.stringify(event);
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function broadcastDisplayRefresh(){
  for(const id of getOnlineSet())sendToVisitor(id,{type:'display:refresh'});
}

function toPublicProfile(v: StoredVisitor): VisitorPublicProfile {
  const ban = store.isVisitorBanned(v.visitorId);
  return {
    visitorId: v.visitorId,
    avatar:v.avatar||DEFAULT_AVATAR, interests:v.interests||[],
    displayHandle: v.displayHandle,
    badges:store.badgesFor(v.visitorId),
    gender: v.gender || 'prefer_not_to_say',
    country: v.country,
    verified: v.verified,
    verifiedAt: v.verifiedAt,
    textReviewConsentAccepted:store.hasTextReviewConsent(v.visitorId),
    entryAcceptance:v.entryAcceptance,
    verificationStatus: v.verificationStatus || 'not_submitted',
    selfieScreen:v.selfieScreen,
    verificationRequestId:v.verificationStatus==='pending'?v.verificationRequestId:undefined,
    trustScore: store.getTrustScore(v.visitorId),
    voiceAvailable: modeAllowed('voice',v.visitorId),
    videoAvailable: modeAllowed('video',v.visitorId),
    verificationReason: ['rejected','reupload_required'].includes(v.verificationStatus || '') ? v.verificationNote : null,
    provisionalChatAllowed: v.provisionalChatAllowed===true&&v.verificationStatus==='pending'&&!v.verificationHold&&!ban.banned,
    reuploadKeepsText: false,
    online: (clients.get(v.visitorId)?.size || 0) > 0,
    banned: ban.banned,
    bannedUntil: ban.until,
    banReason: ban.reason,
    warningCount: v.warningCount,
    violationCount: v.violationCount,
  };
}

function buildFriendsList(visitorId: string): FriendSummary[] {
  const list = store.getFriendshipsForVisitor(visitorId);
  const online = getOnlineSet();
  return list
    .map((f):FriendSummary|null => {
      const peerId = f.userA === visitorId ? f.userB : f.userA;
      const peer = store.getVisitor(peerId);
      if (!peer || !peer.verified || peer.verificationStatus!=='approved') return null;
      return {
        friendshipId: f.id,
        visitorId: peer.visitorId,
        avatar:peer.avatar||DEFAULT_AVATAR,interests:peer.interests||[],trustScore:store.getTrustScore(peer.visitorId),lastSeenAt:peer.lastOnlineAt||peer.lastSeenAt,
        displayHandle: peer.displayHandle,
        badges:store.badgesFor(peer.visitorId),
        gender: peer.gender || 'prefer_not_to_say',
        country: {...UNKNOWN_COUNTRY},
        online: online.has(peer.visitorId),
        inCall: activeFriendCalls.has(f.id),
        createdAt: f.createdAt,
        lastMessageAt: f.lastMessageAt,
        lastMessagePreview: f.lastMessagePreview,
      };
    })
    .filter((x): x is FriendSummary => x !== null);
}

function removeFromQueues(visitorId: string) {
  pro.end(visitorId);
  queueJoinedAt.delete(visitorId);
  for (const mode of ['text', 'voice', 'video'] as ChatMode[]) {
    queues[mode] = queues[mode].filter((id) => id !== visitorId);
  }
}

function leaveCurrentRoom(visitorId: string, reason: 'disconnected' | 'next' | 'blocked' | 'safety') {
  const roomId = userRoom.get(visitorId);
  if (!roomId) return;
  const room = rooms.get(roomId);
  userRoom.delete(visitorId);
  if (!room) return;

  const peerId = room.userA === visitorId ? room.userB : room.userA;
  userRoom.delete(peerId);
  finishLiveRoomReview(room,'Conversation ended');
  rooms.delete(roomId);
  vibePlay.endKey("room:"+roomId);notifyWatch(vibeWatch.endKey("room:"+roomId));
  endedCallFeedback(roomId,activeRoomCalls.get(roomId),false);
  activeRoomCalls.delete(roomId);
  store.clearRoomFriendRequests(roomId);
  for(const {visitorId:recipient,prompt} of store.registerChatFeedback(roomId,room.userA,room.userB))sendToVisitor(recipient,{type:'chat:feedback',prompt});

  sendToVisitor(peerId, {
    type: 'room:ended',
    roomId,
    reason,
  });
}

function stopParticipantChat(visitorId:string){
  vibePlay.endVisitor(visitorId);notifyWatch(vibeWatch.endVisitor(visitorId));
  const rid=userRoom.get(visitorId);
  removeFromQueues(visitorId);
  endCallsFor(visitorId);
  leaveCurrentRoom(visitorId,'safety');
  if(rid)sendToVisitor(visitorId,{type:'room:ended',roomId:rid,reason:'safety'});
  else sendToVisitor(visitorId,{type:'queue:left'});
  revokeInactiveCredentials();
  broadcastOnlineStats();
}

function broadcastPresenceToFriends(visitorId: string) {
  const friendships = store.getFriendshipsForVisitor(visitorId);
  const online = isVisitorOnline(visitorId);
  for (const f of friendships) {
    const peerId = f.userA === visitorId ? f.userB : f.userA;
    sendToVisitor(peerId, {
      type: 'friend:presence',
      friendshipId: f.id,
      visitorId,
      online, lastSeenAt:store.getVisitor(visitorId)?.lastOnlineAt||store.getVisitor(visitorId)?.lastSeenAt,
    });
  }
}

function tryMatchInQueue(mode: ChatMode) {
  if(mode!=='text'||store.getConfig().matchingPaused)return;
  const q = queues[mode];
  // Remove offline, banned, or already-in-room users
  for (let i = q.length - 1; i >= 0; i--) {
    const id = q[i];
    if ((clients.get(id)?.size || 0) === 0 || userRoom.has(id) || !modeAllowed(mode,id)||!store.hasTextReviewConsent(id)) {
      q.splice(i, 1);queueJoinedAt.delete(id);pro.end(id);
    }
  }

  for (let i = 0; i < q.length; i++) {
    const aId = q[i];
    const own=store.getVisitor(aId);
    if(!own)continue;
    const candidates=q.slice(i+1).filter(id=>id!==aId&&!store.isBlockedEitherWay(aId,id)&&modeAllowed(mode,id)&&store.hasTextReviewConsent(id)).map(id=>({id,interests:store.getVisitor(id)?.interests||[]}));
    const candidate=selectInterestPeer(own.interests||[],candidates,Date.now()-(queueJoinedAt.get(aId)||0));
    if(!candidate)continue;
    // Respect the oldest visitor's brief interest preference; fall back after 8s.
    const j=q.indexOf(candidate.id);
    {
      const bId = q[j];
      if (aId === bId) continue;
      if (store.isBlockedEitherWay(aId, bId)) continue;
      const va = store.getVisitor(aId);
      const vb = store.getVisitor(bId);
      if (!va || !vb || !modeAllowed(mode,aId) || !modeAllowed(mode,bId)||!store.hasTextReviewConsent(aId)||!store.hasTextReviewConsent(bId)) continue;

      // Remove matched pair
      q.splice(j, 1);
      q.splice(i, 1);queueJoinedAt.delete(aId);queueJoinedAt.delete(bId);
      // The synchronous human match wins before a companion reply can arrive.
      pro.end(aId);pro.end(bId);

      const roomId = generateId('rm');
      const room: ActiveRoom = {
        id: roomId,
        mode,
        userA: aId,
        userB: bId,
        createdAt: new Date().toISOString(),
        messages: [],
        historyByUser: new Map([
          [aId, []],
          [bId, []],
        ]),
        friendPromptedBy: new Set(),
        activity:{activeMs:0},
      };
      rooms.set(roomId, room);
      userRoom.set(aId, roomId);
      userRoom.set(bId, roomId);
      store.recordMatch(aId, bId, mode);

      const alreadyFriends = store.getFriendshipById(store.getPairKey(aId, bId)) !== null;

      sendToVisitor(aId, {
        type: 'room:matched',
        roomId,
        mode,
        initiator: true,
        alreadyFriends,
        peer: {
          visitorId: vb.visitorId,avatar:vb.avatar||DEFAULT_AVATAR,interests:vb.interests||[],trustScore:store.getTrustScore(vb.visitorId),
          sharedInterests:sharedInterests(va.interests,vb.interests),
          displayHandle: vb.displayHandle,
          badges:store.badgesFor(vb.visitorId),
          gender: vb.gender || 'prefer_not_to_say',
          country: {...UNKNOWN_COUNTRY},
          verified: vb.verified,
        },
      });
      sendToVisitor(bId, {
        type: 'room:matched',
        roomId,
        mode,
        initiator: false,
        alreadyFriends,
        peer: {
          visitorId: va.visitorId,avatar:va.avatar||DEFAULT_AVATAR,interests:va.interests||[],trustScore:store.getTrustScore(va.visitorId),
          sharedInterests:sharedInterests(va.interests,vb.interests),
          displayHandle: va.displayHandle,
          badges:store.badgesFor(va.visitorId),
          gender: va.gender || 'prefer_not_to_say',
          country: {...UNKNOWN_COUNTRY},
          verified: va.verified,
        },
      });

      // Attempt additional matches recursively
      if (q.length >= 2) tryMatchInQueue(mode);
      return;
    }
  }
}

function broadcastOnlineStats() {
  const onlineCount = getOnlineSet().size;
  const payload = JSON.stringify({
    type: 'stats:online',
    onlineCount,
    activeRooms: rooms.size,
    queueCounts: {
      text: queues.text.length,
      voice: queues.voice.length,
      video: queues.video.length,
    },
  });
  for (const sockets of clients.values()) {
    for (const ws of sockets) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }
}

function getOrResolveVisitor(req: Request, res: Response, country: StoredVisitor['country']): StoredVisitor|null {
  const existingId = extractVisitorIdFromRequest(req);
  if (existingId) {
    const found = store.touchVisitor(existingId, country);
    if (found) return found;
    // Only an explicit administrator recovery grant allows a fresh identity.
    return store.recoverRemovedVisitor(existingId,country);
  }
  const created = store.createVisitor(country);
  setVisitorCookie(res, created.visitorId);
  return created;
}

function getValidatedBase64Image(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const data = match[2];
  // Max ~4MB base64 payload
  if (data.length < 100 || data.length > 5_500_000) return null;
  return { mimeType, data };
}

async function startServer() {
  const app = express();
  app.set('trust proxy',trustedProxy);
  const reviewPresence=new ReviewPresence();
  const assuranceBridge=new AssuranceBridge();
  const limitedLobby=new LimitedLobby();
  setInterval(()=>limitedLobby.prune(),60_000).unref();
  setInterval(()=>{
    if(queues.text.length>=2){const n=queues.text.length;tryMatchInQueue('text');if(queues.text.length!==n)broadcastOnlineStats();}
    for(const id of queues.text.slice())if(pro.has(id)&&(!modeAllowed('text',id)||!store.hasTextReviewConsent(id)||!clients.get(id)?.size)){removeFromQueues(id);sendToVisitor(id,{type:'queue:left'});}
    pro.tick();
    if(store.getConfig().vibeMateProEnabled===true&&!store.getConfig().matchingPaused){
      for(const id of queues.text)if(proEligible(id)&&Date.now()-(queueJoinedAt.get(id)??Date.now())>=PRO_WAIT_MS&&!pro.has(id)){
        pro.start(id,store.getVisitor(id)?.gender);
      }
      void pro.probe();
    }
  },1000).unref();
  // Separate from stranger matching: unverified users can only post server-owned
  // phrases to the anonymous group. No verified account, held or banned account
  // can use this channel as an alternate route to contacts or trust rewards.
  const lobbyAllowed=(v:StoredVisitor)=>!!store.getConfig().limitedLobbyEnabled && !store.getConfig().textChatDisabled && !platformClosed(store.getConfig()) && !v.verified && !v.verificationHold && !store.isVisitorBanned(v.visitorId).banned && v.verificationStatus==='pending' && !!v.verificationRequestId && v.verificationPhotoRetentionConsent===true && store.hasTextReviewConsent(v.visitorId) && Date.parse(v.verificationSubmittedAt||'')>Date.now()-7*24*60*60_000 && !!store.getVerificationPhotoFile(v.visitorId);
  const resolveLobbyVisitor=(req:Request,res:Response)=>{
    res.setHeader('Cache-Control','private, no-store');
    const id=extractVisitorIdFromRequest(req),v=id&&store.getVisitor(id);
    if(!v){res.status(401).json({error:'Session missing. Refresh this page.'});return null;}
    if(!lobbyAllowed(v)){res.status(403).json({error:'Limited Access is not available for this account.'});return null;}
    return v;
  };
  const bridgeEnabled=()=>!!verifierUrl() && screenEnabled() && assuranceConfigured();
  const eligibility=(v:StoredVisitor)=>v.verificationStatus==='pending' && !v.verificationHold && v.localScreenConsent===true && v.selfieScreen==='passed' && !!v.verificationRequestId && store.hasTextReviewConsent(v.visitorId) && !store.isVisitorBanned(v.visitorId).banned && !platformClosed(store.getConfig()) && autoReviewAllowed(store.getConfig().verificationMode);
  const usableChallenge=(c:Challenge|undefined)=>{
    if(!c || !bridgeEnabled())return null;
    const v=store.getVisitor(c.visitorId);
    if(!v||!eligibility(v)||v.verificationRequestId!==c.requestId)return null;
    const photo=store.readVerificationPhoto(c.visitorId);
    return photo && photoDigest(photo.buffer)===c.digest?photo:null;
  };
  const engineStatus=()=>({adminOnline:reviewPresence.active(),screenEnabled:screenEnabled(),assuranceConfigured:assuranceConfigured(),providerConnected:bridgeEnabled()});
  let verifierBusy=false;
  let screenRetryAt=0;
  async function processVerificationQueue() {
    if(verifierBusy || platformClosed(store.getConfig()) || !autoReviewAllowed(store.getConfig().verificationMode))return;
    verifierBusy=true;
    try {
      const pending=store.pendingVerificationJobs();
      // Already screened requests can finish without another AI inference.
      if(screenEnabled() && assuranceConfigured()) {
        for(const v of pending.filter(v=>v.selfieScreen==='passed' && !!v.assuranceExpiresAt && v.assuranceExpiresAt>Date.now()).slice(0,10)) {
          const accepted=store.approveAutomaticVerification(v.visitorId,v.verificationRequestId!);
          if(accepted){publishDisplayName(accepted);tryMatchInQueue('text');}
        }
      }
      if(!screenEnabled() || Date.now()<screenRetryAt)return;
      const job=pending.find(v=>!v.selfieScreen||v.selfieScreen==='pending'||v.selfieScreen==='unavailable');
      if(!job)return;
      const id=job.visitorId, requestId=job.verificationRequestId!;
      const photo=store.readVerificationPhoto(id);
      const result=photo?await screenSelfie(photo.buffer):'review_required';
      if(result==='unavailable')screenRetryAt=Date.now()+60_000;
      if(store.saveSelfieScreen(id,requestId,result)){
        const v=store.getVisitor(id);if(v)sendToVisitor(id,{type:'profile:update',profile:toPublicProfile(v)});
      }
      // Recheck mode and current submission after asynchronous work. Manual actions
      // may already have rejected, approved, suspended or replaced the request.
      if(result==='passed' && screenEnabled() && assuranceConfigured() && !platformClosed(store.getConfig()) && autoReviewAllowed(store.getConfig().verificationMode)){
        const accepted=store.approveAutomaticVerification(id,requestId);
        if(accepted){publishDisplayName(accepted);tryMatchInQueue('text');}
      }
    }catch{console.warn('Local verification processing deferred.');screenRetryAt=Date.now()+60_000;}
    finally{verifierBusy=false;}
  }
  setInterval(()=>void processVerificationQueue(),5000).unref();

  store.expirePendingVerifications();
  void pollMediaBudget();
  setInterval(()=>void pollMediaBudget(),60_000).unref();
  setInterval(enforceMediaPolicy,5000).unref();
  setInterval(()=>{for(const room of rooms.values())liveReviewStatus(room);},5000).unref();
  setInterval(()=>{for(const id of store.expirePendingVerifications()){stopParticipantChat(id);const v=store.getVisitor(id);if(v)sendToVisitor(id,{type:'profile:update',profile:toPublicProfile(v)});}},60*1000).unref();
  app.use(cookieParser());
  app.use(express.json({ limit: '6mb' }));
  app.use('/api', verifySameOriginOrHeader);
  app.use('/api/admin',(req,res,next)=>{
    const actionPath=req.originalUrl.split('?')[0];
    if(!actionPath.endsWith('/verification-presence')&&(!['GET','HEAD','OPTIONS'].includes(req.method)||/\/(?:photo|live-review-audit|review|profile)(?:\/|$)/.test(actionPath)))res.once('finish',()=>{
      const admin=(req as Request&{adminUser?:VerifiedAdmin}).adminUser;
      if(admin)try{store.appendAdminAudit({at:Date.now(),actor:admin.uid,method:req.method,path:actionPath.slice(0,240),status:res.statusCode});}catch{console.error('Admin audit persistence failed');}
    });
    next();
  });
  function applyPlatformControls(){
    const c=store.getConfig();
    const closed=platformClosed(c);
    if(c.vibeMateProEnabled!==true||closed||c.textChatDisabled||c.matchingPaused)pro.endAll();
    if(closed||c.textChatDisabled||c.matchingPaused)for(const id of getOnlineSet()){if(isVisitorInQueue(id))sendToVisitor(id,{type:'queue:left'});removeFromQueues(id);}
    if(closed||c.textChatDisabled){for(const id of getOnlineSet())stopParticipantChat(id);}
    if(closed||c.textChatDisabled||!c.limitedLobbyEnabled)limitedLobby.clear();
    enforceMediaPolicy();
  }
  let lastClosure=platformClosed(store.getConfig());
  setInterval(()=>{const closed=platformClosed(store.getConfig());if(closed!==lastClosure){lastClosure=closed;applyPlatformControls();publishMediaAvailability();broadcastOnlineStats();broadcastDisplayRefresh();}},1000).unref();
  app.get('/api/platform/notices',(req,res)=>{
    recordServed(req,publicDisplayItems().filter(x=>x.source==='announcement'));
    res.setHeader('Cache-Control','no-store');res.json({serverNow:Date.now(),announcements:store.activeAnnouncements(),supplementalPolicy:store.getConfig().supplementalPolicy||'',closed:platformClosed(store.getConfig()),entryPaused:!!store.getConfig().newEntryDisabled});
  });
  app.post('/api/admin/announcements',requireAdmin,(req,res)=>{
    const p=z.object({text:z.string().trim().min(2).max(500),emergency:z.boolean(),startsAt:z.number().int().nonnegative(),endsAt:z.number().int().positive()}).strict().safeParse(req.body);
    if(!p.success||p.data.endsAt<=Math.max(Date.now(),p.data.startsAt)||p.data.endsAt-p.data.startsAt>366*86400000){res.status(400).json({error:'Invalid announcement times or text.'});return;}
    const a=store.addAnnouncement(p.data);if(!a){res.status(409).json({error:'Remove an old announcement first.'});return;}broadcastDisplayRefresh();res.json({announcement:a});
  });
  app.post('/api/admin/announcements/reset',requireAdmin,(req,res)=>{
    if(!z.object({confirm:z.literal('RESET_ALL_MESSAGES')}).strict().safeParse(req.body).success){res.status(400).json({error:'Confirm resetting all announcements.'});return;}
    const removed=store.clearAnnouncements();
    broadcastDisplayRefresh();res.json({ok:true,removed});
  });
  app.delete('/api/admin/announcements/:id',requireAdmin,(req,res)=>{store.removeAnnouncement(String(req.params.id));broadcastDisplayRefresh();res.json({ok:true});});
  app.post('/api/admin/badges/:id',requireAdmin,(req,res)=>{
    const p=z.object({name:z.enum(MANUAL_BADGES),action:z.enum(['assign','remove']),expiresAt:z.number().int().positive().nullable()}).strict().safeParse(req.body);
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    if(!p.success||(p.data.action==='assign'&&p.data.expiresAt!==null&&(p.data.expiresAt<=Date.now()||p.data.expiresAt>Date.now()+366*86400000))){res.status(400).json({error:'Invalid badge or expiry.'});return;}
    const id=String(req.params.id);
    const result=store.changeBadge(id,p.data.name,p.data.action,p.data.expiresAt,admin.uid);
    if(!result){res.status(404).json({error:'Visitor not found or not currently eligible for a badge award.'});return;}
    const v=store.getVisitor(id);
    if(v&&result.changed){publishDisplayName(v);sendToVisitor(id,{type:'notice:update'});}
    res.json({badges:store.badgesFor(id),...result});
  });
  app.post('/api/admin/verifications/eligible',requireAdmin,(_req,res)=>{
    if(platformClosed(store.getConfig())){res.status(409).json({error:'Verification paused during maintenance.'});return;}
    let approved=0;
    for(const item of store.getManualVerificationRequests().filter(r=>r.status==='pending'&&r.assuranceConfirmed&&r.selfieScreen==='passed')){
      const v=store.approveAutomaticVerification(item.visitorId,item.requestId);
      if(v){approved++;publishDisplayName(v);}
    }
    tryMatchInQueue('text');res.json({approved});
  });
  app.disable('x-powered-by');
  app.use((_req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','SAMEORIGIN'); next();});
  // Anonymous traffic and admin each keep the original bounded IP budget.
  // Signed, existing visitors get per-session budgets, plus an aggregate
  // network ceiling. Games have a separate bucket from chat background polls
  // so a busy Wi-Fi/NAT cannot exhaust a player's game budget.
  app.use('/api',(req,res,next)=>{
    const ip=visitorNetworkIp(req),scope=/^\/admin(?:\/|$)/i.test(req.path)?'admin':'visitor';
    if(scope==='admin'){
      const key='http:admin:'+ip;
      if(!withinRate(key,240,60000)){rateLimitReply(res,key);return;}
      next();return;
    }
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){
      const key='http:visitor:'+ip;
      if(!withinRate(key,240,60000)){rateLimitReply(res,key);return;}
      next();return;
    }
    const game=/^\/games\/?$/i.test(req.path);
    const polling=req.method==='GET'&&/^\/(?:notices|support\/messages|friends(?:\/[^/]+\/messages)?|verify\/status|chat\/feedback|advertisements|platform\/notices)\/?$/i.test(req.path);
    const category=game?'game':/^\/watch\/?$/i.test(req.path)?'watch':/^\/display\/receipts\/?$/i.test(req.path)?'display':polling?'poll':'session';
    const networkKey='http:'+category+':network:'+ip;
    const sessionKey='http:'+category+':visitor:'+id;
    // Limits remain enforced even when callers rotate visitor cookies.
    const perVisitor=category==='game'?210:category==='watch'?180:category==='display'?60:category==='poll'?POLL_PER_VISITOR_LIMIT:240;
    const perNetwork=category==='game'||category==='watch'?2400:category==='display'?1200:category==='poll'?POLL_PER_NETWORK_LIMIT:2400;
    if(!withinRate(networkKey,perNetwork,60000)){rateLimitReply(res,networkKey);return;}
    if(!withinRate(sessionKey,perVisitor,60000)){rateLimitReply(res,sessionKey);return;}
    next();
  });


  // Health check for Cloud Run
  setInterval(()=>{for(const [fid,c] of activeFriendCalls) if(!c.accepted && Date.now()-c.createdAt>60000){endedCallFeedback(fid,c,true);activeFriendCalls.delete(fid);for(const p of [c.callerId,c.calleeId])sendToVisitor(p,{type:'friend_call:ended',friendshipId:fid});}for(const [rid,c]of activeRoomCalls)if(!c.accepted&&Date.now()-c.createdAt>60000){endedCallFeedback(rid,c,false);activeRoomCalls.delete(rid);for(const p of [c.callerId,c.calleeId])sendToVisitor(p,{type:'room_call:ended',roomId:rid});}},15000).unref();
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'VibeMatch BD',
      bootId:serverBootId,
      online: getOnlineSet().size,
      activeRooms: rooms.size,
      maintenanceMode: platformClosed(store.getConfig()),
    });
  });

  // Public platform overview (no PII)
  // Public feed exposes only active, non-targeted, plain-text campaigns.
  app.get('/api/advertisements',(req,res)=>{
    recordServed(req,publicDisplayItems().filter(x=>x.source==='advertisement'));
    const serverNow=Date.now();res.setHeader('Cache-Control','no-store');res.json({advertisements:store.activeAdvertisements(serverNow),serverNow});
  });

  app.post('/api/advertisements/impression',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),p=z.object({ids:z.array(z.string().max(80)).max(10)}).strict().safeParse(req.body);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Session required.'});return;}
    if(!p.success){res.status(400).json({error:'Invalid campaign list.'});return;}
    if(withinRate('ad-impression:'+id,12,60000))for(const adId of new Set(p.data.ids)){if(store.recordAdImpression(adId,id))displays.acknowledge(id,{source:'advertisement',id:adId,stage:'displayed'});}
    res.json({ok:true});
  });
  app.get('/api/stats/public', (_req, res) => {
    const onlineSet=getOnlineSet();
    let spectatorCount=0;
    for(const id of onlineSet){
      if(store.getVisitor(id)&&!userRoom.has(id)&&!isVisitorInQueue(id)&&presenceMeta.get(id)?.currentView!=='admin')spectatorCount++;
    }
    res.json(store.getPublicStats(onlineSet.size,spectatorCount,rooms.size));
  });

  // Bootstrap persistent visitor identity + automatic country detection
  app.post('/api/session/bootstrap', async (req: Request, res: Response) => {
    const existingId=extractVisitorIdFromRequest(req);
    const returning=!!existingId&&!!store.getVisitor(existingId);
    const key=returning?'bootstrap:visitor:'+existingId:'bootstrap:new:'+visitorNetworkIp(req);
    if(!withinRate(key,30,60000)){rateLimitReply(res,key);return;}
    const schema = z.object({ timezone: z.string().max(80).optional() });
    const parsed = schema.safeParse(req.body || {});
    const tz = parsed.success ? parsed.data.timezone : undefined;
    const {country,area} = await detectVisitorNetworkPlace(req, tz);
    const formerId=extractVisitorIdFromRequest(req);
    if((!formerId||store.canRecoverRemovedVisitor(formerId))&&(store.getConfig().newEntryDisabled||platformClosed(store.getConfig()))){res.status(503).json({error:'New entry is temporarily paused.'});return;}
    const formerCountry=formerId?store.getVisitor(formerId)?.country:undefined;
    const visitor = getOrResolveVisitor(req, res, country);
    if(!visitor){res.status(410).json({code:"VISITOR_REMOVED",error:"Your visitor account was removed by an administrator."});return;}
    store.setAdminArea(visitor.visitorId,country.code,area);
    if(formerCountry&&(formerCountry.code!==visitor.country.code||formerCountry.source!==visitor.country.source))publishDisplayName(visitor);
    // Each successful page bootstrap starts a clean visitor-facing admin inbox.
    // This does not change the visitor ID, verification, restrictions or admin history.
    store.startVisitorMessageSession(visitor.visitorId);
    sendToVisitor(visitor.visitorId,{type:'support:update'});
    // Re-issue cookie to keep expiry fresh
    setVisitorCookie(res, visitor.visitorId);
    const wsTicket = issueWsTicket(visitor.visitorId);
    res.json({
      profile: toPublicProfile(visitor),
      friends: modeAllowed('text',visitor.visitorId) ? buildFriendsList(visitor.visitorId) : [],
      wsTicket,
      maintenanceMode: platformClosed(store.getConfig()),
      welcomeNotice: store.getConfig().welcomeNotice,
    });
  });

  // Issue fresh WebSocket ticket for reconnects
  app.post('/api/session/ws-ticket', (req: Request, res: Response) => {
    const visitorId = extractVisitorIdFromRequest(req);
    if (!visitorId || !store.getVisitor(visitorId)) {
      res.status(visitorId?410:401).json({code:visitorId?'VISITOR_REMOVED':'SESSION_REQUIRED',error:visitorId?'Your visitor account was removed by an administrator.':'Visitor session not initialized.'});
      return;
    }
    store.ensureVisitorMessageSession(visitorId);
    res.json({ wsTicket: issueWsTicket(visitorId) });
  });

  app.get('/api/lobby',(req,res)=>{
    const v=resolveLobbyVisitor(req,res);if(!v)return;
    res.json(limitedLobby.snapshot(v.visitorId));
  });
  app.post('/api/lobby/messages',(req,res)=>{
    const v=resolveLobbyVisitor(req,res);if(!v)return;
    const parsed=z.object({phraseId:z.string().max(32),acceptedRules:z.literal(true)}).strict().safeParse(req.body);
    if(!parsed.success||!LOBBY_PHRASES.some(p=>p.id===parsed.data.phraseId)){res.status(400).json({error:'Choose a message from the provided list.'});return;}
    if(!withinRate('lobby-visitor:'+v.visitorId,5,60_000)||!withinRate('lobby-network:'+visitorNetworkIp(req),30,60_000)||!withinRate('lobby-global',150,60_000)||!limitedLobby.append(v.visitorId,parsed.data.phraseId)){
      res.setHeader('Retry-After','8');res.status(429).json({error:'Please pause before sending another message.'});return;
    }
    res.status(201).json(limitedLobby.snapshot(v.visitorId));
  });
  // Capture and submit for local screening and/or administrator review.
  app.post('/api/verify/selfie', async (req: Request, res: Response) => {
    if(store.getConfig().newEntryDisabled||platformClosed(store.getConfig())){res.status(503).json({error:'New verification is temporarily paused.'});return;}
    const visitorId = extractVisitorIdFromRequest(req);
    if (!visitorId) {
      res.status(401).json({ error: 'Session missing. Please refresh the page.' });
      return;
    }
    const visitor = store.getVisitor(visitorId);
    if (!visitor) {
      res.status(404).json({ error: 'Visitor record not found.' });
      return;
    }
    const ban = store.isVisitorBanned(visitorId);
    if (ban.banned) {
      res.status(403).json({ error: ban.reason || 'Your access is currently suspended.' });
      return;
    }

    if(!store.hasTextReviewConsent(visitorId)){res.status(403).json({error:'Accept the VibeMatch Safety Audit policy before submitting your selfie.'});return;}
    const schema = z.object({
      gender: z.enum(GENDER_OPTIONS),
      imageDataUrl: z.string().min(100).max(6_000_000),
      consentConfirmed: z.literal(true),
      retentionConsentConfirmed: z.literal(true),
      localScreenConsentConfirmed:z.boolean().optional(),
      turnstileToken:z.string().min(1).max(2048),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select your gender, confirm eligibility and selfie retention consent, and capture a live selfie.' });
      return;
    }
    if(!turnstileConfigured()){res.status(503).json({error:'Human verification is temporarily unavailable.'});return;}
    try{
      const result=await validateTurnstileToken(parsed.data.turnstileToken,turnstileSecret,visitorNetworkIp(req));
      if(!result.success){res.status(403).json({error:'Human verification failed. Please try again.'});return;}
    }catch{
      res.status(503).json({error:'Human verification is temporarily unavailable. Please retry.'});return;
    }

    const img = getValidatedBase64Image(parsed.data.imageDataUrl);
    if (!img) {
      res.status(400).json({ error: 'Invalid camera image format. Please capture a new selfie.' });
      return;
    }

    // Validate the image signature in addition to the declared MIME type.
    const bytes = Buffer.from(img.data, 'base64');
    const validImage = img.mimeType === 'image/jpeg'
      ? bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : img.mimeType === 'image/png'
      ? bytes.length >= 8 && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
      : bytes.length >= 12 && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP';
    if (!validImage) {
      res.status(400).json({ error: 'Invalid image file. Capture a new selfie.' });
      return;
    }
    // Every submission starts as pending; only server-side decisions can approve.
    if(!withinRate('selfie:'+visitorId,5,3600000)){res.status(429).json({error:'Too many verification attempts. Please retry later.'});return;}
    try {
      if ((visitor.verified && visitor.verificationStatus!=='reupload_required') || visitor.verificationStatus === 'pending') {
        res.json({ profile: toPublicProfile(visitor) });
        return;
      }
      if(store.isExactPreviousSelfie(visitorId,img.data)){res.status(409).json({error:'This is the same image as before. Capture a new selfie.'});return;}
      const wasReupload=visitor.verificationStatus==='reupload_required';
      const updated = store.submitManualVerification(visitorId, parsed.data.gender as Gender, img.mimeType, img.data, parsed.data.localScreenConsentConfirmed===true);
      if (!updated) {
        res.status(409).json({ error: 'Verification submission is not available.' });
        return;
      }
      sendToVisitor(visitorId,{type:'profile:update',profile:toPublicProfile(updated)});
      if(wasReupload)sendToVisitor(visitorId,{type:'support:update'});
      res.status(202).json({ profile: toPublicProfile(updated), limitedLobbyAvailable:lobbyAllowed(updated) });
      void processVerificationQueue();
      const bot=process.env.ADMIN_TELEGRAM_BOT_TOKEN?.trim(), chat=process.env.ADMIN_TELEGRAM_CHAT_ID?.trim();
      if(bot && chat && /^\d+:[A-Za-z0-9_-]+$/.test(bot) && /^-?\d+$/.test(chat)){
        void fetch('https://api.telegram.org/bot'+bot+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:'VibeMatch BD: New verification request. Open your admin dashboard to review.'}),signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)console.warn('Admin alert delivery failed.');}).catch(()=>console.warn('Admin alert delivery failed.'));
      }
    } catch {
      res.status(500).json({ error: 'Unable to save your selfie. Please try again later.' });
    }
  });

  // Explicit visitor consent initiates a short-lived handoff to the configured
  // verifier. The verifier must authenticate server-to-server to access the
  // exact original selfie, and match it to a fresh live age-eligible subject.
  app.post('/api/verify/assurance/start',(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const id=extractVisitorIdFromRequest(req),v=id&&store.getVisitor(id);
    const provider=verifierUrl();
    if(!bridgeEnabled()||!provider){res.status(503).json({error:'Automatic age verification is not configured.'});return;}
    if(!v||!eligibility(v)||req.body?.consent!==true){res.status(409).json({error:'Automatic verification is not available for this request.'});return;}
    if(!withinRate('assurance-start:'+v.visitorId,5,60000)){res.status(429).json({error:'Please try again shortly.'});return;}
    const photo=store.readVerificationPhoto(v.visitorId);
    const c=photo&&assuranceBridge.start(v.visitorId,v.verificationRequestId!,photoDigest(photo.buffer));
    if(!c){res.status(503).json({error:'Verification temporarily unavailable.'});return;}
    provider.searchParams.set('challenge',c.id);
    res.json({url:provider.toString()});
  });
  app.post('/api/verify/assurance/photo',(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const parsed=z.object({challenge:z.string().regex(/^[A-Za-z0-9_-]{43}$/),signature:z.string().max(64)}).safeParse(req.body);
    if(!parsed.success||!photoAuthorization(parsed.data.challenge,parsed.data.signature,process.env.VERIFICATION_ASSURANCE_SECRET||'')){res.status(403).json({error:'Verifier authentication failed.'});return;}
    const c=assuranceBridge.get(parsed.data.challenge),photo=usableChallenge(c);
    if(!c||!photo){res.status(409).json({error:'Verification expired or changed.'});return;}
    c.photoRead=true;
    res.setHeader('Content-Type',photo.contentType);
    res.setHeader('X-Verification-Visitor',c.visitorId);
    res.setHeader('X-Verification-Request',c.requestId);
    res.setHeader('X-Verification-Photo-Digest',c.digest);
    res.send(photo.buffer);
  });
  app.post('/api/verify/assurance/complete',(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const parsed=z.object({challenge:z.string().regex(/^[A-Za-z0-9_-]{43}$/),proof:z.string().max(2048)}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Invalid verification response.'});return;}
    const c=assuranceBridge.get(parsed.data.challenge);
    if(!c||!c.photoRead||!usableChallenge(c)){res.status(409).json({error:'Verification expired or changed.'});return;}
    const exp=validateAssurance(parsed.data.proof,c.visitorId,c.requestId,process.env.VERIFICATION_ASSURANCE_SECRET||'',Date.now(),{challenge:c.id,digest:c.digest});
    if(!exp||!store.saveAssurance(c.visitorId,c.requestId,exp)){res.status(403).json({error:'Independent assurance could not be confirmed.'});return;}
    assuranceBridge.consume(c.id);
    res.status(202).json({ok:true});void processVerificationQueue();
  });

  // Optional integration for a trusted independent verifier. The browser may
  // deliver the signed proof, but cannot mint it. No vendor or signing key is bundled.
  app.post('/api/verify/assurance', (req,res)=>{
    if(verifierUrl()){res.status(409).json({error:'Use the configured automatic verification flow.'});return;}
    const id=extractVisitorIdFromRequest(req);const v=id&&store.getVisitor(id);
    if(!v||!v.verificationRequestId||v.verificationStatus!=='pending'){res.status(409).json({error:'No pending verification.'});return;}
    if(!withinRate('assurance:'+v.visitorId,10,60000)){res.status(429).json({error:'Try again later.'});return;}
    const parsed=z.object({proof:z.string().max(2048)}).safeParse(req.body);
    const exp=parsed.success?validateAssurance(parsed.data.proof,v.visitorId,v.verificationRequestId,process.env.VERIFICATION_ASSURANCE_SECRET||''):null;
    if(!exp||!store.saveAssurance(v.visitorId,v.verificationRequestId,exp)){res.status(403).json({error:'Independent assurance could not be confirmed.'});return;}
    res.status(202).json({ok:true});void processVerificationQueue();
  });

  app.get('/api/verify/status', (req, res) => {
    const id = extractVisitorIdFromRequest(req);
    const visitor = id && store.getVisitor(id);
    if (!visitor) {
      res.status(401).json({ error: 'Session missing. Please refresh the page.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ profile: toPublicProfile(visitor), automaticVerificationAvailable:bridgeEnabled()&&eligibility(visitor), limitedLobbyAvailable:lobbyAllowed(visitor), turnstileSiteKey:turnstileConfigured()?turnstileSiteKey:undefined });
  });

  function callPeer(id:string,context:{roomId?:string;friendshipId?:string}):string|null{
    if(!!context.roomId===!!context.friendshipId)return null;
    if(context.roomId){
      const room=rooms.get(context.roomId);
      if(!room||userRoom.get(id)!==room.id)return null;
      return room.userA===id?room.userB:room.userB===id?room.userA:null;
    }
    const f=store.getFriendshipById(context.friendshipId!);
    return f?.userA===id?f.userB:f?.userB===id?f.userA:null;
  }
  const gameContext=z.object({roomId:z.string().min(1).max(100).optional(),friendshipId:z.string().min(1).max(100).optional()}).strict().refine(c=>!!c.roomId!==!!c.friendshipId);
  const gameAction=z.discriminatedUnion('action',[
    z.object({action:z.literal('invite'),kind:z.enum(GAME_KINDS),mode:z.enum(['classic','quick']).optional()}).strict(),
    ...(['accept','decline','exit','rematch','roll'] as const).map(action=>z.object({action:z.literal(action),id:z.string().max(100),revision:z.number().int().positive()}).strict()),
    z.object({action:z.literal('move'),id:z.string().max(100),revision:z.number().int().positive(),index:z.number().int().min(0).max(8)}).strict(),
    z.object({action:z.literal('pick'),id:z.string().max(100),revision:z.number().int().positive(),pick:z.enum(['rock','paper','scissors'])}).strict(),
  ]);
  app.get('/api/pro/games',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),sid=z.string().uuid().safeParse(req.query.sessionId);
    if(!id||!sid.success){res.status(400).json({error:'AI companion session required.'});return;}
    if(!withinRate('game-state:'+id,120,60000)){rateLimitReply(res,'game-state:'+id,'Game sync paused.','GAME_RATE_LIMITED');return;}
    try{res.setHeader('Cache-Control','private, no-store');res.json(pro.gameState(id,sid.data));}catch(e){if(e instanceof GameError){res.status(403).json({error:e.message});return;}throw e;}
  });
  app.post('/api/pro/games',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),p=z.object({sessionId:z.string().uuid(),command:gameAction}).strict().safeParse(req.body);
    if(!id||!p.success){res.status(400).json({error:'Invalid AI game action.'});return;}
    if(!withinRate('game-action:'+id,90,60000)){rateLimitReply(res,'game-action:'+id,'Game actions paused.','GAME_RATE_LIMITED');return;}
    if((p.data.command.action==='invite'||p.data.command.action==='rematch')&&!withinRate('game-invite:'+id,5,60000)){rateLimitReply(res,'game-invite:'+id,'Please wait before inviting again.','GAME_INVITE_RATE_LIMITED');return;}
    try{res.setHeader('Cache-Control','private, no-store');res.json(pro.gameAction(id,p.data.sessionId,p.data.command as GameAction));}catch(e){if(e instanceof GameError){res.status(409).json({error:e.message});return;}throw e;}
  });
  function gamePair(id:string,ctx:{roomId?:string;friendshipId?:string}){
    const peer=callPeer(id,ctx);
    if(!peer||!modeAllowed('text',id)||!modeAllowed('text',peer)||!store.hasTextReviewConsent(id)||!store.hasTextReviewConsent(peer)||store.isBlockedEitherWay(id,peer))return null;
    return {peer,members:[id,peer].sort() as [string,string],key:ctx.roomId?'room:'+ctx.roomId:'friend:'+ctx.friendshipId};
  }
  setInterval(()=>vibePlay.sweep((key,members,kind)=>{
    if(!enabledGames().includes(kind))return false;
    const ctx=key.startsWith('room:')?{roomId:key.slice(5)}:{friendshipId:key.slice(7)};
    return !!gamePair(members[0],ctx)&&callPeer(members[0],ctx)===members[1];
  }),10000).unref();
  app.get('/api/games',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),ctx=gameContext.safeParse(req.query);
    if(!id||!ctx.success){res.status(400).json({error:'Conversation required.'});return;}
    const pair=gamePair(id,ctx.data);
    if(!pair){res.status(403).json({error:'Game unavailable for this conversation.'});return;}
    if(!withinRate('game-state:'+id,120,60000)){rateLimitReply(res,'game-state:'+id,'Game sync is temporarily paused. It will recover automatically.','GAME_RATE_LIMITED');return;}
    const online=!!clients.get(pair.peer)?.size,enabled=enabledGames();
    res.setHeader('Cache-Control','private, no-store');
    res.json({game:vibePlay.state(pair.key,pair.members,id,online,enabled),enabled,peerOnline:online});
  });
  app.post('/api/games',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),p=z.object({context:gameContext,command:gameAction}).strict().safeParse(req.body);
    if(!id||!p.success){res.status(400).json({error:'Invalid game action.'});return;}
    const pair=gamePair(id,p.data.context);
    if(!pair){res.status(403).json({error:'Game unavailable for this conversation.'});return;}
    if(!withinRate('game-action:'+id,90,60000)){rateLimitReply(res,'game-action:'+id,'Game actions are temporarily paused. Please wait.','GAME_RATE_LIMITED');return;}
    if((p.data.command.action==='invite'||p.data.command.action==='rematch')&&!withinRate('game-invite:'+id,5,60000)){rateLimitReply(res,'game-invite:'+id,'Please wait before inviting again.','GAME_INVITE_RATE_LIMITED');return;}
    const enabled=enabledGames(),online=!!clients.get(pair.peer)?.size;
    try{
      const game=vibePlay.action(pair.key,pair.members,id,online,enabled,p.data.command as GameAction);
      // The acting tab receives the authoritative response; the peer gets an immediate update.
      sendToVisitor(pair.peer,{type:'game:update'});
      res.setHeader('Cache-Control','private, no-store');res.json({game,enabled,peerOnline:online});
    }catch(e){if(e instanceof GameError){res.status(409).json({error:e.message});return;}throw e;}
  });
  const watchCommand=z.discriminatedUnion('action',[
    z.object({action:z.literal('invite'),url:z.string().trim().min(1).max(512)}).strict(),
    ...(['accept','decline','exit'] as const).map(action=>z.object({action:z.literal(action),id:z.string().max(100),revision:z.number().int().positive()}).strict()),
    z.object({action:z.literal('sync'),id:z.string().max(100),revision:z.number().int().positive(),playing:z.boolean(),position:z.number().min(0).max(WATCH_MAX_SECONDS)}).strict(),
  ]);
  function watchValid(key:string,members:[string,string]){
    const ctx=key.startsWith('room:')?{roomId:key.slice(5)}:{friendshipId:key.slice(7)};
    return watchEnabled()&&!!gamePair(members[0],ctx)&&callPeer(members[0],ctx)===members[1]&&members.every(id=>!!clients.get(id)?.size);
  }
  setInterval(()=>notifyWatch(vibeWatch.sweep(watchValid)),10000).unref();
  app.get('/api/watch',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),ctx=gameContext.safeParse(req.query);
    if(!id||!ctx.success){res.status(400).json({error:'Conversation required.'});return;}
    const pair=gamePair(id,ctx.data);
    if(!pair){res.status(403).json({error:'Watch unavailable for this conversation.'});return;}
    if(!withinRate('watch-state:'+id,120,60000)){rateLimitReply(res,'watch-state:'+id);return;}
    const peerOnline=!!clients.get(pair.peer)?.size,enabled=watchEnabled();
    res.setHeader('Cache-Control','private, no-store');
    res.json({watch:vibeWatch.state(pair.key,pair.members,id,enabled,peerOnline),enabled,peerOnline,serverNow:Date.now()});
  });
  app.post('/api/watch',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),p=z.object({context:gameContext,command:watchCommand}).strict().safeParse(req.body);
    if(!id||!p.success){res.status(400).json({error:'Invalid watch action.'});return;}
    const pair=gamePair(id,p.data.context);
    if(!pair||!clients.get(id)?.size){res.status(403).json({error:'An eligible online conversation is required.'});return;}
    if(!withinRate('watch-action:'+id,60,60000)){rateLimitReply(res,'watch-action:'+id);return;}
    if(p.data.command.action==='invite'&&!withinRate('watch-invite:'+id,5,60000)){rateLimitReply(res,'watch-invite:'+id,'Please wait before inviting again.');return;}
    const peerOnline=!!clients.get(pair.peer)?.size,enabled=watchEnabled();
    try{
      const watch=vibeWatch.action(pair.key,pair.members,id,enabled,peerOnline,p.data.command as WatchAction);
      notifyWatch(pair.members);res.setHeader('Cache-Control','private, no-store');
      res.json({watch,enabled,peerOnline,serverNow:Date.now()});
    }catch(e){if(e instanceof WatchError){res.status(409).json({error:e.message});return;}throw e;}
  });
  function callAccessView(id:string,peerId:string,context:{roomId?:string;friendshipId?:string}):CallApprovalView{
    const room=context.roomId?rooms.get(context.roomId):undefined;
    const call=context.roomId?activeRoomCalls.get(context.roomId):activeFriendCalls.get(context.friendshipId!);
    const acceptedCall=call?.accepted?call:undefined;
    const rewardKey=room?'room:'+room.id:acceptedCall?'call:'+context.friendshipId+':'+acceptedCall.createdAt:undefined;
    const checked=room?room.rewardChecked:acceptedCall?.rewardChecked;
    const awarded=checked&&rewardKey?store.getDurationReward(id,rewardKey):undefined;
    const durationReward=durationProgress({
      textMs:room?.activity.activeMs,
      callMs:acceptedCall?(acceptedCall.activity?.activeMs??0):undefined,
      checked,awardedPoints:awarded?(awarded.appliedDelta??awarded.delta):undefined
    });
    const p=store.getCallPair(id,peerId,context.roomId);
    const exchanges=p?.exchanges??0,own=exchanges+(p?.pendingSender===id?1:0),other=exchanges+(p?.pendingSender===peerId?1:0);
    return {durationReward,totalMessages:exchanges,ownMessages:own,peerMessages:other,enoughMessages:exchanges>=40,
      eligible:store.isPairReady(id,peerId,'voice',context.roomId),
      videoEligible:store.isPairReady(id,peerId,'video',context.roomId)&&process.env.VIDEO_SAFETY_READY==='true',
      ownTrustScore:store.getTrustScore(id),
      videoTrustReady:store.getTrustScore(id)>=80&&store.getTrustScore(peerId)>=80,
      videoSafetyReady:process.env.VIDEO_SAFETY_READY==='true',
      voice:{status:p?.voice?.status||'none',canCall:pairCallAllowed(id,peerId,'voice',context.roomId)},
      video:{status:p?.video?.status||'none',canCall:pairCallAllowed(id,peerId,'video',context.roomId)}};
  }
  const pairContextSchema=z.object({roomId:z.string().max(80).optional(),friendshipId:z.string().max(80).optional()});
  app.get('/api/calls/approval',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),context=pairContextSchema.safeParse(req.query);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const peer=context.success?callPeer(id,context.data):null;
    if(!context.success||!peer||!modeAllowed('text',id)||!modeAllowed('text',peer)||store.isBlockedEitherWay(id,peer)){res.status(403).json({error:'Approved participants in an active conversation required.'});return;}
    res.setHeader('Cache-Control','private, no-store');res.json({access:callAccessView(id,peer,context.data)});
  });
  app.post('/api/calls/approval',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),context=pairContextSchema.extend({mode:z.enum(['voice','video'])}).safeParse(req.body);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    if(!context.success){res.status(400).json({error:'Choose a call mode.'});return;}
    const peer=callPeer(id,context.data);
    if(!peer || !store.isPairReady(id,peer,context.data.mode,context.data.roomId)){res.status(403).json({error:'Both visitors must be verified and complete 40 two-way text exchanges (one accepted message each per exchange) before applying. Audio requires trust 40; video requires trust 80 for both members.'});return;}
    if(context.data.mode==='video'&&process.env.VIDEO_SAFETY_READY!=='true'){res.status(403).json({error:'Video applications are disabled for safety.'});return;}
    if(!withinRate('call-application:'+id,6,600000)){res.status(429).json({error:'Please wait before submitting another application.'});return;}
    const request=store.requestCallAccess(id,peer,context.data.mode,context.data.roomId);
    if(!request){res.status(409).json({error:'Could not apply for this pair.'});return;}
    res.setHeader('Cache-Control','private, no-store');res.status(201).json({access:callAccessView(id,peer,context.data)});
  });
  app.get('/api/admin/call-approvals',requireAdmin,(_req,res)=>{
    res.setHeader('Cache-Control','private, no-store');res.json({applications:store.listCallApplications()});
  });
  app.patch('/api/admin/call-approvals/:id',requireAdmin,(req,res)=>{
    const parsed=z.object({action:z.enum(['approve','deny','revoke'])}).safeParse(req.body);
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    if(!parsed.success){res.status(400).json({error:'Choose a review decision.'});return;}
    const request=store.reviewCallAccess(String(req.params.id),parsed.data.action,admin.uid);
    if(!request){res.status(409).json({error:'Application changed or participants are not eligible. Refresh and review again.'});return;}
    if(parsed.data.action!=='approve'){
      for(const call of allCalls())if(store.getPairKey(call.callerId,call.calleeId)===request.pairId && call.mode===request.mode)endCallsFor(call.callerId);
      revokeInactiveCredentials();
    }
    res.json({request});
  });

  // Only approved participants in an accepted, permitted call receive short-lived TURN credentials.
  app.post('/api/calls/ice', async(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    const parsed=z.object({roomId:z.string().max(80).optional(),friendshipId:z.string().max(80).optional()}).safeParse(req.body);
    if(!id||!parsed.success){res.status(401).json({error:'Authorized call required.'});return;}
    const call=parsed.data.roomId ? activeRoomCalls.get(parsed.data.roomId) : parsed.data.friendshipId ? activeFriendCalls.get(parsed.data.friendshipId) : undefined;
    if(!call?.accepted || Date.now()-call.createdAt>=store.getConfig().maxCallMinutes*60000 || (call.callerId!==id && call.calleeId!==id) || !pairCallAllowed(call.callerId,call.calleeId,call.mode,call.sessionId) || store.isBlockedEitherWay(call.callerId,call.calleeId)){
      res.status(403).json({error:'No accepted eligible call.'});return;
    }
    if(!withinRate('turn:'+id,8,60000)){res.status(429).json({error:'Please wait before reconnecting.'});return;}
    try{
      res.setHeader('Cache-Control','private, no-store');
      const relay=await getCallRelay(call,id);
      if(!callIsCurrent(call)||!pairCallAllowed(call.callerId,call.calleeId,call.mode,call.sessionId)){
        revokeInactiveCredentials();
        res.status(403).json({error:'Call or budget authorization expired.'});return;
      }
      (call.relayReady||(call.relayReady=new Set())).add(id);
      res.json(relay);
    }catch{res.status(503).json({error:'Relay unavailable. Try again later; direct IP exposure is not permitted.'});}
  });
  app.post('/api/calls/activity',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    const p=z.object({roomId:z.string().max(80).optional(),friendshipId:z.string().max(80).optional()}).safeParse(req.body);
    if(!id||!p.success||(!p.data.roomId===!p.data.friendshipId)){res.status(400).json({error:'Active call required.'});return;}
    const friend=!!p.data.friendshipId,key=p.data.roomId||p.data.friendshipId!;
    const call=friend?activeFriendCalls.get(key):activeRoomCalls.get(key);
    if(!call?.accepted||!call.relayReady?.has(id)||![call.callerId,call.calleeId].includes(id)||!pairCallAllowed(call.callerId,call.calleeId,call.mode,call.sessionId)||store.isBlockedEitherWay(call.callerId,call.calleeId)){res.status(403).json({error:'Active eligible relay call required.'});return;}
    if(!withinRate('call-activity:'+id,18,60000)){res.status(429).json({error:'Please wait.'});return;}
    if(call.relayReady.size===2){
      const activity=call.activity||(call.activity={lastSeen:new Map(),activeMs:0});
      if(recordConnectedHeartbeat(activity,id,call.callerId,call.calleeId))maybeRewardCall(key,call,friend);
    }
    res.json({ok:true});
  });
  app.get('/api/safety/appeals',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);if(!id||!store.getVisitor(id)){res.status(401).json({error:'Session required.'});return;}res.json({appeals:store.visitorAppeals(id)});
  });
  app.post('/api/safety/appeals',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);const parsed=z.object({reason:z.string().trim().min(10).max(1000)}).safeParse(req.body);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Session required.'});return;}
    if(!parsed.success){res.status(400).json({error:'Please explain your appeal.'});return;}
    if(!withinRate('appeal:'+id,4,3600000)){res.status(429).json({error:'Try again later.'});return;}
    const appeal=store.addAppeal(id,parsed.data.reason);if(!appeal){res.status(409).json({error:'An appeal is already pending.'});return;}res.status(201).json({appeal});
  });
  app.patch('/api/admin/appeals/:id',requireAdmin,(req,res)=>{
    const parsed=z.object({status:z.enum(['resolved','dismissed']),note:z.string().trim().min(3).max(600)}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Decision note required.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const appeal=store.reviewAppeal(req.params.id,parsed.data.status,parsed.data.note,admin.uid);
    if(!appeal){res.status(409).json({error:'Appeal already reviewed or not found.'});return;}res.json({appeal});
  });
  function applyTrustReview(id:string,delta:number,reason:string,admin:VerifiedAdmin){
    const review=store.reviewTrust(id,delta,reason,admin.uid);
    if(!review)return null;
    if(review.score<40){stopParticipantChat(review.visitorId);}
    else if(review.score<80 && [...activeRoomCalls.values(),...activeFriendCalls.values()].some(c=>c.mode==='video' && [c.callerId,c.calleeId].includes(review.visitorId)))endCallsFor(review.visitorId);
    publishTrust(review);
    revokeInactiveCredentials();
    return review;
  }
  app.post('/api/admin/trust/:id',requireAdmin,(req,res)=>{
    const parsed=z.object({delta:z.number().int().min(-100).max(100).refine(n=>n!==0),reason:z.string().trim().min(5).max(500),expectedScore:z.number().int().min(0).max(100).optional()}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Enter a non-zero whole number from -100 to +100 and a decision note of 5–500 characters.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const target=store.getVisitor(req.params.id);
    if(!target?.verified||target.verificationStatus!=='approved'){res.status(404).json({error:'Verified visitor not found.'});return;}
    if(parsed.data.expectedScore!==undefined&&store.getTrustScore(req.params.id)!==parsed.data.expectedScore){res.status(409).json({error:'Trust score changed. Refresh the visitor and review the new score before saving.'});return;}
    const review=applyTrustReview(req.params.id,parsed.data.delta,parsed.data.reason,admin);
    if(!review){res.status(404).json({error:'Verified visitor not found.'});return;}
    res.json({review});
  });

  // Friends list & history
  // Only the signed-in visitor may edit their allowlisted avatar and interests.
  // Nicknames remain administrator-controlled; no free-text or media uploads.
  app.patch('/api/profile/vibe',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    if(!modeAllowed('text',id)){res.status(403).json({error:'Approved and unrestricted access required.'});return;}
    if(!withinRate('vibe-profile:'+id,15,60000)){res.status(429).json({error:'Please wait before editing again.'});return;}
    const parsed=z.object({avatar:z.enum(AVATARS),interests:z.array(z.enum(INTERESTS)).max(5)}).strict().safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Choose a supported avatar and up to five interests.'});return;}
    const v=store.updateVibeProfile(id,parsed.data.avatar,parsed.data.interests);
    if(!v){res.status(404).json({error:'Visitor unavailable.'});return;}
    publishDisplayName(v);res.json({profile:toPublicProfile(v)});
    tryMatchInQueue('text');
  });

  app.get('/api/friends', (req: Request, res: Response) => {
    const visitorId = extractVisitorIdFromRequest(req);
    if (!visitorId || !store.getVisitor(visitorId)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if(!modeAllowed('text',visitorId)){res.json({friends:[]});return;}
    res.json({ friends: buildFriendsList(visitorId) });
  });

  app.get('/api/friends/:friendshipId/messages', (req: Request, res: Response) => {
    const visitorId = extractVisitorIdFromRequest(req);
    if (!visitorId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if(!modeAllowed('text',visitorId)){res.status(403).json({error:'Administrator approval required.'});return;}
    const fid = req.params.friendshipId;
    const friendship = store.getFriendshipById(fid);
    if (!friendship || (friendship.userA !== visitorId && friendship.userB !== visitorId)) {
      res.status(403).json({ error: 'Access denied to this conversation.' });
      return;
    }
    res.json({ messages: store.getFriendMessages(fid) });
  });

  app.delete('/api/friends/:friendshipId', (req: Request, res: Response) => {
    const visitorId = extractVisitorIdFromRequest(req);
    if (!visitorId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const fid = req.params.friendshipId;
    const friendship = store.getFriendshipById(fid);
    if (!friendship || (friendship.userA !== visitorId && friendship.userB !== visitorId)) {
      res.status(404).json({ error: 'Friendship not found.' });
      return;
    }
    const peerId = friendship.userA === visitorId ? friendship.userB : friendship.userA;
    const call=activeFriendCalls.get(fid);
    if(call){endedCallFeedback(fid,call,true);activeFriendCalls.delete(fid);for(const member of [call.callerId,call.calleeId])sendToVisitor(member,{type:'friend_call:ended',friendshipId:fid});revokeInactiveCredentials();}
    store.removeFriendship(fid, visitorId);notifyWatch(vibeWatch.endKey("friend:"+fid));
    sendToVisitor(peerId, { type: 'friend:removed', friendshipId: fid });
    res.json({ ok: true });
  });

  // Feedback is authenticated and bound to a server-recorded ended chat, not an arbitrary visitor ID.
  app.get('/api/chat/feedback',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    res.setHeader('Cache-Control','private, no-store');
    res.json({prompts:store.pendingChatFeedback(id)});
  });
  app.post('/api/chat/feedback',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const parsed=z.object({id:z.string().min(5).max(180),answer:z.enum(['yes','no']),reason:z.string().trim().max(500).default('')}).safeParse(req.body);
    if(!parsed.success||(parsed.data.answer==='no'&&parsed.data.reason.length<3)){res.status(400).json({error:'Please explain why you were not satisfied.'});return;}
    const result=store.submitChatFeedback(id,parsed.data.id,parsed.data.answer,parsed.data.reason);
    if(!result){res.status(403).json({error:'Feedback request unavailable.'});return;}
    if(result.reward)publishTrust(result.reward);
    res.json({ok:true});
  });

  // Safety report submission
  app.post('/api/reports', (req: Request, res: Response) => {
    const visitorId = extractVisitorIdFromRequest(req);
    if (!visitorId || !store.getVisitor(visitorId)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const schema = z.object({
      reportedId: z.string().min(3).max(80),
      reason: z.string().min(2).max(120),
      details: z.string().max(1000).default(''),
      contextType: z.enum(['stranger_text', 'stranger_voice', 'stranger_video', 'friend_text', 'friend_call']),
      roomId: z.string().max(80).nullable().optional(),
      alsoBlock: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report details.' });
      return;
    }

    if(!store.getVisitor(parsed.data.reportedId)||parsed.data.reportedId===visitorId){res.status(400).json({error:'Invalid report.'});return;}
    const duplicateInput={reporterId:visitorId,reportedId:parsed.data.reportedId,reason:parsed.data.reason,details:parsed.data.details,contextType:parsed.data.contextType,roomId:parsed.data.roomId||null};
    if(store.hasDuplicateReport(duplicateInput)){res.status(409).json({error:'This report has already been submitted.'});return;}
    if(!withinRate('report:'+visitorId,REPORT_SUBMISSION_LIMIT,60000)){rateLimitReply(res,'report:'+visitorId,'Too many report submissions. Please retry shortly.','REPORT_RATE_LIMITED');return;}
    let excerpt = '';
    if (parsed.data.roomId) {
      const rm = rooms.get(parsed.data.roomId);
      if (rm && [rm.userA,rm.userB].includes(visitorId) && [rm.userA,rm.userB].includes(parsed.data.reportedId)) {
        excerpt = rm.messages
          .slice(-6)
          .map((m) => `${m.senderId === parsed.data.reportedId ? 'Reported' : 'Reporter'}: ${m.text}`)
          .join(' | ');
      }
    }

    const report = store.createReport({
      reporterId: visitorId,
      reportedId: parsed.data.reportedId,
      reason: parsed.data.reason,
      details: parsed.data.details,
      contextType: parsed.data.contextType,
      roomId: parsed.data.roomId || null,
      transcriptExcerpt: excerpt,
    });

    if (parsed.data.alsoBlock) {
      store.blockVisitor(visitorId, parsed.data.reportedId);notifyWatch(vibeWatch.sweep(watchValid));
      sendToVisitor(parsed.data.reportedId,{type:'friend:removed',visitorId});
      endCallsFor(visitorId);
      leaveCurrentRoom(visitorId, 'blocked');
    }

    res.status(201).json({ report });
  });

  // Block a visitor
  app.post('/api/blocks', (req: Request, res: Response) => {
    const visitorId = extractVisitorIdFromRequest(req);
    if (!visitorId || !store.getVisitor(visitorId)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const schema = z.object({ blockedId: z.string().min(3).max(80) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid visitor ID.' });
      return;
    }
    store.blockVisitor(visitorId, parsed.data.blockedId);notifyWatch(vibeWatch.sweep(watchValid));
    endCallsFor(visitorId);
    const currentRoomId = userRoom.get(visitorId);
    if (currentRoomId) {
      const rm = rooms.get(currentRoomId);
      if (rm && (rm.userA === parsed.data.blockedId || rm.userB === parsed.data.blockedId)) {
        leaveCurrentRoom(visitorId, 'blocked');
      }
    }
    sendToVisitor(parsed.data.blockedId, { type: 'friend:removed', visitorId });
    res.json({ ok: true });
  });

  const locationSchema=z.object({
    countryCode:z.string().refine(code=>COUNTRY_CODES.has(code)),
    district:z.string().trim().refine(validLocality),
    area:z.string().trim().refine(validLocality),
  }).strict();
  // Existing visitors may update their own declared neighbourhood in Privacy Settings.
  app.post('/api/session/declared-area',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const key='declared-area:'+id;
    if(!withinRate(key,10,60000)){rateLimitReply(res,key);return;}
    const parsed=locationSchema.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Enter your country, city/district and neighbourhood only.'});return;}
    if(!store.setDeclaredArea(id,parsed.data)){res.status(403).json({error:'Accept the current policy first.'});return;}
    res.setHeader('Cache-Control','private, no-store');res.json({ok:true});
  });
  // Explicit opt-in to stranger text moderation. Audio/video are never included.
  app.post('/api/chat/text-review-consent',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const p=z.object({accepted:z.boolean(),version:z.literal(TEXT_REVIEW_POLICY_VERSION),entry:z.object({gender:z.enum(GENDER_OPTIONS),localScreenConsent:z.boolean(),adultConfirmed:z.literal(true),retentionConfirmed:z.literal(true),location:locationSchema}).optional()}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Review the current text moderation policy.'});return;}
    if(!store.setTextReviewConsent(id,p.data.accepted,p.data.entry?{gender:p.data.entry.gender,localScreenConsent:p.data.entry.localScreenConsent,location:p.data.entry.location}:undefined)){res.status(404).json({error:'Visitor unavailable.'});return;}
    if(!p.data.accepted){
      notifyWatch(vibeWatch.endVisitor(id));
      removeFromQueues(id);
      const rid=userRoom.get(id);
      if(rid){leaveCurrentRoom(id,'safety');sendToVisitor(id,{type:'room:ended',roomId:rid,reason:'safety'});}
      else sendToVisitor(id,{type:'queue:left'});
      revokeInactiveCredentials();broadcastOnlineStats();
    }
    const profile=toPublicProfile(store.getVisitor(id)!);
    sendToVisitor(id,{type:'profile:update',profile});
    res.setHeader('Cache-Control','private, no-store');res.json({profile});
  });
  // Live text review after prior consent, with immediate visible state and metadata audit.
  app.get('/api/chat/live-review',(req,res)=>{
    const visitorId=extractVisitorIdFromRequest(req),roomId=String(req.query.roomId||'');
    const room=rooms.get(roomId);
    if(!visitorId||!room||userRoom.get(visitorId)!==roomId||![room.userA,room.userB].includes(visitorId)){res.status(403).json({error:'Current room required.'});return;}
    res.setHeader('Cache-Control','private, no-store');res.json({review:liveReviewStatus(room,visitorId)});
  });
  app.post('/api/chat/live-review',(req,res)=>{
    const visitorId=extractVisitorIdFromRequest(req);
    const p=z.object({roomId:z.string().min(1).max(100),reviewId:z.string().min(1).max(100),decision:z.literal('stop')}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Invalid review response.'});return;}
    const room=rooms.get(p.data.roomId);
    if(!visitorId||!room||userRoom.get(visitorId)!==room.id||![room.userA,room.userB].includes(visitorId)){res.status(403).json({error:'Current room required.'});return;}
    const status=liveReviewStatus(room,visitorId),review=room.liveReview;
    if(!status||!review||p.data.reviewId!==review.id){res.status(409).json({error:'Review request expired.'});return;}
    room.reviewWithdrawn=true;
    finishLiveRoomReview(room,'Visitor stopped review');
    res.setHeader('Cache-Control','private, no-store');res.json({review:null});
  });
  // ========== PROTECTED ADMIN API ==========
  app.get('/api/admin/live-review-audit',requireAdmin,(_req,res)=>{res.setHeader('Cache-Control','private, no-store');res.json({audits:store.getLiveTextReviewAudits()});});
  app.get('/api/admin/live-rooms/:roomId/review',requireAdmin,(req,res)=>{
    const room=rooms.get(String(req.params.roomId));
    if(!room){res.status(404).json({error:'Conversation ended.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const status=liveReviewStatus(room),r=room.liveReview;
    res.setHeader('Cache-Control','private, no-store');
    res.json({review:status,messages:status?.state==='active'&&r?.adminUid===admin.uid?r.messages:[],owned:!!r&&r.adminUid===admin.uid});
  });
  app.post('/api/admin/live-rooms/:roomId/review',requireAdmin,(req,res)=>{
    const room=rooms.get(String(req.params.roomId));
    if(!room){res.status(404).json({error:'Conversation ended.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const p=z.object({action:z.enum(['request','stop']),reason:z.string().trim().max(500).optional()}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Invalid review action.'});return;}
    const existing=liveReviewStatus(room);
    if(p.data.action==='stop'){
      if(room.liveReview&&room.liveReview.adminUid!==admin.uid){res.status(403).json({error:'Only the requesting administrator may stop this review.'});return;}
      finishLiveRoomReview(room,'Administrator stopped review');res.json({review:null});return;
    }
    if(existing){res.status(409).json({error:'Review already active.'});return;}
    if(room.reviewWithdrawn||!store.hasTextReviewConsent(room.userA)||!store.hasTextReviewConsent(room.userB)){res.status(403).json({error:'Text moderation consent is unavailable or was withdrawn for this conversation.'});return;}
    if(!p.data.reason||p.data.reason.length<5){res.status(400).json({error:'Enter a reviewed reason to start monitoring.'});return;}
    if(room.reviewLastRequestedAt&&Date.now()-room.reviewLastRequestedAt<60000){res.status(429).json({error:'Please wait at least one minute before asking again.'});return;}
    if(!withinRate('live-review:'+admin.uid,20,60000)){res.status(429).json({error:'Please wait before requesting another review.'});return;}
    room.reviewLastRequestedAt=Date.now();
    room.liveReview={id:generateId('review'),adminUid:admin.uid,consents:new Set([room.userA,room.userB]),expiresAt:Date.now()+10*60000,messages:[],state:'active'};
    store.recordLiveTextReview({id:room.liveReview.id,roomId:room.id,userAId:room.userA,userBId:room.userB,reviewedBy:admin.email,reason:p.data.reason,startedAt:new Date().toISOString()});
    for(const id of [room.userA,room.userB])sendToVisitor(id,{type:'live-review:state',roomId:room.id,review:liveReviewStatus(room,id)});
    res.json({review:liveReviewStatus(room)});
  });
  app.post('/api/admin/live-rooms/:roomId/end',requireAdmin,(req,res)=>{
    const room=rooms.get(String(req.params.roomId));
    if(!room){res.status(404).json({error:'Conversation already ended.'});return;}
    const p=z.object({reason:z.string().trim().min(5).max(500)}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Enter a reviewed reason.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    for(const id of [room.userA,room.userB]){
      store.addSupportMessage(id,'admin','An administrator ended the current chat. Reason: '+p.data.reason,admin.uid);
      sendToVisitor(id,{type:'support:update'});
    }
    stopParticipantChat(room.userA);res.json({ok:true});
  });

  app.post('/api/admin/verification-presence',requireAdmin,(req,res)=>{
    const p=z.object({tab:z.string().regex(/^[a-zA-Z0-9_-]{16,80}$/),active:z.boolean()}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Invalid review presence.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    reviewPresence.touch(admin.uid,p.data.tab,p.data.active);
    res.setHeader('Cache-Control','private, no-store');res.json(engineStatus());
  });

  app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
    void pro.probe();
    try {
    const live = buildLivePresenceSnapshot();
    const snapshot = store.getAdminSnapshot(
      live.onlineSet,
      rooms.size,
      {
        text: queues.text.length,
        voice: queues.voice.length,
        video: queues.video.length,
      },
      {
        spectators: live.spectators,
        activeRoomsList: live.activeRoomsList,
        statusByVisitor: live.statusByVisitor,
      }
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({...snapshot,reports:[...snapshot.reports].sort((a,b)=>reportPriority(b)-reportPriority(a)||a.createdAt.localeCompare(b.createdAt)),control:{health:systemHealth(),restartAvailable,adminRole:getAdminRole((req as Request&{adminUser:VerifiedAdmin}).adminUser.email)??undefined,announcements:store.getAnnouncements(),audit:store.getAdminAudit(),badgeHistory:store.getBadgeHistory(),badges:store.badgeOverview()},turnBudget:currentBudget(),verificationEngine:engineStatus(),limitedLobby:limitedLobby.snapshot(),vibeMatePro:pro.health()});
    }catch(error){
      console.error('[admin-dashboard] ADMIN_SNAPSHOT_FAILED',error instanceof Error?error.name:'unknown');
      res.status(500).json({error:'Unable to generate the admin snapshot.',code:'ADMIN_SNAPSHOT_FAILED'});
    }
  });

  const adminAccessEmail=z.string().trim().max(254).email().transform(v=>v.toLowerCase()).refine(v=>/^[^@]+@(?:gmail\.com|googlemail\.com)$/.test(v),'Enter the exact Gmail address used for Google sign-in.');
  function adminAccessState():AdminAccessState{
    const configured=configuredAdminEmails();
    return {
      passwordConfigured:!!readAdminPasswordRecord(),
      accounts:[
        ...configured.map((email,i)=>({email,role:i===0?'owner' as const:'admin' as const,source:'configured' as const})),
        ...store.getManagedAdmins().filter(grant=>!configured.includes(grant.email)).map(grant=>({...grant,role:'admin' as const,source:'managed' as const})),
      ],
      history:store.getAdminAccessHistory(),
    };
  }
  // An authenticated owner still needs a fresh password for every mutation.
  // The password is never included in the audit event or retained in req.body.
  async function requireAdminAccessPassword(req:Request,res:Response,next:NextFunction){
    let password:unknown=req.body?.password;
    if(req.body&&typeof req.body==='object')delete req.body.password;
    try{
      const record=readAdminPasswordRecord();
      if(!record){res.status(409).json({code:'ADMIN_PASSWORD_NOT_CONFIGURED',error:'Owner Security Password is not configured. Run npm run setup:admin-password in the server terminal.'});return;}
      if(!isValidOwnerPassword(password)){res.status(400).json({code:'ADMIN_PASSWORD_REQUIRED',error:'Enter the Owner Security Password (15–128 characters).'});return;}
      const attempt=store.reserveAdminPasswordAttempt(record.salt);
      if(!attempt.allowed){res.setHeader('Retry-After',String(attempt.retryAfter));res.status(423).json({code:'ADMIN_PASSWORD_LOCKED',error:'Too many password attempts. Try again in '+Math.ceil(attempt.retryAfter/60)+' minute(s).'});return;}
      const verified=await verifyAdminPassword(password,record);
      password=undefined;
      if(!verified){res.status(403).json({code:'ADMIN_PASSWORD_INCORRECT',error:'Incorrect Owner Security Password.'});return;}
      // Reject a password that was rotated while its hash was being computed.
      const current=readAdminPasswordRecord();
      if(!current||current.salt!==record.salt||current.hash!==record.hash){res.status(409).json({error:'Security password changed. Please try again.'});return;}
      store.clearAdminPasswordAttempts(record.salt);
      next();
    }catch{res.status(500).json({error:'Security password could not be verified. Admin access was not changed.'});}
    finally{password=undefined;}
  }

  app.get('/api/admin/access',requireAdmin,requireOwner,(_req,res)=>res.json(adminAccessState()));
  app.post('/api/admin/access',requireAdmin,requireOwner,requireAdminAccessPassword,(req,res)=>{
    const parsed=z.object({email:adminAccessEmail,confirm:z.literal('GRANT')}).strict().safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Provide a valid Gmail address and grant confirmation.'});return;}
    const {email}=parsed.data,actor=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    if(getAdminRole(email)){res.status(409).json({error:'This address already has administrator access.'});return;}
    if(!store.grantAdmin(email,actor.email)){res.status(409).json({error:'Unable to grant access. The managed admin limit is 100.'});return;}
    res.status(201).json(adminAccessState());
  });
  app.post('/api/admin/access/revoke',requireAdmin,requireOwner,requireAdminAccessPassword,(req,res)=>{
    const parsed=z.object({email:adminAccessEmail,confirm:z.literal('REVOKE')}).strict().safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Provide a valid Gmail address and revoke confirmation.'});return;}
    const {email}=parsed.data,actor=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    if(configuredAdminEmails().includes(email)){res.status(409).json({error:'Configured owner and administrator accounts cannot be changed from the panel.'});return;}
    if(!store.revokeAdmin(email,actor.email)){res.status(404).json({error:'Managed administrator not found.'});return;}
    res.json(adminAccessState());
  });

  let restartScheduled=false;
  app.post('/api/admin/system/restart',requireAdmin,(req,res)=>{
    if(req.body?.confirm!=='RESTART'){res.status(400).json({error:'Restart confirmation required.'});return;}
    if(!restartAvailable){res.status(409).json({error:'Start the server with npm run dev or npm start to enable supervised restart.'});return;}
    if(restartScheduled){res.status(409).json({error:'Restart already scheduled.'});return;}
    restartScheduled=true;
    res.once('finish',()=>{
      setTimeout(()=>{
        try{
          server.close();
          for(const id of getOnlineSet())stopParticipantChat(id);
          limitedLobby.clear();revokeInactiveCredentials();
          for(const sockets of clients.values())for(const ws of sockets)ws.close(1012,'Service restart');
        }catch(error){console.error('Restart cleanup failed:',error instanceof Error?error.message:'unknown');}finally{
          // Durable store commits changes synchronously. Supervisor starts a new process.
          setTimeout(()=>process.exit(75),1500);
        }
      },250);
    });
    res.status(202).json({ok:true,bootId:serverBootId});
  });
  app.post('/api/admin/system/recover-removed',requireAdmin,(req,res)=>{
    if(req.body?.confirm!=='REOPEN REMOVED'){res.status(400).json({error:'Recovery confirmation required.'});return;}
    res.json(store.authorizeRemovedVisitorRecovery());
  });

  app.post('/api/admin/usage/refresh',requireAdmin,async(_req,res)=>{
    await pollMediaBudget();res.setHeader('Cache-Control','private, no-store');res.json({turnBudget:currentBudget()});
  });

  function applyAdminRestriction(id:string,action:RestrictionAction,reason:string,admin:VerifiedAdmin,visibleReason=reason){
    if(!store.getVisitor(id))return null;
    const record=store.applyRestriction(id,action,reason,admin.email);
    if(action!=='lifted'){
      const label=action==='warning'?'Official moderation warning':action==='temp_ban_1h'?'Account suspended for 1 hour':action==='temp_ban_24h'?'Account suspended for 24 hours':'Account permanently banned';
      const text=label+'.\nReason: '+visibleReason+(record.expiresAt?'\nRestriction ends: '+record.expiresAt:'');
      store.addSupportMessage(id,'admin',text,admin.uid,action==='warning'?'warning':'restriction_notice');
      sendToVisitor(id,{type:'support:update'});
    }
    if(action==='warning')sendToVisitor(id,{type:'safety:warning',reason:visibleReason});
    if(action!=='warning'&&action!=='lifted'){
      notifyWatch(vibeWatch.endVisitor(id));
      removeFromQueues(id);endCallsFor(id);leaveCurrentRoom(id,'safety');
      sendToVisitor(id,{type:'safety:terminated',reason:'Account restricted by moderation: '+visibleReason,autoSuspended:true,bannedUntil:record.expiresAt});
      revokeInactiveCredentials();
    }
    sendToVisitor(id,{type:'profile:update',profile:toPublicProfile(store.getVisitor(id)!)});
    return record;
  }
  app.post('/api/admin/restrictions', requireAdmin, (req: Request, res: Response) => {
    const admin = (req as Request & { adminUser: VerifiedAdmin }).adminUser;
    const parsed=z.object({visitorId:z.string().min(3).max(80),action:z.enum(['warning','temp_ban_1h','temp_ban_24h','perm_ban','lifted']),reason:z.string().trim().min(2).max(500)}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Invalid restriction parameters.'});return;}
    const record=applyAdminRestriction(parsed.data.visitorId,parsed.data.action,parsed.data.reason,admin);
    if(!record){res.status(404).json({error:'Visitor not found.'});return;}
    res.status(201).json({restriction:record});
  });

  app.get('/api/admin/visitors/:visitorId/photo', requireAdmin, (req: Request, res: Response) => {
    const visitorId = String(req.params.visitorId || '').trim();
    const visitor = store.getVisitor(visitorId);
    const requestId = typeof req.query.requestId === 'string' ? req.query.requestId : null;
    const pending = visitor?.verificationStatus === 'pending' && !!requestId && requestId === visitor.verificationRequestId;
    const approved = visitor?.verified && visitor.verificationStatus === 'approved' &&
      visitor.verificationPhotoRetentionConsent === true && (!requestId || requestId === visitor.verificationRequestId);
    if (!pending && !approved) {
      res.status(404).json({ error: 'Verification photo not found.' });
      return;
    }
    const photo = store.readVerificationPhoto(visitorId);
    if (!photo) {
      res.status(404).json({ error: 'Verification photo not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', photo.contentType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(photo.buffer);
  });

  // Notify only the named visitor, their current chat partner and existing friends.
  function publishDisplayName(v: StoredVisitor) {
    sendToVisitor(v.visitorId, {type:'profile:update', profile:toPublicProfile(v)});
    const peers = new Set<string>();
    const room = rooms.get(userRoom.get(v.visitorId) || '');
    if (room) peers.add(room.userA === v.visitorId ? room.userB : room.userA);
    for (const f of store.getFriendshipsForVisitor(v.visitorId)) peers.add(f.userA === v.visitorId ? f.userB : f.userA);
    for (const peerId of peers) {
      if (!store.isBlockedEitherWay(v.visitorId, peerId)) {
        sendToVisitor(peerId, {type:'visitor:renamed',visitorId:v.visitorId,displayHandle:v.displayHandle,badges:store.badgesFor(v.visitorId),avatar:v.avatar||DEFAULT_AVATAR,interests:v.interests||[],trustScore:store.getTrustScore(v.visitorId),gender:v.gender||'prefer_not_to_say',country:{...UNKNOWN_COUNTRY}});
      }
    }
  }

  // Isolated support channel: no visitor-supplied room or recipient on the visitor API.
  const supportSchema=z.object({text:z.string().trim().min(1).max(1200)});
  const supportNoStore=(res:Response)=>res.setHeader('Cache-Control','private, no-store');
  app.post('/api/display/receipts',(req,res)=>{
    const visitorId=extractVisitorIdFromRequest(req);
    const p=z.object({receipts:z.array(z.object({source:z.enum(DISPLAY_SOURCES),id:z.string().min(1).max(100),stage:z.enum(['delivered','displayed'])}).strict()).max(100)}).strict().safeParse(req.body);
    if(!visitorId||!store.getVisitor(visitorId)){res.status(401).json({error:'Visitor session required.'});return;}
    if(!p.success){res.status(400).json({error:'Invalid receipt.'});return;}
    if(!withinRate('display-receipts:'+visitorId,60,60000)){rateLimitReply(res,'display-receipts:'+visitorId,'Display receipts temporarily paused.');return;}
    let acknowledged=0;for(const receipt of p.data.receipts)if(displays.acknowledge(visitorId,receipt))acknowledged++;
    supportNoStore(res);res.json({acknowledged});
  });
  app.get('/api/admin/display-monitor/:visitorId',requireAdmin,(req,res)=>{
    const id=String(req.params.visitorId),v=store.getVisitor(id);
    if(!v){res.status(404).json({error:'Visitor not found.'});return;}
    const meta=presenceMeta.get(id),online=!!clients.get(id)?.size;
    const pending=[...publicDisplayItems(),...store.getVisitorNotices(id).map(noticeDisplay),...store.getVisitorSupportMessages(id).filter(n=>n.sender==='admin').map(supportDisplay)];
    supportNoStore(res);res.json({visitorId:id,handle:v.displayHandle,online,view:online?(meta?.currentView??'landing'):'offline',device:meta?.deviceType??'Unknown',lastActiveAt:meta?.lastActiveAt??null,items:displays.snapshot(id,pending),retentionHours:displays.retentionHours});
  });
  app.post('/api/admin/display-monitor/:visitorId/refresh',requireAdmin,(req,res)=>{
    const id=String(req.params.visitorId);
    if(!store.getVisitor(id)){res.status(404).json({error:'Visitor not found.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    if(!withinRate('display-refresh:'+admin.uid,20,60000)){res.status(429).json({error:'Please wait.'});return;}
    const online=!!clients.get(id)?.size;
    if(online){sendToVisitor(id,{type:'support:update'});sendToVisitor(id,{type:'display:refresh'});}
    supportNoStore(res);res.json({online});
  });
  app.get('/api/notices',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const notices=store.getVisitorNotices(id);displays.served(id,notices.map(noticeDisplay));
    supportNoStore(res);res.json({notices});
  });
  app.post('/api/notices/dismiss',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),p=z.object({id:z.string().min(5).max(100)}).safeParse(req.body);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    if(!p.success){res.status(400).json({error:'Invalid notice.'});return;}
    const notice=store.getVisitorNotices(id).find(n=>n.id===p.data.id);if(notice)displays.dismiss(id,noticeDisplay(notice));
    store.dismissVisitorNotice(id,p.data.id);supportNoStore(res);res.json({ok:true});
  });
  app.get('/api/support/messages',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const messages=store.getVisitorSupportMessages(id);displays.served(id,messages.filter(n=>n.sender==='admin').map(supportDisplay));
    supportNoStore(res);res.json({messages});
  });
  app.post('/api/support/messages',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const parsed=supportSchema.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Enter a message (1–1200 characters).'});return;}
    if(!withinRate('support-reply:'+id,15,60000)){res.status(429).json({error:'Please wait before sending more replies.'});return;}
    const message=store.addSupportMessage(id,'visitor',parsed.data.text);
    if(!message){res.status(403).json({error:'Wait for an administrator to start this conversation.'});return;}
    supportNoStore(res);res.status(201).json({message});
  });
  app.get('/api/admin/support',requireAdmin,(_req,res)=>{
    supportNoStore(res);res.json({threads:store.getSupportThreads(getOnlineSet())});
  });
  app.get('/api/admin/support/:visitorId',requireAdmin,(req,res)=>{
    const id=String(req.params.visitorId);
    if(!store.getVisitor(id)){res.status(404).json({error:'Visitor not found.'});return;}
    supportNoStore(res);res.json({messages:store.getSupportMessages(id),review:store.getManualVerificationRequests().find(r=>r.visitorId===id)||null});
  });
  app.delete('/api/admin/support/:visitorId',requireAdmin,(req,res)=>{
    const id=String(req.params.visitorId);
    const count=store.clearSupportMessages(id);
    if(count===null){res.status(404).json({error:'Visitor not found.'});return;}
    displays.clearSupport(id);
    sendToVisitor(id,{type:'support:update'});
    supportNoStore(res);res.json({deleted:count});
  });
  app.post('/api/admin/support/:visitorId',requireAdmin,(req,res)=>{
    const id=String(req.params.visitorId);
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const parsed=supportSchema.extend({kind:z.enum(['message','warning']).default('message'),placement:z.enum(['top','popup']).default('popup')}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Enter a valid message (1–1200 characters).'});return;}
    if(!withinRate('admin-support:'+admin.uid,60,60000)){res.status(429).json({error:'Please wait before sending more messages.'});return;}
    const message=store.addSupportMessage(id,'admin',parsed.data.text,admin.uid,parsed.data.kind,parsed.data.placement);
    if(!message){res.status(404).json({error:'Visitor not found.'});return;}
    sendToVisitor(id,{type:'support:update'});
    supportNoStore(res);res.status(201).json({message});
  });
  app.post('/api/admin/support/:visitorId/reupload',requireAdmin,(req,res)=>{
    const id=String(req.params.visitorId);
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const parsed=z.object({reason:z.string().trim().min(3).max(500),pauseChat:z.boolean().default(false),expectedRequestId:z.string().min(1).max(100).optional()}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Explain why a new selfie is required.'});return;}
    if(!withinRate('admin-reupload:'+admin.uid,30,60000)){res.status(429).json({error:'Please wait.'});return;}
    try{
      const v=store.requestNewSelfie(id,parsed.data.reason,admin.uid,parsed.data.expectedRequestId);
      if(!v){res.status(409).json({error:'No reviewable visitor, or this request has changed. Refresh and review the current submission.'});return;}
      stopParticipantChat(id);
      sendToVisitor(id,{type:'profile:update',profile:toPublicProfile(v)});
      sendToVisitor(id,{type:'support:update'});
      supportNoStore(res);res.json({profile:toPublicProfile(v)});
    }catch{res.status(500).json({error:'Could not request a new selfie. Please retry.'});}
  });

  app.patch('/api/admin/visitors/:visitorId/name', requireAdmin, (req, res) => {
    const parsed = z.object({displayName:z.string().max(100),gender:z.enum(GENDER_OPTIONS).optional()}).safeParse(req.body);
    if (!parsed.success || !isValidDisplayName(parsed.data.displayName)) {
      res.status(400).json({error:'Enter a public nickname of 2–32 characters. Avoid contact details and official role names.'}); return;
    }
    const id = String(req.params.visitorId);
    const admin = (req as Request & {adminUser?: VerifiedAdmin}).adminUser;
    if (!admin) {res.status(401).json({error:'Administrator required.'});return;}
    if (!store.getVisitor(id)?.verified) {res.status(404).json({error:'Verified visitor not found.'});return;}
    const name = normalizeDisplayName(parsed.data.displayName);
    if (!store.isDisplayNameAvailable(id,name)) {res.status(409).json({error:'This nickname is already used by another verified visitor.'});return;}
    try {
      const oldName=store.getVisitor(id)?.displayHandle;
      const updated = store.renameVerifiedVisitor(id,name,admin.uid,parsed.data.gender);
      if (!updated) {res.status(409).json({error:'Name could not be changed. Refresh the visitor list.'});return;}
      if(oldName!==updated.displayHandle){store.addVisitorNotice(id,{kind:'name',placement:'top',title:'Your nickname has been updated',text:'Admin assigned your new name: '+updated.displayHandle});sendToVisitor(id,{type:'notice:update'});}
      publishDisplayName(updated);
      res.json({profile:toPublicProfile(updated)});
    } catch {res.status(500).json({error:'Could not save the nickname. Please retry.'});}
  });

  app.patch('/api/admin/verifications/:visitorId', requireAdmin, (req, res) => {
    const parsed = z.object({
      requestId: z.string().min(5).max(80),
      action: z.enum(['approve', 'reject']),
      ageAssuranceConfirmed: z.boolean().optional(),
      displayName: z.string().max(100).optional(),
      gender: z.enum(GENDER_OPTIONS).optional(),
      reason: z.string().trim().max(500).default(''),
      rejectionReason:z.enum(SELFIE_REJECTION_REASONS).optional(),
    }).safeParse(req.body);
    if (!parsed.success || (parsed.data.action === 'approve' && parsed.data.ageAssuranceConfirmed !== true) ||
        (parsed.data.action === 'reject' && parsed.data.reason.length < 3)) {
      res.status(400).json({ error: 'Approval requires an appropriate adult eligibility check; rejection requires an explanation.' });
      return;
    }
    const admin = (req as Request & { adminUser?: VerifiedAdmin }).adminUser;
    if (!admin) { res.status(401).json({error:'Administrator required.'}); return; }
    const id = String(req.params.visitorId);
    if (parsed.data.action === 'approve' && parsed.data.displayName && !isValidDisplayName(parsed.data.displayName)) {
      res.status(400).json({error:'Enter a valid public nickname.'});return;
    }
    if (parsed.data.action === 'approve' && parsed.data.displayName && !store.isDisplayNameAvailable(id, parsed.data.displayName)) {
      res.status(409).json({error:'This nickname is already used by another verified visitor.'});return;
    }
    const wasVerified=store.getVisitor(id)?.verified;
    let updated: StoredVisitor | null;
    try { updated = store.reviewManualVerification(String(req.params.visitorId), parsed.data.requestId, parsed.data.action, parsed.data.reason, admin.uid, parsed.data.displayName,parsed.data.gender,parsed.data.rejectionReason); }
    catch { res.status(500).json({error:'Could not complete the review. Please retry.'}); return; }
    if (!updated) {
      res.status(409).json({ error: 'This submission is no longer pending, the photo is unavailable, or the account is restricted. Refresh the queue.' });
      return;
    }
    if (!updated.verified || (userRoom.has(id)&&wasVerified!==updated.verified)) stopParticipantChat(id);
    if (updated.verified) { publishDisplayName(updated); tryMatchInQueue('text'); }
    else sendToVisitor(updated.visitorId,{type:'profile:update',profile:toPublicProfile(updated)});
    res.json({ profile: toPublicProfile(updated) });
  });

  function removeParticipant(visitorId: string) {
    const removal = store.removeVisitor(visitorId);
    if (!removal.removed) return null;
    displays.removeVisitor(visitorId);vibePlay.endVisitor(visitorId);notifyWatch(vibeWatch.endVisitor(visitorId));

    // Remove from queues and end any active stranger chat room
    removeFromQueues(visitorId);
    leaveCurrentRoom(visitorId, 'safety');

    // End any active friend calls involving this visitor
    for (const [fid, call] of activeFriendCalls.entries()) {
      if (call.callerId === visitorId || call.calleeId === visitorId) {
        endedCallFeedback(fid,call,true);
        activeFriendCalls.delete(fid);
        const peerId = call.callerId === visitorId ? call.calleeId : call.callerId;
        sendToVisitor(peerId, { type: 'friend_call:ended', friendshipId: fid });
      }
    }

    // Notify friends and clear in-memory moderation history for removed friendships
    for (const { friendshipId, peerId } of removal.affectedFriendships) {
      friendChatHistory.delete(friendshipId);
      sendToVisitor(peerId, { type: 'friend:removed', friendshipId, visitorId });
    }

    // Notify and close active WebSocket connections for the removed participant
    const sockets = clients.get(visitorId);
    if (sockets) {
      const notice = JSON.stringify({
        type: 'visitor:removed',
        reason: 'Your visitor account was removed by an administrator.',
        autoSuspended: false,
        bannedUntil: null,
      });
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(notice);
          ws.close(1008, 'Account deleted');
        }
      }
      clients.delete(visitorId);
    }
    presenceMeta.delete(visitorId);
    enforceMediaPolicy();
    broadcastOnlineStats();

    return removal;
  }

  app.delete('/api/admin/visitors/:visitorId', requireAdmin, (req: Request, res: Response) => {
    const visitorId = String(req.params.visitorId || '').trim();
    if (!/^vm_[a-f0-9]{8,32}$/.test(visitorId)) { res.status(400).json({ error: 'Invalid visitor ID.' }); return; }
    try {
      const removal = removeParticipant(visitorId);
      if (!removal) { res.status(404).json({ error: 'Participant not found.' }); return; }
      res.json({ ok: true, visitorId, displayHandle: removal.displayHandle });
    } catch { res.status(500).json({ error: 'Account deletion could not be completed. Please retry.' }); }
  });

  // Resolve the target on the server from the report, not a client-provided visitor ID.
  app.get('/api/admin/reports',requireAdmin,(req,res)=>{
    const parsed=z.object({archived:z.enum(['true','false']).default('false'),page:z.coerce.number().int().min(1).max(100000).default(1),search:z.string().max(120).default('')}).safeParse(req.query);
    if(!parsed.success){res.status(400).json({error:'Invalid report filter.'});return;}
    res.setHeader('Cache-Control','private, no-store');
    res.json(store.listReports(parsed.data.archived==='true',parsed.data.page,parsed.data.search));
  });
  app.get('/api/admin/visitors/:visitorId/profile',requireAdmin,(req,res)=>{
    const profile=store.reportProfile(String(req.params.visitorId));
    if(!profile){res.status(404).json({error:'Visitor unavailable.'});return;}
    res.setHeader('Cache-Control','private, no-store');res.json({profile});
  });
  app.post('/api/admin/reports/reset',requireAdmin,(req,res)=>{
    if(!z.object({confirm:z.literal('RESET_ALL_REPORTS')}).strict().safeParse(req.body).success){res.status(400).json({error:'Confirm permanently deleting all reports.'});return;}
    const removed=store.clearReports();
    res.json({ok:true,removed});
  });
  app.post('/api/admin/reports/archive',requireAdmin,(req,res)=>{
    const p=z.object({ids:z.array(z.string().min(1).max(80)).min(1).max(100),archive:z.boolean()}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Select valid reports.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    if(!store.setReportsArchived(p.data.ids,p.data.archive,admin.email)){res.status(409).json({error:'Only resolved or dismissed reports can be archived; check selected cases.'});return;}
    res.json({ok:true});
  });
  app.post('/api/admin/reports/:reportId/notify',requireAdmin,(req,res)=>{
    const p=z.object({text:z.string().trim().min(3).max(1200),placement:z.enum(['top','popup']).default('popup')}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Enter a decision message.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const report=store.getReport(String(req.params.reportId));
    if(!report){res.status(404).json({error:'Report unavailable.'});return;}
    if(!store.notifyReportReporter(report.id,p.data.text,admin.email,admin.uid,p.data.placement)){res.status(409).json({error:'Record an action first. The reporter must exist and the latest action must not already be notified.'});return;}
    sendToVisitor(report.reporterId,{type:'support:update'});res.json({ok:true});
  });
  app.post('/api/admin/reports/:reportId/action',requireAdmin,(req,res)=>{
    const parsed=z.object({action:z.enum(['warning','temp_ban_1h','temp_ban_24h','perm_ban','trust_plus_10','trust_minus_10','trust_minus_20']),reason:z.string().trim().min(5).max(500)}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Choose an action and enter a reviewed reason.'});return;}
    const report=store.getReport(String(req.params.reportId));
    if(!report||!store.getVisitor(report.reportedId)){res.status(404).json({error:'Report or reported visitor no longer exists.'});return;}
    if(report.status==='dismissed'||report.status==='resolved'){res.status(409).json({error:'Reopen the report before taking another action.'});return;}
    const admin=(req as Request&{adminUser:VerifiedAdmin}).adminUser;
    const {action,reason}=parsed.data;
    if(report.source==='chat_feedback'&&action.startsWith('trust_minus_')&&report.actions?.some(a=>a.action.startsWith('trust_minus_'))){res.status(409).json({error:'A trust deduction has already been recorded for this feedback.'});return;}
    const deltas={trust_plus_10:10,trust_minus_10:-10,trust_minus_20:-20} as const;
    const auditReason=('Report '+report.id+': '+reason).slice(0,500);
    let resultId:string,score:number|undefined;
    if(action in deltas){
      const review=applyTrustReview(report.reportedId,deltas[action as keyof typeof deltas],auditReason,admin);
      if(!review){res.status(409).json({error:'Trust marking requires a verified visitor.'});return;}
      resultId=review.id;score=review.score;
    }else{
      const restriction=applyAdminRestriction(report.reportedId,action as RestrictionAction,auditReason,admin,reason);
      if(!restriction){res.status(404).json({error:'Reported visitor unavailable.'});return;}
      resultId=restriction.id;
    }
    const updated=store.recordReportAction(report.id,{action,reason,reviewedBy:admin.email,createdAt:new Date().toISOString(),resultId,...(score===undefined?{}:{score})});
    res.status(201).json({report:updated});
  });

  app.patch('/api/admin/reports/:reportId', requireAdmin, (req: Request, res: Response) => {
    const admin = (req as Request & { adminUser: VerifiedAdmin }).adminUser;
    const schema = z.object({
      status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']),
      resolutionNote: z.string().max(600).default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid report update.' });
      return;
    }
    const updated = store.updateReportStatus(req.params.reportId, parsed.data.status, parsed.data.resolutionNote, admin.email);
    if (!updated) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report: updated });
  });

  const adText=(max:number)=>z.string().max(max*2).transform(s=>s.replace(/\s+/gu,' ').trim()).pipe(z.string().min(2).max(max)).refine(s=>!/[\u0000-\u001f\u007f-\u009f]/u.test(s),'Invalid text');
  const adTitle=adText(80),adMessage=adText(300);
  const adDuration=z.number().int().min(1).max(MAX_AD_DURATION_MINUTES);
  const adConsent=z.literal(true);
  const adStart=z.number().int().refine(n=>n>=Date.now()-60000&&n<=Date.now()+366*86400000).optional();
  const adMedia=z.discriminatedUnion('kind',[
    z.object({kind:z.literal('image'),assetId:z.string().regex(/^[a-f0-9]{32}\.(jpg|png|webp)$/)}).strict(),
    z.object({kind:z.literal('video'),assetId:z.string().regex(/^[a-f0-9]{32}\.mp4$/)}).strict(),
    z.object({kind:z.literal('youtube'),videoId:z.string().regex(YOUTUBE_VIDEO_ID)}).strict(),
  ]).nullable().optional();
  const adDestination=z.string().refine(validAdDestination).nullable().optional();
  const creative={media:adMedia,destination:adDestination};
  const assetFor=(ad:ReturnType<typeof store.getAdvertisements>[number]|undefined)=>ad?.media&&ad.media.kind!=='youtube'?ad.media.assetId:undefined;
  const retainedAssets=()=>new Set(store.getAdvertisements().map(assetFor).filter((id):id is string=>!!id));
  const sendAsset=(id:string,res:Response)=>{
    const filename=assetPath(id),type=assetType(id);
    if(!filename||!type||!fs.existsSync(filename)){res.status(404).end();return;}
    res.setHeader('Content-Type',type);res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");
    res.sendFile(filename);
  };
  app.get('/api/advertisements/media/:id',(req,res)=>{
    const id=String(req.params.id);
    if(!store.activeAdvertisements().some(a=>a.media&&a.media.kind!=='youtube'&&a.media.assetId===id)){res.status(404).end();return;}
    sendAsset(id,res);
  });
  app.get('/api/admin/advertisements/media/:id',requireAdmin,(req,res)=>sendAsset(String(req.params.id),res));
  app.post('/api/admin/advertisements/media',requireAdmin,express.raw({type:['image/jpeg','image/png','image/webp','video/mp4'],limit:'20mb'}),(req,res)=>{
    try{const media=saveAsset(req.body,String(req.headers['content-type']||'').split(';')[0],retainedAssets());res.status(201).json({media});}
    catch(e){res.status(400).json({error:e instanceof Error?e.message:'Media upload failed.'});}
  });
  app.post('/api/advertisements/interaction',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),p=z.object({id:z.string().max(80),kind:z.enum(['click','media'])}).strict().safeParse(req.body);
    if(!id||!p.success){res.status(400).json({error:'Invalid advertisement interaction.'});return;}
    if(store.activeAdvertisements().some(a=>a.id===p.data.id)&&withinRate('ad-interaction:'+id+':'+p.data.id+':'+p.data.kind,4,60000))store.recordAdInteraction(p.data.id,id,p.data.kind);
    res.json({ok:true});
  });
  pruneAssets(retainedAssets());
  setInterval(()=>{try{pruneAssets(retainedAssets());}catch{console.error('Ad media cleanup failed');}},3600000).unref();
  const adCreate=z.object({title:adTitle,message:adMessage,durationMinutes:adDuration,startsAt:adStart,allAudiencesConfirmed:adConsent,...creative}).strict();
  const adChange=z.discriminatedUnion('action',[
    z.object({action:z.literal('edit'),title:adTitle,message:adMessage,allAudiencesConfirmed:adConsent,...creative}).strict(),
    z.object({action:z.literal('publish'),durationMinutes:adDuration,startsAt:adStart,allAudiencesConfirmed:adConsent}).strict(),
    z.object({action:z.literal('stop')}).strict(),z.object({action:z.literal('pause')}).strict(),z.object({action:z.literal('resume')}).strict(),
  ]);
  const adResponse=(res:Response)=>{res.setHeader('Cache-Control','private, no-store');res.json({advertisements:store.getAdvertisements(),serverNow:Date.now(),deliveryPaused:platformClosed(store.getConfig())});};
  app.get('/api/admin/advertisements',requireAdmin,(_req,res)=>adResponse(res));
  app.post('/api/admin/advertisements',requireAdmin,(req,res)=>{
    const parsed=adCreate.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Provide a topic, plain-text message, valid duration and audience suitability confirmation.'});return;}
    if(!mediaExists(parsed.data.media)){res.status(400).json({error:'Uploaded media is missing or invalid.'});return;}
    if(!store.createAdvertisement(parsed.data.title,parsed.data.message,parsed.data.durationMinutes,Date.now(),Math.max(Date.now(),parsed.data.startsAt||0),parsed.data)){res.status(409).json({error:'Campaign limit reached. Stop an active campaign or delete an old campaign first.'});return;}
    broadcastDisplayRefresh();res.status(201);adResponse(res);
  });
  app.patch('/api/admin/advertisements/:id',requireAdmin,(req,res)=>{
    const parsed=adChange.safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Invalid advertisement change.'});return;}
    const id=String(req.params.id);
    if(!store.getAdvertisements().some(a=>a.id===id)){res.status(404).json({error:'Advertisement not found.'});return;}
    const oldAsset=assetFor(store.getAdvertisements().find(a=>a.id===id));
    if(parsed.data.action==='edit'&&!mediaExists(parsed.data.media)){res.status(400).json({error:'Uploaded media is missing or invalid.'});return;}
    if(!store.changeAdvertisement(id,parsed.data)){res.status(409).json({error:'Maximum active advertisements reached.'});return;}
    deleteUnusedAsset(oldAsset,retainedAssets());broadcastDisplayRefresh();adResponse(res);
  });
  app.delete('/api/admin/advertisements/:id',requireAdmin,(req,res)=>{
    const oldAsset=assetFor(store.getAdvertisements().find(a=>a.id===String(req.params.id)));
    if(!store.deleteAdvertisement(String(req.params.id))){res.status(404).json({error:'Advertisement not found.'});return;}
    deleteUnusedAsset(oldAsset,retainedAssets());broadcastDisplayRefresh();adResponse(res);
  });

  app.patch('/api/admin/config', requireAdmin, async (req: Request, res: Response) => {
    const schema = z.object({
      verificationMode:z.enum(['manual','hybrid','automatic']).optional(),
      limitedLobbyEnabled:z.boolean().optional(),vibeMateProEnabled:z.boolean().optional(),
      gameTicTacToe:z.boolean().optional(),gameRockPaperScissors:z.boolean().optional(),gameLudo:z.boolean().optional(),watchTogether:z.boolean().optional(),
      strictness: z.enum(['standard', 'strict', 'maximum']).optional(),
      turnWarningGB: z.number().int().min(1).max(899).optional(),
      turnCutoffGB: z.number().int().min(2).max(900).optional(),
      turnBudgetPaused: z.boolean().optional(),
      maxConcurrentCalls: z.number().int().min(1).max(25).optional(),
      maxCallMinutes: z.number().int().min(1).max(60).optional(),
      voiceCallsEnabled: z.boolean().optional(),
      videoCallsEnabled: z.boolean().optional(),
      autoSuspendThreshold: z.number().int().min(1).max(25).optional(),
      maintenanceMode: z.boolean().optional(),
      matchingPaused:z.boolean().optional(),newEntryDisabled:z.boolean().optional(),textChatDisabled:z.boolean().optional(),publicShutdown:z.boolean().optional(),
      maintenanceWindow:z.object({startsAt:z.number().int().nonnegative(),endsAt:z.number().int().positive()}).refine(w=>w.endsAt>w.startsAt&&w.endsAt>Date.now()).nullable().optional(),
      supplementalPolicy:z.string().trim().max(4000).optional(),
      welcomeNotice: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid configuration values.' });
      return;
    }
    // Re-check analytics on demand before enabling or clearing a pause; do not trust stale UI.
    if(parsed.data.turnBudgetPaused===false||parsed.data.voiceCallsEnabled===true||parsed.data.videoCallsEnabled===true)await pollMediaBudget();
    const candidate={...store.getConfig(),...parsed.data};
    if(candidate.turnWarningGB>=candidate.turnCutoffGB){res.status(400).json({error:'Warning threshold must be lower than the cutoff.'});return;}
    if(parsed.data.turnBudgetPaused===false && !turnBudgetStatus(candidate).allowed){res.status(409).json({error:turnBudgetStatus(candidate).reason});return;}
    if((parsed.data.voiceCallsEnabled===true || parsed.data.videoCallsEnabled===true) && !turnBudgetStatus(candidate).allowed){
      res.status(409).json({error:turnBudgetStatus(candidate).reason});return;
    }
    if(parsed.data.voiceCallsEnabled===true||parsed.data.videoCallsEnabled===true){
      if(!turnConfigured()){res.status(409).json({error:'TURN credentials missing. Set TURN_KEY_ID and TURN_KEY_API_TOKEN in .env.'});return;}
      if(process.env.MEDIA_SAFETY_READY!=='true'){res.status(409).json({error:'Media safety readiness is off. Complete safety checks before setting MEDIA_SAFETY_READY=true.'});return;}
      if(parsed.data.videoCallsEnabled===true&&process.env.VIDEO_SAFETY_READY!=='true'){res.status(409).json({error:'Video safety readiness is off.'});return;}
    }
    store.updateConfig(parsed.data);
    if(parsed.data.watchTogether!==undefined){notifyWatch(vibeWatch.sweep(watchValid));notifyWatch(getOnlineSet());}
    if([parsed.data.gameTicTacToe,parsed.data.gameRockPaperScissors,parsed.data.gameLudo].some(v=>v!==undefined)){pro.refreshGames();vibePlay.sweep((_key,_members,kind)=>enabledGames().includes(kind));for(const id of getOnlineSet())sendToVisitor(id,{type:"game:update"});}
    enforceMediaPolicy();
    const updated=store.getConfig();
    applyPlatformControls();
    publishMediaAvailability();
    broadcastOnlineStats();
    broadcastDisplayRefresh();
    res.json({ config: updated });
    void processVerificationQueue();
  });

  app.post('/api/admin/rules', requireAdmin, (req: Request, res: Response) => {
    const schema = z.object({
      phrase: z.string().min(2).max(120),
      language: z.enum(['en', 'bn', 'banglish', 'any']),
      category: z.enum(['contact_info', 'harassment', 'profanity', 'evasion', 'link', 'nsfw']),
      severity: z.enum(['low', 'medium', 'high', 'critical']),
      enabled: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid moderation rule.' });
      return;
    }
    const rule = store.addCustomRule(parsed.data);
    res.status(201).json({ rule });
  });

  app.patch('/api/admin/rules/:ruleId', requireAdmin, (req: Request, res: Response) => {
    const schema = z.object({ enabled: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid toggle payload.' });
      return;
    }
    const updated = store.toggleCustomRule(req.params.ruleId, parsed.data.enabled);
    if (!updated) {
      res.status(404).json({ error: 'Rule not found.' });
      return;
    }
    res.json({ rule: updated });
  });

  app.delete('/api/admin/rules/:ruleId', requireAdmin, (req: Request, res: Response) => {
    const removed = store.deleteCustomRule(req.params.ruleId);
    if (!removed) {
      res.status(404).json({ error: 'Rule not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ========== HTTP + WEBSOCKET SERVER ==========
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 65536 });
  const aliveSockets=new WeakMap<WebSocket,boolean>();
  const heartbeat=setInterval(()=>{
    for(const ws of wss.clients){
      if(ws.readyState!==WebSocket.OPEN)continue;
      if(aliveSockets.get(ws)===false){ws.terminate();continue;}
      aliveSockets.set(ws,false);ws.ping();
    }
  },30000);heartbeat.unref();wss.once('close',()=>clearInterval(heartbeat));

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const ticket = url.searchParams.get('ticket');
    const visitorId = consumeWsTicket(ticket);

    if (!visitorId || !store.getVisitor(visitorId)) {
      ws.close(1008, 'Invalid session ticket');
      return;
    }

    aliveSockets.set(ws,true);ws.on('pong',()=>aliveSockets.set(ws,true));
    store.ensureVisitorMessageSession(visitorId);
    if (!clients.has(visitorId)) clients.set(visitorId, new Set());
    clients.get(visitorId)!.add(ws);
    const nowIso = new Date().toISOString();
    if (!presenceMeta.has(visitorId)) {
      presenceMeta.set(visitorId, {
        currentView: 'landing',
        deviceType: parseDeviceType(req.headers['user-agent']),
        connectedAt: nowIso,
        lastActiveAt: nowIso,
      });
    } else {
      presenceMeta.get(visitorId)!.lastActiveAt = nowIso;
    }
    store.touchVisitor(visitorId);store.touchPresence(visitorId,true);

    broadcastPresenceToFriends(visitorId);
    broadcastOnlineStats();

    ws.send(JSON.stringify({
      type: 'connected',
      visitorId,
      onlineCount: getOnlineSet().size,
      queueCounts: {
        text: queues.text.length,
        voice: queues.voice.length,
        video: queues.video.length,
      },
    }));

    ws.on('message', async (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const visitor = store.getVisitor(visitorId);
      if (!visitor) return;

      const type = String(msg.type || '');
      if (!withinRate('ws:'+visitorId,WS_EVENT_LIMIT,10000)) {ws.close(1008,'Rate limit');return;}

      if (type === 'ping') {
        store.touchPresence(visitorId);
        const meta = presenceMeta.get(visitorId);
        if (meta) meta.lastActiveAt = new Date().toISOString();
        ws.send(JSON.stringify({ type: 'pong' }));
        return;
      }

      if (type === 'presence:view') {
        const allowedViews = new Set(['landing', 'verify', 'chat', 'friends', 'admin']);
        const nextView = allowedViews.has(String(msg.view)) ? String(msg.view) : 'landing';
        const meta = presenceMeta.get(visitorId);
        const nowIso = new Date().toISOString();
        if (meta) {
          meta.currentView = nextView;
          meta.lastActiveAt = nowIso;
        } else {
          presenceMeta.set(visitorId, {
            currentView: nextView,
            deviceType: 'Desktop',
            connectedAt: nowIso,
            lastActiveAt: nowIso,
          });
        }
        return;
      }

      const leaveAction=['room:leave','queue:leave','room_call:end','friend_call:end'].includes(type);
      if (!leaveAction && !modeAllowed('text',visitorId)) {
        sendToVisitor(visitorId,type==='friend_chat:send'?{type:'friend_chat:unavailable',friendshipId:String(msg.friendshipId||''),clientMessageId:msg.clientMessageId||null,reason:'Admin approval and an unrestricted account are required before chatting.'}:{type:'error',message:'Admin approval and an unrestricted account are required before chatting.'});
        return;
      }

      if(platformClosed(store.getConfig()) && !['room:leave','queue:leave','room_call:end','friend_call:end'].includes(type)){sendToVisitor(visitorId,{type:'error',message:'Maintenance is in progress.'});return;}
      if (type === 'queue:join') {
        if(store.getConfig().matchingPaused){sendToVisitor(visitorId,{type:'error',message:'Matching is temporarily paused.'});return;}
        const mode = (['text', 'voice', 'video'].includes(String(msg.mode)) ? msg.mode : 'text') as ChatMode;
        if(mode!=='text'||!modeAllowed(mode,visitorId)){sendToVisitor(visitorId,{type:'error',message:'Start a text match first. Calls require 40 two-way exchanges and admin approval.'});return;}
        if(!withinRate('queue:'+visitorId,20,60000)){sendToVisitor(visitorId,{type:'error',message:'Please wait before requesting another match.'});return;}
        const ban = store.isVisitorBanned(visitorId);
        if (ban.banned) {
          sendToVisitor(visitorId, { type: 'safety:terminated', reason: ban.reason || 'Suspended', autoSuspended: true, bannedUntil: ban.until });
          return;
        }
        if (platformClosed(store.getConfig())) {
          sendToVisitor(visitorId, { type: 'error', message: 'Matching is briefly paused for maintenance.' });
          return;
        }
        if(!store.hasTextReviewConsent(visitorId)){sendToVisitor(visitorId,{type:'error',message:'Accept the text moderation policy before matching.'});return;}
        leaveCurrentRoom(visitorId, 'next');
        removeFromQueues(visitorId);
        queues[mode].push(visitorId);queueJoinedAt.set(visitorId,Date.now());
        sendToVisitor(visitorId, { type: 'queue:waiting', mode, queueSize: queues[mode].length });
        tryMatchInQueue(mode);
        broadcastOnlineStats();
        return;
      }

      if (type === 'queue:leave') {
        removeFromQueues(visitorId);
        sendToVisitor(visitorId, { type: 'queue:left' });
        broadcastOnlineStats();
        return;
      }

      if (type === 'room:next') {
        if (store.isVisitorBanned(visitorId).banned || platformClosed(store.getConfig()) || store.getConfig().matchingPaused) {
          sendToVisitor(visitorId, { type: 'error', message: 'Matching is currently unavailable.' });
          return;
        }
        const mode = (['text', 'voice', 'video'].includes(String(msg.mode)) ? msg.mode : 'text') as ChatMode;
        if(mode!=='text'||!modeAllowed(mode,visitorId)||!withinRate('queue:'+visitorId,20,60000)){sendToVisitor(visitorId,{type:'error',message:'Matching unavailable. Please wait.'});return;}
        if(!store.hasTextReviewConsent(visitorId)){sendToVisitor(visitorId,{type:'error',message:'Accept the text moderation policy before matching.'});return;}
        leaveCurrentRoom(visitorId, 'next');
        removeFromQueues(visitorId);
        queues[mode].push(visitorId);queueJoinedAt.set(visitorId,Date.now());
        sendToVisitor(visitorId, { type: 'queue:waiting', mode, queueSize: queues[mode].length });
        tryMatchInQueue(mode);
        broadcastOnlineStats();
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(visitorId, 'disconnected');
        removeFromQueues(visitorId);
        broadcastOnlineStats();
        return;
      }

      if(type==='pro:chat'){
        if(!withinRate('message:'+visitorId,CHAT_MESSAGE_LIMIT,10000)){sendToVisitor(visitorId,{type:'pro:error',sessionId:msg.sessionId,message:'You are sending messages too quickly.'});return;}
        try{await pro.chat(visitorId,msg.sessionId,msg.text);}catch(e){if(e instanceof GameError){sendToVisitor(visitorId,{type:'pro:error',sessionId:msg.sessionId,message:e.message});}else console.error('AI companion request failed');}
        return;
      }

      if (type === 'room:typing') {
        const roomId = userRoom.get(visitorId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room) return;
        const peerId = room.userA === visitorId ? room.userB : room.userA;
        sendToVisitor(peerId, { type: 'room:typing', roomId, isTyping: Boolean(msg.isTyping) });
        return;
      }

      if(type==='chat:receipt'||type==='friend_chat:receipt'){
        if(!withinRate('chat-receipts:'+visitorId,90,10000))return;
        const parsed=z.object({ids:z.array(z.string().min(1).max(100)).min(1).max(100),stage:z.enum(['delivered','seen'])}).safeParse({ids:msg.ids,stage:msg.stage});
        if(!parsed.success)return;
        const {ids,stage}=parsed.data;
        if(type==='chat:receipt'){
          const room=rooms.get(userRoom.get(visitorId)||'');
          if(!room||room.id!==msg.roomId||![room.userA,room.userB].includes(visitorId))return;
          const other=room.userA===visitorId?room.userB:room.userA;
          if(store.isBlockedEitherWay(visitorId,other))return;
          const changed=advanceReceipts(room.messages,visitorId,ids,stage);
          if(changed.length)for(const id of [visitorId,other])sendToVisitor(id,{type:'chat:receipt',roomId:room.id,ids:changed,stage});
        }else{
          const fid=String(msg.friendshipId||''),f=store.getFriendshipById(fid);
          if(!f||![f.userA,f.userB].includes(visitorId))return;
          const other=f.userA===visitorId?f.userB:f.userA;
          if(store.isBlockedEitherWay(visitorId,other))return;
          const changed=store.advanceFriendReceipts(fid,visitorId,ids,stage);
          if(changed.length)for(const id of [visitorId,other])sendToVisitor(id,{type:'friend_chat:receipt',friendshipId:fid,ids:changed,stage});
        }
        return;
      }
      if(type==='friend_chat:typing'){
        if(!withinRate('friend-typing:'+visitorId,20,10000))return;
        const fid=String(msg.friendshipId||''),f=store.getFriendshipById(fid);
        if(!f||![f.userA,f.userB].includes(visitorId))return;
        const other=f.userA===visitorId?f.userB:f.userA;
        if(modeAllowed('text',other)&&isVisitorOnline(other)&&!store.isBlockedEitherWay(visitorId,other))sendToVisitor(other,{type:'friend_chat:typing',friendshipId:fid,isTyping:msg.isTyping===true});
        return;
      }
      if (type === 'voice:transcript') return;
      if (type === 'chat:send') {
        if(!withinRate('message:'+visitorId,CHAT_MESSAGE_LIMIT,10000)){sendToVisitor(visitorId,{type:'error',message:'You are sending messages too quickly.'});return;}
        const text = String(msg.text || '').trim().slice(0, 1200);
        if (!text) return;
        const roomId = userRoom.get(visitorId);
        if (!roomId) return;
        if (typeof msg.roomId==='string' && msg.roomId!==roomId) return;
        const room = rooms.get(roomId);
        if (!room) return;

        const peerId = room.userA === visitorId ? room.userB : room.userA;
        const ban = store.isVisitorBanned(visitorId);
        if (ban.banned) {
          sendToVisitor(visitorId, { type: 'safety:terminated', reason: ban.reason || 'Suspended', autoSuspended: true, bannedUntil: ban.until });
          return;
        }

        const channel: 'text'|'voice_transcript' = 'text' as 'text'|'voice_transcript';
        const recent = room.historyByUser.get(visitorId) || [];
        const cfg = store.getConfig();

        if (channel === 'voice_transcript' && !cfg.voiceModerationEnabled) {
          return;
        }

        const { decision, redactedSnippet } = await evaluateMessageSafety({
          text,
          recentSenderMessages: recent,
          channel,
          strictness: cfg.strictness,
          customRules: store.getCustomRules(),
        });

        if(rooms.get(roomId)!==room || !modeAllowed(room.mode,visitorId) || !modeAllowed(room.mode,peerId)) return;

        // Push raw attempt into sliding window so multi-message evasions are always caught
        recent.push(text);
        if (recent.length > 10) recent.shift();
        room.historyByUser.set(visitorId, recent);

        if (!decision.allowed) {
          if (decision.detectedBy !== 'unavailable') {
            const ctx: ContextType = room.mode === 'video' ? 'stranger_video' : room.mode === 'voice' ? 'stranger_voice' : 'stranger_text';
            store.recordModerationIncident({
              visitorId,
              peerId,
              contextType: ctx,
              channel,
              severity: decision.severity === 'none' ? 'medium' : decision.severity,
              categories: decision.categories,
              reason: decision.reason,
              snippetRedacted: redactedSnippet,
              actionTaken: decision.actionTaken,
              detectedBy: decision.detectedBy,
            });
            const penalty = store.recordViolation(visitorId, decision.severity === 'none' ? 'medium' : decision.severity, decision.reason);
            if (penalty.autoSuspended) {
              notifyWatch(vibeWatch.endVisitor(visitorId));
              endCallsFor(visitorId);
              leaveCurrentRoom(visitorId, 'safety');
              sendToVisitor(visitorId, {
                type: 'safety:terminated',
                reason: `Temporarily suspended for repeated safety violations: ${decision.reason}`,
                autoSuspended: true,
                bannedUntil: penalty.banUntil,
              });
              return;
            }
          }

          sendToVisitor(visitorId, {
            type: 'moderation:blocked',
            scope: 'room',
            channel,
            reason: decision.reason,
            categories: decision.categories,
            severity: decision.severity,
            clientMessageId: msg.clientMessageId || null,
          });
          if (channel === 'voice_transcript') {
            sendToVisitor(peerId, {
              type: 'safety:peer_alert',
              reason: 'Our voice safety guard intercepted a policy violation during this call.',
            });
          }
          return;
        }

        if (channel === 'text') {
          const chatMessage: ChatMessage = {
            id: generateId('msg'),
            receipt:'sent',
            roomId,
            senderId: visitorId,
            senderHandle: visitor.displayHandle,
            text,
            createdAt: new Date().toISOString(),
            channel: 'text',
          };
          room.messages.push(chatMessage);
          if(liveReviewStatus(room)?.state==='active'&&room.liveReview){
            room.liveReview.messages.push(chatMessage);
            if(room.liveReview.messages.length>100)room.liveReview.messages.shift();
          }
          if (room.messages.length > 200) room.messages.shift();
          store.recordMessageSent(visitorId);
          store.recordPairText(visitorId,peerId,roomId);
          if(recordReciprocalText(room.activity,visitorId))rewardRoom(room);

          sendToVisitor(visitorId, { type: 'chat:message', message: chatMessage, clientMessageId: msg.clientMessageId || null });
          sendToVisitor(peerId, { type: 'chat:message', message: chatMessage });
        }
        return;
      }

      if (type === 'friend:request') {
        const roomId = userRoom.get(visitorId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room) return;
        const peerId = room.userA === visitorId ? room.userB : room.userA;

        if(!visitor.verified || !store.getVisitor(peerId)?.verified || !modeAllowed('text',peerId))return;
        const result = store.addFriendRequest(visitorId, peerId, roomId);
        if (result.status === 'matched' && result.friendship) {
          sendToVisitor(visitorId, {
            type: 'friend:matched',
            roomId,
            friendshipId: result.friendship.id,
            friends: buildFriendsList(visitorId),
          });
          sendToVisitor(peerId, {
            type: 'friend:matched',
            roomId,
            friendshipId: result.friendship.id,
            friends: buildFriendsList(peerId),
          });
        } else if (result.status === 'already_friends') {
          sendToVisitor(visitorId, { type: 'friend:already', roomId });
        } else {
          sendToVisitor(visitorId, { type: 'friend:request_sent', roomId });
          if (!room.friendPromptedBy.has(visitorId)) {
            room.friendPromptedBy.add(visitorId);
            // Notify peer subtly that they can also choose to connect
            sendToVisitor(peerId, { type: 'friend:request_received', roomId });
          }
        }
        return;
      }

      if (type === 'friend_chat:send') {
        const friendshipId = String(msg.friendshipId || '');
        const unavailable = (reason:string) => sendToVisitor(visitorId,{type:'friend_chat:unavailable',friendshipId,clientMessageId:msg.clientMessageId||null,reason});
        if(!withinRate('message:'+visitorId,CHAT_MESSAGE_LIMIT,10000)){unavailable('You are sending messages too quickly. Please try again shortly.');return;}
        const text = String(msg.text || '').trim().slice(0, 1200);
        if (!friendshipId || !text) return;

        const friendship = store.getFriendshipById(friendshipId);
        if (!friendship || (friendship.userA !== visitorId && friendship.userB !== visitorId)) {
          unavailable('Friendship not found.');
          return;
        }
        const peerId = friendship.userA === visitorId ? friendship.userB : friendship.userA;

        const ban = store.isVisitorBanned(visitorId);
        if (ban.banned) {
          sendToVisitor(visitorId, { type: 'safety:terminated', reason: ban.reason || 'Suspended', autoSuspended: true, bannedUntil: ban.until });
          return;
        }

        if(!modeAllowed('text',visitorId) || !modeAllowed('text',peerId) || store.isBlockedEitherWay(visitorId,peerId)){unavailable('Friend is currently unavailable.');return;}
        if(!isVisitorOnline(peerId)){unavailable('Your friend is offline. Please try again when they return.');return;}
        if (!friendChatHistory.has(friendshipId)) friendChatHistory.set(friendshipId, new Map());
        const fHist = friendChatHistory.get(friendshipId)!;
        const recent = fHist.get(visitorId) || [];

        // IDENTICAL moderation policy applied to FRIENDS as strangers!
        const { decision, redactedSnippet } = await evaluateMessageSafety({
          text,
          recentSenderMessages: recent,
          channel: 'text',
          strictness: store.getConfig().strictness,
          customRules: store.getCustomRules(),
        });

        if(!store.getFriendshipById(friendshipId) || !modeAllowed('text',visitorId) || !modeAllowed('text',peerId) || store.isBlockedEitherWay(visitorId,peerId)){unavailable('Friend chat is currently unavailable.');return;}
        if(!isVisitorOnline(peerId)){unavailable('Your friend went offline. Please try again when they return.');return;}
        recent.push(text);
        if (recent.length > 10) recent.shift();
        fHist.set(visitorId, recent);

        if (!decision.allowed) {
          if (decision.detectedBy !== 'unavailable') {
            store.recordModerationIncident({
              visitorId,
              peerId,
              contextType: 'friend_text',
              channel: 'text',
              severity: decision.severity === 'none' ? 'medium' : decision.severity,
              categories: decision.categories,
              reason: decision.reason,
              snippetRedacted: redactedSnippet,
              actionTaken: decision.actionTaken,
              detectedBy: decision.detectedBy,
            });
            const penalty = store.recordViolation(visitorId, decision.severity === 'none' ? 'medium' : decision.severity, decision.reason);
            if (penalty.autoSuspended) {
              notifyWatch(vibeWatch.endVisitor(visitorId));
              endCallsFor(visitorId);removeFromQueues(visitorId);leaveCurrentRoom(visitorId,'safety');
              sendToVisitor(visitorId, {
                type: 'safety:terminated',
                reason: `Temporarily suspended for repeated safety violations: ${decision.reason}`,
                autoSuspended: true,
                bannedUntil: penalty.banUntil,
              });
              return;
            }
          }
          sendToVisitor(visitorId, {
            type: 'moderation:blocked',
            scope: 'friend',
            friendshipId,
            channel: 'text',
            reason: decision.reason,
            categories: decision.categories,
            severity: decision.severity,
            clientMessageId: msg.clientMessageId || null,
          });
          return;
        }

        const saved = store.addFriendMessage(friendshipId, visitorId, text);
        if (saved) {
          store.recordPairText(visitorId,peerId);
          sendToVisitor(visitorId, { type: 'friend_chat:message', message: saved, clientMessageId: msg.clientMessageId || null });
          sendToVisitor(peerId, { type: 'friend_chat:message', message: saved });
        }
        return;
      }

      // Friend direct voice/video call signaling
      if (type === 'friend_call:invite') {
        const friendshipId = String(msg.friendshipId || '');
        const mode = msg.mode === 'video' ? 'video' : 'voice';
        const friendship = store.getFriendshipById(friendshipId);
        if (!friendship || (friendship.userA !== visitorId && friendship.userB !== visitorId)) return;
        const peerId = friendship.userA === visitorId ? friendship.userB : friendship.userA;
        if ((clients.get(peerId)?.size || 0) === 0) {
          sendToVisitor(visitorId, { type: 'friend_call:unavailable', friendshipId, reason: 'Your friend is currently offline.' });
          return;
        }
        if(!pairCallAllowed(visitorId,peerId,mode)||store.isBlockedEitherWay(visitorId,peerId)||activeFriendCalls.has(friendshipId)||!canInvite(visitorId,peerId)||!withinRate('invite:'+visitorId,8,60000)){
          sendToVisitor(visitorId,{type:'friend_call:unavailable',friendshipId,reason:'Call unavailable for this pair.'});return;}
        activeFriendCalls.set(friendshipId, { callerId: visitorId, calleeId: peerId, mode, friendshipId,accepted:false,createdAt:Date.now() });
        sendToVisitor(visitorId, { type: 'friend_call:ringing', friendshipId, mode });
        sendToVisitor(peerId, {
          type: 'friend_call:incoming',
          friendshipId,
          mode,
          fromHandle: visitor.displayHandle,
          fromCountry: {...UNKNOWN_COUNTRY},
        });
        return;
      }

      if (type === 'friend_call:accept' || type === 'friend_call:decline' || type === 'friend_call:end') {
        const friendshipId = String(msg.friendshipId || '');
        const call = activeFriendCalls.get(friendshipId);
        const friendship = store.getFriendshipById(friendshipId);
        if (!friendship || (friendship.userA !== visitorId && friendship.userB !== visitorId)) return;
        const peerId = friendship.userA === visitorId ? friendship.userB : friendship.userA;

        if (type === 'friend_call:accept' && call) {
          if(call.calleeId!==visitorId||call.accepted||Date.now()-call.createdAt>60000||!pairCallAllowed(visitorId,call.callerId,call.mode)||store.isBlockedEitherWay(visitorId,call.callerId))return;
          call.accepted=true;call.acceptedAt=Date.now();
          if ((clients.get(call.callerId)?.size || 0) === 0) {
            activeFriendCalls.delete(friendshipId);
            sendToVisitor(visitorId, { type: 'friend_call:unavailable', friendshipId, reason: 'Caller went offline.' });
            return;
          }
          sendToVisitor(call.callerId, { type: 'friend_call:accepted', friendshipId, mode: call.mode });
          sendToVisitor(call.calleeId, { type: 'friend_call:ready', friendshipId, mode: call.mode });
        } else {
          endedCallFeedback(friendshipId,call,true);
          activeFriendCalls.delete(friendshipId);
          sendToVisitor(peerId, { type: type === 'friend_call:decline' ? 'friend_call:declined' : 'friend_call:ended', friendshipId });
        }
        return;
      }

      // Stranger room voice/video call invite -> accept -> connect signaling
      if (type === 'room_call:invite') {
        const roomId = userRoom.get(visitorId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room) return;
        const mode = msg.mode === 'video' ? 'video' : 'voice';
        const peerId = room.userA === visitorId ? room.userB : room.userA;
        if(!pairCallAllowed(visitorId,peerId,mode,roomId)||store.isBlockedEitherWay(visitorId,peerId)||activeRoomCalls.has(roomId)||!canInvite(visitorId,peerId)||!withinRate('invite:'+visitorId,8,60000)){
          sendToVisitor(visitorId,{type:'room_call:unavailable',roomId,reason:'Call unavailable for this pair.'});return;}
        activeRoomCalls.set(roomId, { callerId: visitorId, calleeId: peerId, mode,accepted:false,createdAt:Date.now(),sessionId:roomId });
        sendToVisitor(visitorId, { type: 'room_call:ringing', roomId, mode });
        sendToVisitor(peerId, {
          type: 'room_call:incoming',
          roomId,
          mode,
          fromHandle: visitor.displayHandle,
          fromCountry: {...UNKNOWN_COUNTRY},
        });
        return;
      }

      if (type === 'room_call:accept' || type === 'room_call:decline' || type === 'room_call:end') {
        const roomId = userRoom.get(visitorId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room) return;
        const peerId = room.userA === visitorId ? room.userB : room.userA;
        const call = activeRoomCalls.get(roomId);

        if (type === 'room_call:accept' && call) {
          if(call.calleeId!==visitorId||call.accepted||Date.now()-call.createdAt>60000||!pairCallAllowed(visitorId,call.callerId,call.mode,call.sessionId)||store.isBlockedEitherWay(visitorId,call.callerId))return;
          call.accepted=true;call.acceptedAt=Date.now();
          sendToVisitor(call.callerId, { type: 'room_call:accepted', roomId, mode: call.mode });
          sendToVisitor(call.calleeId, { type: 'room_call:ready', roomId, mode: call.mode });
        } else {
          endedCallFeedback(roomId,call,false);
          activeRoomCalls.delete(roomId);
          sendToVisitor(peerId, { type: type === 'room_call:decline' ? 'room_call:declined' : 'room_call:ended', roomId });
        }
        return;
      }

      // WebRTC signaling (works for both stranger rooms & friend calls)
      if (type === 'rtc:offer' || type === 'rtc:answer' || type === 'rtc:ice-candidate') {
        const targetRoomId = String(msg.roomId || '');
        const targetFriendshipId = String(msg.friendshipId || '');
        let peerId: string | null = null;

        if (targetRoomId && rooms.has(targetRoomId)) {
          const rm = rooms.get(targetRoomId)!;
          if (rm.userA === visitorId) peerId = rm.userB;
          else if (rm.userB === visitorId) peerId = rm.userA;
        } else if (targetFriendshipId) {
          const fr = store.getFriendshipById(targetFriendshipId);
          if (fr && (fr.userA === visitorId || fr.userB === visitorId)) {
            peerId = fr.userA === visitorId ? fr.userB : fr.userA;
          }
        }

        const active=targetRoomId?activeRoomCalls.get(targetRoomId):activeFriendCalls.get(targetFriendshipId);
        if (peerId && active?.accepted && [active.callerId,active.calleeId].includes(visitorId) && [active.callerId,active.calleeId].includes(peerId) &&
          pairCallAllowed(visitorId,peerId,active.mode,active.sessionId) && !store.isBlockedEitherWay(visitorId,peerId)) {
          // Relay-only: never forward host or server-reflexive candidates supplied by a client.
          if(type==='rtc:ice-candidate' && (!msg.payload || !/ typ relay(?: |$)/.test(String((msg.payload as {candidate?:string}).candidate||''))))return;
          if(type==='rtc:offer'||type==='rtc:answer'){
            const desc=msg.payload as {sdp?:string};
            if(typeof desc?.sdp!=='string' || desc.sdp.split(/\r?\n/).some(line=>line.startsWith('a=candidate:')&&!/ typ relay(?: |$)/.test(line)))return;
          }
          sendToVisitor(peerId, {
            type,
            roomId: targetRoomId || undefined,
            friendshipId: targetFriendshipId || undefined,
            payload: msg.payload,
          });
        }
      }
    });

    ws.on('close', () => {
      const set = clients.get(visitorId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          clients.delete(visitorId);store.touchPresence(visitorId,true);
          presenceMeta.delete(visitorId);notifyWatch(vibeWatch.endVisitor(visitorId));
          removeFromQueues(visitorId);
          leaveCurrentRoom(visitorId, 'disconnected');
          for (const [fid, call] of activeFriendCalls.entries()) {
            if (call.callerId === visitorId || call.calleeId === visitorId) {
              endedCallFeedback(fid,call,true);
              activeFriendCalls.delete(fid);
              const peerId = call.callerId === visitorId ? call.calleeId : call.callerId;
              sendToVisitor(peerId, { type: 'friend_call:ended', friendshipId: fid });
            }
          }
          broadcastPresenceToFriends(visitorId);
          broadcastOnlineStats();
        }
      }
    });
  });

  // Mount Vite middleware in dev, static dist/ in production
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir,{
      index:false,
      setHeaders:(res,filePath)=>{
        const hashedViteAsset=/^index-[A-Za-z0-9_-]+\.(?:js|css)$/.test(path.basename(filePath));
        res.setHeader('Cache-Control',hashedViteAsset?'public, max-age=31536000, immutable':'no-cache');
      },
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control','no-store');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, HOST, () => {
    console.log(`VibeMatch BD server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VibeMatch BD server:', err);
  process.exit(1);
});
