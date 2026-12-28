import type {LocationDeclaration} from '../../shared/declared-area';
import type {Avatar,Interest} from '../../shared/experience';
import type {GameAction,GameContext,GameResponse} from '../../shared/vibeplay';
import type {WatchAction,WatchResponse} from '../../shared/vibewatch';
import type { AdvertisementAction,AdsAdminResponse,AdsPublicResponse,AdCreative,AdMedia } from '../../shared/advertisement';
import { retryAfterMs } from './admin-sync';
import { TEXT_REVIEW_POLICY_VERSION } from '../../shared/types';
import type {
  AdminDashboardData, ReportAction, ReportVisitorProfile, LiveReviewStatus, LiveTextReviewAudit, ChatMessage,
  CallMode, CallApprovalView, AdminCallApplication, ManualVerificationRequest,
  AdminSupportMessage, NoticePlacement, VisitorNotice,
  AdminSupportThread,
  ContextType,
  CustomModerationRule,
  FriendMessage,
  FriendSummary,
  Gender, ChatFeedbackPrompt, ChatFeedbackAnswer,
  PlatformConfig,
  ReportRecord,
  ReportStatus,
  RestrictionAction,
  RestrictionRecord,
  SafetyAppeal, TrustReview, TurnBudgetStatus,
  VisitorPublicProfile,
} from '../../shared/types';

export class ApiError extends Error {
  constructor(message:string,public status:number,public code?:string,public retryAfterMs?:number,public diagnosticCode?:string){super(message);this.name="ApiError";}
}

// A rate limit applies across admin endpoints in this tab. An unavailable
// endpoint, however, must not prevent the other endpoints from recovering.
type Cooldown={until:number;status:number;code?:string;diagnosticCode?:string};
let adminGlobalCooldown:Cooldown|undefined;
const endpointCooldowns=new Map<string,Cooldown>();
function checkAdminCooldown(url:string){
  if(!url.startsWith('/api/admin/'))return;
  const endpoint=url.split('?')[0];
  const now=Date.now();
  if(adminGlobalCooldown&&adminGlobalCooldown.until<=now)adminGlobalCooldown=undefined;
  const entry=endpointCooldowns.get(endpoint);
  if(entry&&entry.until<=now)endpointCooldowns.delete(endpoint);
  const active=adminGlobalCooldown||(entry&&entry.until>now?entry:undefined);
  if(active)throw new ApiError('Admin request is temporarily paused. Please wait for automatic recovery.',active.status,active.code,active.until-now,active.diagnosticCode);
}
function responseError(url:string,resp:Response,data:{error?:string;code?:string;retryAfter?:number;diagnosticCode?:string}){
  const delay=retryAfterMs(resp.headers.get('Retry-After'),data.retryAfter);
  if(url.startsWith('/api/admin/')){
    const entry={until:Date.now()+Math.max(1000,delay??15000),status:resp.status,code:data.code,diagnosticCode:data.diagnosticCode};
    if(resp.status===429){
      if(!adminGlobalCooldown||entry.until>adminGlobalCooldown.until)adminGlobalCooldown=entry;
    }else if(resp.status===503){
      const key=url.split('?')[0];
      if(endpointCooldowns.size>=128){const first=endpointCooldowns.keys().next().value;if(first!==undefined)endpointCooldowns.delete(first);}
      endpointCooldowns.set(key,entry);
    }
  }
  return new ApiError(data.error||`Request failed (${resp.status})`,resp.status,data.code,delay,data.diagnosticCode);
}
async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  checkAdminCooldown(url);
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'VibeMatch');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const resp = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });
  const data = (await resp.json().catch(() => ({}))) as T & { error?: string;code?:string;retryAfter?:number;diagnosticCode?:string };
  if (!resp.ok) {
    throw responseError(url,resp,data);
  }
  return data;
}

export interface BootstrapResponse {
  profile: VisitorPublicProfile;
  friends: FriendSummary[];
  wsTicket: string;
  maintenanceMode: boolean;
  welcomeNotice: string;
}

export interface PublicStats {
  onlineVisitors: number;
  activeRooms: number;
  totalMatches: number;
  totalFriendships: number;
  messagesBlocked: number;
  maintenanceMode: boolean;
  welcomeNotice: string;
}

