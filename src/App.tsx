import {VibeMateProPanel} from './components/VibeMateProPanel';
import type {ProSnapshot} from '../shared/vibemate-pro';
import {ExperienceProvider,useExperience,playVibeSound} from './lib/experience';
import {VibePreferences} from './components/VibePreferences';
import {latestReceipt,receiptRank,type Avatar,type Interest,type Receipt} from '../shared/experience';
import {useDisplayReceipts} from './lib/display-receipts';
import {PlatformNotices} from './components/PlatformNotices';
import {AdvertisementTicker} from './components/AdvertisementTicker';
import {restoredSessionView} from './lib/session-entry';
import { VisitorNotices } from './components/VisitorNotices';
import { AuditConsent, AuditPolicyStatus } from './components/AuditConsent';
import { LiveReviewConsent } from './components/LiveReviewConsent';
import { VerificationWelcome } from './components/VerificationWelcome';
import { SafetyHeadline } from './components/SafetyHeadline';
import { GENDER_OPTIONS, type Gender, type ChatFeedbackPrompt } from '../shared/types';
import { ChatFeedbackDialog } from './components/ChatFeedbackDialog';
import { AlertCircle } from 'lucide-react';
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type {
  ChatMessage,
  LiveReviewStatus,
  CountryInfo,
  ChatMode,
  FriendMessage,
  FriendSummary,
  VisitorPublicProfile,
} from '../shared/types';
const hasTextAccess=(profile:VisitorPublicProfile)=>profile.provisionalChatAllowed||(profile.verified&&profile.verificationStatus==='approved');
import { AdminDashboard } from './components/AdminDashboard';
import {
  ConversationWorkspace,
  type ActivePeer,
  type BlockedNotice,
} from './components/ConversationWorkspace';
import { FriendsDashboard } from './components/FriendsDashboard';
import { LandingView } from './components/LandingView';
import { Navbar, type AppView } from './components/Navbar';
import { VerificationGate } from './components/VerificationGate';
import { api, ApiError, type PublicStats } from './lib/api';
import { AppealPanel } from './components/AppealPanel';
import { VisitorAdminInbox } from './components/VisitorAdminInbox';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center p-6 text-center">
          <AlertCircle className="h-8 w-8 text-[var(--color-danger)]" />
          <h1 className="mt-4 font-display text-xl font-bold text-[var(--color-ink)]">
            Something went wrong
          </h1>
          <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded-lg bg-[var(--color-brand)] px-5 py-2.5 text-sm font-medium text-white"
          >
            Reload VibeMatch BD
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function getInitialView(): AppView {
  if (typeof window !== 'undefined') {
    const path = window.location.pathname.replace(/\/+$/, '');
    if (path === '/admin') return 'admin';
  }
  return 'landing';
}

