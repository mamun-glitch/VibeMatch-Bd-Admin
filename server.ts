import { recordReciprocalText, recordConnectedHeartbeat, durationProgress, TRUST_DURATION_MS, type TextActivity, type CallActivity } from './server/trust-rewards.ts';
import { TEXT_REVIEW_POLICY_VERSION } from './shared/types.ts';
import { GENDER_OPTIONS } from './shared/types.ts';
import cookieParser from 'cookie-parser';
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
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
  setVisitorCookie,
  verifySameOriginOrHeader,
  type VerifiedAdmin,
} from './server/auth.ts';
import { turnConfigured, getTurnCredentials, revokeTurnCredentials } from './server/turn.ts';
import { turnBudgetStatus, refreshTurnBudget } from './server/turn-budget.ts';
import { detectCountryFromRequest, visitorNetworkIp, UNKNOWN_COUNTRY } from './server/geo.ts';
import { evaluateMessageSafety } from './server/moderation.ts';
import { generateId, store, type StoredVisitor } from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';
if(isProd && (!process.env.VISITOR_SESSION_SECRET || process.env.VISITOR_SESSION_SECRET.length < 24 || !process.env.ADMIN_ALLOWED_EMAILS)) throw new Error('Production requires stable VISITOR_SESSION_SECRET (24+ characters) and ADMIN_ALLOWED_EMAILS.');
function modeAllowed(mode:ChatMode, id:string):boolean {
  const v=store.getVisitor(id);
  if(!v||!v.verified||v.verificationStatus!=='approved'||v.verificationHold||store.isVisitorBanned(id).banned||store.getConfig().maintenanceMode)return false;
  if(store.getTrustScore(id)<40)return false;
  if(mode==='text')return true;
  if(!turnConfigured() || process.env.MEDIA_SAFETY_READY!=='true' || !turnBudgetStatus(store.getConfig()).allowed)return false;
  if(mode==='voice')return store.getConfig().voiceCallsEnabled;
  return process.env.VIDEO_SAFETY_READY==='true' && store.getConfig().videoCallsEnabled && store.getTrustScore(id)>=80;
}
function pairCallAllowed(a:string,b:string,mode:CallMode):boolean {return modeAllowed(mode,a)&&modeAllowed(mode,b)&&store.isCallApproved(a,b,mode);}
const rateBuckets=new Map<string,{start:number,count:number}>();
function withinRate(key:string,limit:number,windowMs:number) {
  const now=Date.now(), previous=rateBuckets.get(key);
  if(!previous || now-previous.start>=windowMs){rateBuckets.set(key,{start:now,count:1});return true;}
  if(previous.count>=limit)return false;previous.count++;return true;
}
setInterval(()=>{const now=Date.now();for(const[k,v]of rateBuckets)if(now-v.start>3600000)rateBuckets.delete(k);},60000).unref();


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
const userRoom = new Map<string, string>();
const rooms = new Map<string, ActiveRoom>();
const friendChatHistory = new Map<string, Map<string, string[]>>(); // friendshipId -> senderId -> recent texts
const activeFriendCalls = new Map<string, ManagedCall & {friendshipId:string}>();
const activeRoomCalls = new Map<string, ManagedCall>();

