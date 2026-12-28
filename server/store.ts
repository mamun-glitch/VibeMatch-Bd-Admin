import {advanceReceipts,type Avatar,type Interest} from '../shared/experience';
import {platformClosed,reportPriority,type PublicBadge,type ManualBadge,type BadgeHistory,type Announcement,type AdminAudit,type ManagedAdminGrant,type AdminAccessEvent} from '../shared/control.ts';
import { adStatus, MAX_ADS, MAX_ACTIVE_ADS, type Advertisement, type AdvertisementAction, type PublicAdvertisement, type AdCreative } from '../shared/advertisement.ts';
import { UNKNOWN_COUNTRY } from './geo.ts';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { displayNameKey, isValidDisplayName, normalizeDisplayName } from '../shared/display-name.ts';
import { TEXT_REVIEW_POLICY_VERSION } from '../shared/types.ts';
import type {DeclaredArea, LocationDeclaration} from '../shared/declared-area.ts';
import type {
  ActiveRoomSummary, LiveTextReviewAudit,
  AdminSupportMessage,
  AdminSupportThread,
  CallMode,
  CallApplication,
  AdminCallApplication,
  AdminVisitorRecord, AdminArea,
  ContextType,
  CountryInfo,
  CustomModerationRule,
  FriendMessage,
  Gender,
  ChatFeedbackPrompt, ChatFeedbackAnswer,
  LiveSpectatorRecord,
  ManualVerificationRequest,
  SafetyAppeal,
  TrustReview, VisitorNotice, NoticePlacement,
  VerificationStatus, SelfieScreen, SelfieRejectionReason,
  ModerationCategory,
  ModerationLogRecord,
  ModerationSeverity,
  PlatformConfig,
  ReportRecord, ReportActionEntry, ReportVisitorProfile,
  ReportStatus,
  RestrictionAction,
  RestrictionRecord,
  VisitorLiveStatus,
} from '../shared/types.ts';

export interface StoredVisitor {
  avatar?:Avatar; interests?:Interest[]; lastOnlineAt?:string;
  visitorId: string;
  textReviewConsentVersion?:string;
  declaredArea?:DeclaredArea;
  entryAcceptance?:{gender:Gender;localScreenConsent:boolean;acceptedAt:string};
  textReviewConsentAt?:string;
  displayHandle: string;
  displayNameAssignedAt?: string;
  displayNameAssignedBy?: string;
  gender: Gender | null;
  declaredGender?: Gender;
  genderUpdatedAt?: string;
  genderUpdatedBy?: string;
  country: CountryInfo;
  verified: boolean;
  trustScore?: number;
  verificationAgeEstimate: string | null;
  verificationConfidence: 'high' | 'medium' | 'low' | null;
  verificationNote: string | null;
  verificationStatus?: VerificationStatus;
  provisionalChatAllowed?: boolean;
  verificationRejectionReason?: SelfieRejectionReason;
  verificationHold?: boolean;
  reuploadKeepsText?: boolean;
  // Hash of a superseded image to reject exact byte-for-byte reuploads; not facial recognition.
  previousSelfieDigest?: string;
  provisionalNameAssigned?: boolean;
  verificationRequestId?: string;
  selfieScreen?: SelfieScreen;
  localScreenConsent?: boolean;
  assuranceExpiresAt?: number;
  verificationSubmittedAt?: string;
  verificationReviewedAt?: string | null;
  verificationReviewedBy?: string | null;
  verificationPhotoExt?: 'jpg' | 'png' | 'webp' | null;
  verificationPhotoRetentionConsent?: boolean;
  verifiedAt: string | null;
  createdAt: string;
  lastSeenAt: string;
  permanentBan: boolean;
  bannedUntil: string | null;
  banReason: string | null;
  warningCount: number;
  violationCount: number;
  totalMatches: number;
  totalMessages: number;
}

export interface StoredFriendRequest {
  fromId: string;
  toId: string;
  roomId: string;
  createdAt: string;
}

export interface StoredFriendship {
  id: string;
  userA: string;
  userB: string;
  createdAt: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
}

export interface StoredBlock {
  blockerId: string;
  blockedId: string;
  createdAt: string;
}

export interface HourlyBucket {
  hourKey: string; // e.g. "2026-12-19T14"
  label: string;   // e.g. "14:00"
  matches: number;
  messages: number;
  blocked: number;
}

interface PersistedSchema {
  version: number;
  visitors: Record<string, StoredVisitor>;
  friendRequests: StoredFriendRequest[];
  friendships: Record<string, StoredFriendship>;
  friendMessages: Record<string, FriendMessage[]>;
  supportMessages: Record<string, Array<AdminSupportMessage & { adminUid?: string;messageSessionId?:string }>>;
  visitorNotices: Record<string,Array<VisitorNotice & {messageSessionId?:string}>>;
  callPairs: Record<string,{sessionId?:string;userA:string;userB:string;countA:number;countB:number;exchanges?:number;pendingSender?:string;voice?:CallApplication;video?:CallApplication}>;
  blocks: StoredBlock[];
  reports: ReportRecord[];
  chatFeedback: Record<string, ChatFeedbackPrompt & {visitorId:string;peerId:string;answer?:ChatFeedbackAnswer}>;
  moderationLogs: ModerationLogRecord[];
  restrictions: RestrictionRecord[];
  customRules: CustomModerationRule[];
  appeals: SafetyAppeal[];
  trustReviews: TrustReview[];
  liveTextReviewAudits: LiveTextReviewAudit[];
  advertisements: Advertisement[];
  adViewers:Record<string,Record<string,number>>;
  manualBadges:Record<string,PublicBadge[]>;
  badgeHistory:BadgeHistory[];
  announcements:Announcement[];
  adminAudit:AdminAudit[];
  managedAdmins:Record<string,ManagedAdminGrant>;
  adminAccessHistory:AdminAccessEvent[];
  adminPasswordAttempts:{keyId:string;windowStartedAt:number;attempts:number;lockedUntil:number}|null;
  removedVisitorRecovery:Record<string,'removed'|'blocked'|'allowed'|'used'>;
  config: PlatformConfig;
  analytics: {
    totalMatches: number;
    totalMessagesSent: number;
    totalMessagesBlocked: number;
    totalVoiceCalls: number;
    totalVideoCalls: number;
    totalVerificationsPassed: number;
    totalVerificationsRejected: number;
    feedbackYes: number;
    feedbackNo: number;
    hourly: HourlyBucket[];
  };
}

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const STORE_PATH = path.join(DATA_DIR, 'vibematch-store.json');
const PHOTOS_DIR = path.join(DATA_DIR, 'verification-photos');
const PHOTO_KEY_PATH = path.join(DATA_DIR, 'verification-photo.key');
const PHOTO_MAGIC = Buffer.from('VMF1');
type PhotoExt = 'jpg' | 'png' | 'webp';
const PHOTO_EXTS: PhotoExt[] = ['jpg', 'png', 'webp'];

const SAFE_VISITOR_ID = /^vm_[a-f0-9]{8,32}$/;

const DEFAULT_CONFIG: PlatformConfig = {
  verificationMode: 'hybrid',
  limitedLobbyEnabled: true,
  gameTicTacToe:true,gameRockPaperScissors:true,gameLudo:true,watchTogether:true,vibeMateProEnabled:false,
  turnWarningGB: 700,
  turnCutoffGB: 800,
  turnBudgetPaused: false,
  maxConcurrentCalls: 5,
  maxCallMinutes: 30,
  strictness: 'strict',
  voiceModerationEnabled: false,
  videoFrameCheckEnabled: false,
  voiceCallsEnabled: false,
  videoCallsEnabled: false,
  autoSuspendThreshold: 5,
  maintenanceMode: false, matchingPaused:false,newEntryDisabled:false,textChatDisabled:false,publicShutdown:false,maintenanceWindow:null,supplementalPolicy:"",
  welcomeNotice: 'Welcome to VibeMatch BD. Keep conversations respectful and never share personal contact information.',
  updatedAt: new Date().toISOString(),
};

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function createEmptyStore(): PersistedSchema {
  return {
    version: 1,
    visitors: {},
    friendRequests: [],
    friendships: {},
    friendMessages: {},
    supportMessages: {},
    visitorNotices: {},
    callPairs: {},
    blocks: [],
    reports: [],
    chatFeedback: {},
    moderationLogs: [],
    restrictions: [],
    appeals: [],
    trustReviews: [],
    liveTextReviewAudits: [],
    advertisements: [],
    adViewers:{},manualBadges:{},badgeHistory:[],announcements:[],adminAudit:[],managedAdmins:{},adminAccessHistory:[],adminPasswordAttempts:null,removedVisitorRecovery:{},
    customRules: [
      {
        id: 'rule_whatsapp_evasion',
        phrase: 'green app',
        language: 'en',
        category: 'evasion',
        severity: 'high',
        enabled: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'rule_bd_number_word',
        phrase: 'শূন্য এক সাত',
        language: 'bn',
        category: 'contact_info',
        severity: 'critical',
        enabled: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'rule_banglish_inbox',
        phrase: 'fb te aso',
        language: 'banglish',
        category: 'contact_info',
        severity: 'high',
        enabled: true,
        createdAt: new Date().toISOString(),
      },
    ],
    config: { ...DEFAULT_CONFIG },
    analytics: {
      totalMatches: 0,
      totalMessagesSent: 0,
      totalMessagesBlocked: 0,
      totalVoiceCalls: 0,
      totalVideoCalls: 0,
      totalVerificationsPassed: 0,
      totalVerificationsRejected: 0,
      feedbackYes: 0,
      feedbackNo: 0,
      hourly: [],
    },
  };
}

class DurableStore {
  private data: PersistedSchema;
  // Identity and moderation are durable; the visitor-facing admin inbox is not.
  // A fresh bootstrap replaces this visit's message scope, without deleting history.
  private messageSessions=new Map<string,string>();
  // Admin-only recent coarse network area. No new durable location history.
  private adminAreas=new Map<string,{area:AdminArea;countryCode:string;expiresAt:number}>();
  public setAdminArea(id:string,countryCode:string,area?:Pick<AdminArea,'name'|'source'>){
    this.adminAreas.delete(id);
    if(!area||this.getVisitor(id)?.country.code!==countryCode)return;
    const now=Date.now();
    if(this.adminAreas.size>=5000)this.adminAreas.delete(this.adminAreas.keys().next().value!);
    this.adminAreas.set(id,{countryCode,area:{...area,observedAt:new Date(now).toISOString()},expiresAt:now+24*60*60_000});
  }
  public getAdminArea(id:string):AdminArea|undefined{
    const record=this.adminAreas.get(id);
    if(!record)return undefined;
    if(record.expiresAt<=Date.now()||this.getVisitor(id)?.country.code!==record.countryCode){this.adminAreas.delete(id);return undefined;}
    return record.area;
  }