function AppContent() {
  const {t}=useExperience();
  const [preferences,setPreferences]=useState<'settings'|'profile'|null>(null);
  const [friendTyping,setFriendTyping]=useState<Record<string,boolean>>({});
  const [privacyOpen,setPrivacyOpen]=useState(false);
  const [view, setView] = useState<AppView>('landing');
  const [sessionRemoved,setSessionRemoved]=useState(false);
  const removedRef=useRef(false);
  const [noticeUpdate,setNoticeUpdate]=useState(0);
  const [profile, setProfile] = useState<VisitorPublicProfile | null>(null);
  const [sessionStatus,setSessionStatus]=useState<'loading'|'retrying'|'ready'>('loading');
  const [welcomeKey,setWelcomeKey]=useState<string|null>(null);
  const seenWelcome=useRef(new Set<string>());
  const [supportUpdate,setSupportUpdate]=useState(0);
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);
  const [queueCounts, setQueueCounts] = useState<{ text: number; voice: number; video: number }>({
    text: 0,
    voice: 0,
    video: 0,
  });
  const [wsError, setWsError] = useState<string | null>(null);
  const [suspensionBanner, setSuspensionBanner] = useState<string | null>(null);

  // Stranger matching state
  const [selectedMode, setSelectedMode] = useState<ChatMode>('text');
  const [proState,setProState]=useState<ProSnapshot|null>(null);
  const [matchStatus, setMatchStatus] = useState<'idle' | 'waiting' | 'matched' | 'ended'>('idle');
  const [endedReason, setEndedReason] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [liveReviewEvent,setLiveReviewEvent]=useState<{roomId:string;review:LiveReviewStatus|null}|null>(null);
  const [roomInitiator, setRoomInitiator] = useState(false);
  const [peer, setPeer] = useState<ActivePeer | null>(null);
  const [alreadyFriends, setAlreadyFriends] = useState(false);
  const [friendStatus, setFriendStatus] = useState<'none' | 'sent' | 'received' | 'matched'>('none');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [peerTyping, setPeerTyping] = useState(false);
  const [blockedNotices, setBlockedNotices] = useState<BlockedNotice[]>([]);
  const [peerSafetyAlert, setPeerSafetyAlert] = useState<string | null>(null);

  // Friends state
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [selectedFriendshipId, setSelectedFriendshipId] = useState<string | null>(null);
  const [unreadFriends, setUnreadFriends] = useState<Record<string, boolean>>({});
  const [friendSendErrors,setFriendSendErrors] = useState<Record<string,string>>({});
  const currentFriendView = useRef<{view:AppView;selected:string|null;visitorId:string|null;roomId:string|null}>({view:'landing',selected:null,visitorId:null,roomId:null});
  const lastRoomId = useRef<string|null>(null);
  useEffect(() => {
    currentFriendView.current = {view,selected:selectedFriendshipId,visitorId:profile?.visitorId||null,roomId};
    if (view==='friends' && selectedFriendshipId) setUnreadFriends(prev => prev[selectedFriendshipId] ? {...prev,[selectedFriendshipId]:false} : prev);
  }, [view,selectedFriendshipId,profile?.visitorId,roomId]);
  const seenFriendMessages = useRef(new Set<string>());
  const [messagesByFriendship, setMessagesByFriendship] = useState<Record<string, FriendMessage[]>>({});
  const [blockedNoticesByFriendship, setBlockedNoticesByFriendship] = useState<Record<string, BlockedNotice[]>>({});
  const [incomingCall, setIncomingCall] = useState<{
    friendshipId: string;
    mode: 'voice' | 'video';
    fromHandle: string;
    fromCountry: { name: string; flag: string };
  } | null>(null);
  const [outgoingFriendCall, setOutgoingFriendCall] = useState<{
    friendshipId: string;
    mode: 'voice' | 'video';
  } | null>(null);
  const [activeFriendCall, setActiveFriendCall] = useState<{
    friendshipId: string;
    mode: 'voice' | 'video';
    initiator: boolean;
  } | null>(null);
  const [incomingRoomCall, setIncomingRoomCall] = useState<{
    roomId: string;
    mode: 'voice' | 'video';
    fromHandle: string;
    fromCountry: { name: string; flag: string };
  } | null>(null);
  const [outgoingRoomCall, setOutgoingRoomCall] = useState<{
    roomId: string;
    mode: 'voice' | 'video';
  } | null>(null);
  const [activeRoomCall, setActiveRoomCall] = useState<{
    roomId: string;
    mode: 'voice' | 'video';
    initiator: boolean;
  } | null>(null);
  const [feedbackPrompts,setFeedbackPrompts]=useState<ChatFeedbackPrompt[]>([]);
  const completedFeedback=useRef(new Set<string>());
  const addFeedback=useCallback((incoming:ChatFeedbackPrompt[])=>{setFeedbackPrompts(previous=>{const map=new Map(previous.map(x=>[x.id,x]));for(const p of incoming)if(!completedFeedback.current.has(p.id))map.set(p.id,p);return [...map.values()].sort((a,b)=>a.endedAt.localeCompare(b.endedAt));});},[]);
  const [callNotice, setCallNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const matchStatusRef = useRef<'idle' | 'waiting' | 'matched' | 'ended'>('idle');
  const selectedModeRef = useRef<ChatMode>('text');
  const pendingQueueModeRef = useRef<ChatMode | null>(null);
  const roomSignalRef = useRef<((type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => void) | null>(null);
  const friendSignalRef = useRef<((type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown) => void) | null>(null);

  useEffect(() => {
    matchStatusRef.current = matchStatus;
  }, [matchStatus]);

  useEffect(() => {
    selectedModeRef.current = selectedMode;
  }, [selectedMode]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  // Mark Seen only when the relevant conversation is open, visible and focused.
  useEffect(()=>{
    if(!wsConnected||!profile?.visitorId)return;
    const acknowledge=()=>{
      if(document.visibilityState!=='visible'||!document.hasFocus())return;
      const active=view==='chat'&&roomId?messages:view==='friends'&&selectedFriendshipId?messagesByFriendship[selectedFriendshipId]||[]:[];
      const ids=active.filter(m=>m.senderId!==profile.visitorId&&receiptRank(m.receipt)<2).map(m=>m.id);
      for(let i=0;i<ids.length;i+=100){
        if(view==='chat'&&roomId)sendWs({type:'chat:receipt',roomId,ids:ids.slice(i,i+100),stage:'seen'});
        else if(view==='friends'&&selectedFriendshipId)sendWs({type:'friend_chat:receipt',friendshipId:selectedFriendshipId,ids:ids.slice(i,i+100),stage:'seen'});
      }
    };
    acknowledge();window.addEventListener('focus',acknowledge);document.addEventListener('visibilitychange',acknowledge);
    return()=>{window.removeEventListener('focus',acknowledge);document.removeEventListener('visibilitychange',acknowledge);};
  },[view,roomId,selectedFriendshipId,messages,messagesByFriendship,profile?.visitorId,wsConnected,sendWs]);

  // Test Firestore connectivity once on boot
  useEffect(() => {

  }, []);

  // Bootstrap visitor session + load public stats + open auto-reconnecting WebSocket
  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let bootTimer:ReturnType<typeof setTimeout>|null=null;
    let bootAttempts=0;
    const typingTimeouts=new Map<string,ReturnType<typeof setTimeout>>();

    function handleRemoved(reason:string){
      if(cancelled||removedRef.current)return;
      removedRef.current=true;setSessionRemoved(true);setSessionStatus('ready');
      if(reconnectTimer)clearTimeout(reconnectTimer);
      pendingQueueModeRef.current=null;matchStatusRef.current='idle';setProState(null);
      setProfile(null);setFeedbackPrompts([]);setFriends([]);setFriendTyping({});setSelectedFriendshipId(null);setUnreadFriends({});setFriendSendErrors({});seenFriendMessages.current.clear();setMessagesByFriendship({});setMessages([]);setBlockedNotices([]);
      setBlockedNoticesByFriendship({});setMatchStatus('idle');setRoomId(null);setPeer(null);
      setActiveRoomCall(null);setActiveFriendCall(null);setIncomingCall(null);setOutgoingRoomCall(null);setOutgoingFriendCall(null);setIncomingRoomCall(null);
      setPeerTyping(false);setCallNotice(null);setWsConnected(false);setSuspensionBanner(reason);
      if(window.location.pathname!=='/admin'){window.history.replaceState({},'','/');setView('landing');window.scrollTo(0,0);}
      wsRef.current?.close();
    }
    const connectSocket = async (initialTicket?: string) => {
      if(cancelled||removedRef.current)return;
      try {
        const ticket = initialTicket || (await api.getWsTicket()).wsTicket;
        if (cancelled||removedRef.current) return;
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`);
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled||removedRef.current) return;
          setWsConnected(true);setNoticeUpdate(n=>n+1);setSupportUpdate(n=>n+1);
          window.dispatchEvent(new Event('vibedisplay:refresh'));
          setWsError(null);
          void api.getChatFeedback().then(r=>{if(!cancelled&&!removedRef.current&&wsRef.current===ws)addFeedback(r.prompts);}).catch(()=>undefined);
          // A nickname may have changed while this browser was disconnected.
          void api.getVerificationStatus().then(r=>{if(!cancelled && !removedRef.current && wsRef.current===ws) setProfile(r.profile);}).catch(()=>undefined);
          void api.getFriends().then(r=>{if(!cancelled && !removedRef.current && wsRef.current===ws) setFriends(r.friends);}).catch(()=>undefined);
          if (pendingQueueModeRef.current) {
            const mode = pendingQueueModeRef.current;
            pendingQueueModeRef.current = null;
            ws.send(JSON.stringify({ type: 'queue:join', mode }));
          } else if (matchStatusRef.current === 'waiting') {
            ws.send(JSON.stringify({ type: 'queue:join', mode: selectedModeRef.current }));
          }
        };

        ws.onmessage = (event) => {
          if(removedRef.current||wsRef.current!==ws)return;
          try {
            const data = JSON.parse(event.data as string) as Record<string, unknown>;
            const type = String(data.type || '');

            if (type === 'connected' || type === 'stats:online') {
              if (typeof data.onlineCount === 'number') setOnlineCount(data.onlineCount);
              if (data.queueCounts && typeof data.queueCounts === 'object') {
                const qc = data.queueCounts as Partial<{ text: number; voice: number; video: number }>;
                setQueueCounts({
                  text: Number(qc.text || 0),
                  voice: Number(qc.voice || 0),
                  video: Number(qc.video || 0),
                });
              }
            } else if (type === 'error') {
              setWsError(String(data.message || 'Unable to start matching right now.'));
              if (matchStatusRef.current === 'waiting') setMatchStatus('idle');
            } else if (type === 'profile:update') {
              const updated = data.profile as VisitorPublicProfile;
              setProfile(updated);
              setSuspensionBanner(updated.banned ? updated.banReason || 'Your visitor session is suspended.' : null);
              if(updated.banned || (!updated.verified && !updated.provisionalChatAllowed) || updated.trustScore < 40) { setActiveRoomCall(null); setActiveFriendCall(null); }
              if(!hasTextAccess(updated)||!updated.textReviewConsentAccepted) setProState(null);
              if(!hasTextAccess(updated)) {
                pendingQueueModeRef.current=null;
                setMatchStatus('idle');setRoomId(null);setPeer(null);setFriends([]);setFriendTyping({});setSelectedFriendshipId(null);setUnreadFriends({});setFriendSendErrors({});seenFriendMessages.current.clear();setMessages([]);setMessagesByFriendship({});setIncomingCall(null);setOutgoingRoomCall(null);setOutgoingFriendCall(null);setIncomingRoomCall(null);
                setView(prev=>prev==='chat'||prev==='friends'?'verify':prev);
              }
              if(hasTextAccess(updated)) void api.getFriends().then(r=>{if(!cancelled&&!removedRef.current)setFriends(r.friends);}).catch(()=>undefined);
            } else if(type==='display:refresh'){
              window.dispatchEvent(new Event('vibedisplay:refresh'));
            } else if(type==='watch:update'){
              window.dispatchEvent(new Event('vibewatch:update'));
            } else if(type==='game:update'){
              window.dispatchEvent(new Event('vibeplay:update'));
            } else if(type==='notice:update'){
              setNoticeUpdate(n=>n+1);
            } else if(type==='support:update'){
              setSupportUpdate(n=>n+1);setNoticeUpdate(n=>n+1);
            } else if(type==='chat:feedback'){
              const prompt=data.prompt as ChatFeedbackPrompt|undefined;
              if(prompt?.id&&(!currentFriendView.current.roomId||prompt.roomId===currentFriendView.current.roomId))addFeedback([prompt]);
            } else if (type === 'visitor:renamed') {
              const id = String(data.visitorId || '');
              const name = String(data.displayHandle || '');
              const experience={...(typeof data.avatar==='string'?{avatar:data.avatar as Avatar}:{}),...(Array.isArray(data.interests)?{interests:data.interests as Interest[]}:{}),...(typeof data.trustScore==='number'?{trustScore:data.trustScore}: {})};
              if (id && name) {
                const gender=GENDER_OPTIONS.includes(data.gender as Gender)?data.gender as Gender:undefined;
                const country=data.country as CountryInfo|undefined;
                setPeer(prev=>prev?.visitorId===id ? {...prev,...experience, displayHandle:name,...(gender?{gender}:{}),...(country?{country}:{}),...(Array.isArray(data.badges)?{badges:data.badges as import('../shared/control').PublicBadge[]}:{})} : prev);
                setFriends(prev=>prev.map(f=>f.visitorId===id ? {...f,...experience,displayHandle:name,...(gender?{gender}:{}),...(country?{country}:{}),...(Array.isArray(data.badges)?{badges:data.badges as import('../shared/control').PublicBadge[]}:{})} : f));
              }
            } else if (type === 'queue:waiting') {
              setWsError(null);matchStatusRef.current='waiting';setProState(null);
              // The server has left the previous room. Clear its ID synchronously
              // so a fast next human match or Pro session cannot be dropped.
              currentFriendView.current.roomId=null;setRoomId(null);setPeer(null);setMessages([]);setPeerTyping(false);
              setMatchStatus('waiting');
            } else if (type === 'queue:left') {
              matchStatusRef.current='idle';setProState(null);setMatchStatus('idle');
            } else if(type==='pro:state'){
              const state=data.state as ProSnapshot|undefined;
              if(state?.sessionId&&matchStatusRef.current==='waiting'&&!currentFriendView.current.roomId)setProState(state);
            } else if(type==='pro:ended'){
              setProState(previous=>previous?.sessionId===data.sessionId?null:previous);
            } else if(type==='pro:error'){
              setProState(previous=>previous&&previous.sessionId===data.sessionId?{...previous,busy:false,error:String(data.message||'AI companion unavailable.')}:previous);
            } else if (type === 'live-review:state') {
              setLiveReviewEvent({roomId:String(data.roomId),review:(data.review as LiveReviewStatus|null)||null});
            } else if (type === 'room:matched') {
              playVibeSound('match');
              setLiveReviewEvent(null);
              const matchedRoomId = String(data.roomId);
              if(currentFriendView.current.roomId&&currentFriendView.current.roomId!==matchedRoomId)return;
              if(!currentFriendView.current.roomId&&lastRoomId.current===matchedRoomId)return;
              lastRoomId.current=matchedRoomId;setProState(null);matchStatusRef.current='matched';
              const matchedMode = (data.mode as ChatMode) || 'text';
              const matchedInitiator = Boolean(data.initiator);
              setWsError(null);
              setCallNotice(null);
              setMatchStatus('matched');
              setEndedReason(null);
              setRoomId(matchedRoomId);
              setRoomInitiator(matchedInitiator);
              setSelectedMode(matchedMode);
              setPeer(data.peer as ActivePeer);
              setAlreadyFriends(Boolean(data.alreadyFriends));
              setFriendStatus(Boolean(data.alreadyFriends) ? 'matched' : 'none');
              setMessages([]);
              setBlockedNotices([]);
              setPeerTyping(false);
              setPeerSafetyAlert(null);
              setIncomingRoomCall(null);
              setOutgoingRoomCall(null);
              setActiveRoomCall(null);
            } else if (type === 'room:ended') {
              const endedRoomId=String(data.roomId||'');
              if(endedRoomId&&lastRoomId.current!==endedRoomId)return;
              setMatchStatus('ended');
              setEndedReason(String(data.reason || 'disconnected'));
              setRoomId(null);
              setPeer(null);
              setPeerTyping(false);
              setIncomingRoomCall(null);
              setOutgoingRoomCall(null);
              setActiveRoomCall(null);
            } else if (type === 'room:typing') {
              const active=String(data.roomId||'');
              if(active!==currentFriendView.current.roomId)return;
              const prior=typingTimeouts.get('room');if(prior)clearTimeout(prior);
              setPeerTyping(Boolean(data.isTyping));
              if(data.isTyping)typingTimeouts.set('room',setTimeout(()=>setPeerTyping(false),2600));
            } else if (type === 'chat:receipt') {
              const ids=new Set(Array.isArray(data.ids)?data.ids:[]),stage=data.stage as Receipt;
              setMessages(prev=>prev.map(m=>m.roomId===data.roomId&&ids.has(m.id)?{...m,receipt:latestReceipt(m.receipt,stage)}:m));
            } else if (type === 'chat:message') {
              const incoming = data.message as ChatMessage;
              if(incoming.roomId!==currentFriendView.current.roomId)return;
              if(currentFriendView.current.visitorId&&incoming.senderId!==currentFriendView.current.visitorId){
                playVibeSound('message');
                sendWs({type:'chat:receipt',roomId:incoming.roomId,ids:[incoming.id],stage:'delivered'});
              }
              setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
            } else if (type === 'moderation:blocked') {
              const notice: BlockedNotice = {
                id: `${Date.now()}_${Math.random()}`,
                reason: String(data.reason || 'Message blocked by safety rules.'),
                categories: Array.isArray(data.categories) ? (data.categories as string[]) : [],
                channel: String(data.channel || 'text'),
                createdAt: new Date().toISOString(),
              };
              if (data.scope === 'friend' && typeof data.friendshipId === 'string') {
                const fid = data.friendshipId;
                setBlockedNoticesByFriendship((prev) => ({
                  ...prev,
                  [fid]: [...(prev[fid] || []).slice(-4), notice],
                }));
              } else {
                setBlockedNotices((prev) => [...prev.slice(-4), notice]);
              }
            } else if (type === 'safety:peer_alert') {
              setPeerSafetyAlert(String(data.reason || 'Safety alert triggered during call.'));
            } else if(type==='visitor:removed'){
              handleRemoved(String(data.reason||'Your visitor account was removed by an administrator.'));
            } else if(type==='safety:warning'){
              setNoticeUpdate(n=>n+1);
            } else if (type === 'safety:terminated') {
              setProState(null);
              setSuspensionBanner(String(data.reason || 'Access suspended by safety moderation.'));
              setMatchStatus('ended');
              setEndedReason('safety');
              setRoomId(null);
              setPeer(null);
            } else if (type === 'friend:request_sent') {
              setFriendStatus('sent');
            } else if (type === 'friend:request_received') {
              setFriendStatus((prev) => (prev === 'matched' ? 'matched' : 'received'));
            } else if (type === 'friend:matched') {
              setFriendStatus('matched');
              setAlreadyFriends(true);
              if (typeof data.friendshipId==='string') setSelectedFriendshipId(data.friendshipId);
              if (Array.isArray(data.friends)) {
                setFriends(data.friends as FriendSummary[]);
              }
            } else if (type === 'friend:removed') {
              if (typeof data.friendshipId === 'string') {
                const fid = data.friendshipId;
                setFriends((prev) => prev.filter((f) => f.friendshipId !== fid));
                setUnreadFriends(prev=>({...prev,[fid]:false}));
                setMessagesByFriendship(prev=>{const next={...prev};delete next[fid];return next;});
              } else {
                void api.getFriends().then((r) => setFriends(r.friends)).catch(() => undefined);
              }
            } else if (type === 'friend:presence') {
              const fid = String(data.friendshipId);
              const isOnline = Boolean(data.online);
              if(!isOnline)setFriendTyping(prev=>({...prev,[fid]:false}));
              setFriends((prev) => prev.map((f) => (f.friendshipId === fid ? { ...f, online: isOnline,...(typeof data.lastSeenAt==='string'?{lastSeenAt:data.lastSeenAt}:{}) } : f)));
            } else if(type==='friend_chat:typing'){
              const fid=String(data.friendshipId||'');
              const prior=typingTimeouts.get(fid);if(prior)clearTimeout(prior);
              setFriendTyping(prev=>({...prev,[fid]:Boolean(data.isTyping)}));
              if(data.isTyping)typingTimeouts.set(fid,setTimeout(()=>setFriendTyping(prev=>({...prev,[fid]:false})),2600));
            } else if(type==='friend_chat:receipt'){
              const fid=String(data.friendshipId||''),ids=new Set(Array.isArray(data.ids)?data.ids:[]),stage=data.stage as Receipt;
              setMessagesByFriendship(prev=>({...prev,[fid]:(prev[fid]||[]).map(m=>ids.has(m.id)?{...m,receipt:latestReceipt(m.receipt,stage)}:m)}));
            } else if (type === 'friend_chat:unavailable') {
              const fid=String(data.friendshipId||'');
              if(fid) setFriendSendErrors(prev=>({...prev,[fid]:String(data.reason||'Unable to send this message.')}));
            } else if (type === 'friend_chat:message') {
              const fm = data.message as FriendMessage;
              const current=currentFriendView.current;
              if(current.visitorId&&fm.senderId!==current.visitorId){sendWs({type:'friend_chat:receipt',friendshipId:fm.friendshipId,ids:[fm.id],stage:'delivered'});setFriendTyping(prev=>({...prev,[fm.friendshipId]:false}));}
              if (!seenFriendMessages.current.has(fm.id)) {
                if(current.visitorId&&fm.senderId!==current.visitorId)playVibeSound('message');
                seenFriendMessages.current.add(fm.id);
                if(seenFriendMessages.current.size>1000) seenFriendMessages.current.delete(seenFriendMessages.current.values().next().value!);
                if(current.visitorId && fm.senderId!==current.visitorId && (current.view!=='friends'||current.selected!==fm.friendshipId)){
                  setUnreadFriends(prev=>({...prev,[fm.friendshipId]:true}));
                }
              }
              if (fm.senderId===current.visitorId) setFriendSendErrors(prev=>({...prev,[fm.friendshipId]:''}));
              setMessagesByFriendship((prev) => {
                const list = prev[fm.friendshipId] || [];
                if (list.some((m) => m.id === fm.id)) return prev;
                return { ...prev, [fm.friendshipId]: [...list, fm].slice(-300) };
              });
              setFriends((prev) =>
                prev.map((f) =>
                  f.friendshipId === fm.friendshipId
                    ? { ...f, lastMessageAt: fm.createdAt, lastMessagePreview: fm.text.slice(0, 80) }
                    : f
                )
              );
            } else if (type === 'friend_call:ringing') {
              setCallNotice(null);
              setOutgoingFriendCall({
                friendshipId: String(data.friendshipId),
                mode: data.mode === 'video' ? 'video' : 'voice',
              });
            } else if (type === 'friend_call:incoming') {
              setCallNotice(null);
              setIncomingCall({
                friendshipId: String(data.friendshipId),
                mode: data.mode === 'video' ? 'video' : 'voice',
                fromHandle: String(data.fromHandle || 'Friend'),
                fromCountry: (data.fromCountry as { name: string; flag: string }) || { name: 'Country unavailable', flag: '🌐' },
              });
            } else if (type === 'friend_call:accepted') {
              setOutgoingFriendCall(null);
              setCallNotice(null);
              setActiveFriendCall({
                friendshipId: String(data.friendshipId),
                mode: data.mode === 'video' ? 'video' : 'voice',
                initiator: true,
              });
            } else if (type === 'friend_call:ready') {
              setIncomingCall(null);
              setCallNotice(null);
              setActiveFriendCall({
                friendshipId: String(data.friendshipId),
                mode: data.mode === 'video' ? 'video' : 'voice',
                initiator: false,
              });
            } else if (type === 'friend_call:declined' || type === 'friend_call:ended' || type === 'friend_call:unavailable') {
              setActiveFriendCall(null);
              setOutgoingFriendCall(null);
              setIncomingCall(null);
              if (type === 'friend_call:declined') setCallNotice('Call was declined.');
              else if (type === 'friend_call:unavailable') setCallNotice(String(data.reason || 'Your friend is currently offline.'));
              else setCallNotice('Call ended.');
            } else if (type === 'room_call:ringing') {
              setCallNotice(null);
              setOutgoingRoomCall({
                roomId: String(data.roomId),
                mode: data.mode === 'video' ? 'video' : 'voice',
              });
            } else if (type === 'room_call:incoming') {
              setCallNotice(null);
              setIncomingRoomCall({
                roomId: String(data.roomId),
                mode: data.mode === 'video' ? 'video' : 'voice',
                fromHandle: String(data.fromHandle || 'Partner'),
                fromCountry: (data.fromCountry as { name: string; flag: string }) || { name: 'Country unavailable', flag: '🌐' },
              });
            } else if (type === 'room_call:accepted') {
              const callMode = data.mode === 'video' ? 'video' : 'voice';
              setOutgoingRoomCall(null);
              setCallNotice(null);
              setActiveRoomCall({ roomId: String(data.roomId), mode: callMode, initiator: true });
            } else if (type === 'room_call:ready') {
              const callMode = data.mode === 'video' ? 'video' : 'voice';
              setIncomingRoomCall(null);
              setCallNotice(null);
              setActiveRoomCall({ roomId: String(data.roomId), mode: callMode, initiator: false });
            } else if (type === 'room_call:declined' || type === 'room_call:ended' || type === 'room_call:unavailable') {
              setActiveRoomCall(null);
              setOutgoingRoomCall(null);
              setIncomingRoomCall(null);
              setCallNotice(type === 'room_call:unavailable' ? String(data.reason || 'Call unavailable.') : type === 'room_call:declined' ? 'Call request was declined.' : 'Call ended.');
            } else if (type === 'rtc:offer' || type === 'rtc:answer' || type === 'rtc:ice-candidate') {
              if (data.friendshipId) {
                friendSignalRef.current?.(type, data.payload);
              } else {
                roomSignalRef.current?.(type, data.payload);
              }
            }
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = (event) => {
          if(event.code===1008&&event.reason==="Account deleted"){handleRemoved("Your visitor account was removed by an administrator.");return;}
          if (!cancelled&&!removedRef.current) {
            setWsConnected(false);setProState(null); setActiveRoomCall(null); setActiveFriendCall(null); setIncomingCall(null); setOutgoingRoomCall(null); setOutgoingFriendCall(null); setIncomingRoomCall(null);
            reconnectTimer = setTimeout(() => void connectSocket(), 2500);
          }
        };
      } catch (error) {
        if(error instanceof ApiError&&error.code==="VISITOR_REMOVED"){handleRemoved(error.message);return;}
        if (!cancelled&&!removedRef.current) {
          setWsConnected(false);
          reconnectTimer = setTimeout(() => void connectSocket(), 3500);
        }
      }
    };

    const boot = async () => {
      try {
        const session=await api.bootstrapSession();
        if(cancelled||removedRef.current)return;
        setSessionStatus('ready');
        const entry=restoredSessionView(session.profile);
        if(entry==='chat'){
          const key='vibematch.approval-welcome.'+session.profile.visitorId+'.'+(session.profile.verifiedAt||'approved');
          seenWelcome.current.add(key);
          try{localStorage.setItem(key,'1');}catch{/* The signed server session is authoritative. */}
          setSelectedMode('text');
        }
        setProfile(session.profile);
        if(window.location.pathname!=='/admin')setView(entry);
        setFriends(session.friends);
        if (session.profile.banned) {
          setSuspensionBanner(session.profile.banReason || 'Your visitor session is currently suspended.');
        }
        await connectSocket(session.wsTicket);
      } catch (err) {
        if(err instanceof ApiError&&err.code==='VISITOR_REMOVED'){handleRemoved(err.message);return;}
        if(cancelled||removedRef.current)return;
        setSessionStatus('retrying');
        const wait=Math.max(err instanceof ApiError?err.retryAfterMs||0:0,Math.min(30000,2500*2**Math.min(bootAttempts++,4)));
        bootTimer=setTimeout(()=>void boot(),wait);
      }
    };

    void api.getPublicStats().then(value=>{if(!cancelled)setStats(value);}).catch(()=>undefined);
    void boot();
    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if(bootTimer)clearTimeout(bootTimer);
      for(const timer of typingTimeouts.values())clearTimeout(timer);
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (wsConnected) {
      sendWs({ type: 'presence:view', view });
    }
  }, [wsConnected, view, sendWs]);

  useEffect(() => {
    if (!wsConnected) return;
    const pingTimer = window.setInterval(() => {
      sendWs({ type: 'ping' });
    }, 20000);
    return () => window.clearInterval(pingTimer);
  }, [wsConnected, sendWs]);

  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname.replace(/\/+$/, '');
      // The root router independently mounts the admin shell for /admin.
      if(path!=='/admin')setView('landing');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(()=>{
    if(profile && !hasTextAccess(profile) && (view==='friends'||view==='chat'))setView('verify');
  },[profile,view]);

  useEffect(()=>{
    if(sessionRemoved||view==='admin'||!profile?.verified||profile.verificationStatus!=='approved'||profile.banned){setWelcomeKey(null);return;}
    const key='vibematch.approval-welcome.'+profile.visitorId+'.'+(profile.verifiedAt||'approved');
    let seen=seenWelcome.current.has(key);
    try{seen=seen||localStorage.getItem(key)==='1';}catch{/* Storage can be disabled. */}
    setWelcomeKey(seen?null:key);
  },[profile?.visitorId,profile?.verifiedAt,profile?.verified,profile?.verificationStatus,profile?.banned,view,sessionRemoved]);

  const handleNavigate = (target: AppView, anchor?: string) => {
    setPrivacyOpen(false);
    if(target==='admin'){window.location.assign('/admin');return;}
    if(removedRef.current&&target!=='landing'){setView('landing');return;}
    if((target==='friends'||target==='chat'||target==='verify')&&!profile)return;
    if(profile?.banned&&target!=='landing')return;
    if ((target === 'friends'||target==='chat') && (!profile||!hasTextAccess(profile))) target = 'verify';
    if(target!=='chat'&&matchStatusRef.current==='waiting'){
      pendingQueueModeRef.current=null;matchStatusRef.current='idle';setProState(null);setMatchStatus('idle');sendWs({type:'queue:leave'});
    }
    setView(target);
    const nextPath = '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    if (anchor) {
      setTimeout(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleStartMatching = () => {
    if(removedRef.current){setView("landing");setSuspensionBanner("Your visitor account was removed by an administrator.");return;}
    if(!profile||profile.banned)return;
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
    }
    if (!profile||!hasTextAccess(profile)) {
      setView('verify');
    } else {
      setView('chat');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const enterChatAfterVerification=(updatedProfile:VisitorPublicProfile)=>{
    if(removedRef.current)return;
    setProfile(updatedProfile);
    if(!hasTextAccess(updatedProfile)){setView('verify');return;}
    setSelectedMode('text');
    setView('chat');
  };

  const handleLoadFriendMessages = useCallback(async (friendshipId: string) => {
    try {
      const resp = await api.getFriendMessages(friendshipId);
      if (removedRef.current) return;
      const current=currentFriendView.current;
      const ids=resp.messages.filter(m=>current.visitorId&&m.senderId!==current.visitorId&&receiptRank(m.receipt)<1).map(m=>m.id);
      for(let i=0;i<ids.length;i+=100)sendWs({type:'friend_chat:receipt',friendshipId,ids:ids.slice(i,i+100),stage:'delivered'});
      setMessagesByFriendship((prev) => {
        const combined = new Map(resp.messages.map(m=>[m.id,m]));
        for(const m of prev[friendshipId]||[]) {const latest=combined.get(m.id);combined.set(m.id,latest?{...latest,receipt:latestReceipt(latest.receipt,m.receipt)}:m);}
        return {...prev,[friendshipId]:Array.from(combined.values()).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(-300)};
      });
    } catch {
      // A connection retry will refresh the selected history.
    }
  }, []);

  const handleSendSignal = useCallback(
    (type: 'rtc:offer' | 'rtc:answer' | 'rtc:ice-candidate', payload: unknown, targetRoomId?: string, targetFriendshipId?: string) => {
      sendWs({ type, roomId: targetRoomId, friendshipId: targetFriendshipId, payload });
    },
    [sendWs]
  );

  const unreadFriend = friends.find(f => unreadFriends[f.friendshipId]);
  useDisplayReceipts(!sessionRemoved&&view!=='admin'?profile?.visitorId||null:null);
  return (
    <div className={view === 'landing' ? 'vm-landing-shell flex min-h-dvh flex-col overflow-x-hidden bg-[var(--color-canvas)] text-[var(--color-ink)]' : 'min-h-screen bg-[var(--color-canvas)] text-[var(--color-ink)]'}>
      {view !== 'landing' && (
        <Navbar
          currentView={view}
          onNavigate={handleNavigate}
          onStartMatching={handleStartMatching}
          friendsCount={friends.length}
          onSettings={()=>setPreferences('settings')}
          onPrivacy={view!=='admin'&&profile?.textReviewConsentAccepted?()=>setPrivacyOpen(v=>!v):undefined}
        />
      )}

      {view!=='admin'&&<PlatformNotices landing={view==='landing'}/> }
      {(view==='chat'||view==='friends'||view==='verify')&&<SafetyHeadline/>}
      {view==='landing'&&<AdvertisementTicker/>}
      {roomId&&matchStatus==='matched'&&view!=='admin'&&<LiveReviewConsent key={roomId} roomId={roomId} event={liveReviewEvent}/>} 

      {view!=='admin' && suspensionBanner && (
        <div className={`${view === 'landing' ? 'relative z-50' : ''} border-b border-[#a94c54] bg-[#451a1d] px-6 py-3 text-center text-sm text-[#ffd6d9]`}>
          <span>{suspensionBanner}</span>
          {sessionRemoved&&<div className="mt-2 flex flex-wrap items-center justify-center gap-2"><span className="text-xs">If an administrator has reopened your access, check again to register.</span><button type="button" className="rounded-md border border-[#ffd6d9]/40 px-3 py-1 text-xs font-semibold" onClick={()=>window.location.reload()}>Check access again</button></div>}
        </div>
      )}

      {!sessionRemoved&&profile&&view!=='admin'&&<VisitorNotices key={profile.visitorId} visitorId={profile.visitorId} updateSignal={noticeUpdate}/>}
      {profile && view!=='admin' && (profile.banned || (view!=='landing' && ((profile.verified && profile.trustScore<40) || profile.verificationStatus==='rejected' || !!suspensionBanner))) && <AppealPanel />}

      {incomingCall && view !== 'friends' && view!=='admin' && (
        <div className={`${view === 'landing' ? 'fixed inset-x-0 top-0 z-50' : ''} border-b border-[var(--color-brand)]/35 bg-[var(--color-brand-soft)] px-6 py-3`}>
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--color-ink)]">
              <strong>{incomingCall.fromHandle}</strong> is calling you ({incomingCall.mode}).
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedFriendshipId(incomingCall.friendshipId);
                  handleNavigate('friends');
                  sendWs({ type: 'friend_call:accept', friendshipId: incomingCall.friendshipId });
                  setIncomingCall(null);
                }}
                className="rounded-lg bg-[var(--color-brand)] px-4 py-1.5 text-xs font-semibold text-white"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => {
                  sendWs({ type: 'friend_call:decline', friendshipId: incomingCall.friendshipId });
                  setIncomingCall(null);
                }}
                className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-4 py-1.5 text-xs font-medium text-[var(--color-ink)]"
              >
                Decline
              </button>
            </div>
          </div>
        </div>
      )}

      {view!=='friends' && view!=='admin' && profile && hasTextAccess(profile) && !profile.banned && !sessionRemoved && unreadFriend && (
        <div className="border-b border-emerald-500/30 bg-[var(--color-brand-soft)] px-4 py-3">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-[var(--color-ink)]">New message from <strong>{unreadFriend.displayHandle}</strong></span>
            <button type="button" className="rounded-lg bg-[var(--color-brand)] px-4 py-2 text-xs font-semibold text-white" onClick={()=>{setSelectedFriendshipId(unreadFriend.friendshipId);handleNavigate('friends');}}>{t('Open chat')}</button>
          </div>
        </div>
      )}

      {view === 'landing' && (
        <LandingView
          stats={stats}
          country={profile?.country || null}
          verified={Boolean(profile?.verified)}
          sessionStatus={sessionStatus}
          entryBlocked={sessionRemoved||Boolean(profile?.banned)}
          onStartMatching={handleStartMatching}
          onSettings={()=>setPreferences('settings')}
        />
      )}

      {view === 'verify' && (
        <VerificationGate
          country={profile?.country || null}
          onVerified={enterChatAfterVerification}
          onCancel={() => handleNavigate('landing')}
        />
      )}

      {privacyOpen&&view!=='landing'&&view!=='admin'&&profile?.textReviewConsentAccepted&&<AuditPolicyStatus onClose={()=>setPrivacyOpen(false)} onWithdraw={p=>{setPrivacyOpen(false);pendingQueueModeRef.current=null;setProfile(p);}}/>}
      {view === 'chat' && profile && (
        hasTextAccess(profile) ? (
          !profile.textReviewConsentAccepted ? <AuditConsent onAccepted={setProfile} onDecline={()=>handleNavigate('landing')}/> : proState&&matchStatus==='waiting' ? <VibeMateProPanel
            key={proState.sessionId} state={proState} connected={wsConnected}
            onSend={text=>sendWs({type:'pro:chat',sessionId:proState.sessionId,text})}
            onEnd={()=>{pendingQueueModeRef.current=null;matchStatusRef.current='idle';setProState(null);setMatchStatus('idle');sendWs({type:'queue:leave'});}}
          /> : <ConversationWorkspace
            profile={profile}
            wsConnected={wsConnected}
            onlineCount={onlineCount}
            queueCounts={queueCounts}
            wsError={wsError}
            selectedMode={selectedMode}
            onSelectMode={setSelectedMode}
            matchStatus={matchStatus}
            endedReason={endedReason}
            roomId={roomId}
            roomInitiator={roomInitiator}
            peer={peer}
            alreadyFriends={alreadyFriends}
            friendStatus={friendStatus}
            messages={messages}
            peerTyping={peerTyping}
            blockedNotices={blockedNotices}
            peerSafetyAlert={peerSafetyAlert}
            incomingRoomCall={incomingRoomCall}
            outgoingRoomCall={outgoingRoomCall}
            activeRoomCall={activeRoomCall}
            callNotice={callNotice}
            signalHandlerRef={roomSignalRef}
            onJoinQueue={(mode) => {
              setWsError(null);
              setCallNotice(null);
              setSelectedMode(mode);
              setMatchStatus('waiting');
              if (!sendWs({ type: 'queue:join', mode })) {
                pendingQueueModeRef.current = mode;
              }
            }}
            onCancelQueue={() => {
              pendingQueueModeRef.current = null;
              setMatchStatus('idle');
              sendWs({ type: 'queue:leave' });
            }}
            onNextStranger={(mode) => {
              setWsError(null);
              setCallNotice(null);
              setIncomingRoomCall(null);
              setOutgoingRoomCall(null);
              setActiveRoomCall(null);
              setSelectedMode(mode);
              setMatchStatus('waiting');
              if (!sendWs({ type: 'room:next', mode })) {
                pendingQueueModeRef.current = mode;
              }
            }}
            onDisconnect={() => {
              pendingQueueModeRef.current = null;
              sendWs({ type: 'room:leave' });
              setMatchStatus('idle');
              setRoomId(null);
              setPeer(null);
              setIncomingRoomCall(null);
              setOutgoingRoomCall(null);
              setActiveRoomCall(null);
            }}
            onRoomCallAction={(action, mode) => {
              if (!roomId) return;
              if (action === 'invite') {
                setCallNotice(null);
                setOutgoingRoomCall({ roomId, mode: mode === 'video' ? 'video' : 'voice' });
                sendWs({ type: 'room_call:invite', mode: mode === 'video' ? 'video' : 'voice' });
              } else if (action === 'accept') {
                setCallNotice(null);
                sendWs({ type: 'room_call:accept' });
                setIncomingRoomCall(null);
              } else if (action === 'decline') {
                sendWs({ type: 'room_call:decline' });
                setIncomingRoomCall(null);
              } else if (action === 'end') {
                sendWs({ type: 'room_call:end' });
                setOutgoingRoomCall(null);
                setActiveRoomCall(null);
              }
            }}
            onSendMessage={(text) => sendWs({ type: 'chat:send', roomId, text, clientMessageId: `c_${Date.now()}` })}
            onTyping={(isTyping) => sendWs({ type: 'room:typing', isTyping })}
            onEditProfile={()=>setPreferences('profile')}
            onAddFriend={() => sendWs({ type: 'friend:request' })}
            onSendSignal={(t, p, rId) => handleSendSignal(t, p, rId)}
            onOpenFriends={() => {const friend=friends.find(f=>f.visitorId===peer?.visitorId);if(friend)setSelectedFriendshipId(friend.friendshipId);handleNavigate('friends');}}
          />
        ) : (
          <VerificationGate
            country={profile.country}
            onVerified={enterChatAfterVerification}
            onCancel={() => handleNavigate('landing')}
          />
        )
      )}

      {view === 'friends' && profile && hasTextAccess(profile) && (
        <FriendsDashboard
          profile={profile}
          friends={friends}
          messagesByFriendship={messagesByFriendship}
          blockedNoticesByFriendship={blockedNoticesByFriendship}
          incomingCall={incomingCall}
          outgoingCall={outgoingFriendCall}
          activeCall={activeFriendCall}
          callNotice={callNotice}
          signalHandlerRef={friendSignalRef}
          onLoadMessages={handleLoadFriendMessages}
          wsConnected={wsConnected}
          selectedId={selectedFriendshipId}
          typing={friendTyping}
          onTyping={(friendshipId,isTyping)=>sendWs({type:'friend_chat:typing',friendshipId,isTyping})}
          onEditProfile={()=>setPreferences('profile')}
          onSelectFriend={setSelectedFriendshipId}
          unreadFriends={unreadFriends}
          sendErrors={friendSendErrors}
          onSendFriendMessage={(friendshipId, text) => {
            setFriendSendErrors(prev=>({...prev,[friendshipId]:''}));
            return sendWs({ type: 'friend_chat:send', friendshipId, text, clientMessageId: `fc_${Date.now()}_${Math.random().toString(36).slice(2,10)}` });
          }}
          onStartMatching={handleStartMatching}
          onFriendRemoved={(fid) => setFriends((prev) => prev.filter((f) => f.friendshipId !== fid))}
          onCallAction={(action, friendshipId, mode) => {
            if (action === 'invite') {
              setCallNotice(null);
              setOutgoingFriendCall({ friendshipId, mode: mode === 'video' ? 'video' : 'voice' });
              sendWs({ type: 'friend_call:invite', friendshipId, mode });
            } else if (action === 'accept') {
              setCallNotice(null);
              sendWs({ type: 'friend_call:accept', friendshipId });
              setIncomingCall(null);
            } else if (action === 'decline') {
              sendWs({ type: 'friend_call:decline', friendshipId });
              setIncomingCall(null);
            } else if (action === 'end') {
              sendWs({ type: 'friend_call:end', friendshipId });
              setOutgoingFriendCall(null);
              setActiveFriendCall(null);
            }
          }}
          onSendSignal={handleSendSignal}
        />
      )}

      <VibePreferences externalOpen={preferences!==null} profileOpen={preferences==='profile'} onClose={()=>setPreferences(null)} profile={profile} onUpdate={setProfile}/>
      {!sessionRemoved && profile && view!=='admin' && <VisitorAdminInbox key={profile.visitorId} profile={profile} updateSignal={supportUpdate} onProfileUpdate={setProfile} />}
      {!sessionRemoved&&profile&&view!=='admin'&&!welcomeKey&&feedbackPrompts[0]&&<ChatFeedbackDialog key={feedbackPrompts[0].id} prompt={feedbackPrompts[0]} onComplete={id=>{completedFeedback.current.add(id);setFeedbackPrompts(prev=>prev.filter(p=>p.id!==id));}}/>}
      {welcomeKey&&!sessionRemoved&&view!=='admin'&&profile?.verified&&profile.verificationStatus==='approved'&&!profile.banned&&<VerificationWelcome profile={profile} onContinue={()=>{seenWelcome.current.add(welcomeKey);try{localStorage.setItem(welcomeKey,'1');}catch{/* memory fallback */}setWelcomeKey(null);setSelectedMode('text');setView('chat');window.scrollTo({top:0,behavior:'auto'});}}/>}

    </div>
  );
}

