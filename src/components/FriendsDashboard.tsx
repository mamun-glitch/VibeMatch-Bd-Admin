import { genderLabel } from '../../shared/types';
import {
  Ban,
  Flag,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  ShieldAlert,
  UserMinus,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FriendMessage, FriendSummary, VisitorPublicProfile } from '../../shared/types';
import { useWebRTC } from '../hooks/useWebRTC';
import { api } from '../lib/api';
import type { BlockedNotice } from './ConversationWorkspace';
import { CallApprovalPanel, useCallApproval } from './CallApprovalPanel';
import { ReportModal } from './ReportModal';
import { TrustPointsGuide } from './TrustPointsGuide';

interface IncomingCall {
  friendshipId: string;
  mode: 'voice' | 'video';
  fromHandle: string;
  fromCountry: { name: string; flag: string };
}

interface FriendsDashboardProps {
  profile: VisitorPublicProfile;
  friends: FriendSummary[];
  messagesByFriendship: Record<string, FriendMessage[]>;
  blockedNoticesByFriendship: Record<string, BlockedNotice[]>;
  incomingCall: IncomingCall | null;
  outgoingCall?: { friendshipId: string; mode: 'voice' | 'video' } | null;
  activeCall: { friendshipId: string; mode: 'voice' | 'video'; initiator: boolean } | null;
  callNotice?: string | null;
  signalHandlerRef: React.MutableRefObject<((type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => void) | null>;
  onLoadMessages: (friendshipId: string) => void;
  onSendFriendMessage: (friendshipId: string, text: string) => void;
  onStartMatching: () => void;
  onFriendRemoved: (friendshipId: string) => void;
  onCallAction: (action: 'invite' | 'accept' | 'decline' | 'end', friendshipId: string, mode?: 'voice' | 'video') => void;
  onSendSignal: (type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown, roomId?: string, friendshipId?: string) => void;
}

export function FriendsDashboard(props: FriendsDashboardProps) {
  const {
    profile,
    friends,
    messagesByFriendship,
    blockedNoticesByFriendship,
    incomingCall,
    outgoingCall = null,
    activeCall,
    callNotice = null,
    signalHandlerRef,
    onLoadMessages,
    onSendFriendMessage,
    onStartMatching,
    onFriendRemoved,
    onCallAction,
    onSendSignal,
  } = props;

  const [selectedId, setSelectedId] = useState<string | null>(friends[0]?.friendshipId || null);
  const [draft, setDraft] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeFriend = friends.find((f) => f.friendshipId === selectedId) || null;
  const callApproval=useCallApproval(null,activeFriend?.friendshipId);
  const messages = selectedId ? messagesByFriendship[selectedId] || [] : [];
  const blockedNotices = selectedId ? blockedNoticesByFriendship[selectedId] || [] : [];

  useEffect(() => {
    if (!selectedId && friends.length > 0) {
      setSelectedId(friends[0].friendshipId);
    } else if (selectedId && !friends.some((f) => f.friendshipId === selectedId)) {
      setSelectedId(friends[0]?.friendshipId || null);
    }
  }, [friends, selectedId]);

  useEffect(() => {
    if (selectedId) {
      onLoadMessages(selectedId);
    }
  }, [selectedId, onLoadMessages]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, blockedNotices]);

