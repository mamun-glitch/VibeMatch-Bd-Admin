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

export class ApiError extends Error {constructor(message:string,public status:number,public code?:string,public retryAfterMs?:number){super(message);this.name="ApiError";}}

// Shared across admin panels in this tab, including photo downloads. Honor
// Retry-After without resending mutations or creating an automatic retry storm.
let adminCooldownUntil=0;
function checkAdminCooldown(url:string){
  if(!url.startsWith('/api/admin/'))return;
  const remaining=adminCooldownUntil-Date.now();
  if(remaining>0)throw new ApiError('Admin sync is temporarily paused. Please wait for automatic recovery.',429,'RATE_LIMITED',remaining);
}
function responseError(url:string,resp:Response,data:{error?:string;code?:string;retryAfter?:number}){
  const delay=retryAfterMs(resp.headers.get('Retry-After'),data.retryAfter);
  if(url.startsWith('/api/admin/')&&(resp.status===429||resp.status===503)){
    adminCooldownUntil=Math.max(adminCooldownUntil,Date.now()+Math.max(1000,delay??15000));
  }
  return new ApiError(data.error||`Request failed (${resp.status})`,resp.status,data.code,delay);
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
  const data = (await resp.json().catch(() => ({}))) as T & { error?: string;code?:string;retryAfter?:number };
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

export const api = {
  getPublicStats: () => requestJson<PublicStats>('/api/stats/public'),

  bootstrapSession: () => {
    const timezone = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return undefined;
      }
    })();
    return requestJson<BootstrapResponse>('/api/session/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ timezone }),
    });
  },

  getWsTicket: () => requestJson<{ wsTicket: string }>('/api/session/ws-ticket', { method: 'POST' }),

  verifySelfie: (gender: Gender, imageDataUrl: string) =>
    requestJson<{ profile: VisitorPublicProfile }>('/api/verify/selfie', {
      method: 'POST',
      body: JSON.stringify({ gender, imageDataUrl, consentConfirmed: true, retentionConsentConfirmed: true }),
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
  archiveReports:(token:string,ids:string[],archive:boolean)=>requestJson<{ok:boolean}>('/api/admin/reports/archive',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({ids,archive})}),
  notifyReportReporter:(token:string,id:string,text:string,placement:NoticePlacement='popup')=>requestJson<{ok:boolean}>('/api/admin/reports/'+encodeURIComponent(id)+'/notify',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({text,placement})}),
  applyReportAction:(token:string,id:string,action:ReportAction,reason:string)=>requestJson<{report:ReportRecord}>('/api/admin/reports/'+encodeURIComponent(id)+'/action',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action,reason})}),
  requestNewSelfie: (token:string,id:string,reason:string,pauseChat=false) => requestJson<{profile:VisitorPublicProfile}>('/api/admin/support/'+encodeURIComponent(id)+'/reupload',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({reason,pauseChat})}),

  setTextReviewConsent:(accepted:boolean)=>requestJson<{profile:VisitorPublicProfile}>('/api/chat/text-review-consent',{method:'POST',body:JSON.stringify({accepted,version:TEXT_REVIEW_POLICY_VERSION})}),
  getLiveReviewAudit:(token:string)=>requestJson<{audits:LiveTextReviewAudit[]}>('/api/admin/live-review-audit',{headers:{Authorization:'Bearer '+token}}),
  getLiveReview:(roomId:string)=>requestJson<{review:LiveReviewStatus|null}>('/api/chat/live-review?'+new URLSearchParams({roomId})),
  respondLiveReview:(roomId:string,reviewId:string,decision:'stop')=>requestJson<{review:LiveReviewStatus|null}>('/api/chat/live-review',{method:'POST',body:JSON.stringify({roomId,reviewId,decision})}),
  getAdminLiveReview:(token:string,roomId:string)=>requestJson<{review:LiveReviewStatus|null;messages:ChatMessage[];owned:boolean}>('/api/admin/live-rooms/'+encodeURIComponent(roomId)+'/review',{headers:{Authorization:'Bearer '+token}}),
  changeAdminLiveReview:(token:string,roomId:string,action:'request'|'stop',reason?:string)=>requestJson<{review:LiveReviewStatus|null}>('/api/admin/live-rooms/'+encodeURIComponent(roomId)+'/review',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action,reason})}),
  endAdminLiveRoom:(token:string,roomId:string,reason:string)=>requestJson<{ok:boolean}>('/api/admin/live-rooms/'+encodeURIComponent(roomId)+'/end',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({reason})}),
  getCallAccess: (context:{roomId?:string;friendshipId?:string}) => requestJson<{access:CallApprovalView}>('/api/calls/approval?'+new URLSearchParams(context as Record<string,string>)),
  applyCallApproval: (context:{roomId?:string;friendshipId?:string},mode:CallMode) => requestJson<{access:CallApprovalView}>('/api/calls/approval',{method:'POST',body:JSON.stringify({...context,mode})}),
  getAdminCallApprovals: (token:string) => requestJson<{applications:AdminCallApplication[]}>('/api/admin/call-approvals',{headers:{Authorization:'Bearer '+token}}),
  reviewCallApproval: (token:string,id:string,action:'approve'|'deny'|'revoke') => requestJson<{request:AdminCallApplication}>('/api/admin/call-approvals/'+encodeURIComponent(id),{method:'PATCH',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action})}),
  getVerificationStatus: () => requestJson<{ profile: VisitorPublicProfile }>('/api/verify/status'),

  reviewVerification: (idToken: string, visitorId: string, payload: { requestId: string; action: 'approve' | 'reject'; ageAssuranceConfirmed: boolean; reason: string; displayName?: string; gender?: Gender }) =>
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
