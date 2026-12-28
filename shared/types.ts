import type {Avatar,Interest,Receipt} from './experience';
import type {DeclaredArea} from './declared-area';
import type {PublicBadge,ControlData,ManualBadge} from './control';
export const GENDER_OPTIONS = ['male','female','prefer_not_to_say'] as const;
export type Gender = typeof GENDER_OPTIONS[number];
export function genderLabel(gender: Gender | null | undefined): string {
  return gender === 'male' ? 'Male' : gender === 'female' ? 'Female' : 'Prefer not to say';
}
export interface ChatFeedbackPrompt { id: string; roomId: string; peerHandle: string; endedAt: string; kind?: "chat" | "audio_call" | "video_call"; contextType?: ContextType; }
export type ChatFeedbackAnswer = 'yes' | 'no';
export type ChatMode = 'text' | 'voice' | 'video';
export type StrictnessLevel = 'standard' | 'strict' | 'maximum';
export type ModerationCategory = 'contact_info' | 'harassment' | 'profanity' | 'evasion' | 'link' | 'nsfw';
export type ModerationSeverity = 'low' | 'medium' | 'high' | 'critical';
export type RestrictionAction = 'warning' | 'temp_ban_1h' | 'temp_ban_24h' | 'perm_ban' | 'lifted';
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';
export type ContextType = 'stranger_text' | 'stranger_voice' | 'stranger_video' | 'friend_text' | 'friend_call';

export interface CountryInfo {
  code: string;
  name: string;
  flag: string;
  source: 'edge-header' | 'geoip' | 'timezone-estimate' | 'unknown';
}

/** Admin-only coarse network estimate, never a precise address. */
export interface AdminArea {
  name: string;
  source: 'edge-header' | 'geoip';
  observedAt: string;
}

export type VerificationMode = 'manual' | 'hybrid' | 'automatic';
export type SelfieScreen = 'pending' | 'passed' | 'review_required' | 'unavailable';
export interface VerificationEngineStatus {adminOnline:boolean; screenEnabled:boolean; assuranceConfigured:boolean; providerConnected?:boolean;}
export type VerificationStatus = 'not_submitted' | 'pending' | 'approved' | 'rejected' | 'reupload_required';
export const SELFIE_REJECTION_REASONS=['Blurry Image','Face Not Visible','Poor Lighting','Incorrect Selfie','Multiple Faces','Suspicious Image','Custom Reason'] as const;
export type SelfieRejectionReason=typeof SELFIE_REJECTION_REASONS[number];

export interface ManualVerificationRequest {
  reviewMethod?: 'automatic' | 'manual';
  selfieScreen?: SelfieScreen;
  assuranceConfirmed?: boolean;
  declaredGender?: Gender;
  visitorId: string;
  requestId: string;
  displayHandle: string;
  gender: Gender;
  country: CountryInfo;
  status: 'pending' | 'approved' | 'rejected' | 'reupload_required';
  submittedAt: string;
  reviewedAt: string | null;
  reviewReason: string | null;
  rejectionReason?: SelfieRejectionReason;
  hasPhoto: boolean;
}

export const TEXT_REVIEW_POLICY_VERSION='2026-12-21-text-review-v1';
export interface LiveTextReviewAudit {
  id:string;roomId:string;userAId:string;userBId:string;reviewedBy:string;reason:string;startedAt:string;endedAt?:string;endReason?:string;
}
export interface VisitorPublicProfile {
  avatar?:Avatar; interests?:Interest[];
  entryAcceptance?:{gender:Gender;localScreenConsent:boolean;acceptedAt:string};
  badges?:PublicBadge[];
  selfieScreen?: SelfieScreen;
  verificationRequestId?: string;
  visitorId: string;
  displayHandle: string;
  gender: Gender;
  country: CountryInfo;
  verified: boolean;
  verifiedAt: string | null;
  textReviewConsentAccepted?:boolean;
  verificationStatus: VerificationStatus;
  verificationReason: string | null;
  provisionalChatAllowed: boolean;
  reuploadKeepsText: boolean;
  trustScore: number;
  voiceAvailable: boolean;
  videoAvailable: boolean;
  online: boolean;
  banned: boolean;
  bannedUntil: string | null;
  banReason: string | null;
  warningCount: number;
  violationCount: number;
}

export type NoticePlacement='top'|'popup';
export interface VisitorNotice {id:string;kind:'name'|'trust'|'reward'|'warning'|'message';placement:NoticePlacement;title:string;text:string;createdAt:string;delta?:number;score?:number;messageId?:string;badgeReward?:{name:ManualBadge;expiresAt:number|null};}
export interface AdminSupportMessage {
  id: string;
  sender: 'admin' | 'visitor';
  placement?:NoticePlacement;
  text: string;
  createdAt: string;
  kind: 'message' | 'warning' | 'restriction_notice' | 'reupload_request' | 'selfie_submitted';
}