  public startVisitorMessageSession(id:string){
    this.messageSessions.set(id,generateId('visitmsg'));
  }
  public ensureVisitorMessageSession(id:string){
    if(!this.messageSessions.has(id))this.startVisitorMessageSession(id);
  }
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  private db: DatabaseSync;
  private photoKey: Buffer | null = null;
  constructor() {
    fs.mkdirSync(DATA_DIR, {recursive:true,mode:0o700});
    const sqlitePath=path.join(DATA_DIR,'vibematch.sqlite');
    this.db=new DatabaseSync(sqlitePath);
    fs.chmodSync(sqlitePath,0o600);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), snapshot TEXT NOT NULL)');
    this.data = this.load();
  }
  private load(): PersistedSchema {
    const row=this.db.prepare('SELECT snapshot FROM state WHERE id=1').get() as {snapshot:string}|undefined;
    const raw=row?.snapshot ?? (fs.existsSync(STORE_PATH)? fs.readFileSync(STORE_PATH,'utf8') : null);
    if (!raw) {const fresh=createEmptyStore();this.flushSync(fresh);return fresh;}
    const parsed=JSON.parse(raw) as Partial<PersistedSchema>;
    if(parsed.version!==1) throw new Error('Unsupported database version. Restore or migrate before starting.');
    const data:PersistedSchema={...createEmptyStore(),...parsed,config:{...DEFAULT_CONFIG,...parsed.config,voiceModerationEnabled:false,videoFrameCheckEnabled:false},analytics:{...createEmptyStore().analytics,...parsed.analytics}};
    // Rooms are process-local: unfinished reviews ended at restart.
    for(const audit of data.liveTextReviewAudits)if(!audit.endedAt){audit.endedAt=new Date().toISOString();audit.endReason='Server restarted';}
    // Never infer manual approval from legacy verified flags.
    for (const v of Object.values(data.visitors)) {
      if(!v.country||v.country.source==='unknown'||v.country.code==='UN')v.country={...UNKNOWN_COUNTRY};
      if(!v.displayNameAssignedAt&&!v.displayNameAssignedBy)v.displayHandle='VibeMate';
      const consent=v.textReviewConsentVersion===TEXT_REVIEW_POLICY_VERSION;
      const banned=v.permanentBan||Date.parse(v.bannedUntil||'')>Date.now();
      if(v.verificationStatus==='pending'&&v.verificationRequestId&&v.verificationPhotoRetentionConsent&&consent&&!banned)v.provisionalChatAllowed=true;
      if (v.verificationStatus === 'approved' && v.verified && v.verificationReviewedBy && v.verificationReviewedAt) {
        v.reuploadKeepsText = false;
        continue;
      }
      if (!v.verificationStatus || v.verificationStatus === 'approved') v.verificationStatus = 'not_submitted';
      v.verified = false;
      v.verifiedAt = null;
      v.reuploadKeepsText = false;
      if (v.verificationStatus === 'reupload_required') v.verificationHold = true;
    }
    this.flushSync(data);
    return data;
  }
  private scheduleSave() {
    // Persist each change transactionally. Single-server architecture; no replicas.
    this.flushSync(this.data);
  }
  private flushSync(snapshot: PersistedSchema) {
    this.db.prepare('INSERT INTO state(id,snapshot) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot').run(JSON.stringify(snapshot));
  }
  public hasTextReviewConsent(visitorId:string):boolean{return this.getVisitor(visitorId)?.textReviewConsentVersion===TEXT_REVIEW_POLICY_VERSION;}
  public setTextReviewConsent(visitorId:string,accept:boolean,entry?:{gender:Gender;localScreenConsent:boolean;location:LocationDeclaration}):boolean {
    const v=this.getVisitor(visitorId);if(!v)return false;
    if(accept===this.hasTextReviewConsent(visitorId)&&!entry)return true;
    if(accept){v.textReviewConsentVersion=TEXT_REVIEW_POLICY_VERSION;v.textReviewConsentAt=new Date().toISOString();if(entry){v.entryAcceptance={gender:entry.gender,localScreenConsent:entry.localScreenConsent,acceptedAt:new Date().toISOString()};v.declaredArea={...entry.location,reportedAt:new Date().toISOString()};}}
    else {delete v.textReviewConsentVersion;delete v.textReviewConsentAt;delete v.entryAcceptance;delete v.declaredArea;}
    this.flushSync(this.data);return true;
  }
  public setDeclaredArea(id:string,location:LocationDeclaration):boolean {
    const v=this.getVisitor(id);if(!v||!this.hasTextReviewConsent(id))return false;
    v.declaredArea={...location,reportedAt:new Date().toISOString()};this.flushSync(this.data);return true;
  }
  public recordLiveTextReview(audit:LiveTextReviewAudit){this.data.liveTextReviewAudits.unshift(audit);if(this.data.liveTextReviewAudits.length>1000)this.data.liveTextReviewAudits.length=1000;this.flushSync(this.data);}
  public finishLiveTextReview(id:string,reason:string){const a=this.data.liveTextReviewAudits.find(r=>r.id===id);if(a&&!a.endedAt){a.endedAt=new Date().toISOString();a.endReason=reason;this.flushSync(this.data);}}
  public getLiveTextReviewAudits():LiveTextReviewAudit[]{return this.data.liveTextReviewAudits.slice(0,100);}
  private appendVisitorNotice(id:string,notice:Omit<VisitorNotice,'id'|'createdAt'>):VisitorNotice {
    const item:VisitorNotice={...notice,id:generateId('notice'),createdAt:new Date().toISOString()};
    const list=this.data.visitorNotices[id]||(this.data.visitorNotices[id]=[]);
    const scoped=!!notice.messageId||notice.kind==='message'||notice.kind==='warning';
    const messageSessionId=scoped?this.messageSessions.get(id):undefined;
    list.push({...item,...(messageSessionId?{messageSessionId}:{})});
    if(list.length>100)list.splice(0,list.length-100);
    return item;
  }
  public addVisitorNotice(id:string,notice:Omit<VisitorNotice,'id'|'createdAt'>):VisitorNotice|null {
    if(!this.getVisitor(id))return null;
    const item=this.appendVisitorNotice(id,notice);this.flushSync(this.data);return item;
  }
  public getVisitorNotices(id:string):VisitorNotice[]{
    const session=this.messageSessions.get(id);
    return (this.data.visitorNotices[id]||[])
      .filter(n=>n.kind!=='reward')
      .filter(n=>(!n.messageId&&n.kind!=='message'&&n.kind!=='warning')||!!session&&n.messageSessionId===session)
      .map(({messageSessionId:_,...notice})=>notice);
  }
  public dismissVisitorNotice(id:string,noticeId:string){
    this.data.visitorNotices[id]=(this.data.visitorNotices[id]||[]).filter(n=>n.id!==noticeId);this.flushSync(this.data);
  }
  private appendTrustReview(visitorId:string,delta:number,reason:string,reviewer:string,source?:TrustReview['source'],rewardKey?:string):TrustReview|null {
    const v=this.getVisitor(visitorId);if(!v?.verified||v.verificationStatus!=='approved')return null;
    const previousScore=this.getTrustScore(visitorId);
    v.trustScore=Math.max(0,Math.min(100,previousScore+delta));
    const record:TrustReview={id:generateId('tr'),visitorId,delta,previousScore,appliedDelta:v.trustScore-previousScore,score:v.trustScore,reason,reviewer,...(source?{source,rewardKey}:{}),createdAt:new Date().toISOString()};
    this.data.trustReviews.unshift(record);
    const actual=record.appliedDelta??0;
    if(!source)this.appendVisitorNotice(visitorId,{kind:'trust',placement:'top',title:'Admin updated your trust',text:reason,delta:actual,score:record.score});
    return record;
  }
  public getDurationReward(visitorId:string,key:string):TrustReview|undefined {
    return this.data.trustReviews.find(r=>r.visitorId===visitorId&&r.source==='duration'&&r.rewardKey==='duration:'+key);
  }
  public rewardConversation(a:string,b:string,key:string):TrustReview[]{
    if(a===b||this.isBlockedEitherWay(a,b)||![a,b].every(id=>this.getVisitor(id)?.verified&&this.getVisitor(id)?.verificationStatus==='approved'&&!this.getVisitor(id)?.verificationHold&&this.getTrustScore(id)>=40&&!this.isVisitorBanned(id).banned))return [];
    const rewardKey='duration:'+key;
    if(this.data.trustReviews.some(r=>r.rewardKey===rewardKey))return [];
    const rewards=[a,b].flatMap(id=>{const r=this.appendTrustReview(id,10,'10 minutes of reciprocal conversation','VibeMatch Rewards','duration',rewardKey);return r?[r]:[];});
    this.flushSync(this.data);return rewards;
  }
  public getTrustScore(visitorId:string):number {
    const v=this.getVisitor(visitorId); return v?.verified||v?.provisionalChatAllowed ? Math.max(0,Math.min(100,v.trustScore ?? 50)) : 0;
  }
  public reviewTrust(visitorId:string,delta:number,reason:string,reviewer:string):TrustReview|null {
    const v=this.getVisitor(visitorId); if(!v?.verified||v.verificationStatus!=='approved'||!Number.isInteger(delta)||delta===0||Math.abs(delta)>100||reason.trim().length<5||reason.length>500)return null;
    const record=this.appendTrustReview(visitorId,delta,reason.trim(),reviewer);
    if(record)this.scheduleSave();return record;
  }
  public addAppeal(visitorId:string,reason:string):SafetyAppeal|null {
    if(this.data.appeals.some(a=>a.visitorId===visitorId && a.status==='open'))return null;
    const result:SafetyAppeal={id:generateId('ap'),visitorId,reason,status:'open',note:'',createdAt:new Date().toISOString()};
    this.data.appeals.unshift(result);this.scheduleSave();return result;
  }
  public visitorAppeals(visitorId:string){return this.data.appeals.filter(a=>a.visitorId===visitorId);}
  public reviewAppeal(id:string,status:'resolved'|'dismissed',note:string,reviewer:string){
    const a=this.data.appeals.find(x=>x.id===id && x.status==='open');if(!a)return null;
    a.status=status;a.note=note;a.reviewedBy=reviewer;this.scheduleSave();return a;
  }

  public close(){this.db.close();}
  public getAdvertisements():Advertisement[]{return [...this.data.advertisements].sort((a,b)=>b.updatedAt-a.updatedAt);}
  public activeAdvertisements(now=Date.now()):PublicAdvertisement[]{
    if(platformClosed(this.data.config))return [];
    return this.getAdvertisements().filter(ad=>adStatus(ad,now)==='active').map(({id,title,message,endsAt,media,destination})=>({id,title,message,endsAt,...(media?{media}:{}),...(destination?{destination}:{})}));
  }
  public createAdvertisement(title:string,message:string,durationMinutes:number,now=Date.now(),startsAt=now,creative:AdCreative={}){
    if(this.data.advertisements.length>=MAX_ADS||this.data.advertisements.filter(a=>['active','scheduled','paused'].includes(adStatus(a,now))).length>=MAX_ACTIVE_ADS)return null;
    const ad:Advertisement={id:generateId('ad'),title,message,createdAt:now,updatedAt:now,startsAt,endsAt:startsAt+durationMinutes*60_000,stoppedAt:null,impressions:0,uniqueReach:0,clicks:0,mediaViews:0,...(creative.media?{media:creative.media}:{}),...(creative.destination?{destination:creative.destination}:{})};
    this.data.advertisements.unshift(ad);this.flushSync(this.data);return ad;
  }
  public changeAdvertisement(id:string,action:AdvertisementAction,now=Date.now()){
    const ad=this.data.advertisements.find(a=>a.id===id);if(!ad)return null;
    if(action.action==='edit'){ad.title=action.title;ad.message=action.message;if(action.media!==undefined){if(action.media)ad.media=action.media;else delete ad.media;}if(action.destination!==undefined){if(action.destination)ad.destination=action.destination;else delete ad.destination;}}
    else if(action.action==='stop'){if(ad.stoppedAt===null)ad.stoppedAt=now;delete ad.pausedRemainingMs;}
    else if(action.action==='pause'){if(adStatus(ad,now)!=='active')return null;ad.pausedRemainingMs=ad.endsAt-now;}
    else if(action.action==='resume'){if(adStatus(ad,now)!=='paused')return null;ad.startsAt=now;ad.endsAt=now+ad.pausedRemainingMs!;delete ad.pausedRemainingMs;}
    else if(action.action==='publish'){
      if(this.data.advertisements.filter(a=>a.id!==id&&['active','scheduled','paused'].includes(adStatus(a,now))).length>=MAX_ACTIVE_ADS)return null;
      ad.startsAt=action.startsAt||now;ad.endsAt=ad.startsAt+action.durationMinutes*60_000;ad.stoppedAt=null;delete ad.pausedRemainingMs;
    }
    ad.updatedAt=now;this.flushSync(this.data);return ad;
  }
  public deleteAdvertisement(id:string){
    const index=this.data.advertisements.findIndex(a=>a.id===id);if(index<0)return false;
    this.data.advertisements.splice(index,1);delete this.data.adViewers[id];this.flushSync(this.data);return true;
  }

  public recordAdImpression(id:string,visitorId:string,now=Date.now()){
    const ad=this.data.advertisements.find(a=>a.id===id);
    if(!ad||platformClosed(this.data.config)||adStatus(ad,now)!=='active'||!this.getVisitor(visitorId))return false;
    const key=crypto.createHash('sha256').update(id+':'+visitorId).digest('hex');
    const viewers=this.data.adViewers[id]||(this.data.adViewers[id]={});
    if(viewers[key]!==undefined&&now-viewers[key]<60_000)return false;
    // Bounded campaign-specific browser counters, no cross-campaign profile.
    if(viewers[key]===undefined){if(Object.keys(viewers).length>=10000)return false;ad.uniqueReach=(ad.uniqueReach||0)+1;}
    viewers[key]=now;ad.impressions=(ad.impressions||0)+1;this.scheduleSave();return true;
  }
  public recordAdInteraction(id:string,visitorId:string,kind:'click'|'media',now=Date.now()){
    const ad=this.data.advertisements.find(a=>a.id===id);
    if(!ad||platformClosed(this.data.config)||adStatus(ad,now)!=='active'||!this.getVisitor(visitorId)||(kind==='click'?!ad.destination:!ad.media))return false;
    if(kind==='click')ad.clicks=(ad.clicks||0)+1;else ad.mediaViews=(ad.mediaViews||0)+1;
    this.scheduleSave();return true;
  }
  public badgesFor(id:string,now=Date.now()):PublicBadge[]{
    const v=this.getVisitor(id);
    if(!v?.verified||v.verificationStatus!=='approved'||v.verificationHold||this.isVisitorBanned(id).banned)return [];
    const badges:PublicBadge[]=[{name:'Verified',expiresAt:null,source:'earned'}];
    const score=this.getTrustScore(id);
    if(score>=80)badges.push({name:'Trusted',expiresAt:null,source:'earned'});
    if(score>=95)badges.push({name:'Elite',expiresAt:null,source:'earned'});
    if(score>=60&&this.data.trustReviews.filter(r=>r.visitorId===id&&r.source==='positive_feedback').length>=3)badges.push({name:'Friendly',expiresAt:null,source:'earned'});
    for(const b of this.data.manualBadges[id]||[])if((b.expiresAt===null||b.expiresAt>now)&&!badges.some(x=>x.name===b.name))badges.push(b);
    return badges;
  }
  public changeBadge(id:string,name:ManualBadge,action:'assign'|'remove',expiresAt:number|null,by:string){
    const visitor=this.getVisitor(id),now=Date.now();
    if(!visitor||(action==='assign'&&!this.badgesFor(id,now).some(b=>b.name==='Verified')))return null;
    const previous=this.data.manualBadges[id]||[];
    const existing=previous.find(b=>b.name===name);
    const active=!!existing&&(existing.expiresAt===null||existing.expiresAt>now);
    const list=previous.filter(b=>b.name!==name);
    if(action==='assign')list.push({name,source:'admin',expiresAt});
    const awarded=action==='assign'&&!active;
    const changed=action==='assign'?(!active||existing!.expiresAt!==expiresAt):!!existing;
    if(changed){
      this.data.manualBadges[id]=list;
      this.data.badgeHistory.unshift({visitorId:id,name,action,at:now,by,expiresAt:action==='assign'?expiresAt:null});
      this.data.badgeHistory=this.data.badgeHistory.slice(0,1000);
      // Persist assignment atomically in the same store snapshot.
      this.flushSync(this.data);
    }
    return {awarded,changed,manualBadges:list.filter(b=>b.expiresAt===null||b.expiresAt>now)};
  }
  public badgeOverview(){return Object.fromEntries(Object.keys(this.data.manualBadges).filter(id=>this.getVisitor(id)).map(id=>[id,(this.data.manualBadges[id]||[]).filter(b=>b.expiresAt===null||b.expiresAt>Date.now())]));}
  public getBadgeHistory(){return this.data.badgeHistory.slice(0,250);}
  public getAnnouncements(){return this.data.announcements.slice().sort((a,b)=>b.startsAt-a.startsAt);}
  public activeAnnouncements(now=Date.now()){return this.getAnnouncements().filter(a=>a.startsAt<=now&&a.endsAt>now).sort((a,b)=>Number(b.emergency)-Number(a.emergency));}
  public addAnnouncement(value:Omit<Announcement,'id'>){if(this.data.announcements.length>=100)return null;const a={id:generateId('ann'),...value};this.data.announcements.push(a);this.scheduleSave();return a;}
  public removeAnnouncement(id:string){this.data.announcements=this.data.announcements.filter(a=>a.id!==id);this.scheduleSave();}
  public clearAnnouncements(){
    const previous=this.data.announcements;
    this.data.announcements=[];
    try{this.flushSync(this.data);}catch(error){this.data.announcements=previous;throw error;}
    return previous.length;
  }
  public appendAdminAudit(entry:AdminAudit){this.data.adminAudit.unshift(entry);this.data.adminAudit=this.data.adminAudit.slice(0,1000);this.scheduleSave();}
  public getAdminAudit(){return this.data.adminAudit;}
  public hasManagedAdmin(email:string):boolean{
    return Object.hasOwn(this.data.managedAdmins,email.trim().toLowerCase());
  }
  public getManagedAdmins():ManagedAdminGrant[]{return Object.values(this.data.managedAdmins);}
  public getAdminAccessHistory():AdminAccessEvent[]{return this.data.adminAccessHistory.slice(0,100);}
  // Reserve before the asynchronous password check, including concurrent
  // attempts. Persist the lockout so restarting the service cannot reset it.
  public reserveAdminPasswordAttempt(keyId:string):{allowed:boolean;retryAfter:number}{
    const now=Date.now(),windowMs=15*60_000;
    const previous=this.data.adminPasswordAttempts;
    let state=previous&&previous.keyId===keyId?previous:null;
    if(state&&state.lockedUntil>now)return {allowed:false,retryAfter:Math.ceil((state.lockedUntil-now)/1000)};
    if(!state||now-state.windowStartedAt>=windowMs||state.lockedUntil>0){
      state={keyId,windowStartedAt:now,attempts:0,lockedUntil:0};
    }
    const next={...state,attempts:state.attempts+1};
    if(next.attempts>=5)next.lockedUntil=now+windowMs;
    this.data.adminPasswordAttempts=next;
    try{this.scheduleSave();}catch(error){this.data.adminPasswordAttempts=previous;throw error;}
    return {allowed:true,retryAfter:0};
  }
  public clearAdminPasswordAttempts(keyId:string){
    const previous=this.data.adminPasswordAttempts;
    if(previous?.keyId!==keyId)return;
    this.data.adminPasswordAttempts=null;
    try{this.scheduleSave();}catch(error){this.data.adminPasswordAttempts=previous;throw error;}
  }

  public grantAdmin(email:string,by:string):boolean{
    if(this.hasManagedAdmin(email)||Object.keys(this.data.managedAdmins).length>=100)return false;
    const at=Date.now();
    const previousHistory=this.data.adminAccessHistory;
    this.data.managedAdmins[email]={email,grantedAt:at,grantedBy:by};
    this.data.adminAccessHistory=[{email,action:'grant' as const,at,by},...previousHistory].slice(0,1000);
    try{this.scheduleSave();}catch(error){delete this.data.managedAdmins[email];this.data.adminAccessHistory=previousHistory;throw error;}
    return true;
  }
  public revokeAdmin(email:string,by:string):boolean{
    if(!this.hasManagedAdmin(email))return false;
    const previous=this.data.managedAdmins[email],previousHistory=this.data.adminAccessHistory;
    delete this.data.managedAdmins[email];
    this.data.adminAccessHistory=[{email,action:'revoke' as const,at:Date.now(),by},...previousHistory].slice(0,1000);
    try{this.scheduleSave();}catch(error){this.data.managedAdmins[email]=previous;this.data.adminAccessHistory=previousHistory;throw error;}
    return true;
  }

  public getConfig(): PlatformConfig {
    return this.data.config;
  }

  public updateConfig(patch: Partial<PlatformConfig>): PlatformConfig {
    this.data.config = {
      ...this.data.config,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.scheduleSave();
    return this.data.config;
  }

  public getVisitor(visitorId: string): StoredVisitor | null {
    return this.data.visitors[visitorId] || null;
  }

  public createVisitor(country: CountryInfo): StoredVisitor {
    const visitorId = generateId('vm');
    const now = new Date().toISOString();
    const visitor: StoredVisitor = {
      visitorId,
      displayHandle: 'VibeMate',
      gender: null,
      country,
      verified: false,
      verificationStatus: 'not_submitted',
      verificationAgeEstimate: null,
      verificationConfidence: null,
      verificationNote: null,
      verifiedAt: null,
      createdAt: now,
      lastSeenAt: now,
      permanentBan: false,
      bannedUntil: null,
      banReason: null,
      warningCount: 0,
      violationCount: 0,
      totalMatches: 0,
      totalMessages: 0,
    };
    this.data.visitors[visitorId] = visitor;
    this.scheduleSave();
    return visitor;
  }

  public updateVibeProfile(visitorId:string,avatar:Avatar,interests:Interest[]):StoredVisitor|null {
    const visitor=this.getVisitor(visitorId);if(!visitor)return null;
    const previous={avatar:visitor.avatar,interests:visitor.interests};
    visitor.avatar=avatar;visitor.interests=[...new Set(interests)];
    try{this.flushSync(this.data);}catch(e){Object.assign(visitor,previous);throw e;}
    return visitor;
  }
  public touchPresence(visitorId:string,force=false){
    const v=this.getVisitor(visitorId);if(!v)return;
    if(!force&&Date.now()-Date.parse(v.lastOnlineAt||'1970-01-01')<60000)return;
    v.lastOnlineAt=new Date().toISOString();this.scheduleSave();
  }

  public touchVisitor(visitorId: string, country?: CountryInfo): StoredVisitor | null {
    const v = this.data.visitors[visitorId];
    if (!v) return null;
    v.lastSeenAt = new Date().toISOString();
    if (country) {
      v.country = country;
    }
    this.scheduleSave();
    return v;
  }

  public isExactPreviousSelfie(visitorId:string,base64Data:string):boolean {
    const previous=this.getVisitor(visitorId)?.previousSelfieDigest;
    return !!previous && previous===crypto.createHash('sha256').update(Buffer.from(base64Data,'base64')).digest('hex');
  }

  public submitManualVerification(visitorId: string, gender: Gender, mimeType: string, data: string, localScreenConsent=false): StoredVisitor | null {
    const v = this.data.visitors[visitorId];
    if (!v || (v.verified && v.verificationStatus!=='reupload_required') || v.verificationStatus === 'pending' || this.isVisitorBanned(visitorId).banned || this.isExactPreviousSelfie(visitorId,data)) return null;
    if (!this.saveVerificationPhoto(visitorId, mimeType, data)) throw new Error('Unable to save verification photo.');
    const resubmitting=v.verificationStatus==='reupload_required';
    v.gender = gender;
    v.declaredGender = gender;
    v.verified=false; v.verifiedAt=null; v.reuploadKeepsText=false;
    v.verificationStatus = 'pending';
    v.verificationHold=false;
    v.provisionalChatAllowed=true;
    v.localScreenConsent=localScreenConsent;
    v.selfieScreen = localScreenConsent?'pending':undefined;
    v.assuranceExpiresAt = undefined;
    v.verificationPhotoRetentionConsent = true;
    v.previousSelfieDigest=undefined;
    v.verificationRequestId = generateId('vr');
    v.verificationSubmittedAt = new Date().toISOString();
    v.verificationReviewedAt = null;
    v.verificationReviewedBy = null;
    v.verificationAgeEstimate = null;
    v.verificationConfidence = null;
    v.verificationNote = null;
    v.verificationRejectionReason = undefined;
    v.lastSeenAt = new Date().toISOString();
    if(resubmitting) this.appendSupportMessage(visitorId,'visitor','New selfie submitted. Open the private image preview to review it.','selfie_submitted');
    this.flushSync(this.data);
    return v;
  }

  public isDisplayNameAvailable(visitorId: string, displayName: string): boolean {
    const key = displayNameKey(displayName);
    return !Object.values(this.data.visitors).some(v =>
      v.visitorId !== visitorId && displayNameKey(v.displayHandle) === key);
  }

  private assignDisplayName(v: StoredVisitor, displayName: string, reviewer: string): void {
    v.displayHandle = normalizeDisplayName(displayName);
    v.displayNameAssignedAt = new Date().toISOString();
    v.displayNameAssignedBy = reviewer;
  }

  public renameVerifiedVisitor(visitorId: string, displayName: string, reviewer: string, gender?: Gender): StoredVisitor | null {
    const v = this.data.visitors[visitorId];
    if (!v?.verified || !isValidDisplayName(displayName) || !this.isDisplayNameAvailable(visitorId, displayName)) return null;
    this.assignDisplayName(v, displayName, reviewer);
    if(gender)this.assignGender(v,gender,reviewer);
    this.flushSync(this.data);
    return v;
  }

  private assignGender(v:StoredVisitor,gender:Gender,reviewer:string){
    if(!v.declaredGender && v.gender)v.declaredGender=v.gender;
    v.gender=gender;
    v.genderUpdatedAt=new Date().toISOString();
    v.genderUpdatedBy=reviewer;
  }

  public reviewManualVerification(visitorId: string, requestId: string, action: 'approve' | 'reject', reason: string, reviewer: string, displayName?: string, gender?: Gender, rejectionReason?: SelfieRejectionReason): StoredVisitor | null {
    const v = this.data.visitors[visitorId];
    // A decision is valid only for the exact pending submission (including after refresh/resubmission).
    if (!v || (v.verificationStatus !== 'pending' && !(action==='reject' && v.verificationStatus==='reupload_required')) || v.verificationRequestId !== requestId) return null;
    if (action === 'approve' && ((displayName && (!isValidDisplayName(displayName) || !this.isDisplayNameAvailable(visitorId, displayName))) || !this.readVerificationPhoto(visitorId) || this.isVisitorBanned(visitorId).banned)) return null;
    // Earlier submissions promised deletion after the review; never retain them retroactively.
    const retainPhoto = action === 'approve' && v.verificationPhotoRetentionConsent === true;
    if (!retainPhoto) {
      this.deleteVerificationPhoto(visitorId);
      v.verificationPhotoExt = null;
      v.verificationPhotoRetentionConsent = false;
    }
    v.reuploadKeepsText=false;
    v.verified = action === 'approve';
    if(v.verified) { v.trustScore = v.trustScore ?? 50; v.verificationHold=false; v.provisionalChatAllowed=false; if(displayName)this.assignDisplayName(v, displayName, reviewer); this.assignGender(v,gender||v.gender||'prefer_not_to_say',reviewer); }
    else {v.verificationHold=true; v.provisionalChatAllowed=false; v.verificationRejectionReason=rejectionReason; this.revokeVisitorCallAccess(visitorId,'review-rejected');}
    v.verificationStatus = v.verified ? 'approved' : 'rejected';
    v.verificationReviewedAt = new Date().toISOString();
    v.verificationReviewedBy = reviewer;
    v.verifiedAt = v.verified ? v.verificationReviewedAt : null;
    v.verificationNote = reason || (v.verified ? 'Approved by an administrator.' : 'Verification was not approved.');
    if (v.verified) this.data.analytics.totalVerificationsPassed += 1;
    else this.data.analytics.totalVerificationsRejected += 1;
    this.flushSync(this.data);
    return v;
  }

  public expirePendingVerifications(){
    const cutoff=Date.now()-7*24*60*60*1000;
    const expired: string[]=[];
    for(const v of Object.values(this.data.visitors)){
      if((v.verificationStatus==='pending'||v.verificationStatus==='reupload_required') && v.verificationRequestId && Date.parse(v.verificationSubmittedAt||'')<cutoff){
        try { if(this.reviewManualVerification(v.visitorId,v.verificationRequestId,'reject','Request expired after seven days. Submit a new selfie.','system-expiry')) expired.push(v.visitorId); } catch { console.error('Could not expire a pending verification. Will retry.'); }
      }
    }
    return expired;
  }
  public pendingVerificationJobs() {
    return Object.values(this.data.visitors).filter(v=>v.verificationStatus==='pending' && v.localScreenConsent===true && v.verificationRequestId && this.hasTextReviewConsent(v.visitorId) && !this.isVisitorBanned(v.visitorId).banned).sort((a,b)=>(a.verificationSubmittedAt||'').localeCompare(b.verificationSubmittedAt||''));
  }

  public saveSelfieScreen(id:string, requestId:string, result:SelfieScreen) {
    const v=this.getVisitor(id);
    if(!v||v.verificationStatus!=='pending'||v.verificationRequestId!==requestId)return false;
    v.selfieScreen=result;this.flushSync(this.data);return true;
  }

  public saveAssurance(id:string, requestId:string, expiry:number) {
    const v=this.getVisitor(id);
    if(!v||v.verificationStatus!=='pending'||v.verificationRequestId!==requestId||expiry<=Date.now()||this.isVisitorBanned(id).banned)return false;
    v.assuranceExpiresAt=expiry;this.flushSync(this.data);return true;
  }

  public approveAutomaticVerification(id:string, requestId:string) {
    const v=this.getVisitor(id);
    if (!v || v.verificationStatus!=='pending' || v.verificationRequestId!==requestId || v.verificationHold || !v.localScreenConsent || v.selfieScreen!=='passed' || !v.assuranceExpiresAt || v.assuranceExpiresAt<=Date.now() || !this.hasTextReviewConsent(id) || this.isVisitorBanned(id).banned) return null;
    return this.reviewManualVerification(id,requestId,'approve','Automatic approval: local selfie screen passed and independent adult/liveness assurance confirmed. Gender self-declared.','system-hybrid',v.displayHandle,v.declaredGender||v.gender||'prefer_not_to_say');
  }

  public getManualVerificationRequests(): ManualVerificationRequest[] {
    return Object.values(this.data.visitors).filter(v => v.verificationRequestId && v.verificationSubmittedAt && v.gender &&
      (v.verificationStatus === 'pending' || v.verificationStatus === 'approved' || v.verificationStatus === 'rejected' || v.verificationStatus === 'reupload_required'))
      .map(v => ({
        visitorId: v.visitorId, requestId: v.verificationRequestId!, displayHandle: v.displayHandle,
        gender: v.gender!, declaredGender: v.declaredGender||v.gender!, country: v.country, status: v.verificationStatus as ManualVerificationRequest['status'],
        submittedAt: v.verificationSubmittedAt!, reviewedAt: v.verificationReviewedAt ?? null,
        selfieScreen:v.selfieScreen, assuranceConfirmed:v.verificationStatus==='approved'&&v.verificationReviewedBy==='system-hybrid'||!!v.assuranceExpiresAt&&v.assuranceExpiresAt>Date.now(),
        reviewMethod:v.verificationStatus==='approved'?(v.verificationReviewedBy==='system-hybrid'?'automatic' as const:'manual' as const):undefined,
        reviewReason: v.verificationNote, rejectionReason:v.verificationRejectionReason, hasPhoto: this.getVerificationPhotoFile(v.visitorId) !== null,
      }))
      .sort((a,b) => Number(b.status === 'pending') - Number(a.status === 'pending') ||
        (a.status === 'pending' ? a.submittedAt.localeCompare(b.submittedAt) : b.submittedAt.localeCompare(a.submittedAt)));
  }

  public getSupportMessages(visitorId: string): AdminSupportMessage[] {
    return (this.data.supportMessages[visitorId] || []).map(({adminUid:_,messageSessionId:__,...publicMessage}) => publicMessage);
  }

  public getVisitorSupportMessages(visitorId:string):AdminSupportMessage[]{
    const session=this.messageSessions.get(visitorId);
    if(!session)return [];
    // Untagged legacy messages stay in authorized admin history, not the new inbox.
    return (this.data.supportMessages[visitorId]||[])
      .filter(m=>m.messageSessionId===session)
      .map(({adminUid:_,messageSessionId:__,...message})=>message);
  }

  public clearSupportMessages(visitorId:string):number|null {
    if(!this.getVisitor(visitorId))return null;
    const count=this.data.supportMessages[visitorId]?.length||0;
    delete this.data.supportMessages[visitorId];
    this.data.visitorNotices[visitorId]=(this.data.visitorNotices[visitorId]||[]).filter(n=>!n.messageId);
    this.flushSync(this.data);
    return count;
  }

  public getSupportThreads(online: Set<string>): AdminSupportThread[] {
    return Object.values(this.data.visitors)
      .filter(v=>v.verified || v.verificationRequestId || this.data.supportMessages[v.visitorId]?.length)
      .map(v=>({
        visitorId:v.visitorId, displayHandle:v.displayHandle,
        verificationStatus:v.verificationStatus || 'not_submitted',
        online:online.has(v.visitorId),
        lastMessage:this.getSupportMessages(v.visitorId).at(-1) || null,
      }))
      .sort((a,b)=>(b.lastMessage?.createdAt || '').localeCompare(a.lastMessage?.createdAt || ''))
      .slice(0,300);
  }

  private appendSupportMessage(visitorId:string,sender:'admin'|'visitor',text:string,kind:AdminSupportMessage['kind'],adminUid?:string,placement?:NoticePlacement): AdminSupportMessage {
    const message:AdminSupportMessage={id:generateId('sup'),sender,text,kind,...(placement?{placement}:{}),createdAt:new Date().toISOString()};
    const list=this.data.supportMessages[visitorId] || (this.data.supportMessages[visitorId]=[]);
    const messageSessionId=this.messageSessions.get(visitorId);
    list.push({...message,...(adminUid?{adminUid}:{}),...(messageSessionId?{messageSessionId}:{})});
    if(list.length>150) list.splice(0,list.length-150);
    return message;
  }

  public addSupportMessage(visitorId:string,sender:'admin'|'visitor',text:string,adminUid?:string,kind:AdminSupportMessage['kind']='message',placement:NoticePlacement='popup'): AdminSupportMessage|null {
    if(!this.getVisitor(visitorId))return null;
    // Visitor reply channel opens only after an admin starts a thread.
    if(sender==='visitor'&&!this.getVisitorSupportMessages(visitorId).length&&this.getVisitor(visitorId)?.verificationStatus!=='reupload_required')return null;
    const chosen=kind==='warning'?'top':placement;
    const message=this.appendSupportMessage(visitorId,sender,text,sender==='admin'?kind:'message',adminUid,sender==='admin'?chosen:undefined);
    if(sender==='admin')this.appendVisitorNotice(visitorId,{kind:kind==='warning'?'warning':'message',placement:chosen,title:kind==='warning'?'Official Admin warning':'Message from VibeMatch Admin',text,messageId:message.id});
    this.flushSync(this.data);
    return message;
  }

  public requestNewSelfie(visitorId:string,reason:string,adminUid:string,expectedRequestId?:string): StoredVisitor|null {
    const v=this.getVisitor(visitorId);
    if(!v || (!v.verificationRequestId&&!v.verified) || v.verificationStatus==='reupload_required' || (expectedRequestId!==undefined && expectedRequestId!==v.verificationRequestId)) return null;
    const prior=this.readVerificationPhoto(visitorId);
    const digest=prior?crypto.createHash('sha256').update(prior.buffer).digest('hex'):undefined;
    this.deleteVerificationPhoto(visitorId);
    v.previousSelfieDigest=digest;
    v.verificationPhotoExt=null;
    v.verificationPhotoRetentionConsent=false;
    v.verificationStatus='reupload_required';
    v.selfieScreen=undefined;v.assuranceExpiresAt=undefined;v.localScreenConsent=false;
    v.verificationHold=true;
    v.provisionalChatAllowed=false;
    v.reuploadKeepsText=false;
    v.verified=false;v.verifiedAt=null;
    v.verificationNote=reason;
    this.revokeVisitorCallAccess(visitorId,adminUid);
    // Invalidate the exact former request so a stale approval cannot succeed.
    v.verificationRequestId=generateId('vr');
    v.verificationSubmittedAt=new Date().toISOString();
    v.verificationReviewedAt=new Date().toISOString();
    v.verificationReviewedBy=adminUid;
    this.appendSupportMessage(visitorId,'admin',reason,'reupload_request',adminUid);
    this.flushSync(this.data);
    return v;
  }

  private getPhotoKey(): Buffer {
    if (this.photoKey) return this.photoKey;
    try {
      const key = fs.readFileSync(PHOTO_KEY_PATH);
      if (key.length !== 32) throw new Error('Invalid verification photo key.');
      this.photoKey = key;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      // Never silently replace a lost key for existing encrypted files.
      if (fs.existsSync(PHOTOS_DIR) && fs.readdirSync(PHOTOS_DIR).some(name => name.endsWith('.enc'))) {
        throw new Error('Verification photo key missing. Restore it from your secure backup.');
      }
      const key = crypto.randomBytes(32);
      fs.writeFileSync(PHOTO_KEY_PATH, key, { flag: 'wx', mode: 0o600 });
      this.photoKey = key;
    }
    return this.photoKey!;
  }

  public saveVerificationPhoto(visitorId: string, mimeType: string, base64Data: string): boolean {
    if (!SAFE_VISITOR_ID.test(visitorId)) return false;
    const v = this.data.visitors[visitorId];
    if (!v) return false;
    const ext: PhotoExt = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
    let tmpPath: string | null = null;
    try {
      fs.mkdirSync(PHOTOS_DIR, { recursive: true, mode: 0o700 });
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', this.getPhotoKey(), iv);
      cipher.setAAD(Buffer.from(visitorId + ':' + ext));
      const encrypted = Buffer.concat([cipher.update(Buffer.from(base64Data, 'base64')), cipher.final()]);
      const filePath = path.join(PHOTOS_DIR, visitorId + '.' + ext + '.enc');
      tmpPath = filePath + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
      fs.writeFileSync(tmpPath, Buffer.concat([PHOTO_MAGIC, iv, cipher.getAuthTag(), encrypted]), { flag: 'wx', mode: 0o600 });
      fs.renameSync(tmpPath, filePath);
      tmpPath = null;
      this.deleteVerificationPhoto(visitorId, filePath);
      v.verificationPhotoExt = ext;
      return true;
    } catch {
      if (tmpPath) try { fs.unlinkSync(tmpPath); } catch {}
      console.error('Failed to save private verification photo.');
      return false;
    }
  }

  public getVerificationPhotoFile(visitorId: string): { filePath: string; contentType: string; ext: PhotoExt; encrypted: boolean } | null {
    if (!SAFE_VISITOR_ID.test(visitorId)) return null;
    const v = this.data.visitors[visitorId];
    if (!v || !(v.verificationStatus === 'pending' ||
      (v.verified && v.verificationStatus === 'approved' && v.verificationPhotoRetentionConsent === true))) return null;
    const exts = v.verificationPhotoExt ? [v.verificationPhotoExt, ...PHOTO_EXTS] : PHOTO_EXTS;
    for (const ext of exts) {
      if (!PHOTO_EXTS.includes(ext)) continue;
      const contentType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      const filePath = path.join(PHOTOS_DIR, visitorId + '.' + ext);
      if (fs.existsSync(filePath + '.enc')) return { filePath: filePath + '.enc', contentType, ext, encrypted: true };
      // Legacy pending submissions are readable only for review, then deleted as promised.
      if (v.verificationStatus === 'pending' && !v.verificationPhotoRetentionConsent && fs.existsSync(filePath)) {
        return { filePath, contentType, ext, encrypted: false };
      }
    }
    return null;
  }

  public readVerificationPhoto(visitorId: string): { buffer: Buffer; contentType: string } | null {
    const photo = this.getVerificationPhotoFile(visitorId);
    if (!photo) return null;
    try {
      const bytes = fs.readFileSync(photo.filePath);
      if (!photo.encrypted) return { buffer: bytes, contentType: photo.contentType };
      if (bytes.length < 33 || !bytes.subarray(0,4).equals(PHOTO_MAGIC)) throw new Error('Invalid encrypted photo.');
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.getPhotoKey(), bytes.subarray(4,16));
      decipher.setAAD(Buffer.from(visitorId + ':' + photo.ext));
      decipher.setAuthTag(bytes.subarray(16,32));
      return { buffer: Buffer.concat([decipher.update(bytes.subarray(32)), decipher.final()]), contentType: photo.contentType };
    } catch {
      console.error('Unable to read a private verification photo.');
      return null;
    }
  }

  public deleteVerificationPhoto(visitorId: string, exceptPath?: string): void {
    if (!SAFE_VISITOR_ID.test(visitorId) || !fs.existsSync(PHOTOS_DIR)) return;
    const names = fs.readdirSync(PHOTOS_DIR).filter(name =>
      name.startsWith(visitorId + '.') && /\.(?:jpg|png|webp)(?:\.enc)?(?:\.[a-f0-9]+)?(?:\.tmp)?$/.test(name));
    for (const name of names) {
      const filePath = path.join(PHOTOS_DIR, name);
      if (filePath === exceptPath) continue;
      try { fs.unlinkSync(filePath); } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      }
    }
  }

  public updateVisitorCountry(visitorId: string, country: CountryInfo): StoredVisitor | null {
    const v = this.data.visitors[visitorId];
    if (!v) return null;
    v.country = country;
    v.lastSeenAt = new Date().toISOString();
    this.scheduleSave();
    return v;
  }

  public isVisitorBanned(visitorId: string): { banned: boolean; until: string | null; reason: string | null } {
    const v = this.data.visitors[visitorId];
    if (!v) return { banned: false, until: null, reason: null };
    if (v.permanentBan) return { banned: true, until: null, reason: v.banReason || 'Permanent safety suspension' };
    if (v.bannedUntil) {
      const exp = new Date(v.bannedUntil).getTime();
      if (exp > Date.now()) {
        return { banned: true, until: v.bannedUntil, reason: v.banReason || 'Temporary safety suspension' };
      }
      // Expired automatically
      v.bannedUntil = null;
      v.banReason = null;
      this.scheduleSave();
    }
    return { banned: false, until: null, reason: null };
  }

  public recordViolation(visitorId: string, severity: ModerationSeverity, reason: string): { autoSuspended: boolean; banUntil: string | null } {
    const v = this.data.visitors[visitorId];
    if (!v) return { autoSuspended: false, banUntil: null };
    v.violationCount += 1;
    v.warningCount += 1;
    const threshold = this.data.config.autoSuspendThreshold;
    let autoSuspended = false;
    let banUntil: string | null = null;
    if (severity === 'critical' && v.violationCount >= Math.max(2, threshold - 2)) {
      banUntil = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      this.applyRestriction(visitorId, 'temp_ban_1h', `Automatic suspension: ${reason}`, 'local-rule-moderator');
      autoSuspended = true;
    } else if (v.violationCount >= threshold) {
      banUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      this.applyRestriction(visitorId, 'temp_ban_24h', `Exceeded safety threshold (${v.violationCount} violations): ${reason}`, 'local-rule-moderator');
      autoSuspended = true;
    }
    this.scheduleSave();
    return { autoSuspended, banUntil };
  }

  public applyRestriction(visitorId: string, action: RestrictionAction, reason: string, issuedBy: string): RestrictionRecord {
    const v = this.data.visitors[visitorId];
    const now = new Date().toISOString();
    let expiresAt: string | null = null;

    if (v) {
      if (action === 'lifted') {
        v.permanentBan = false;
        v.bannedUntil = null;
        v.banReason = null;
        v.violationCount = 0;
        for (const r of this.data.restrictions) {
          if (r.visitorId === visitorId && r.active) {
            r.active = false;
          }
        }
      } else if (action === 'warning') {
        v.warningCount += 1;
      } else if (action === 'temp_ban_1h') {
        expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        v.bannedUntil = expiresAt;
        v.banReason = reason;
      } else if (action === 'temp_ban_24h') {
        expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        v.bannedUntil = expiresAt;
        v.banReason = reason;
      } else if (action === 'perm_ban') {
        v.permanentBan = true;
        v.bannedUntil = null;
        v.banReason = reason;
      }
    }

    const record: RestrictionRecord = {
      id: generateId('res'),
      visitorId,
      action,
      reason: reason.slice(0, 500),
      active: action !== 'lifted' && action !== 'warning',
      expiresAt,
      issuedBy,
      createdAt: now,
    };
    this.data.restrictions.unshift(record);
    if (this.data.restrictions.length > 500) this.data.restrictions.length = 500;
    this.scheduleSave();
    return record;
  }

  private getOrCreateHourlyBucket(): HourlyBucket {
    const now = new Date();
    const hourKey = now.toISOString().slice(0, 13);
    const label = `${String(now.getHours()).padStart(2, '0')}:00`;
    let bucket = this.data.analytics.hourly.find((b) => b.hourKey === hourKey);
    if (!bucket) {
      bucket = { hourKey, label, matches: 0, messages: 0, blocked: 0 };
      this.data.analytics.hourly.push(bucket);
      if (this.data.analytics.hourly.length > 24) {
        this.data.analytics.hourly = this.data.analytics.hourly.slice(-24);
      }
    }
    return bucket;
  }

  public recordMatch(a: string, b: string, mode: 'text' | 'voice' | 'video') {
    this.data.analytics.totalMatches += 1;
    if (mode === 'voice') this.data.analytics.totalVoiceCalls += 1;
    if (mode === 'video') this.data.analytics.totalVideoCalls += 1;
    const va = this.data.visitors[a];
    const vb = this.data.visitors[b];
    if (va) va.totalMatches += 1;
    if (vb) vb.totalMatches += 1;
    this.getOrCreateHourlyBucket().matches += 1;
    this.scheduleSave();
  }

  private callPairKey(a:string,b:string,sessionId?:string){
    const pair=this.getPairKey(a,b);
    return sessionId?pair+':'+sessionId:pair;
  }
  public recordPairText(senderId:string,peerId:string,sessionId?:string) {
    if(senderId===peerId||!this.getVisitor(senderId)||!this.getVisitor(peerId))return;
    const pairId=this.callPairKey(senderId,peerId,sessionId);
    const [userA,userB]=[senderId,peerId].sort();
    const pair=this.data.callPairs[pairId]||(this.data.callPairs[pairId]={...(sessionId?{sessionId}:{}),userA,userB,countA:0,countB:0});
    if((pair.exchanges??0)>=40)return;
    pair.exchanges=pair.exchanges??0;
    if(!pair.pendingSender){pair.pendingSender=senderId;}
    else if(pair.pendingSender!==senderId){pair.exchanges++;delete pair.pendingSender;}
    pair.countA=pair.exchanges+(pair.pendingSender===userA?1:0);
    pair.countB=pair.exchanges+(pair.pendingSender===userB?1:0);
    this.flushSync(this.data);
  }

  public getCallPair(a:string,b:string,sessionId?:string){return this.data.callPairs[this.callPairKey(a,b,sessionId)]||null;}

  public isPairReady(a:string,b:string,mode:CallMode='voice',sessionId?:string):boolean {
    const pair=this.getCallPair(a,b,sessionId);
    if(!pair || (pair.exchanges??0)<40 || this.isBlockedEitherWay(a,b))return false;
    return [a,b].every(id=>{
      const v=this.getVisitor(id);
      return !!v?.verified && v.verificationStatus==='approved' && !v.verificationHold &&
        !this.isVisitorBanned(id).banned && this.getTrustScore(id)>=(mode==='video'?80:40);
    });
  }

  public isCallApproved(a:string,b:string,mode:CallMode,sessionId?:string):boolean {
    return this.isPairReady(a,b,mode,sessionId) && this.getCallPair(a,b,sessionId)?.[mode]?.status==='approved';
  }

  public requestCallAccess(a:string,b:string,mode:CallMode,sessionId?:string):CallApplication|null {
    const pairId=this.callPairKey(a,b,sessionId);
    const pair=this.data.callPairs[pairId];
    if(!pair||!this.isPairReady(a,b,mode,sessionId))return null;
    const prior=pair[mode];
    if(prior?.status==='pending'||prior?.status==='approved')return prior;
    const app:CallApplication={id:generateId('callreq'),pairId,userA:pair.userA,userB:pair.userB,applicantId:a,mode,status:'pending',createdAt:new Date().toISOString()};
    pair[mode]=app;
    if(sessionId){
      const friendPairId=this.getPairKey(a,b);
      const friendPair=this.data.callPairs[friendPairId]||(this.data.callPairs[friendPairId]={userA:pair.userA,userB:pair.userB,countA:pair.countA,countB:pair.countB,exchanges:pair.exchanges,pendingSender:pair.pendingSender});
      friendPair.countA=pair.countA;friendPair.countB=pair.countB;friendPair.exchanges=pair.exchanges;friendPair.pendingSender=pair.pendingSender;
      friendPair[mode]=app;
    }
    this.flushSync(this.data);return app;
  }

  public reviewCallAccess(id:string,action:'approve'|'deny'|'revoke',adminUid:string):CallApplication|null {
    for(const pair of Object.values(this.data.callPairs)){
      for(const mode of ['voice','video'] as const){
        const app=pair[mode];
        if(app?.id!==id)continue;
        if(action==='revoke'?app.status!=='approved':app.status!=='pending')return null;
        if(action==='approve'&&!this.isPairReady(pair.userA,pair.userB,mode,pair.sessionId))return null;
        app.status=action==='approve'?'approved':action==='deny'?'denied':'revoked';
        app.reviewedAt=new Date().toISOString();app.reviewedBy=adminUid;this.flushSync(this.data);return app;
      }
    }
    return null;
  }

  public listCallApplications():AdminCallApplication[] {
    const seen=new Set<string>();
    return Object.values(this.data.callPairs).flatMap(p=>(['voice','video'] as const).flatMap(mode=>{
      const app=p[mode];
      if(!app||seen.has(app.id))return [];
      seen.add(app.id);
      return [{...app,nameA:this.getVisitor(p.userA)?.displayHandle||'Removed visitor',nameB:this.getVisitor(p.userB)?.displayHandle||'Removed visitor',totalMessages:p.exchanges??0,bothVerified:this.isPairReady(p.userA,p.userB,mode,p.sessionId)}];
    })).sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending')||b.createdAt.localeCompare(a.createdAt)).slice(0,300);
  }

  private revokeVisitorCallAccess(visitorId:string,adminUid:string){
    for(const pair of Object.values(this.data.callPairs)){
      if(pair.userA!==visitorId&&pair.userB!==visitorId)continue;
      for(const mode of ['voice','video'] as const){
        const app=pair[mode];if(app&&(app.status==='approved'||app.status==='pending')){
          app.status='revoked';app.reviewedBy=adminUid;app.reviewedAt=new Date().toISOString();
        }
      }
    }
  }

  public recordMessageSent(senderId: string) {
    this.data.analytics.totalMessagesSent += 1;
    const v = this.data.visitors[senderId];
    if (v) v.totalMessages += 1;
    this.getOrCreateHourlyBucket().messages += 1;
    this.scheduleSave();
  }

  public recordModerationIncident(entry: {
    visitorId: string;
    peerId: string | null;
    contextType: ContextType;
    channel: 'text' | 'voice_transcript' | 'video_frame';
    severity: ModerationSeverity;
    categories: ModerationCategory[];
    reason: string;
    snippetRedacted: string;
    actionTaken: string;
    detectedBy: string;
  }): ModerationLogRecord {
    this.data.analytics.totalMessagesBlocked += 1;
    this.getOrCreateHourlyBucket().blocked += 1;
    const rec: ModerationLogRecord = {
      id: generateId('mod'),
      ...entry,
      snippetRedacted: entry.snippetRedacted.slice(0, 120),
      createdAt: new Date().toISOString(),
    };
    this.data.moderationLogs.unshift(rec);
    if (this.data.moderationLogs.length > 500) this.data.moderationLogs.length = 500;
    this.scheduleSave();
    return rec;
  }

  public blockVisitor(blockerId: string, blockedId: string) {
    if (blockerId === blockedId) return;
    const exists = this.data.blocks.some((b) => b.blockerId === blockerId && b.blockedId === blockedId);
    if (!exists) {
      this.data.blocks.push({ blockerId, blockedId, createdAt: new Date().toISOString() });
    }
    // Remove mutual friendship and pending requests if blocked
    const pairKey = this.getPairKey(blockerId, blockedId);
    delete this.data.callPairs[pairKey];
    delete this.data.friendships[pairKey];
    delete this.data.friendMessages[pairKey];
    this.data.friendRequests = this.data.friendRequests.filter(
      (r) => !((r.fromId === blockerId && r.toId === blockedId) || (r.fromId === blockedId && r.toId === blockerId))
    );
    this.scheduleSave();
  }

  public isBlockedEitherWay(a: string, b: string): boolean {
    return this.data.blocks.some(
      (blk) => (blk.blockerId === a && blk.blockedId === b) || (blk.blockerId === b && blk.blockedId === a)
    );
  }

  public getPairKey(a: string, b: string): string {
    return [a, b].sort().join('__');
  }

  public addFriendRequest(fromId: string, toId: string, roomId: string): { status: 'waiting' | 'matched' | 'already_friends'; friendship?: StoredFriendship } {
    const pairKey = this.getPairKey(fromId, toId);
    if (this.data.friendships[pairKey]) {
      return { status: 'already_friends', friendship: this.data.friendships[pairKey] };
    }
    if (this.isBlockedEitherWay(fromId, toId)) {
      return { status: 'waiting' };
    }
    const existing = this.data.friendRequests.find((r) => r.fromId === fromId && r.toId === toId);
    if (!existing) {
      this.data.friendRequests.push({ fromId, toId, roomId, createdAt: new Date().toISOString() });
    }
    const reciprocal = this.data.friendRequests.find((r) => r.fromId === toId && r.toId === fromId);
    if (reciprocal) {
      // Mutual choice confirmed! Create persistent friendship.
      const [userA, userB] = [fromId, toId].sort();
      const friendship: StoredFriendship = {
        id: pairKey,
        userA,
        userB,
        createdAt: new Date().toISOString(),
        lastMessageAt: null,
        lastMessagePreview: null,
      };
      this.data.friendships[pairKey] = friendship;
      this.data.friendRequests = this.data.friendRequests.filter(
        (r) => !((r.fromId === fromId && r.toId === toId) || (r.fromId === toId && r.toId === fromId))
      );
      this.scheduleSave();
      return { status: 'matched', friendship };
    }
    this.scheduleSave();
    return { status: 'waiting' };
  }

  public clearRoomFriendRequests(roomId: string) {
    this.data.friendRequests = this.data.friendRequests.filter((r) => r.roomId !== roomId);
    this.scheduleSave();
  }

  public getFriendshipsForVisitor(visitorId: string): StoredFriendship[] {
    return Object.values(this.data.friendships)
      .filter((f) => f.userA === visitorId || f.userB === visitorId)
      .sort((a, b) => (b.lastMessageAt || b.createdAt).localeCompare(a.lastMessageAt || a.createdAt));
  }

  public getFriendshipById(friendshipId: string): StoredFriendship | null {
    return this.data.friendships[friendshipId] || null;
  }

  public addFriendMessage(friendshipId: string, senderId: string, text: string): FriendMessage | null {
    const f = this.data.friendships[friendshipId];
    if (!f) return null;
    if (f.userA !== senderId && f.userB !== senderId) return null;
    const sender = this.data.visitors[senderId];
    const msg: FriendMessage = {
      id: generateId('fm'),
      receipt:'sent',
      friendshipId,
      senderId,
      senderHandle: sender?.displayHandle || 'Friend',
      text,
      createdAt: new Date().toISOString(),
    };
    if (!this.data.friendMessages[friendshipId]) {
      this.data.friendMessages[friendshipId] = [];
    }
    this.data.friendMessages[friendshipId].push(msg);
    if (this.data.friendMessages[friendshipId].length > 300) {
      this.data.friendMessages[friendshipId] = this.data.friendMessages[friendshipId].slice(-300);
    }
    f.lastMessageAt = msg.createdAt;
    f.lastMessagePreview = text.slice(0, 80);
    this.recordMessageSent(senderId);
    this.scheduleSave();
    return msg;
  }

  public advanceFriendReceipts(friendshipId:string,recipient:string,ids:string[],stage:'delivered'|'seen'){
    const f=this.getFriendshipById(friendshipId);
    if(!f||![f.userA,f.userB].includes(recipient))return [];
    const messages=this.data.friendMessages[friendshipId]||[];
    const changed=advanceReceipts(messages,recipient,ids,stage);
    if(changed.length)this.flushSync(this.data);
    return changed;
  }
  public getFriendMessages(friendshipId: string): FriendMessage[] {
    return this.data.friendMessages[friendshipId] || [];
  }

  public removeFriendship(friendshipId: string, actorId: string): boolean {
    const f = this.data.friendships[friendshipId];
    if (!f) return false;
    if (f.userA !== actorId && f.userB !== actorId) return false;
    delete this.data.friendships[friendshipId];
    delete this.data.friendMessages[friendshipId];
    this.scheduleSave();
    return true;
  }

  private pruneFeedback(){
    const cutoff=Date.now()-7*86400000;
    for(const [id,f] of Object.entries(this.data.chatFeedback))if(Date.parse(f.endedAt)<cutoff)delete this.data.chatFeedback[id];
  }
  public registerChatFeedback(roomId:string,a:string,b:string,kind:NonNullable<ChatFeedbackPrompt['kind']>='chat',contextType:ContextType='stranger_text',sessionId=roomId): Array<{visitorId:string;prompt:ChatFeedbackPrompt}> {
    this.pruneFeedback();
    const endedAt=new Date().toISOString(), created:Array<{visitorId:string;prompt:ChatFeedbackPrompt}>=[];
    for(const [visitorId,peerId] of [[a,b],[b,a]]){
      const v=this.getVisitor(visitorId),peer=this.getVisitor(peerId);
      if(!v)continue;
      const id=sessionId+':'+visitorId;
      if(this.data.chatFeedback[id])continue;
      const prompt:ChatFeedbackPrompt={id,roomId,peerHandle:peer?.displayHandle||'Former visitor',endedAt,kind,contextType};
      this.data.chatFeedback[id]={...prompt,visitorId,peerId};
      created.push({visitorId,prompt});
    }
    this.flushSync(this.data);
    return created;
  }
  public pendingChatFeedback(visitorId:string):ChatFeedbackPrompt[]{
    return Object.values(this.data.chatFeedback).filter(f=>f.visitorId===visitorId&&!f.answer&&Date.parse(f.endedAt)>=Date.now()-7*86400000)
      .sort((a,b)=>a.endedAt.localeCompare(b.endedAt)).map(({id,roomId,peerHandle,endedAt,kind,contextType})=>({id,roomId,peerHandle,endedAt,kind,contextType}));
  }
  public submitChatFeedback(visitorId:string,id:string,answer:ChatFeedbackAnswer,reason:string):{reward:TrustReview|null}|null {
    if(!["yes","no"].includes(answer)||(answer==="no"&&reason.trim().length<3))return null;
    const f=this.data.chatFeedback[id];
    if(!f||f.visitorId!==visitorId||Date.parse(f.endedAt)<Date.now()-7*86400000)return null;
    if(f.answer)return {reward:null}; // Idempotent retries, never duplicate a report or a count.
    f.answer=answer;
    let reward:TrustReview|null=null;
    if(answer==='yes'){
      this.data.analytics.feedbackYes++;
      if(f.peerId!==visitorId&&!this.isVisitorBanned(f.peerId).banned)reward=this.appendTrustReview(f.peerId,3,'Positive conversation feedback','VibeMatch Rewards','positive_feedback','feedback:'+id);
    }
    if(answer==='no'){
      this.data.analytics.feedbackNo++;
      this.createReport({reporterId:visitorId,reportedId:f.peerId,reason:f.kind&&f.kind!=='chat'?'Unsatisfied call feedback':'Unsatisfied chat feedback',details:reason,roomId:f.roomId,contextType:f.contextType||'stranger_text',transcriptExcerpt:'',source:'chat_feedback',reportedHandle:f.peerHandle});
    }
    this.flushSync(this.data);
    return {reward};
  }

  public createReport(input: {
    reporterId: string;
    reportedId: string;
    reason: string;
    details: string;
    contextType: ContextType;
    roomId: string | null;
    transcriptExcerpt: string;
    source?: 'chat_feedback';
    reportedHandle?: string;
  }): ReportRecord {
    const now = new Date().toISOString();
    const rec: ReportRecord = {
      id: generateId('rep'),
      source: input.source,
      reporterId: input.reporterId,
      reportedId: input.reportedId,
      reporterHandle:this.getVisitor(input.reporterId)?.displayHandle,
      reportedHandle:this.getVisitor(input.reportedId)?.displayHandle||input.reportedHandle,
      actions:[],
      reason: input.reason.slice(0, 120),
      details: input.details.slice(0, 1000),
      contextType: input.contextType,
      roomId: input.roomId,
      transcriptExcerpt: input.transcriptExcerpt.slice(0, 600),
      status: 'open',
      resolutionNote: '',
      reviewedBy: null,
      createdAt: now,
      updatedAt: now,
    };
    this.data.reports.unshift(rec);

    this.scheduleSave();
    return rec;
  }
  public hasDuplicateReport(input:{reporterId:string;reportedId:string;reason:string;details:string;contextType:ContextType;roomId:string|null}):boolean{
    const cutoff=Date.now()-60000;
    return this.data.reports.some(r=>r.reporterId===input.reporterId&&r.reportedId===input.reportedId&&r.reason===input.reason&&r.details===input.details&&r.contextType===input.contextType&&r.roomId===input.roomId&&Date.parse(r.createdAt)>=cutoff);
  }

  // Reset the report queue, not the independent moderation/restriction records.
  public clearReports():number {
    const previous=this.data.reports;
    const previousRecovery=this.data.removedVisitorRecovery;
    const recovery={...previousRecovery};
    // Preserve the existing recovery safety gate for previously reported
    // identities without retaining report text, cases, or transcripts.
    for(const report of previous){
      const id=report.reportedId;
      if(SAFE_VISITOR_ID.test(id)&&recovery[id]!=='used')recovery[id]='blocked';
    }
    this.data.reports=[];
    this.data.removedVisitorRecovery=recovery;
    try{this.flushSync(this.data);}
    catch(error){this.data.reports=previous;this.data.removedVisitorRecovery=previousRecovery;throw error;}
    return previous.length;
  }

  public getReport(reportId:string){return this.data.reports.find(r=>r.id===reportId)||null;}
  public reportProfile(visitorId:string):ReportVisitorProfile|null {
    const v=this.getVisitor(visitorId);if(!v)return null;
    return {visitorId:v.visitorId,displayHandle:v.displayHandle,gender:v.gender,country:v.country,verified:v.verified,verificationStatus:v.verificationStatus||(v.verified?'approved':'not_submitted'),trustScore:this.getTrustScore(visitorId),warningCount:v.warningCount,violationCount:v.violationCount,permanentBan:v.permanentBan,bannedUntil:v.bannedUntil,createdAt:v.createdAt,requestId:v.verificationRequestId||undefined,hasPhoto:!!this.getVerificationPhotoFile(visitorId)};
  }
  private hydrateReport(r:ReportRecord):ReportRecord {
    const target=this.getVisitor(r.reportedId),reporter=this.getVisitor(r.reporterId);
    return {...r,reportedAccount:target?{visitorId:target.visitorId,displayHandle:target.displayHandle,verified:target.verified,trustScore:this.getTrustScore(target.visitorId)}:null,reporterAccount:reporter?{visitorId:reporter.visitorId,displayHandle:reporter.displayHandle}:null};
  }
  public listReports(archived:boolean,page:number,search=''){
    const q=search.trim().toLowerCase();
    const matching=this.data.reports.filter(r=>!!r.archivedAt===archived&&(!q||[r.id,r.reason,r.reportedId,r.reporterId,r.reportedHandle,r.reporterHandle,this.getVisitor(r.reportedId)?.displayHandle,this.getVisitor(r.reporterId)?.displayHandle].some(x=>x?.toLowerCase().includes(q))));
    const pageSize=20;
    if(!archived)matching.sort((a,b)=>reportPriority(b)-reportPriority(a)||a.createdAt.localeCompare(b.createdAt));
    return {reports:matching.slice((page-1)*pageSize,page*pageSize).map(r=>this.hydrateReport(r)),total:matching.length,page,pageSize};
  }
  public setReportsArchived(ids:string[],archive:boolean,reviewedBy:string):boolean {
    const items=[...new Set(ids)].map(id=>this.getReport(id));
    if(items.some(r=>!r||(archive&&r.status!=='resolved'&&r.status!=='dismissed')))return false;
    const now=new Date().toISOString();
    for(const r of items){if(!r)continue;if(archive){r.archivedAt=now;r.archivedBy=reviewedBy;}else{delete r.archivedAt;delete r.archivedBy;}r.updatedAt=now;}
    this.flushSync(this.data);return true;
  }
  public notifyReportReporter(reportId:string,text:string,reviewedBy:string,adminUid:string,placement:NoticePlacement='popup'):boolean {
    const r=this.getReport(reportId),action=r?.actions?.at(-1);
    if(!r||!action||!this.getVisitor(r.reporterId)||r.notifications?.some(n=>n.actionResultId===action.resultId))return false;
    const message=this.appendSupportMessage(r.reporterId,'admin',text,'message',adminUid,placement);
    this.appendVisitorNotice(r.reporterId,{kind:'message',placement,title:'Message from VibeMatch Admin',text,messageId:message.id});
    (r.notifications||(r.notifications=[])).push({actionResultId:action.resultId,messageId:message.id,text,sentAt:message.createdAt,reviewedBy});
    r.updatedAt=message.createdAt;
    this.flushSync(this.data);return true;
  }
  public recordReportAction(reportId:string,entry:ReportActionEntry):ReportRecord|null {
    const r=this.getReport(reportId);if(!r)return null;
    (r.actions||(r.actions=[])).push(entry);
    r.status='reviewing';r.reviewedBy=entry.reviewedBy;r.updatedAt=entry.createdAt;
    this.flushSync(this.data);return r;
  }

  public updateReportStatus(reportId: string, status: ReportStatus, resolutionNote: string, reviewedBy: string): ReportRecord | null {
    const r = this.data.reports.find((item) => item.id === reportId);
    if (!r) return null;
    r.status = status;
    if(status==='open'||status==='reviewing'){delete r.archivedAt;delete r.archivedBy;}
    r.resolutionNote = resolutionNote.slice(0, 600);
    r.reviewedBy = reviewedBy;
    r.updatedAt = new Date().toISOString();
    this.flushSync(this.data);
    return r;
  }

  public getCustomRules(): CustomModerationRule[] {
    return this.data.customRules;
  }

  public addCustomRule(input: Omit<CustomModerationRule, 'id' | 'createdAt'>): CustomModerationRule {
    const rule: CustomModerationRule = {
      ...input,
      id: generateId('rule'),
      phrase: input.phrase.trim().slice(0, 120),
      createdAt: new Date().toISOString(),
    };
    this.data.customRules.unshift(rule);
    this.scheduleSave();
    return rule;
  }

  public toggleCustomRule(ruleId: string, enabled: boolean): CustomModerationRule | null {
    const rule = this.data.customRules.find((r) => r.id === ruleId);
    if (!rule) return null;
    rule.enabled = enabled;
    this.scheduleSave();
    return rule;
  }

  public deleteCustomRule(ruleId: string): boolean {
    const before = this.data.customRules.length;
    this.data.customRules = this.data.customRules.filter((r) => r.id !== ruleId);
    if (this.data.customRules.length !== before) {
      this.scheduleSave();
      return true;
    }
    return false;
  }

  // Legacy removals are recognized only by successful authenticated delete logs.
  // Never reopen an identity with retained moderation history or a safety hold.
  private recoveryBlocked(id:string):boolean {
    return this.data.removedVisitorRecovery[id]==='blocked' ||
      this.data.restrictions.some(r=>r.visitorId===id) ||
      this.data.reports.some(r=>r.reportedId===id);
  }
  public authorizeRemovedVisitorRecovery(){
    const candidates=new Set(Object.keys(this.data.removedVisitorRecovery));
    for(const a of this.data.adminAudit){
      const id=a.method==='DELETE'&&a.status===200?a.path.match(/^\/api\/admin\/visitors\/(vm_[a-f0-9]{8,32})$/)?.[1]:null;
      if(id)candidates.add(id);
    }
    let authorized=0,skipped=0,alreadyAllowed=0;
    for(const id of candidates){
      if(!SAFE_VISITOR_ID.test(id)||this.getVisitor(id)||this.data.removedVisitorRecovery[id]==='used')continue;
      if(this.recoveryBlocked(id)){skipped++;continue;}
      if(this.data.removedVisitorRecovery[id]==='allowed'){alreadyAllowed++;continue;}
      this.data.removedVisitorRecovery[id]='allowed';authorized++;
    }
    this.scheduleSave();return {authorized,skipped,alreadyAllowed};
  }
  public canRecoverRemovedVisitor(id:string){
    return !this.getVisitor(id)&&this.data.removedVisitorRecovery[id]==='allowed'&&!this.recoveryBlocked(id);
  }
  public recoverRemovedVisitor(id:string,country:CountryInfo):StoredVisitor|null{
    if(!this.canRecoverRemovedVisitor(id))return null;
    this.data.removedVisitorRecovery[id]='used';
    // Fresh unverified identity and grant consumption are persisted together.
    return this.createVisitor(country);
  }

  public removeVisitor(visitorId: string): {
    removed: boolean;
    displayHandle: string | null;
    affectedFriendships: Array<{ friendshipId: string; peerId: string }>;
  } {
    const existing = this.data.visitors[visitorId];
    if (!existing) {
      return { removed: false, displayHandle: null, affectedFriendships: [] };
    }

    // Refuse to report account removal if its image could not be deleted.
    this.deleteVerificationPhoto(visitorId);
    const displayHandle = existing.displayHandle;
    this.data.removedVisitorRecovery[visitorId]=existing.permanentBan||
      !!existing.bannedUntil||!!existing.verificationHold||existing.warningCount>0||
      existing.violationCount>0||this.recoveryBlocked(visitorId)?'blocked':'removed';
    this.messageSessions.delete(visitorId);
    this.adminAreas.delete(visitorId);
    delete this.data.visitors[visitorId];delete this.data.manualBadges[visitorId];
    delete this.data.supportMessages[visitorId];
    delete this.data.visitorNotices[visitorId];
    for(const [key,f] of Object.entries(this.data.chatFeedback))if(f.visitorId===visitorId)delete this.data.chatFeedback[key];
    for(const [key,pair] of Object.entries(this.data.callPairs))if(pair.userA===visitorId||pair.userB===visitorId)delete this.data.callPairs[key];

    // Remove pending friend requests involving this visitor
    this.data.friendRequests = this.data.friendRequests.filter(
      (r) => r.fromId !== visitorId && r.toId !== visitorId
    );

    // Remove mutual friendships and their message threads
    const affectedFriendships: Array<{ friendshipId: string; peerId: string }> = [];
    for (const [fid, f] of Object.entries(this.data.friendships)) {
      if (f.userA === visitorId || f.userB === visitorId) {
        affectedFriendships.push({
          friendshipId: fid,
          peerId: f.userA === visitorId ? f.userB : f.userA,
        });
        delete this.data.friendships[fid];
        delete this.data.friendMessages[fid];
      }
    }

    // Remove block records involving this visitor
    this.data.blocks = this.data.blocks.filter(
      (b) => b.blockerId !== visitorId && b.blockedId !== visitorId
    );

    this.scheduleSave();
    return { removed: true, displayHandle, affectedFriendships };
  }

  // Public polling never touches verification photos, private report records,
  // or the full administrator snapshot.
  public getPublicStats(onlineVisitors:number,spectatorCount:number,activeRooms:number){
    return {
      onlineVisitors,spectatorCount,activeRooms,
      totalMatches:this.data.analytics.totalMatches,
      totalFriendships:Object.keys(this.data.friendships).length,
      messagesBlocked:this.data.analytics.totalMessagesBlocked,
      maintenanceMode:platformClosed(this.data.config),
      welcomeNotice:this.data.config.welcomeNotice,
    };
  }

  public getAdminSnapshot(
    onlineSet: Set<string>,
    activeRoomCount: number,
    queues: { text: number; voice: number; video: number },
    liveInfo?: {
      spectators: LiveSpectatorRecord[];
      activeRoomsList: ActiveRoomSummary[];
      statusByVisitor: Map<string, { status: VisitorLiveStatus; currentView: string }>;
    }
  ) {
    const allVisitors = Object.values(this.data.visitors);
    const countryMap = new Map<string, { code: string; name: string; flag: string; count: number }>();
    const spectators = liveInfo?.spectators || [];
    const activeRoomsList = liveInfo?.activeRoomsList || [];
    const statusByVisitor = liveInfo?.statusByVisitor;

    const verifiedVisitors = allVisitors.filter((v) => v.verified);

    const visitors: AdminVisitorRecord[] = verifiedVisitors
      .map((v) => {
        const c = v.country;
        const existingC = countryMap.get(c.code);
        if (existingC) {
          existingC.count += 1;
        } else {
          countryMap.set(c.code, { code: c.code, name: c.name, flag: c.flag, count: 1 });
        }
        const live = statusByVisitor?.get(v.visitorId);
        const isOnline = onlineSet.has(v.visitorId);
        return {
          visitorId: v.visitorId,
          displayHandle: v.displayHandle,
          gender: v.gender || 'prefer_not_to_say',
          country: v.country,
          adminArea: this.getAdminArea(v.visitorId),
          declaredArea: v.declaredArea,
          verified: v.verified,
          trustScore: this.getTrustScore(v.visitorId),
          hasVerificationPhoto: this.getVerificationPhotoFile(v.visitorId) !== null,
          verificationAgeEstimate: v.verificationAgeEstimate,
          verifiedAt: v.verifiedAt,
          online: isOnline,
          liveStatus: live?.status || (isOnline ? 'spectator' : 'offline'),
          currentView: live?.currentView || null,
          createdAt: v.createdAt,
          lastSeenAt: v.lastSeenAt,
          permanentBan: v.permanentBan,
          bannedUntil: v.bannedUntil,
          banReason: v.banReason,
          warningCount: v.warningCount,
          violationCount: v.violationCount,
          totalMatches: v.totalMatches,
          totalMessages: v.totalMessages,
        };
      })
      .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
      .slice(0, 200);

    const countryBreakdown = Array.from(countryMap.values()).sort((a, b) => b.count - a.count);
    const queuedTotal = queues.text + queues.voice + queues.video;
    const spectatorCount = spectators.filter((s) => s.status === 'spectator').length;
    const inChatCount = activeRoomsList.length * 2;

    return {
      generatedAt: new Date().toISOString(),
      metrics: {
        totalVisitors: allVisitors.length,
        verifiedVisitors: allVisitors.filter((v) => v.verified).length,
        onlineVisitors: onlineSet.size,
        spectatorCount,
        queuedTotal,
        inChatCount,
        activeRooms: activeRoomCount,
        queueText: queues.text,
        queueVoice: queues.voice,
        queueVideo: queues.video,
        totalFriendships: Object.keys(this.data.friendships).length,
        totalMatches: this.data.analytics.totalMatches,
        messagesSent: this.data.analytics.totalMessagesSent,
        messagesBlocked: this.data.analytics.totalMessagesBlocked,
        voiceCalls: this.data.analytics.totalVoiceCalls,
        videoCalls: this.data.analytics.totalVideoCalls,
        verificationsPassed: this.data.analytics.totalVerificationsPassed,
        verificationsRejected: this.data.analytics.totalVerificationsRejected,
        feedbackYes:this.data.analytics.feedbackYes,
        feedbackNo:this.data.analytics.feedbackNo,
        openReports: this.data.reports.filter((r) => r.status === 'open' || r.status === 'reviewing').length,
        activeRestrictions: this.data.restrictions.filter((r) => r.active).length,
      },
      spectators,
      activeRoomsList,
      countryBreakdown,
      hourlyActivity: this.data.analytics.hourly.slice(-12).map((h) => ({
        hour: h.label,
        matches: h.matches,
        messages: h.messages,
        blocked: h.blocked,
      })),
      visitors,
      verificationRequests: this.getManualVerificationRequests(),
      appeals: this.data.appeals,
      trustReviews: this.data.trustReviews.slice(0,200),
      reports: this.data.reports.filter(r=>!r.archivedAt).sort((a,b)=>reportPriority(b)-reportPriority(a)||a.createdAt.localeCompare(b.createdAt)).slice(0,100).map(r=>this.hydrateReport(r)),
      moderationLogs: this.data.moderationLogs.slice(0, 120),
      restrictions: this.data.restrictions.slice(0, 100),
      customRules: this.data.customRules,
      config: this.data.config,
    };
  }
}

export const store = new DurableStore();
