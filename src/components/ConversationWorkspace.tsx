import {useExperience} from '../lib/experience';
import {VibeAvatar,InterestChips,ReceiptLabel} from './VibePreferences';
import type {Avatar,Interest} from '../../shared/experience';
import {VibePlayPanel} from './VibePlayPanel';
import {VibeWatchPanel} from './VibeWatchPanel';
import {BadgeList} from './BadgeList';
import { genderLabel } from '../../shared/types';
import {
  Ban,
  Eye,
  EyeOff,
  Flag,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  UserCheck,
  UserPlus,
  Video,
  VideoOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, ChatMode, CountryInfo, Gender, VisitorPublicProfile } from '../../shared/types';
import { useWebRTC } from '../hooks/useWebRTC';
import { api } from '../lib/api';
import { CallApprovalPanel, useCallApproval } from './CallApprovalPanel';
import { ReportModal } from './ReportModal';
import { TrustPointsGuide } from './TrustPointsGuide';

export interface ActivePeer {
  avatar?:Avatar; interests?:Interest[]; trustScore?:number; sharedInterests?:Interest[];
  badges?:import("../../shared/control").PublicBadge[];
  visitorId: string;
  displayHandle: string;
  gender: Gender;
  country: CountryInfo;
  verified: boolean;
}

export interface BlockedNotice {
  id: string;
  reason: string;
  categories: string[];
  channel: string;
  createdAt: string;
}