export type PlatformNoticesResponse={announcements:import('../../shared/control').Announcement[];supplementalPolicy:string;closed:boolean;entryPaused:boolean;serverNow:number};
let bootstrapInFlight:Promise<BootstrapResponse>|null=null;
export const api = {
  watchState:(context:GameContext,signal?:AbortSignal)=>requestJson<WatchResponse>('/api/watch?'+new URLSearchParams(context.roomId?{roomId:context.roomId}:{friendshipId:context.friendshipId!}),{signal}),
  watchAction:(context:GameContext,command:WatchAction)=>requestJson<WatchResponse>('/api/watch',{method:'POST',body:JSON.stringify({context,command}),signal:AbortSignal.timeout(10000)}),
  proGameState:(sessionId:string,signal?:AbortSignal)=>requestJson<GameResponse>('/api/pro/games?'+new URLSearchParams({sessionId}),{signal}),
  proGameAction:(sessionId:string,command:GameAction)=>requestJson<GameResponse>('/api/pro/games',{method:'POST',body:JSON.stringify({sessionId,command}),signal:AbortSignal.timeout(10000)}),
  gameState:(context:GameContext,signal?:AbortSignal)=>requestJson<GameResponse>('/api/games?'+new URLSearchParams(context.roomId?{roomId:context.roomId}:{friendshipId:context.friendshipId!}),{signal}),
  gameAction:(context:GameContext,command:GameAction)=>requestJson<GameResponse>('/api/games',{method:'POST',body:JSON.stringify({context,command}),signal:AbortSignal.timeout(10000)}),
  platformNotices:(signal?:AbortSignal)=>requestJson<PlatformNoticesResponse>('/api/platform/notices',{signal}),
  controlAction:<T=unknown>(token:string,path:string,method:string,body?:unknown)=>requestJson<T>('/api/admin/'+path,{method,headers:{Authorization:'Bearer '+token},...(body===undefined?{}:{body:JSON.stringify(body)})}),
  recordAdInteraction:(id:string,kind:'click'|'media')=>requestJson('/api/advertisements/interaction',{method:'POST',body:JSON.stringify({id,kind}),keepalive:true}),
  uploadAdMedia:(token:string,file:File)=>requestJson<{media:AdMedia}>('/api/admin/advertisements/media',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':file.type},body:file}),
  recordAdImpressions:(ids:string[])=>requestJson('/api/advertisements/impression',{method:'POST',body:JSON.stringify({ids})}),
  getPublicStats: () => requestJson<PublicStats>('/api/stats/public'),
  getAdvertisements:(signal?:AbortSignal)=>requestJson<AdsPublicResponse>('/api/advertisements',{signal}),
  getAdminAdvertisements:(token:string,signal?:AbortSignal)=>requestJson<AdsAdminResponse>('/api/admin/advertisements',{headers:{Authorization:'Bearer '+token},signal}),
  createAdvertisement:(token:string,body:({title:string;message:string;durationMinutes:number;startsAt?:number;allAudiencesConfirmed:true}&AdCreative))=>requestJson<AdsAdminResponse>('/api/admin/advertisements',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}),
  changeAdvertisement:(token:string,id:string,body:AdvertisementAction)=>requestJson<AdsAdminResponse>('/api/admin/advertisements/'+encodeURIComponent(id),{method:'PATCH',headers:{Authorization:'Bearer '+token},body:JSON.stringify(body)}),
  deleteAdvertisement:(token:string,id:string)=>requestJson<AdsAdminResponse>('/api/admin/advertisements/'+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+token}}),


  bootstrapSession: () => {
    if(bootstrapInFlight)return bootstrapInFlight;
    const timezone = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return undefined;
      }
    })();
    bootstrapInFlight=requestJson<BootstrapResponse>('/api/session/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ timezone }),
      signal:AbortSignal.timeout(15000),
    }).finally(()=>{bootstrapInFlight=null;});
    return bootstrapInFlight;
  },

  getWsTicket: () => requestJson<{ wsTicket: string }>('/api/session/ws-ticket', { method: 'POST' }),

  verifySelfie: (gender: Gender, imageDataUrl: string, turnstileToken: string, localScreenConsentConfirmed=false) =>
    requestJson<{ profile: VisitorPublicProfile; limitedLobbyAvailable?:boolean }>('/api/verify/selfie', {
      method: 'POST',
      body: JSON.stringify({ gender, imageDataUrl, consentConfirmed: true, retentionConsentConfirmed: true, localScreenConsentConfirmed, turnstileToken }),
    }),

  reportCallActivity:(context:{roomId?:string;friendshipId?:string})=>requestJson<{ok:boolean}>('/api/calls/activity',{method:'POST',body:JSON.stringify(context)}),
  getVisitorNotices:()=>requestJson<{notices:VisitorNotice[]}>('/api/notices'),
  dismissVisitorNotice:(id:string,signal?:AbortSignal)=>requestJson<{ok:boolean}>('/api/notices/dismiss',{method:'POST',signal,body:JSON.stringify({id})}),
  getSupportMessages: () => requestJson<{messages:AdminSupportMessage[]}>('/api/support/messages'),
  replyToAdmin: (text:string) => requestJson<{message:AdminSupportMessage}>('/api/support/messages',{method:'POST',body:JSON.stringify({text})}),
  getAdminSupportThreads: (token:string) => requestJson<{threads:AdminSupportThread[]}>('/api/admin/support',{headers:{Authorization:'Bearer '+token}}),
  getAdminSupportMessages: (token:string,id:string) => requestJson<{messages:AdminSupportMessage[];review:ManualVerificationRequest|null}>('/api/admin/support/'+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token}}),
  sendAdminSupportMessage: (token:string,id:string,text:string,kind:'message'|'warning'='message',placement:NoticePlacement='popup') => requestJson<{message:AdminSupportMessage}>('/api/admin/support/'+encodeURIComponent(id),{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({text,kind,placement})}),
  clearAdminSupportMessages: (token:string,id:string) => requestJson<{deleted:number}>('/api/admin/support/'+encodeURIComponent(id),{method:'DELETE',headers:{Authorization:'Bearer '+token}}),
  listReports:(token:string,archived:boolean,page:number,search:string)=>requestJson<{reports:ReportRecord[];total:number;page:number;pageSize:number}>('/api/admin/reports?'+new URLSearchParams({archived:String(archived),page:String(page),search}),{headers:{Authorization:'Bearer '+token}}),
  reportProfile:(token:string,id:string)=>requestJson<{profile:ReportVisitorProfile}>('/api/admin/visitors/'+encodeURIComponent(id)+'/profile',{headers:{Authorization:'Bearer '+token}}),
  resetReports:(token:string)=>requestJson<{ok:boolean;removed:number}>('/api/admin/reports/reset',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({confirm:'RESET_ALL_REPORTS'})}),
  archiveReports:(token:string,ids:string[],archive:boolean)=>requestJson<{ok:boolean}>('/api/admin/reports/archive',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({ids,archive})}),
  notifyReportReporter:(token:string,id:string,text:string,placement:NoticePlacement='popup')=>requestJson<{ok:boolean}>('/api/admin/reports/'+encodeURIComponent(id)+'/notify',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({text,placement})}),
  applyReportAction:(token:string,id:string,action:ReportAction,reason:string)=>requestJson<{report:ReportRecord}>('/api/admin/reports/'+encodeURIComponent(id)+'/action',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action,reason})}),
  requestNewSelfie: (token:string,id:string,reason:string,pauseChat=false,expectedRequestId?:string) => requestJson<{profile:VisitorPublicProfile}>('/api/admin/support/'+encodeURIComponent(id)+'/reupload',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({reason,pauseChat,expectedRequestId})}),

  saveDeclaredArea:(location:LocationDeclaration)=>requestJson<{ok:boolean}>('/api/session/declared-area',{method:'POST',body:JSON.stringify(location)}),
  setTextReviewConsent:(accepted:boolean,entry?:{gender:Gender;localScreenConsent:boolean;adultConfirmed:true;retentionConfirmed:true;location:LocationDeclaration})=>requestJson<{profile:VisitorPublicProfile}>('/api/chat/text-review-consent',{method:'POST',body:JSON.stringify({accepted,version:TEXT_REVIEW_POLICY_VERSION,entry})}),
  getLiveReviewAudit:(token:string)=>requestJson<{audits:LiveTextReviewAudit[]}>('/api/admin/live-review-audit',{headers:{Authorization:'Bearer '+token}}),
  getLiveReview:(roomId:string)=>requestJson<{review:LiveReviewStatus|null}>('/api/chat/live-review?'+new URLSearchParams({roomId})),
  respondLiveReview:(roomId:string,reviewId:string,decision:'stop')=>requestJson<{review:LiveReviewStatus|null}>('/api/chat/live-review',{method:'POST',body:JSON.stringify({roomId,reviewId,decision})}),
  getAdminLiveReview:(token:string,roomId:string)=>requestJson<{review:LiveReviewStatus|null;messages:ChatMessage[];owned:boolean}>('/api/admin/live-rooms/'+encodeURIComponent(roomId)+'/review',{headers:{Authorization:'Bearer '+token}}),
  changeAdminLiveReview:(token:string,roomId:string,action:'request'|'stop',reason?:string)=>requestJson<{review:LiveReviewStatus|null}>('/api/admin/live-rooms/'+encodeURIComponent(roomId)+'/review',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action,reason})}),
  endAdminLiveRoom:(token:string,roomId:string,reason:string)=>requestJson<{ok:boolean}>('/api/admin/live-rooms/'+encodeURIComponent(roomId)+'/end',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({reason})}),
  getCallAccess: (context:{roomId?:string;friendshipId?:string}) => requestJson<{access:CallApprovalView}>('/api/calls/approval?'+new URLSearchParams(context.roomId?{roomId:context.roomId}:{friendshipId:context.friendshipId!})),
  applyCallApproval: (context:{roomId?:string;friendshipId?:string},mode:CallMode) => requestJson<{access:CallApprovalView}>('/api/calls/approval',{method:'POST',body:JSON.stringify({...context,mode})}),
  getAdminCallApprovals: (token:string) => requestJson<{applications:AdminCallApplication[]}>('/api/admin/call-approvals',{headers:{Authorization:'Bearer '+token}}),
  reviewCallApproval: (token:string,id:string,action:'approve'|'deny'|'revoke') => requestJson<{request:AdminCallApplication}>('/api/admin/call-approvals/'+encodeURIComponent(id),{method:'PATCH',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action})}),
  setVerificationPresence:(token:string,tab:string,active:boolean,signal?:AbortSignal)=>requestJson<import('../../shared/types').VerificationEngineStatus>('/api/admin/verification-presence',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({tab,active}),signal}),
  updateVibeProfile:(value:{avatar:Avatar;interests:Interest[]})=>requestJson<{profile:VisitorPublicProfile}>('/api/profile/vibe',{method:'PATCH',body:JSON.stringify(value)}),
  getVerificationStatus: () => requestJson<{ profile: VisitorPublicProfile; automaticVerificationAvailable?:boolean; limitedLobbyAvailable?:boolean; turnstileSiteKey?:string }>('/api/verify/status'),
  getLimitedLobby:(signal?:AbortSignal)=>requestJson<import("../../shared/limited-lobby").LobbySnapshot>("/api/lobby",{signal}),
  sendLobbyPhrase:(phraseId:string,signal?:AbortSignal)=>requestJson<import("../../shared/limited-lobby").LobbySnapshot>("/api/lobby/messages",{method:"POST",body:JSON.stringify({phraseId,acceptedRules:true}),signal}),
  startAutomaticVerification:()=>requestJson<{url:string}>('/api/verify/assurance/start',{method:'POST',body:JSON.stringify({consent:true})}),

  reviewVerification: (idToken: string, visitorId: string, payload: { requestId: string; action: 'approve' | 'reject'; ageAssuranceConfirmed: boolean; reason: string; displayName?: string; gender?: Gender; rejectionReason?: import('../../shared/types').SelfieRejectionReason }) =>
    requestJson<{ profile: VisitorPublicProfile }>(`/api/admin/verifications/${encodeURIComponent(visitorId)}`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${idToken}` }, body: JSON.stringify(payload),
    }),

  renameVisitor: (idToken: string, visitorId: string, displayName: string, gender?: Gender) =>
    requestJson<{ profile: VisitorPublicProfile }>(`/api/admin/visitors/${encodeURIComponent(visitorId)}/name`, {
      method: 'PATCH', headers: { Authorization: `Bearer ${idToken}` }, body: JSON.stringify({displayName,gender}),
    }),

  getChatFeedback:()=>requestJson<{prompts:ChatFeedbackPrompt[]}>('/api/chat/feedback'),
  submitChatFeedback:(id:string,answer:ChatFeedbackAnswer,reason='')=>requestJson<{ok:boolean}>('/api/chat/feedback',{method:'POST',body:JSON.stringify({id,answer,reason})}),

  getIceConfig: (roomId?: string, friendshipId?: string) =>
    requestJson<{iceServers: RTCIceServer[]; iceTransportPolicy: 'relay'; expiresIn: number}>('/api/calls/ice', {method:'POST',body:JSON.stringify({roomId,friendshipId})}),
  getAppeals: () => requestJson<{appeals: SafetyAppeal[]}>('/api/safety/appeals'),
  submitAppeal: (reason: string) => requestJson<{appeal: SafetyAppeal}>('/api/safety/appeals',{method:'POST',body:JSON.stringify({reason})}),
  reviewAppeal: (token: string,id: string,status:'resolved'|'dismissed',note:string) => requestJson<{appeal: SafetyAppeal}>('/api/admin/appeals/'+encodeURIComponent(id),{method:'PATCH',headers:{Authorization:'Bearer '+token},body:JSON.stringify({status,note})}),
  reviewTrust: (token:string,id:string,delta:number,reason:string,expectedScore?:number) => requestJson<{review:TrustReview}>('/api/admin/trust/'+encodeURIComponent(id),{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({delta,reason,expectedScore})}),

  getFriends: () => requestJson<{ friends: FriendSummary[] }>('/api/friends'),

  getFriendMessages: (friendshipId: string) =>
    requestJson<{ messages: FriendMessage[] }>(`/api/friends/${encodeURIComponent(friendshipId)}/messages`),

  removeFriend: (friendshipId: string) =>
    requestJson<{ ok: boolean }>(`/api/friends/${encodeURIComponent(friendshipId)}`, { method: 'DELETE' }),

  submitReport: (payload: {
    reportedId: string;
    reason: string;
    details: string;
    contextType: ContextType;
    roomId?: string | null;
    alsoBlock?: boolean;
  }) =>
    requestJson<{ report: ReportRecord }>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  blockVisitor: (blockedId: string) =>
    requestJson<{ ok: boolean }>('/api/blocks', {
      method: 'POST',
      body: JSON.stringify({ blockedId }),
    }),

  // Admin endpoints (require verified Firebase Auth ID token)
  getAdminDashboard: (idToken: string, signal?:AbortSignal) =>
    requestJson<AdminDashboardData>('/api/admin/dashboard', {
      signal, headers: { Authorization: `Bearer ${idToken}` },
    }).then(snap=>{
      if(!snap||!snap.metrics||typeof snap.generatedAt!=='string'||!Array.isArray(snap.visitors)||!Array.isArray(snap.verificationRequests))throw new ApiError('Invalid admin dashboard response.',502,'ADMIN_RESPONSE_INVALID');
      return snap;
    }),

  refreshTurnUsage: (idToken: string) => requestJson<{turnBudget: TurnBudgetStatus}>('/api/admin/usage/refresh',{method:'POST',headers:{Authorization:'Bearer '+idToken}}),

  applyRestriction: (
    idToken: string,
    payload: { visitorId: string; action: RestrictionAction; reason: string }
  ) =>
    requestJson<{ restriction: RestrictionRecord }>('/api/admin/restrictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(payload),
    }),

  removeVisitor: (idToken: string, visitorId: string) =>
    requestJson<{ ok: boolean; visitorId: string; displayHandle: string | null }>(
      `/api/admin/visitors/${encodeURIComponent(visitorId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${idToken}` },
      }
    ),

  fetchVisitorPhotoBlob: async (idToken: string, visitorId: string, requestId?: string): Promise<string | null> => {
    const url=`/api/admin/visitors/${encodeURIComponent(visitorId)}/photo${requestId ? `?requestId=${encodeURIComponent(requestId)}` : ''}`;
    checkAdminCooldown(url);
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${idToken}`,
        'X-Requested-With': 'VibeMatch',
      },
      credentials: 'include',
    });
    if (resp.status===404) return null;
    if (!resp.ok) throw responseError(url,resp,await resp.json().catch(()=>({})));
    const blob = await resp.blob();
    return URL.createObjectURL(blob);
  },

  updateReport: (idToken: string, reportId: string, status: ReportStatus, resolutionNote: string) =>
    requestJson<{ report: ReportRecord }>(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ status, resolutionNote }),
    }),

  updateConfig: (idToken: string, patch: Partial<PlatformConfig>) =>
    requestJson<{ config: PlatformConfig }>('/api/admin/config', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(patch),
    }),

  addRule: (
    idToken: string,
    rule: Omit<CustomModerationRule, 'id' | 'createdAt'>
  ) =>
    requestJson<{ rule: CustomModerationRule }>('/api/admin/rules', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(rule),
    }),

  toggleRule: (idToken: string, ruleId: string, enabled: boolean) =>
    requestJson<{ rule: CustomModerationRule }>(`/api/admin/rules/${encodeURIComponent(ruleId)}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ enabled }),
    }),

  deleteRule: (idToken: string, ruleId: string) =>
    requestJson<{ ok: boolean }>(`/api/admin/rules/${encodeURIComponent(ruleId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    }),
};