// Admin authentication is independent of anonymous visitor identity.
// Never mount the visitor bootstrap, WebSocket, removal banners or consent
// flow on the administrator route, even when a stale visitor cookie exists.
function AdminPage(){
  return <div className="min-h-screen bg-[var(--color-canvas)] text-[var(--color-ink)]">
    <header className="border-b border-[var(--color-line)] bg-[var(--color-canvas)]">
      <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <img src="/assets/aistudio/VibeMatch_BD_Signature_Logo_3ec6d2fd.png" alt="VibeMatch BD" className="h-10 w-44 object-cover object-center mix-blend-lighten"/>
        <a href="/" className="rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs font-medium hover:border-cyan-500/50">Visitor site</a>
      </div>
    </header>
    <AdminDashboard/>
  </div>;
}
export default function App() {
  const [adminRoute,setAdminRoute]=useState(()=>getInitialView()==='admin');
  useEffect(()=>{if(adminRoute){document.documentElement.dataset.vibeTheme='dark';document.documentElement.lang='en';}},[adminRoute]);
  useEffect(()=>{
    const sync=()=>setAdminRoute(getInitialView()==='admin');
    window.addEventListener('popstate',sync);
    return ()=>window.removeEventListener('popstate',sync);
  },[]);
  return (
    <ErrorBoundary>
      {adminRoute?<AdminPage/>:<ExperienceProvider><AppContent/></ExperienceProvider>}
    </ErrorBoundary>
  );
}