type ManagedCall = {callerId:string;calleeId:string;mode:'voice'|'video';accepted:boolean;createdAt:number;acceptedAt?:number;relayReady?:Set<string>;activity?:CallActivity;rewardChecked?:boolean};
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
  if(!budget.allowed || config.maintenanceMode){
    for(const id of [...queues.voice,...queues.video])sendToVisitor(id,{type:'queue:left'});
    queues.voice.length=0;queues.video.length=0;
  }
  const calls=allCalls();
  for(const c of calls){
    if(!pairCallAllowed(c.callerId,c.calleeId,c.mode)||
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
function getOnlineSet(): Set<string> {
  const s = new Set<string>();
  for (const [id, sockets] of clients.entries()) {
    if (sockets.size > 0) s.add(id);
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

function toPublicProfile(v: StoredVisitor): VisitorPublicProfile {
  const ban = store.isVisitorBanned(v.visitorId);
  return {
    visitorId: v.visitorId,
    displayHandle: v.displayHandle,
    gender: v.gender || 'prefer_not_to_say',
    country: v.country,
    verified: v.verified,
    verifiedAt: v.verifiedAt,
    textReviewConsentAccepted:store.hasTextReviewConsent(v.visitorId),
    verificationStatus: v.verificationStatus || 'not_submitted',
    trustScore: store.getTrustScore(v.visitorId),
    voiceAvailable: modeAllowed('voice',v.visitorId),
    videoAvailable: modeAllowed('video',v.visitorId),
    verificationReason: ['rejected','reupload_required'].includes(v.verificationStatus || '') ? v.verificationNote : null,
    provisionalChatAllowed: false,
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
    .map((f) => {
      const peerId = f.userA === visitorId ? f.userB : f.userA;
      const peer = store.getVisitor(peerId);
      if (!peer || !peer.verified || peer.verificationStatus!=='approved') return null;
      return {
        friendshipId: f.id,
        visitorId: peer.visitorId,
        displayHandle: peer.displayHandle,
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
  const online = (clients.get(visitorId)?.size || 0) > 0;
  for (const f of friendships) {
    const peerId = f.userA === visitorId ? f.userB : f.userA;
    sendToVisitor(peerId, {
      type: 'friend:presence',
      friendshipId: f.id,
      visitorId,
      online,
    });
  }
}

function tryMatchInQueue(mode: ChatMode) {
  if(mode!=='text')return;
  const q = queues[mode];
  // Remove offline, banned, or already-in-room users
  for (let i = q.length - 1; i >= 0; i--) {
    const id = q[i];
    if ((clients.get(id)?.size || 0) === 0 || userRoom.has(id) || !modeAllowed(mode,id)||!store.hasTextReviewConsent(id)) {
      q.splice(i, 1);
    }
  }

  for (let i = 0; i < q.length; i++) {
    const aId = q[i];
    for (let j = i + 1; j < q.length; j++) {
      const bId = q[j];
      if (aId === bId) continue;
      if (store.isBlockedEitherWay(aId, bId)) continue;
      const va = store.getVisitor(aId);
      const vb = store.getVisitor(bId);
      if (!va || !vb || !modeAllowed(mode,aId) || !modeAllowed(mode,bId)||!store.hasTextReviewConsent(aId)||!store.hasTextReviewConsent(bId)) continue;

      // Remove matched pair
      q.splice(j, 1);
      q.splice(i, 1);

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
          visitorId: vb.visitorId,
          displayHandle: vb.displayHandle,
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
          visitorId: va.visitorId,
          displayHandle: va.displayHandle,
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
    return null; // A signed, removed identity cannot register again on refresh.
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
  store.expirePendingVerifications();
  void pollMediaBudget();
  setInterval(()=>void pollMediaBudget(),60_000).unref();
  setInterval(enforceMediaPolicy,5000).unref();
  setInterval(()=>{for(const room of rooms.values())liveReviewStatus(room);},5000).unref();
  setInterval(()=>{for(const id of store.expirePendingVerifications()){stopParticipantChat(id);const v=store.getVisitor(id);if(v)sendToVisitor(id,{type:'profile:update',profile:toPublicProfile(v)});}},60*1000).unref();
  app.set('trust proxy', isProd ? 1 : false);
  app.use(cookieParser());
  app.use(express.json({ limit: '6mb' }));
  app.use('/api', verifySameOriginOrHeader);
  app.disable('x-powered-by');
  app.use((_req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','SAMEORIGIN'); next();});
  // Keep each traffic class bounded. Visitor tabs sharing a network must not
  // exhaust the admin request budget; admin endpoints still require Firebase auth.
  app.use('/api',(req,res,next)=>{
    const scope=/^\/admin(?:\/|$)/i.test(req.path)?'admin':'visitor';
    const key='http:'+scope+':'+visitorNetworkIp(req);
    if(!withinRate(key,240,60000)){
      const bucket=rateBuckets.get(key)!;
      const retryAfter=Math.max(1,Math.ceil((bucket.start+60000-Date.now())/1000));
      res.setHeader('Retry-After',String(retryAfter));
      res.setHeader('Cache-Control','private, no-store');
      res.status(429).json({error:'Too many requests. Please retry shortly.',code:'RATE_LIMITED',retryAfter});
      return;
    }
    next();
  });


  // Health check for Cloud Run
  setInterval(()=>{for(const [fid,c] of activeFriendCalls) if(!c.accepted && Date.now()-c.createdAt>60000){endedCallFeedback(fid,c,true);activeFriendCalls.delete(fid);for(const p of [c.callerId,c.calleeId])sendToVisitor(p,{type:'friend_call:ended',friendshipId:fid});}for(const [rid,c]of activeRoomCalls)if(!c.accepted&&Date.now()-c.createdAt>60000){endedCallFeedback(rid,c,false);activeRoomCalls.delete(rid);for(const p of [c.callerId,c.calleeId])sendToVisitor(p,{type:'room_call:ended',roomId:rid});}},15000).unref();
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'VibeMatch BD',
      online: getOnlineSet().size,
      activeRooms: rooms.size,
      maintenanceMode: store.getConfig().maintenanceMode,
    });
  });

  // Public platform overview (no PII)
  app.get('/api/stats/public', (_req, res) => {
    const live = buildLivePresenceSnapshot();
    const snap = store.getAdminSnapshot(
      live.onlineSet,
      rooms.size,
      { text: queues.text.length, voice: queues.voice.length, video: queues.video.length },
      { spectators: live.spectators, activeRoomsList: live.activeRoomsList, statusByVisitor: live.statusByVisitor }
    );
    res.json({
      onlineVisitors: snap.metrics.onlineVisitors,
      spectatorCount: snap.metrics.spectatorCount,
      activeRooms: snap.metrics.activeRooms,
      totalMatches: snap.metrics.totalMatches,
      totalFriendships: snap.metrics.totalFriendships,
      messagesBlocked: snap.metrics.messagesBlocked,
      maintenanceMode: snap.config.maintenanceMode,
      welcomeNotice: snap.config.welcomeNotice,
    });
  });

  // Bootstrap persistent visitor identity + automatic country detection
  app.post('/api/session/bootstrap', async (req: Request, res: Response) => {
    if(!withinRate('bootstrap:'+visitorNetworkIp(req),30,60000)){res.status(429).json({error:'Too many new sessions.'});return;}
    const schema = z.object({ timezone: z.string().max(80).optional() });
    const parsed = schema.safeParse(req.body || {});
    const tz = parsed.success ? parsed.data.timezone : undefined;
    const country = await detectCountryFromRequest(req, tz);
    const formerId=extractVisitorIdFromRequest(req);
    const formerCountry=formerId?store.getVisitor(formerId)?.country:undefined;
    const visitor = getOrResolveVisitor(req, res, country);
    if(!visitor){res.status(410).json({code:"VISITOR_REMOVED",error:"Your visitor account was removed by an administrator."});return;}
    if(formerCountry&&(formerCountry.code!==visitor.country.code||formerCountry.source!==visitor.country.source))publishDisplayName(visitor);
    // Re-issue cookie to keep expiry fresh
    setVisitorCookie(res, visitor.visitorId);
    const wsTicket = issueWsTicket(visitor.visitorId);
    res.json({
      profile: toPublicProfile(visitor),
      friends: modeAllowed('text',visitor.visitorId) ? buildFriendsList(visitor.visitorId) : [],
      wsTicket,
      maintenanceMode: store.getConfig().maintenanceMode,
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
    res.json({ wsTicket: issueWsTicket(visitorId) });
  });

  // Manual verification: capture and submit for restricted administrator review.
  app.post('/api/verify/selfie', async (req: Request, res: Response) => {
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
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please select your gender, confirm eligibility and selfie retention consent, and capture a live selfie.' });
      return;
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
    // Local manual submission; never auto-approve.
    if(!withinRate('selfie:'+visitorId,5,3600000)){res.status(429).json({error:'Too many verification attempts. Please retry later.'});return;}
    try {
      if ((visitor.verified && visitor.verificationStatus!=='reupload_required') || visitor.verificationStatus === 'pending') {
        res.json({ profile: toPublicProfile(visitor) });
        return;
      }
      if(store.isExactPreviousSelfie(visitorId,img.data)){res.status(409).json({error:'This is the same image as before. Capture a new selfie.'});return;}
      const wasReupload=visitor.verificationStatus==='reupload_required';
      const updated = store.submitManualVerification(visitorId, parsed.data.gender as Gender, img.mimeType, img.data);
      if (!updated) {
        res.status(409).json({ error: 'Verification submission is not available.' });
        return;
      }
      sendToVisitor(visitorId,{type:'profile:update',profile:toPublicProfile(updated)});
      if(wasReupload)sendToVisitor(visitorId,{type:'support:update'});
      res.status(202).json({ profile: toPublicProfile(updated) });
      const bot=process.env.ADMIN_TELEGRAM_BOT_TOKEN?.trim(), chat=process.env.ADMIN_TELEGRAM_CHAT_ID?.trim();
      if(bot && chat && /^\d+:[A-Za-z0-9_-]+$/.test(bot) && /^-?\d+$/.test(chat)){
        void fetch('https://api.telegram.org/bot'+bot+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:'VibeMatch BD: New verification request. Open your admin dashboard to review.'}),signal:AbortSignal.timeout(8000)}).then(r=>{if(!r.ok)console.warn('Admin alert delivery failed.');}).catch(()=>console.warn('Admin alert delivery failed.'));
      }
    } catch {
      res.status(500).json({ error: 'Unable to save your selfie. Please try again later.' });
    }
  });

  app.get('/api/verify/status', (req, res) => {
    const id = extractVisitorIdFromRequest(req);
    const visitor = id && store.getVisitor(id);
    if (!visitor) {
      res.status(401).json({ error: 'Session missing. Please refresh the page.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.json({ profile: toPublicProfile(visitor) });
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
    const p=store.getCallPair(id,peerId);
    const exchanges=p?.exchanges??0,own=exchanges+(p?.pendingSender===id?1:0),other=exchanges+(p?.pendingSender===peerId?1:0);
    return {durationReward,totalMessages:exchanges,ownMessages:own,peerMessages:other,enoughMessages:exchanges>=40,
      eligible:store.isPairReady(id,peerId,'voice'),
      videoEligible:store.isPairReady(id,peerId,'video')&&process.env.VIDEO_SAFETY_READY==='true',
      ownTrustScore:store.getTrustScore(id),
      videoTrustReady:store.getTrustScore(id)>=80&&store.getTrustScore(peerId)>=80,
      videoSafetyReady:process.env.VIDEO_SAFETY_READY==='true',
      voice:{status:p?.voice?.status||'none',canCall:pairCallAllowed(id,peerId,'voice')},
      video:{status:p?.video?.status||'none',canCall:pairCallAllowed(id,peerId,'video')}};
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
    if(!peer || !store.isPairReady(id,peer,context.data.mode)){res.status(403).json({error:'Both visitors must be verified and complete 40 two-way text exchanges (one accepted message each per exchange) before applying. Audio requires trust 40; video requires trust 80 for both members.'});return;}
    if(context.data.mode==='video'&&process.env.VIDEO_SAFETY_READY!=='true'){res.status(403).json({error:'Video applications are disabled for safety.'});return;}
    if(!withinRate('call-application:'+id,6,600000)){res.status(429).json({error:'Please wait before submitting another application.'});return;}
    const request=store.requestCallAccess(id,peer,context.data.mode);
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
    if(!call?.accepted || Date.now()-call.createdAt>=store.getConfig().maxCallMinutes*60000 || (call.callerId!==id && call.calleeId!==id) || !pairCallAllowed(call.callerId,call.calleeId,call.mode) || store.isBlockedEitherWay(call.callerId,call.calleeId)){
      res.status(403).json({error:'No accepted eligible call.'});return;
    }
    if(!withinRate('turn:'+id,8,60000)){res.status(429).json({error:'Please wait before reconnecting.'});return;}
    try{
      res.setHeader('Cache-Control','private, no-store');
      const relay=await getCallRelay(call,id);
      if(!callIsCurrent(call)||!pairCallAllowed(call.callerId,call.calleeId,call.mode)){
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
    if(!call?.accepted||!call.relayReady?.has(id)||![call.callerId,call.calleeId].includes(id)||!pairCallAllowed(call.callerId,call.calleeId,call.mode)||store.isBlockedEitherWay(call.callerId,call.calleeId)){res.status(403).json({error:'Active eligible relay call required.'});return;}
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
    store.removeFriendship(fid, visitorId);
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
    if(!withinRate('feedback:'+id,40,60000)){res.status(429).json({error:'Please try again shortly.'});return;}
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

    if(!store.getVisitor(parsed.data.reportedId)||parsed.data.reportedId===visitorId||!withinRate('report:'+visitorId,10,3600000)){res.status(400).json({error:'Invalid report or reporting rate exceeded.'});return;}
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
      store.blockVisitor(visitorId, parsed.data.reportedId);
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
    store.blockVisitor(visitorId, parsed.data.blockedId);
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

  // Explicit opt-in to stranger text moderation. Audio/video are never included.
  app.post('/api/chat/text-review-consent',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    const p=z.object({accepted:z.boolean(),version:z.literal(TEXT_REVIEW_POLICY_VERSION)}).safeParse(req.body);
    if(!p.success){res.status(400).json({error:'Review the current text moderation policy.'});return;}
    if(!store.setTextReviewConsent(id,p.data.accepted)){res.status(404).json({error:'Visitor unavailable.'});return;}
    if(!p.data.accepted){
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

  app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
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
    res.json({...snapshot,turnBudget:currentBudget()});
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
        sendToVisitor(peerId, {type:'visitor:renamed',visitorId:v.visitorId,displayHandle:v.displayHandle,gender:v.gender||'prefer_not_to_say',country:{...UNKNOWN_COUNTRY}});
      }
    }
  }

  // Isolated support channel: no visitor-supplied room or recipient on the visitor API.
  const supportSchema=z.object({text:z.string().trim().min(1).max(1200)});
  const supportNoStore=(res:Response)=>res.setHeader('Cache-Control','private, no-store');
  app.get('/api/notices',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    supportNoStore(res);res.json({notices:store.getVisitorNotices(id)});
  });
  app.post('/api/notices/dismiss',(req,res)=>{
    const id=extractVisitorIdFromRequest(req),p=z.object({id:z.string().min(5).max(100)}).safeParse(req.body);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    if(!p.success){res.status(400).json({error:'Invalid notice.'});return;}
    store.dismissVisitorNotice(id,p.data.id);supportNoStore(res);res.json({ok:true});
  });
  app.get('/api/support/messages',(req,res)=>{
    const id=extractVisitorIdFromRequest(req);
    if(!id||!store.getVisitor(id)){res.status(401).json({error:'Visitor session required.'});return;}
    supportNoStore(res);res.json({messages:store.getSupportMessages(id)});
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
    const parsed=z.object({reason:z.string().trim().min(3).max(500),pauseChat:z.boolean().default(false)}).safeParse(req.body);
    if(!parsed.success){res.status(400).json({error:'Explain why a new selfie is required.'});return;}
    if(!withinRate('admin-reupload:'+admin.uid,30,60000)){res.status(429).json({error:'Please wait.'});return;}
    try{
      const v=store.requestNewSelfie(id,parsed.data.reason,admin.uid);
      if(!v){res.status(409).json({error:'No reviewable visitor, or a new selfie is already requested.'});return;}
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
    }).safeParse(req.body);
    if (!parsed.success || (parsed.data.action === 'approve' && parsed.data.ageAssuranceConfirmed !== true) ||
        (parsed.data.action === 'reject' && parsed.data.reason.length < 3)) {
      res.status(400).json({ error: 'Approval requires an appropriate adult eligibility check; rejection requires an explanation.' });
      return;
    }
    const admin = (req as Request & { adminUser?: VerifiedAdmin }).adminUser;
    if (!admin) { res.status(401).json({error:'Administrator required.'}); return; }
    const id = String(req.params.visitorId);
    if (parsed.data.action === 'approve') {
      if (!parsed.data.displayName || !isValidDisplayName(parsed.data.displayName)) {res.status(400).json({error:'Assign a public nickname of 2–32 characters before approval.'});return;}
      if (!store.isDisplayNameAvailable(id, parsed.data.displayName)) {res.status(409).json({error:'This nickname is already used by another verified visitor.'});return;}
    }
    const wasVerified=store.getVisitor(id)?.verified;
    let updated: StoredVisitor | null;
    try { updated = store.reviewManualVerification(String(req.params.visitorId), parsed.data.requestId, parsed.data.action, parsed.data.reason, admin.uid, parsed.data.displayName,parsed.data.gender); }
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

  app.patch('/api/admin/config', requireAdmin, async (req: Request, res: Response) => {
    const schema = z.object({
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
    enforceMediaPolicy();
    const updated=store.getConfig();
    publishMediaAvailability();
    if(updated.maintenanceMode){for(const id of getOnlineSet()){removeFromQueues(id);leaveCurrentRoom(id,'safety');}}
    res.json({ config: updated });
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

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const ticket = url.searchParams.get('ticket');
    const visitorId = consumeWsTicket(ticket);

    if (!visitorId || !store.getVisitor(visitorId)) {
      ws.close(1008, 'Invalid session ticket');
      return;
    }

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
    store.touchVisitor(visitorId);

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
      if (!withinRate('ws:'+visitorId,120,10000)) {ws.close(1008,'Rate limit');return;}

      if (type === 'ping') {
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
        sendToVisitor(visitorId,{type:'error',message:'Admin approval and an unrestricted account are required before chatting.'});
        return;
      }

      if(store.getConfig().maintenanceMode && !['room:leave','queue:leave','room_call:end','friend_call:end'].includes(type)){sendToVisitor(visitorId,{type:'error',message:'Maintenance is in progress.'});return;}
      if (type === 'queue:join') {
        const mode = (['text', 'voice', 'video'].includes(String(msg.mode)) ? msg.mode : 'text') as ChatMode;
        if(mode!=='text'||!modeAllowed(mode,visitorId)){sendToVisitor(visitorId,{type:'error',message:'Start a text match first. Calls require 40 two-way exchanges and admin approval.'});return;}
        if(!withinRate('queue:'+visitorId,20,60000)){sendToVisitor(visitorId,{type:'error',message:'Please wait before requesting another match.'});return;}
        const ban = store.isVisitorBanned(visitorId);
        if (ban.banned) {
          sendToVisitor(visitorId, { type: 'safety:terminated', reason: ban.reason || 'Suspended', autoSuspended: true, bannedUntil: ban.until });
          return;
        }
        if (store.getConfig().maintenanceMode) {
          sendToVisitor(visitorId, { type: 'error', message: 'Matching is briefly paused for maintenance.' });
          return;
        }
        if(!store.hasTextReviewConsent(visitorId)){sendToVisitor(visitorId,{type:'error',message:'Accept the text moderation policy before matching.'});return;}
        leaveCurrentRoom(visitorId, 'next');
        removeFromQueues(visitorId);
        queues[mode].push(visitorId);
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
        if (store.isVisitorBanned(visitorId).banned || store.getConfig().maintenanceMode) {
          sendToVisitor(visitorId, { type: 'error', message: 'Matching is currently unavailable.' });
          return;
        }
        const mode = (['text', 'voice', 'video'].includes(String(msg.mode)) ? msg.mode : 'text') as ChatMode;
        if(mode!=='text'||!modeAllowed(mode,visitorId)||!withinRate('queue:'+visitorId,20,60000)){sendToVisitor(visitorId,{type:'error',message:'Matching unavailable. Please wait.'});return;}
        if(!store.hasTextReviewConsent(visitorId)){sendToVisitor(visitorId,{type:'error',message:'Accept the text moderation policy before matching.'});return;}
        leaveCurrentRoom(visitorId, 'next');
        removeFromQueues(visitorId);
        queues[mode].push(visitorId);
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

      if (type === 'room:typing') {
        const roomId = userRoom.get(visitorId);
        if (!roomId) return;
        const room = rooms.get(roomId);
        if (!room) return;
        const peerId = room.userA === visitorId ? room.userB : room.userA;
        sendToVisitor(peerId, { type: 'room:typing', roomId, isTyping: Boolean(msg.isTyping) });
        return;
      }

      if (type === 'voice:transcript') return;
      if (type === 'chat:send') {
        if(!withinRate('message:'+visitorId,25,10000)){sendToVisitor(visitorId,{type:'error',message:'You are sending messages too quickly.'});return;}
        const text = String(msg.text || '').trim().slice(0, 1200);
        if (!text) return;
        const roomId = userRoom.get(visitorId);
        if (!roomId) return;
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

        if(rooms.get(roomId)!==room || !modeAllowed(room.mode,visitorId) || !modeAllowed(room.mode,peerId) || store.getVisitor(peerId)?.verified!==visitor.verified) return;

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
          store.recordPairText(visitorId,peerId);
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
        if(!withinRate('message:'+visitorId,25,10000)){sendToVisitor(visitorId,{type:'error',message:'You are sending messages too quickly.'});return;}
        const friendshipId = String(msg.friendshipId || '');
        const text = String(msg.text || '').trim().slice(0, 1200);
        if (!friendshipId || !text) return;

        const friendship = store.getFriendshipById(friendshipId);
        if (!friendship || (friendship.userA !== visitorId && friendship.userB !== visitorId)) {
          sendToVisitor(visitorId, { type: 'error', message: 'Friendship not found.' });
          return;
        }
        const peerId = friendship.userA === visitorId ? friendship.userB : friendship.userA;

        const ban = store.isVisitorBanned(visitorId);
        if (ban.banned) {
          sendToVisitor(visitorId, { type: 'safety:terminated', reason: ban.reason || 'Suspended', autoSuspended: true, bannedUntil: ban.until });
          return;
        }

        if(!visitor.verified || !store.getVisitor(peerId)?.verified || !modeAllowed('text',peerId)){sendToVisitor(visitorId,{type:'error',message:'Friend is currently unavailable.'});return;}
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

        if(!store.getFriendshipById(friendshipId) || !visitor.verified || !store.getVisitor(peerId)?.verified || !modeAllowed('text',visitorId) || !modeAllowed('text',peerId))return;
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
        if(!pairCallAllowed(visitorId,peerId,mode)||store.isBlockedEitherWay(visitorId,peerId)||activeRoomCalls.has(roomId)||!canInvite(visitorId,peerId)||!withinRate('invite:'+visitorId,8,60000)){
          sendToVisitor(visitorId,{type:'room_call:unavailable',roomId,reason:'Call unavailable for this pair.'});return;}
        activeRoomCalls.set(roomId, { callerId: visitorId, calleeId: peerId, mode,accepted:false,createdAt:Date.now() });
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
          if(call.calleeId!==visitorId||call.accepted||Date.now()-call.createdAt>60000||!pairCallAllowed(visitorId,call.callerId,call.mode)||store.isBlockedEitherWay(visitorId,call.callerId))return;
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
          pairCallAllowed(visitorId,peerId,active.mode) && !store.isBlockedEitherWay(visitorId,peerId)) {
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
          clients.delete(visitorId);
          presenceMeta.delete(visitorId);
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
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VibeMatch BD server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VibeMatch BD server:', err);
  process.exit(1);
});