export interface AdminSupportThread {
  visitorId: string;
  displayHandle: string;
  verificationStatus: VerificationStatus;
  online: boolean;
  lastMessage: AdminSupportMessage | null;
}

export type CallMode = 'voice'|'video';
export type CallApprovalStatus = 'pending'|'approved'|'denied'|'revoked';
export interface CallApplication {
  id:string;
  pairId:string;
  userA:string;
  userB:string;
  applicantId:string;
  mode:CallMode;
  status:CallApprovalStatus;
  createdAt:string;
  reviewedAt?:string;
  reviewedBy?:string;
}
export interface DurationRewardProgress {
  targetSeconds: number;
  textSeconds: number | null;
  callSeconds: number | null;
  status: 'idle' | 'tracking' | 'earned' | 'unavailable';
  awardedPoints: number | null;
}
export interface CallApprovalView {
  durationReward: DurationRewardProgress;
  totalMessages:number;
  ownMessages:number;
  peerMessages:number;
  enoughMessages:boolean;
  eligible:boolean;
  voice:{status:CallApprovalStatus|'none';canCall:boolean};
  video:{status:CallApprovalStatus|'none';canCall:boolean};
  videoEligible:boolean;
  ownTrustScore:number;
  videoTrustReady:boolean;
  videoSafetyReady:boolean;
}
export interface AdminCallApplication extends CallApplication {
  nameA:string;
  nameB:string;
  totalMessages:number;
  bothVerified:boolean;
}

export interface ChatMessage {
  receipt?:Receipt;
  id: string;
  roomId: string;
  senderId: string;
  senderHandle: string;
  text: string;
  createdAt: string;
  channel: 'text' | 'voice_transcript';
}

export interface FriendSummary {
  avatar?:Avatar; interests?:Interest[]; trustScore?:number; lastSeenAt?:string;
  badges?:PublicBadge[];
  friendshipId: string;
  visitorId: string;
  displayHandle: string;
  gender: Gender;
  country: CountryInfo;
  online: boolean;
  inCall: boolean;
  createdAt: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
}

export interface FriendMessage {
  receipt?:Receipt;
  id: string;
  friendshipId: string;
  senderId: string;
  senderHandle: string;
  text: string;
  createdAt: string;
}

export interface ModerationDecision {
  allowed: boolean;
  severity: ModerationSeverity | 'none';
  categories: ModerationCategory[];
  reason: string;
  detectedBy: 'deterministic' | 'cross_message' | 'hybrid' | 'clean' | 'unavailable';
  actionTaken: 'allow' | 'block' | 'warn_and_block' | 'auto_disconnect' | 'auto_suspend';
}

export interface CustomModerationRule {
  id: string;
  phrase: string;
  language: 'en' | 'bn' | 'banglish' | 'any';
  category: ModerationCategory;
  severity: ModerationSeverity;
  enabled: boolean;
  createdAt: string;
}

export interface SafetyAppeal {
  id: string; visitorId: string; reason: string; status: 'open' | 'resolved' | 'dismissed'; note: string; createdAt: string; reviewedBy?: string;
}
export interface TrustReview {
  id: string; visitorId: string; delta: number; score: number; previousScore?: number; appliedDelta?: number; reason: string; reviewer: string; createdAt: string; source?:'duration'|'positive_feedback'; rewardKey?:string;
}
export interface TurnBudgetStatus {
  state: 'unconfigured' | 'unavailable' | 'limit' | 'paused' | 'warning' | 'ok';
  reason: string;
  allowed: boolean;
  usedGB: number | null;
  lastCheckedAt: string | null;
  windowFrom: string;
  windowThrough: string;
  activeCalls: number;
  estimatedOverageUSD: number | null;
  turnConfigured?:boolean;
  mediaSafetyReady?:boolean;
  videoSafetyReady?:boolean;
}
export interface PlatformConfig {
  verificationMode: VerificationMode;
  limitedLobbyEnabled: boolean;
  gameTicTacToe?:boolean;
  gameRockPaperScissors?:boolean;
  gameLudo?:boolean;
  watchTogether?:boolean;
  vibeMateProEnabled?:boolean;
  turnWarningGB: number;
  turnCutoffGB: number;
  turnBudgetPaused: boolean;
  maxConcurrentCalls: number;
  maxCallMinutes: number;
  voiceCallsEnabled: boolean;
  videoCallsEnabled: boolean;
  strictness: StrictnessLevel;
  voiceModerationEnabled: boolean;
  videoFrameCheckEnabled: boolean;
  autoSuspendThreshold: number;
  maintenanceMode: boolean;
  matchingPaused?:boolean;
  newEntryDisabled?:boolean;
  textChatDisabled?:boolean;
  publicShutdown?:boolean;
  maintenanceWindow?:{startsAt:number;endsAt:number}|null;
  supplementalPolicy?:string;
  welcomeNotice: string;
  updatedAt: string;
}