  const sendRtcSignal = useCallback(
    (type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => {
      if (activeCall) {
        onSendSignal(type, payload, undefined, activeCall.friendshipId);
      }
    },
    [activeCall, onSendSignal]
  );

  const rtc = useWebRTC({
    active: Boolean(activeCall),
    mode: activeCall?.mode || 'voice',
    initiator: Boolean(activeCall?.initiator),
    friendshipId: activeCall?.friendshipId,
    peerId: activeFriend?.visitorId,
    sendSignal: sendRtcSignal,
  });

  useEffect(() => {
    signalHandlerRef.current = rtc.handleSignal;
    return () => {
      signalHandlerRef.current = null;
    };
  }, [rtc.handleSignal, signalHandlerRef]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    onSendFriendMessage(selectedId, draft.trim());
    setDraft('');
  };

  const handleRemoveFriend = async () => {
    if (!activeFriend) return;
    try {
      await api.removeFriend(activeFriend.friendshipId);
      onFriendRemoved(activeFriend.friendshipId);
      setBanner('Friend removed.');
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to remove friend.');
    }
  };

  const handleBlockFriend = async () => {
    if (!activeFriend) return;
    try {
      await api.blockVisitor(activeFriend.visitorId);
      onFriendRemoved(activeFriend.friendshipId);
      setBanner('Friend blocked and removed.');
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Failed to block user.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
            Friends Dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--color-ink-secondary)]">
            Mutual friendships are saved securely to your visitor identity without registration. All messages follow the same text safety rules.
          </p>
          {profile.verified&&<div className="mt-2 flex flex-wrap items-center gap-2 text-xs"><span className="font-semibold text-emerald-300">Trust {profile.trustScore}/100</span><TrustPointsGuide score={profile.trustScore}/></div>}
        </div>
        <button
          type="button"
          onClick={onStartMatching}
          className="rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--color-brand-hover)] transition-colors"
        >
          Match New Stranger
        </button>
      </div>

      {incomingCall && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--color-brand)]/30 bg-[var(--color-brand-soft)] px-5 py-3.5">
          <div className="text-sm text-[var(--color-ink)]">
            <strong>{incomingCall.fromHandle}</strong> is inviting you to a{' '}
            <strong>{incomingCall.mode}</strong> call.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onCallAction('accept', incomingCall.friendshipId, incomingCall.mode)}
              className="rounded-lg bg-[var(--color-brand)] px-4 py-1.5 text-xs font-semibold text-white"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() => onCallAction('decline', incomingCall.friendshipId)}
              className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 py-1.5 text-xs font-medium text-[var(--color-ink)]"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {(banner || callNotice) && (
        <div className="mb-4 rounded-lg bg-[var(--color-surface-muted)] px-4 py-2 text-xs text-[var(--color-ink-secondary)]">
          {banner || callNotice}
        </div>
      )}

      {friends.length === 0 ? (
        <div className="flex min-h-[380px] flex-col items-center justify-center rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-10 text-center">
          <Users className="h-9 w-9 text-[var(--color-ink-muted)]" />
          <h2 className="mt-4 font-display text-xl font-bold text-[var(--color-ink)]">
            No mutual friends yet
          </h2>
          <p className="mt-2 max-w-md text-sm text-[var(--color-ink-secondary)]">
            During any stranger conversation, both people can choose Add Friend. Once mutually accepted, they appear here forever — no phone numbers or social links required.
          </p>
          <button
            type="button"
            onClick={onStartMatching}
            className="mt-6 rounded-lg bg-[var(--color-brand)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--color-brand-hover)]"
          >
            Start Matching
          </button>
        </div>
      ) : (
        <div className="grid overflow-hidden rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] lg:grid-cols-12">
          {/* Friends sidebar */}
          <aside className="border-b border-[var(--color-line)] lg:col-span-4 lg:border-b-0 lg:border-r">
            <div className="divide-y divide-[var(--color-line)]">
              {friends.map((f) => (
                <button
                  key={f.friendshipId}
                  type="button"
                  onClick={() => setSelectedId(f.friendshipId)}
                  className={`flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors ${
                    selectedId === f.friendshipId
                      ? 'bg-[var(--color-brand-soft)]/70'
                      : 'hover:bg-[var(--color-canvas)]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-semibold text-[var(--color-ink)]">
                      {f.displayHandle}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                      {genderLabel(f.gender)}
                    </p>
                    {f.lastMessagePreview && (
                      <p className="mt-1 truncate text-xs text-[var(--color-ink-secondary)]">
                        {f.lastMessagePreview}
                      </p>
                    )}
                  </div>
                  <span className={`mt-1 shrink-0 text-[11px] font-medium ${f.online ? 'text-[var(--color-brand)]' : 'text-[var(--color-ink-muted)]'}`}>
                    {f.online ? 'Online' : 'Offline'}
                  </span>
                </button>
              ))}
            </div>
          </aside>

          {/* Active friend chat & optional call */}
          <div className="flex min-h-[560px] flex-col lg:col-span-8">
            {activeFriend && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-5 py-3">
                  <div>
                    <p className="font-display text-base font-bold text-[var(--color-ink)]">
                      {activeFriend.displayHandle}
                    </p>
                    <p className="text-xs text-[var(--color-ink-muted)]">
                      {activeFriend.online ? 'Online now' : 'Offline'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!activeFriend.online || !profile.voiceAvailable || !callApproval.access?.voice.canCall}
                      onClick={() => onCallAction('invite', activeFriend.friendshipId, 'voice')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] disabled:opacity-40"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>Voice</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activeFriend.online || !profile.videoAvailable || !callApproval.access?.video.canCall}
                      onClick={() => onCallAction('invite', activeFriend.friendshipId, 'video')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line)] px-2.5 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)] disabled:opacity-40"
                    >
                      <Video className="h-3.5 w-3.5" />
                      <span>Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      aria-label="Report friend"
                      className="rounded-lg border border-[var(--color-line)] p-1.5 text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)]"
                    >
                      <Flag className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveFriend()}
                      aria-label="Remove friend"
                      className="rounded-lg border border-[var(--color-line)] p-1.5 text-[var(--color-ink-secondary)] hover:text-[var(--color-danger)]"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleBlockFriend()}
                      aria-label="Block friend"
                      className="rounded-lg border border-[var(--color-danger)]/25 p-1.5 text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]"
                    >
                      <Ban className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <CallApprovalPanel {...callApproval}/>
                {outgoingCall && outgoingCall.friendshipId === activeFriend.friendshipId && !activeCall && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-brand)]/25 bg-[var(--color-brand-soft)] px-5 py-3">
                    <span className="text-xs font-medium text-[var(--color-ink)]">
                      Calling <strong>{activeFriend.displayHandle}</strong> ({outgoingCall.mode})… waiting for them to accept.
                    </span>
                    <button
                      type="button"
                      onClick={() => onCallAction('end', outgoingCall.friendshipId)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-danger)] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      <PhoneOff className="h-3.5 w-3.5" />
                      <span>Cancel Call</span>
                    </button>
                  </div>
                )}

                {activeCall && activeCall.friendshipId === activeFriend.friendshipId && (
                  <div className="relative bg-[#0f1614] p-4 text-white">
                    {activeCall.mode === 'video' ? (
                      <div className="relative h-56 w-full overflow-hidden rounded-lg bg-black">
                        <video ref={rtc.remoteVideoRef} autoPlay playsInline className={`h-full w-full object-cover ${rtc.safetyBlur ? "blur-3xl" : ""}`} />
                        <button className="absolute top-2 right-2 z-10 rounded bg-black/70 p-2 text-xs text-white" onClick={() => rtc.setSafetyBlur(b=>!b)}>{rtc.safetyBlur ? "Reveal video" : "Blur video"}</button><video ref={rtc.localVideoRef} autoPlay playsInline muted className="absolute right-3 bottom-3 h-20 w-28 rounded border border-white/25 object-cover -scale-x-100" />
                        {rtc.callState !== 'connected' && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/75 p-4 text-center text-xs text-white/90">
                            {rtc.error || 'Connecting video call…'}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <audio ref={rtc.remoteAudioRef} autoPlay />
                        <span className="text-sm font-medium">
                          {rtc.callState === 'connected'
                            ? `Voice call connected with ${activeFriend.displayHandle}`
                            : rtc.error || `Connecting voice call with ${activeFriend.displayHandle}…`}
                        </span>
                      </div>
                    )}
                    <div className="mt-3 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={rtc.toggleMute}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium"
                      >
                        {rtc.muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                        <span>{rtc.muted ? 'Unmute' : 'Mute'}</span>
                      </button>
                      {activeCall.mode === 'video' && (
                        <button
                          type="button"
                          onClick={rtc.toggleCamera}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium"
                        >
                          {rtc.cameraOff ? <VideoOff className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                          <span>{rtc.cameraOff ? 'Camera On' : 'Camera Off'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onCallAction('end', activeCall.friendshipId)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium"
                      >
                        <PhoneOff className="h-3.5 w-3.5" />
                        <span>End Call</span>
                      </button>
                    </div>
                  </div>
                )}

                <div ref={scrollRef} className="h-[300px] min-h-[220px] flex-1 space-y-3 overflow-y-auto bg-[var(--color-canvas)] p-5">
                  <div className="rounded-lg bg-[var(--color-surface-muted)] px-3.5 py-2 text-xs text-[var(--color-ink-secondary)]">
                    Same safety policy applies to friends: personal contact info, links, and abusive language remain strictly blocked.
                  </div>

                  {messages.map((m) => {
                    const mine = m.senderId === profile.visitorId;
                    return (
                      <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm ${
                            mine
                              ? 'bg-[var(--color-brand)] text-white'
                              : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                          }`}
                        >
                          {m.text}
                        </div>
                        <span className="mt-1 font-mono text-[10px] text-[var(--color-ink-muted)] tabular-nums">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    );
                  })}

                  {blockedNotices.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-start gap-2 rounded-xl border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--color-danger)]"
                    >
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{b.reason}</span>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleSubmit} className="flex items-center gap-2.5 border-t border-[var(--color-line)] bg-[var(--color-surface)] p-3.5">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={1000}
                    placeholder={`Message ${activeFriend.displayHandle}…`}
                    className="flex-1 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3.5 py-2.5 text-sm text-[var(--color-ink)]"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim()}
                    aria-label="Send friend message"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-hover)] disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {activeFriend && (
        <ReportModal
          open={reportOpen}
          reportedId={activeFriend.visitorId}
          reportedHandle={activeFriend.displayHandle}
          contextType="friend_text"
          onClose={() => setReportOpen(false)}
          onSubmitted={(blocked) => {
            setReportOpen(false);
            if (blocked) onFriendRemoved(activeFriend.friendshipId);
            setBanner(blocked ? 'Report submitted and user blocked.' : 'Report submitted.');
          }}
        />
      )}
    </div>
  );
}