interface ConversationWorkspaceProps {
  profile: VisitorPublicProfile;
  wsConnected: boolean;
  onlineCount: number;
  queueCounts?: { text: number; voice: number; video: number };
  wsError?: string | null;
  selectedMode: ChatMode;
  onSelectMode: (mode: ChatMode) => void;
  matchStatus: 'idle' | 'waiting' | 'matched' | 'ended';
  endedReason: string | null;
  roomId: string | null;
  roomInitiator: boolean;
  peer: ActivePeer | null;
  alreadyFriends: boolean;
  friendStatus: 'none' | 'sent' | 'received' | 'matched';
  messages: ChatMessage[];
  peerTyping: boolean;
  blockedNotices: BlockedNotice[];
  peerSafetyAlert: string | null;
  incomingRoomCall?: {
    roomId: string;
    mode: 'voice' | 'video';
    fromHandle: string;
    fromCountry: { name: string; flag: string };
  } | null;
  outgoingRoomCall?: { roomId: string; mode: 'voice' | 'video' } | null;
  activeRoomCall?: { roomId: string; mode: 'voice' | 'video'; initiator: boolean } | null;
  callNotice?: string | null;
  signalHandlerRef: React.MutableRefObject<((type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => void) | null>;
  onJoinQueue: (mode: ChatMode) => void;
  onCancelQueue: () => void;
  onNextStranger: (mode: ChatMode) => void;
  onDisconnect: () => void;
  onRoomCallAction?: (action: 'invite' | 'accept' | 'decline' | 'end', mode?: 'voice' | 'video') => void;
  onSendMessage: (text: string) => void;
  onTyping: (isTyping: boolean) => void;
  onAddFriend: () => void;
  onSendSignal: (type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown, roomId?: string) => void;
  onOpenFriends: () => void;
  onEditProfile?:()=>void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ConversationWorkspace(props: ConversationWorkspaceProps) {
  const {t}=useExperience();
  const {
    profile,
    wsConnected,
    onlineCount,
    queueCounts = { text: 0, voice: 0, video: 0 },
    wsError = null,
    selectedMode,
    onSelectMode,
    matchStatus,
    endedReason,
    roomId,
    roomInitiator,
    peer,
    alreadyFriends,
    friendStatus,
    messages,
    peerTyping,
    blockedNotices,
    peerSafetyAlert,
    incomingRoomCall = null,
    outgoingRoomCall = null,
    activeRoomCall = null,
    callNotice = null,
    signalHandlerRef,
    onJoinQueue,
    onCancelQueue,
    onNextStranger,
    onDisconnect,
    onRoomCallAction,
    onSendMessage,
    onTyping,
    onAddFriend,
    onSendSignal,
    onOpenFriends,
  } = props;

  const [draft, setDraft] = useState('');
  useEffect(()=>{if(selectedMode!=='text')onSelectMode('text');},[selectedMode,onSelectMode]);
  const callApproval=useCallApproval(matchStatus==='matched'?roomId:null);
  const [reportOpen, setReportOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingRef=useRef(0);
  useEffect(()=>{
    setDraft('');lastTypingRef.current=0;
    return()=>{if(typingTimerRef.current)clearTimeout(typingTimerRef.current);};
  },[roomId]);

  const isCallActive = matchStatus === 'matched' && Boolean(activeRoomCall) && Boolean(roomId);
  const activeCallMode: 'voice' | 'video' = activeRoomCall?.mode || (selectedMode === 'video' ? 'video' : 'voice');

  const sendRtcSignal = useCallback(
    (type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => {
      if (roomId) onSendSignal(type, payload, roomId);
    },
    [roomId, onSendSignal]
  );

  const rtc = useWebRTC({
    active: isCallActive,
    mode: activeCallMode,
    initiator: Boolean(activeRoomCall?.initiator ?? roomInitiator),
    roomId: roomId || undefined,
    peerId: peer?.visitorId,
    sendSignal: sendRtcSignal,
  });

  useEffect(() => {
    signalHandlerRef.current = rtc.handleSignal;
    return () => {
      signalHandlerRef.current = null;
    };
  }, [rtc.handleSignal, signalHandlerRef]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, blockedNotices, peerTyping]);

  useEffect(() => {
    if (friendStatus === 'matched') {
      setStatusBanner('Mutual friendship confirmed. You can now stay connected inside your Friends dashboard.');
    }
  }, [friendStatus]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || matchStatus !== 'matched') return;
    onSendMessage(cleaned);
    setDraft('');
    onTyping(false);lastTypingRef.current=0;if(typingTimerRef.current)clearTimeout(typingTimerRef.current);
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (matchStatus !== 'matched') return;
    if(Date.now()-lastTypingRef.current>850){onTyping(Boolean(val.trim()));lastTypingRef.current=Date.now();}
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => onTyping(false), 1200);
  };

  const handleBlock = async () => {
    if (!peer) return;
    try {
      await api.blockVisitor(peer.visitorId);
      setStatusBanner('Blocked this visitor. They will never be matched with you again.');
      onDisconnect();
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Failed to block visitor.');
    }
  };

  const contextType = (activeRoomCall?.mode || selectedMode) === 'video' ? 'stranger_video' : (activeRoomCall?.mode || selectedMode) === 'voice' ? 'stranger_voice' : 'stranger_text';

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col px-4 py-6 sm:px-6 lg:py-8">
      {/* Top workspace toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-line)] pb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="font-display font-semibold text-[var(--color-ink)]">
            <button type="button" onClick={props.onEditProfile} className="inline-flex items-center gap-2 text-left"><VibeAvatar avatar={profile.avatar}/>{profile.displayHandle} <BadgeList badges={profile.badges}/></button>
          </span>
          <span className={`text-xs ${profile.verified?'text-[var(--color-brand)]':'text-[var(--color-warn)]'}`}>{profile.verified?`Verified · Trust ${profile.trustScore}/100`:'Waiting for admin approval'}</span>
          {profile.verified&&<TrustPointsGuide score={profile.trustScore}/>}
          <span className="text-[var(--color-ink-muted)]" aria-hidden="true">·</span>
          <span className="text-[var(--color-ink-secondary)] capitalize">{t(genderLabel(profile.gender))}</span>
          <span className="text-[var(--color-ink-muted)]" aria-hidden="true">·</span>
          
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-ink-muted)] tabular-nums">
            <span
              className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-[var(--color-brand)]' : 'bg-[var(--color-warn)]'}`}
              aria-hidden="true"
            />
            {wsConnected ? `${onlineCount} online` : 'Reconnecting…'}
          </span>
        </div>

        {profile.verified&&<div className="w-full flex flex-wrap items-center gap-2 text-xs"><span className="font-semibold text-[var(--color-brand)]">{t('Smart matching')}</span><InterestChips interests={profile.interests}/><button type="button" onClick={props.onEditProfile} className="underline text-[var(--color-ink-secondary)]">{t('Edit profile')}</button></div>}
        {/* Mode segmented control */}
        <div className="flex items-center gap-1 rounded-lg bg-[var(--color-surface-muted)] p-1">
          {([
            { id: 'text', label: 'Text', icon: MessageSquare },
          ] as Array<{ id: ChatMode; label: string; icon: typeof MessageSquare }>).map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={matchStatus === 'matched' || matchStatus === 'waiting' || (m.id==='voice' && !profile.voiceAvailable) || (m.id==='video' && !profile.videoAvailable)}
              onClick={() => onSelectMode(m.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-60 ${
                selectedMode === m.id
                  ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-sm'
                  : 'text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]'
              }`}
            >
              <m.icon className="h-3.5 w-3.5" />
              <span>{t(m.label)}</span>
            </button>
          ))}
        </div>
      </div>

      {!profile.verified && <div className="mb-4 rounded-lg border border-[var(--color-warn)]/30 bg-[var(--color-surface-muted)] px-4 py-3 text-sm text-[var(--color-ink-secondary)]"><strong className="text-[var(--color-warn)]">Pending admin review.</strong> All member chat is locked until admin approval.</div>}
      {/* Idle / Waiting / Ended canvas */}
      {matchStatus !== 'matched' && (
        <div className="flex min-h-[480px] flex-col items-center justify-center rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-16 text-center">
          {matchStatus === 'waiting' ? (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-[var(--color-brand)]" />
              <h2 className="mt-5 font-display text-2xl font-bold text-[var(--color-ink)]">
                {t(profile.verified?'Finding a verified stranger…':'Waiting for admin approval…')}
              </h2>
              <p className="mt-2 max-w-md text-sm text-[var(--color-ink-secondary)]">
                Matching you in <strong>{selectedMode}</strong> mode with {profile.verified?'another verified member.':'verified members only.'}
              </p>
              <p className="mt-2 text-xs text-[var(--color-ink-muted)] tabular-nums">
                {onlineCount} online · Queues — Text: {queueCounts.text} · Voice: {queueCounts.voice} · Video: {queueCounts.video}
              </p>
              {(['text', 'voice', 'video'] as ChatMode[])
                .filter((m) => m === 'text' && m !== selectedMode && queueCounts[m] > 0)
                .map((otherMode) => (
                  <button
                    key={otherMode}
                    type="button"
                    onClick={() => onJoinQueue(otherMode)}
                    className="mt-4 rounded-lg border border-[var(--color-brand)]/40 bg-[var(--color-brand-soft)] px-4 py-2 text-xs font-medium text-[var(--color-brand)] hover:opacity-90"
                  >
                    {queueCounts[otherMode]} waiting in {otherMode} — Switch &amp; Match
                  </button>
                ))}
              {!wsConnected && (
                <p className="mt-3 text-xs text-[var(--color-warn)]">
                  Reconnecting to live server… you will rejoin automatically.
                </p>
              )}
              <button
                type="button"
                onClick={onCancelQueue}
                className="mt-7 rounded-lg border border-[var(--color-line-strong)] px-5 py-2.5 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              >
                {t("Cancel Search")}
              </button>
            </>
          ) : (
            <>
              <ShieldCheck className="h-9 w-9 text-[var(--color-brand)]" />
              <h2 className="mt-5 font-display text-2xl font-bold text-[var(--color-ink)]">
                {t(matchStatus === 'ended' ? 'Conversation ended' : 'Ready to match')}
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--color-ink-secondary)]">
                {matchStatus === 'ended'
                  ? endedReason === 'blocked'
                    ? 'This conversation was closed and blocked.'
                    : endedReason === 'safety'
                      ? 'This session ended for a safety or verification status change.'
                      : endedReason === 'next'
                        ? 'Your partner moved on to the next stranger.'
                        : 'Your partner disconnected from the session.'
                  : profile.verified?'Start a text match. Complete 40 two-way text exchanges before applying for admin-approved calls.':'Wait for admin approval before entering a text match.'}
              </p>
              {wsError && (
                <p className="mt-4 max-w-md rounded-lg bg-[var(--color-danger-soft)] px-4 py-2 text-xs text-[var(--color-danger)]">
                  {wsError}
                </p>
              )}
              {statusBanner && (
                <p className="mt-4 max-w-md rounded-lg bg-[var(--color-surface-muted)] px-4 py-2 text-xs text-[var(--color-ink-secondary)]">
                  {statusBanner}
                </p>
              )}
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setStatusBanner(null);
                    onJoinQueue(selectedMode);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand)] px-6 py-3 text-sm font-semibold text-white hover:bg-[var(--color-brand-hover)] transition-colors"
                >
                  <span>{t(matchStatus === 'ended' ? 'Find Next Stranger' : 'Start Text Match')}</span>
                </button>
                {profile.verified && <button
                  type="button"
                  onClick={onOpenFriends}
                  className="rounded-lg border border-[var(--color-line-strong)] px-5 py-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
                >
                  {t("Friends Dashboard")}
                </button>}
              </div>
            </>
          )}
        </div>
      )}

      {/* Active matched conversation */}

      {matchStatus === 'matched' && peer && (
        <div className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)]">
          {/* Match header */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-line)] px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-display text-base font-bold text-[var(--color-ink)]">
                <VibeAvatar avatar={peer.avatar}/> {peer.displayHandle} <BadgeList badges={peer.badges}/>
              </span>
              <span className="text-[var(--color-ink-muted)]" aria-hidden="true">·</span>
              <span className="text-sm text-[var(--color-ink-secondary)] capitalize">{t(genderLabel(peer.gender))}</span>
              <span className="text-[var(--color-ink-muted)]" aria-hidden="true">·</span>
              
              <span className={`text-xs font-medium ${peer.verified?'text-[var(--color-brand)]':'text-[var(--color-warn)]'}`}>{peer.verified?'Verified':'Pending review'}</span>
              {typeof peer.trustScore==='number'&&<span className="text-xs text-[var(--color-brand)]">{t('Trust score')} {peer.trustScore}/100</span>}
              <div className="w-full"><InterestChips interests={peer.interests}/>{!!peer.sharedInterests?.length&&<div className="mt-1 text-xs text-[var(--color-brand)]">{t('Shared interests')}<InterestChips interests={peer.sharedInterests}/></div>}</div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile.verified && peer.verified && onRoomCallAction && !isCallActive && !outgoingRoomCall && (
                <>
                  <button
                    type="button"
                    disabled={!profile.voiceAvailable||!callApproval.access?.voice.canCall} onClick={() => onRoomCallAction('invite', 'voice')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] whitespace-nowrap shrink-0 disabled:opacity-40"
                  >
                    <Phone className="h-3.5 w-3.5" />
                    <span>{t("Audio Call")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!profile.videoAvailable||!callApproval.access?.video.canCall} onClick={() => onRoomCallAction('invite', 'video')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] whitespace-nowrap shrink-0 disabled:opacity-40"
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>{t('Video Call')}</span>
                  </button>
                </>
              )}
              {profile.verified && peer.verified && (alreadyFriends || friendStatus === 'matched' ? (
                <button
                  type="button"
                  onClick={onOpenFriends}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-brand-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--color-brand)] whitespace-nowrap shrink-0"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>{t('Chat with friend')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onAddFriend}
                  disabled={friendStatus === 'sent'}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    friendStatus === 'received'
                      ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-white'
                      : 'border-[var(--color-line-strong)] bg-[var(--color-canvas)] text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] disabled:opacity-60'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>
                    {t(friendStatus === 'sent' ? 'Friend Request Sent' : friendStatus === 'received' ? 'Accept Mutual Friend' : 'Add Friend')}
                  </span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)] whitespace-nowrap shrink-0"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>{t('Report')}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleBlock()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-danger)]/25 px-3 py-1.5 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] whitespace-nowrap shrink-0"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>{t('Block')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatusBanner(null);
                  onNextStranger(selectedMode);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#f3f6f4] px-3 py-1.5 text-xs font-semibold text-[#090d0b] hover:bg-white whitespace-nowrap shrink-0 transition-colors"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>Next Stranger</span>
              </button>

              <button
                type="button"
                onClick={onDisconnect}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line)] px-3 py-1.5 text-xs font-medium text-[var(--color-ink-secondary)] hover:text-[var(--color-danger)] whitespace-nowrap shrink-0"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span>{t('Disconnect')}</span>
              </button>
            </div>
          </div>

          {roomId&&<VibePlayPanel key={roomId} context={{roomId}}/>}
          {roomId&&<VibeWatchPanel key={"watch:"+roomId} context={{roomId}}/>}
                <CallApprovalPanel {...callApproval}/>
          {incomingRoomCall && !isCallActive && onRoomCallAction && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-brand)]/35 bg-[var(--color-brand-soft)] px-5 py-3">
              <p className="text-sm text-[var(--color-ink)]">
                <strong>{incomingRoomCall.fromHandle}</strong> is inviting you to a{' '}
                <strong>{incomingRoomCall.mode === 'video' ? 'video' : 'voice'}</strong> call. Accept to start talking.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRoomCallAction('accept', incomingRoomCall.mode)}
                  className="rounded-lg bg-[var(--color-brand)] px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => onRoomCallAction('decline')}
                  className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 py-1.5 text-xs font-medium text-[var(--color-ink)]"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {outgoingRoomCall && !isCallActive && onRoomCallAction && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-brand)]/25 bg-[var(--color-brand-soft)] px-5 py-2.5">
              <span className="text-xs font-medium text-[var(--color-ink)]">
                Calling <strong>{peer.displayHandle}</strong> ({outgoingRoomCall.mode})… waiting for them to accept.
              </span>
              <button
                type="button"
                onClick={() => onRoomCallAction('end')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-danger)] px-3 py-1.5 text-xs font-medium text-white"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          )}

          {(statusBanner || callNotice) && (
            <div className="border-b border-[var(--color-line)] bg-[var(--color-brand-soft)] px-5 py-2 text-xs font-medium text-[var(--color-brand)]">
              {statusBanner || callNotice}
            </div>
          )}

          {peerSafetyAlert && (
            <div className="flex items-center gap-2 border-b border-[var(--color-warn)]/25 bg-[var(--color-warn-soft)] px-5 py-2 text-xs font-medium text-[var(--color-warn)]">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{peerSafetyAlert}</span>
            </div>
          )}

          <div className={`grid ${!isCallActive ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
            {/* Voice / Video stage */}
            {isCallActive && (
              <div className="flex flex-col justify-between bg-[#0f1614] text-white lg:col-span-7">
                {activeCallMode === 'video' ? (
                  <div className="relative aspect-[4/3] w-full overflow-hidden lg:min-h-[440px] lg:aspect-auto lg:flex-1">
                    <video
                      ref={rtc.remoteVideoRef}
                      autoPlay
                      playsInline
                      className={`h-full w-full object-cover transition-all ${rtc.safetyBlur ? 'blur-2xl scale-105' : ''}`}
                    />
                    {rtc.callState !== 'connected' && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0f1614]/90 p-6 text-center">
                        <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
                        <p className="mt-3 text-sm font-medium">
                          {rtc.error || 'Connecting encrypted peer-to-peer video…'}
                        </p>
                      </div>
                    )}
                    {rtc.safetyBlur && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/65 p-6 text-center">
                        <ShieldAlert className="h-8 w-8 text-amber-400" />
                        <p className="mt-3 font-display text-base font-semibold">Safety veil enabled</p>
                        <p className="mt-1 max-w-xs text-xs text-white/80">
                          {rtc.safetyNote || 'Video paused behind a safety blur shield.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => rtc.setSafetyBlur(false)}
                          className="mt-4 rounded-lg bg-white/15 px-4 py-2 text-xs font-medium text-white hover:bg-white/25"
                        >
                          Reveal video
                        </button>
                      </div>
                    )}
                    {/* Self PiP */}
                    <video
                      ref={rtc.localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="absolute right-4 bottom-4 h-24 w-32 rounded-lg border border-white/25 bg-black object-cover -scale-x-100 shadow-lg sm:h-28 sm:w-40"
                    />
                    {/* Top scrim metadata */}
                    <div className="absolute top-0 inset-x-0 flex items-center justify-between bg-gradient-to-b from-black/70 to-transparent px-4 py-3 text-xs">
                      <span>
                        {peer.displayHandle} · {formatDuration(rtc.durationSec)}
                      </span>
                      <span className="text-white/80">
                        Private relay · Not automatically monitored
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="flex min-h-[380px] flex-1 flex-col items-center justify-center p-10 text-center">
                    <audio ref={rtc.remoteAudioRef} autoPlay />
                    <div className="flex h-20 w-20 items-center justify-center rounded-full border border-white/15 bg-white/5 text-3xl">
                      {peer.displayHandle.slice(0,1).toUpperCase()}
                    </div>
                    <h3 className="mt-5 font-display text-xl font-bold">{peer.displayHandle}</h3>
                    <p className="mt-1 text-sm text-white/70">
                      {rtc.callState === 'connected' ? `Connected · ${formatDuration(rtc.durationSec)}` : rtc.error || 'Connecting audio…'}
                    </p>
                    <p className="mt-4 text-xs text-white/55">
                      Audio is not automatically monitored. Use Report, Block or End Call.
                    </p>
                  </div>
                )}

                {/* Call Controls */}
                <div className="flex flex-wrap items-center justify-center gap-3 border-t border-white/10 bg-[#0b110f] px-4 py-3.5">
                  <button
                    type="button"
                    onClick={rtc.toggleMute}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                      rtc.muted ? 'bg-red-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    {rtc.muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    <span>{rtc.muted ? 'Unmute' : 'Mute'}</span>
                  </button>

                  {activeCallMode === 'video' && (
                    <>
                      <button
                        type="button"
                        onClick={rtc.toggleCamera}
                        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                          rtc.cameraOff ? 'bg-red-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        {rtc.cameraOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                        <span>{rtc.cameraOff ? 'Camera On' : 'Camera Off'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => rtc.setSafetyBlur((b) => !b)}
                        className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-xs font-medium text-white hover:bg-white/20"
                      >
                        {rtc.safetyBlur ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        <span>{rtc.safetyBlur ? 'Unblur' : 'Blur Shield'}</span>
                      </button>


                    </>
                  )}

                  {onRoomCallAction && (
                    <button
                      type="button"
                      onClick={() => onRoomCallAction('end')}
                      className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
                    >
                      <PhoneOff className="h-4 w-4" />
                      <span>{t('End Call')}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Moderated text chat panel */}
            <div className={`flex flex-col ${!isCallActive ? 'h-[520px]' : 'h-[480px] border-t border-[var(--color-line)] lg:col-span-5 lg:h-[520px] lg:border-t-0 lg:border-l'}`}>
              <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-[var(--color-canvas)] p-5">
                <div className="rounded-lg bg-[var(--color-surface-muted)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--color-ink-secondary)]">
                  Connected with <strong>{peer.displayHandle}</strong>. Phone numbers, emails, social handles, external links, and abusive language in English, বাংলা, or Banglish are blocked before delivery.
                </div>

                {messages.map((m) => {
                  const mine = m.senderId === profile.visitorId;
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          mine
                            ? 'bg-[var(--color-brand)] text-white'
                            : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                        }`}
                      >
                        {m.text}
                      </div>
                      <span className="mt-1 px-1 font-mono text-[10px] text-[var(--color-ink-muted)] tabular-nums">
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} {mine&&<ReceiptLabel receipt={m.receipt}/>}
                      </span>
                    </div>
                  );
                })}

                {blockedNotices.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--color-danger)]"
                  >
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        Blocked before delivery ({b.channel === 'voice_transcript' ? 'voice guard' : 'text safety rules'})
                      </p>
                      <p className="mt-0.5 opacity-90">{b.reason}</p>
                    </div>
                  </div>
                ))}

                {peerTyping && (
                  <p className="text-xs italic text-[var(--color-ink-muted)]">{peer.displayHandle} {t('is typing…')}</p>
                )}
              </div>

              <form onSubmit={handleSubmit} className="flex items-center gap-2.5 border-t border-[var(--color-line)] bg-[var(--color-surface)] p-3.5">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  maxLength={1000}
                  placeholder={t('Write a respectful message…')}
                  className="flex-1 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)]"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label={t('Send message')}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)] disabled:opacity-40 transition-colors"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {peer && (
        <ReportModal
          open={reportOpen}
          reportedId={peer.visitorId}
          reportedHandle={peer.displayHandle}
          contextType={contextType}
          roomId={roomId}
          onClose={() => setReportOpen(false)}
          onSubmitted={(blocked) => {
            setReportOpen(false);
            setStatusBanner(blocked ? 'Report submitted and user blocked.' : 'Report submitted for administrator review.');
            if (blocked) onDisconnect();
          }}
        />
      )}
    </div>
  );
}