export type ReportAction = 'warning'|'temp_ban_1h'|'temp_ban_24h'|'perm_ban'|'trust_plus_10'|'trust_minus_10'|'trust_minus_20';
export interface ReportActionEntry {action:ReportAction;reason:string;reviewedBy:string;createdAt:string;resultId:string;score?:number;}
export interface ReportRecord {
  source?: 'chat_feedback';
  id: string;
  reporterId: string;
  reportedId: string;
  reporterHandle?:string;
  reportedHandle?:string;
  actions?:ReportActionEntry[];
  archivedAt?:string;
  archivedBy?:string;
  notifications?:Array<{actionResultId:string;messageId:string;text:string;sentAt:string;reviewedBy:string}>;
  reportedAccount?: {visitorId:string;displayHandle:string;verified:boolean;trustScore:number}|null;
  reporterAccount?: {visitorId:string;displayHandle:string}|null;
  reason: string;
  details: string;
  contextType: ContextType;
  roomId: string | null;
  transcriptExcerpt: string;
  status: ReportStatus;
  resolutionNote: string;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReportVisitorProfile {
  visitorId:string; displayHandle:string; gender:Gender|null; country:CountryInfo;
  verified:boolean; verificationStatus:VerificationStatus; trustScore:number;
  warningCount:number; violationCount:number; permanentBan:boolean; bannedUntil:string|null;
  createdAt:string; requestId?:string; hasPhoto:boolean;
}

export interface ModerationLogRecord {
  id: string;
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
  createdAt: string;
}

export interface RestrictionRecord {
  id: string;
  visitorId: string;
  action: RestrictionAction;
  reason: string;
  active: boolean;
  expiresAt: string | null;
  issuedBy: string;
  createdAt: string;
}

export type VisitorLiveStatus = 'spectator' | 'queued' | 'in_chat' | 'admin' | 'offline';

export interface LiveSpectatorRecord {
  visitorId: string;
  displayHandle: string;
  country: CountryInfo;
  adminArea?: AdminArea;
  declaredArea?: DeclaredArea;
  gender: Gender | null;
  verified: boolean;
  currentView: string;
  status: VisitorLiveStatus;
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  connectedAt: string;
  lastActiveAt: string;
}

export interface LiveReviewStatus {
  id:string; state:'pending'|'active'; expiresAt:number; consents:number; ownConsent?:boolean;
}
export interface ActiveRoomSummary {
  roomId: string;
  mode: ChatMode;
  userAId?:string;
  userBId?:string;
  callStartedAt?:string;
  callMode?:CallMode;
  liveReview?:LiveReviewStatus|null;
  userAHandle: string;
  userACountry: CountryInfo;
  userBHandle: string;
  userBCountry: CountryInfo;
  messageCount: number;
  startedAt: string;
}

export interface AdminVisitorRecord {
  visitorId: string;
  displayHandle: string;
  gender: Gender;
  country: CountryInfo;
  adminArea?: AdminArea;
  declaredArea?: DeclaredArea;
  verified: boolean;
  trustScore: number;
  hasVerificationPhoto: boolean;
  verificationAgeEstimate: string | null;
  verifiedAt: string | null;
  online: boolean;
  liveStatus: VisitorLiveStatus;
  currentView: string | null;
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

export interface AdminDashboardData {
  vibeMatePro?:import('./vibemate-pro').ProHealth;
  control?:ControlData;
  generatedAt: string;
  metrics: {
    totalVisitors: number;
    verifiedVisitors: number;
    onlineVisitors: number;
    spectatorCount: number;
    queuedTotal: number;
    inChatCount: number;
    activeRooms: number;
    queueText: number;
    queueVoice: number;
    queueVideo: number;
    totalFriendships: number;
    totalMatches: number;
    messagesSent: number;
    messagesBlocked: number;
    voiceCalls: number;
    videoCalls: number;
    verificationsPassed: number;
    verificationsRejected: number;
    feedbackYes: number;
    feedbackNo: number;
    openReports: number;
    activeRestrictions: number;
  };
  spectators: LiveSpectatorRecord[];
  activeRoomsList: ActiveRoomSummary[];
  countryBreakdown: Array<{ code: string; name: string; flag: string; count: number }>;
  hourlyActivity: Array<{ hour: string; matches: number; messages: number; blocked: number }>;
  visitors: AdminVisitorRecord[];
  verificationRequests: ManualVerificationRequest[];
  verificationEngine?: VerificationEngineStatus;
  limitedLobby?: import("./limited-lobby").LobbySnapshot;
  appeals: SafetyAppeal[];
  trustReviews: TrustReview[];
  reports: ReportRecord[];
  moderationLogs: ModerationLogRecord[];
  restrictions: RestrictionRecord[];
  customRules: CustomModerationRule[];
  config: PlatformConfig;
  turnBudget: TurnBudgetStatus;
}

