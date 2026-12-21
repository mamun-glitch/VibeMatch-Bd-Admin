import { AdminLiveRooms } from './AdminLiveRooms';
import { GENDER_OPTIONS, genderLabel, type Gender } from '../../shared/types';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Camera,
  Database,
  Eye,
  Flag,
  Loader2,
  LogOut,
  MessageSquare,
  Pause,
  Pencil,
  Phone,
  Play,
  Plus,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isValidDisplayName, normalizeDisplayName } from '../../shared/display-name';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  AdminDashboardData,
  AdminVisitorRecord,
  ModerationCategory,
  ModerationSeverity,
  RestrictionAction,
  StrictnessLevel,
  VisitorLiveStatus,
} from '../../shared/types';
import { api, ApiError } from '../lib/api';
import { ADMIN_SYNC_INTERVAL_MS, adminSyncFailure } from '../lib/admin-sync';
import { VerificationReview } from './VerificationReview';
import { AdminCallApprovals } from './AdminCallApprovals';
import { ReportsWorkspace } from './ReportsWorkspace';
import { VisitorProfileDialog } from './VisitorProfileDialog';
import { AdminInbox } from './AdminInbox';
import { SafetyReview } from './SafetyReview';
import { UsageControl } from './UsageControl';
import {
  auth,
  signInAdminWithGoogle,
  signOutAdmin,
} from '../lib/firebase';

type AdminTab = 'live' | 'calls' | 'inbox' | 'verifications' | 'overview' | 'spectators' | 'visitors' | 'reports' | 'moderation' | 'restrictions' | 'rules' | 'safety' | 'usage';

function formatViewLabel(view: string | null | undefined): string {
  switch (view) {
    case 'landing':
      return 'Home';
    case 'verify':
      return 'Verification';
    case 'chat':
      return 'Chat Lobby';
    case 'friends':
      return 'Friends';
    case 'admin':
      return 'Admin Console';
    default:
      return 'Home';
  }
}

function formatSpectatorStatusLabel(status: VisitorLiveStatus): string {
  switch (status) {
    case 'queued':
      return 'In Queue';
    case 'admin':
      return 'Admin Console';
    case 'in_chat':
      return 'In Chat';
    case 'spectator':
      return 'Spectator';
    default:
      return 'Offline';
  }
}

function formatVisitorLiveStatus(status: VisitorLiveStatus, view: string | null): string {
  switch (status) {
    case 'in_chat':
      return 'In Chat';
    case 'queued':
      return 'In Queue';
    case 'admin':
      return 'Admin';
    case 'spectator':
      return `Spectator · ${formatViewLabel(view)}`;
    default:
      return 'Offline';
  }
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function AdminDashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [liveSync, setLiveSync] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncIssue,setSyncIssue]=useState<{kind:'temporary'|'denied';message:string;retryAt?:number}|null>(null);
  const [lastSummary,setLastSummary]=useState<Pick<AdminDashboardData,'generatedAt'|'metrics'>|null>(null);
  const activeSync=useRef<{uid:string;controller:AbortController}|null>(null);
  const nextSyncAt=useRef(0);
  const retryAt=useRef(0);
  const retryDelay=useRef(0);
  const accessDenied=useRef(false);
  const photoEpoch=useRef(0);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [inboxVisitor,setInboxVisitor]=useState<string|null>(null);
  const openInbox=(id:string)=>{setInboxVisitor(id);setTab('inbox');};
  const [search, setSearch] = useState('');
  const [spectatorSearch, setSpectatorSearch] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState<{ visitorId: string; displayHandle: string } | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<AdminVisitorRecord | null>(null);
  const [renameGender,setRenameGender]=useState<Gender>('prefer_not_to_say');
  const [renameValue, setRenameValue] = useState('');
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState('');
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [profileVisitor,setProfileVisitor]=useState<string|null>(null);
  const [viewingPhotoVisitor, setViewingPhotoVisitor] = useState<AdminVisitorRecord | null>(null);
  const [loadingPhotoId, setLoadingPhotoId] = useState<string | null>(null);
  const photoUrlsRef = useRef<Record<string, string>>({});
  const fetchedPhotoIdsRef = useRef<Set<string>>(new Set());
  const allowedPhotoIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    photoUrlsRef.current = photoUrls;
  }, [photoUrls]);

  useEffect(() => {
    return () => {
      Object.values(photoUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
      allowedPhotoIdsRef.current.clear();
    };
  }, []);

  // New rule form
  const [rulePhrase, setRulePhrase] = useState('');
  const [ruleLang, setRuleLang] = useState<'en' | 'bn' | 'banglish' | 'any'>('banglish');
  const [ruleCategory, setRuleCategory] = useState<ModerationCategory>('evasion');
  const [ruleSeverity, setRuleSeverity] = useState<ModerationSeverity>('high');

  const clearPrivateData = useCallback(() => {
    photoEpoch.current++;
    allowedPhotoIdsRef.current.clear();
    fetchedPhotoIdsRef.current.clear();
    Object.values(photoUrlsRef.current).forEach(url=>URL.revokeObjectURL(url));
    photoUrlsRef.current={};
    setPhotoUrls({});
    setData(null);
    setViewingPhotoVisitor(null);
    setProfileVisitor(null);
    setRenameTarget(null);
    setRenameValue('');
    setPendingRemoval(null);
    setLoadingPhotoId(null);
    setInboxVisitor(null);
  },[]);

  useEffect(() => {
    let observedUid:string|null=null;
    const unsub = onAuthStateChanged(auth, (u) => {
      if(observedUid!==(u?.uid??null)){
        activeSync.current?.controller.abort();activeSync.current=null;
        clearPrivateData();
        setLastSummary(null);setSyncIssue(null);setError(null);setNotice(null);
        retryAt.current=0;retryDelay.current=0;nextSyncAt.current=0;accessDenied.current=false;
        setLoading(false);
        observedUid=u?.uid??null;
      }
      setUser(u);
      setAuthReady(true);
    });
    return ()=>{
      unsub();
      activeSync.current?.controller.abort();activeSync.current=null;
      photoEpoch.current++;
    };
  }, [clearPrivateData]);

  const previousPending = useRef<Set<string>|null>(null);
  useEffect(()=>{
    if(!data){previousPending.current=null;return;}
    const next=new Set(data.verificationRequests.filter(r=>r.status==='pending').map(r=>r.requestId));
    const incoming=previousPending.current ? [...next].filter(id=>!previousPending.current!.has(id)).length : 0;
    previousPending.current=next;
    if(incoming && 'Notification' in window && Notification.permission==='granted'){
      try{new Notification('VibeMatch BD',{body:incoming+' new selfie verification request(s). Open the admin dashboard.'});}catch{}
    }
  },[data]);
  const fetchDashboard = useCallback(async (u: User, silent = false) => {
    if(auth.currentUser?.uid!==u.uid||activeSync.current||Date.now()<retryAt.current)return;
    if(silent&&(accessDenied.current||document.hidden||Date.now()<nextSyncAt.current))return;
    const request={uid:u.uid,controller:new AbortController()};
    activeSync.current=request;
    const isCurrent=()=>activeSync.current===request&&auth.currentUser?.uid===u.uid;
    // A stalled request must not overlap the next polling cycle.
    const timeout=window.setTimeout(()=>request.controller.abort(),15000);
    setLoading(true);
    if(!silent)setError(null);
    try {
      const token=await u.getIdToken();
      if(!isCurrent())return;
      const snap=await api.getAdminDashboard(token,request.controller.signal);
      if(!isCurrent())return;
      allowedPhotoIdsRef.current=new Set(snap.visitors.filter(v=>v.hasVerificationPhoto).map(v=>v.visitorId));
      setData(snap);
      setLastSummary({generatedAt:snap.generatedAt,metrics:snap.metrics});
      setSyncIssue(null);
      retryAt.current=0;retryDelay.current=0;accessDenied.current=false;
      // Do not erase an unrelated admin action error on background refresh.
    } catch(err) {
      if(!isCurrent())return;
      const status=err instanceof ApiError?err.status:undefined;
      const result=adminSyncFailure(status,err instanceof ApiError?err.retryAfterMs:undefined,retryDelay.current);
      clearPrivateData();
      if(result.kind==='denied'){
        accessDenied.current=true;
        setLastSummary(null);
        setSyncIssue({kind:'denied',message:'This Google account does not currently have verified administrator access. Sign in with the authorized account or refresh to recheck.'});
      }else{
        accessDenied.current=false;
        retryDelay.current=result.delayMs;
        retryAt.current=Date.now()+result.delayMs;
        setSyncIssue({kind:'temporary',message:status===429?'Request limit reached. Auto-sync is taking a short break.':'Admin connection temporarily unavailable. Auto-sync will retry.',retryAt:retryAt.current});
      }
    }finally{
      window.clearTimeout(timeout);
      if(isCurrent()){
        activeSync.current=null;
        nextSyncAt.current=Date.now()+ADMIN_SYNC_INTERVAL_MS;
        setLoading(false);
      }
    }
  },[clearPrivateData]);

  useEffect(()=>{
    if(authReady&&user)void fetchDashboard(user);
  },[authReady,user,fetchDashboard]);

  useEffect(()=>{
    if(!authReady||!user||!liveSync)return;
    // Timer checks eligibility; it does not send a request every second.
    const tick=()=>void fetchDashboard(user,true);
    const timer=window.setInterval(tick,1000);
    const visible=()=>{if(!document.hidden)tick();};
    document.addEventListener('visibilitychange',visible);
    return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[authReady,user,liveSync,fetchDashboard]);

  const handleSignIn = async () => {
    setError(null);
    try {
      await signInAdminWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    }
  };

  const handleRestriction = async (visitorId: string, action: RestrictionAction, reason: string) => {
    if (!user) return;
    setNotice(null);
    try {
      const token = await user.getIdToken();
      const { restriction } = await api.applyRestriction(token, { visitorId, action, reason });
      setNotice(`Applied ${action.replace(/_/g, ' ')} to ${visitorId}.`);
      void fetchDashboard(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply restriction.');
    }
  };

  const handleRenameVisitor = async () => {
    if (!user || !renameTarget || renameBusy || !isValidDisplayName(renameValue)) return;
    setRenameBusy(true);
    setRenameError('');
    try {
      const token = await user.getIdToken();
      const result = await api.renameVisitor(token, renameTarget.visitorId, normalizeDisplayName(renameValue),renameGender);
      setNotice(`Updated profile: ${result.profile.displayHandle} · ${genderLabel(result.profile.gender)}`);
      setRenameTarget(null);
      setRenameValue('');
      void fetchDashboard(user);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : 'Could not save the nickname.');
    } finally { setRenameBusy(false); }
  };

  const handleConfirmRemoveVisitor = async () => {
    if (!user || !pendingRemoval) return;
    const target = pendingRemoval;
    setRemovingId(target.visitorId);
    setNotice(null);
    setError(null);
    try {
      const token = await user.getIdToken();
      await api.removeVisitor(token, target.visitorId);
      allowedPhotoIdsRef.current.delete(target.visitorId);
      const existingUrl = photoUrlsRef.current[target.visitorId];
      if (existingUrl) {
        URL.revokeObjectURL(existingUrl);
        setPhotoUrls((prev) => {
          const next = { ...prev };
          delete next[target.visitorId];
          return next;
        });
      }
      fetchedPhotoIdsRef.current.delete(target.visitorId);
      if (viewingPhotoVisitor?.visitorId === target.visitorId) {
        setViewingPhotoVisitor(null);
      }
      setNotice(`Removed participant ${target.displayHandle} (${target.visitorId}).`);
      setPendingRemoval(null);
      void fetchDashboard(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove participant.');
      setPendingRemoval(null);
    } finally {
      setRemovingId(null);
    }
  };

  const ensureVisitorPhoto = useCallback(async (visitorId: string) => {
    if (!user || !allowedPhotoIdsRef.current.has(visitorId)) return;
    const epoch=photoEpoch.current;
    if (photoUrlsRef.current[visitorId] || fetchedPhotoIdsRef.current.has(visitorId)) return;
    fetchedPhotoIdsRef.current.add(visitorId);
    setLoadingPhotoId(visitorId);
    try {
      const token = await user.getIdToken();
      const url = await api.fetchVisitorPhotoBlob(token, visitorId);
      if (url && epoch===photoEpoch.current && auth.currentUser?.uid === user.uid && allowedPhotoIdsRef.current.has(visitorId)) {
        photoUrlsRef.current={...photoUrlsRef.current,[visitorId]:url};
        setPhotoUrls((prev) => ({ ...prev, [visitorId]: url }));
      } else {
        if (url) URL.revokeObjectURL(url);
        if(epoch===photoEpoch.current)fetchedPhotoIdsRef.current.delete(visitorId);
      }
    } catch {
      if(epoch===photoEpoch.current)fetchedPhotoIdsRef.current.delete(visitorId);
    } finally {
      if(epoch===photoEpoch.current)setLoadingPhotoId((curr) => (curr === visitorId ? null : curr));
    }
  }, [user]);

  // Revoke retained thumbnails after visitor deletion or admin sign-out.
  useEffect(() => {
    const valid = user && data ? new Set(data.visitors.filter(v => v.hasVerificationPhoto).map(v => v.visitorId)) : new Set<string>();
    const expired = Object.keys(photoUrlsRef.current).filter(id => !valid.has(id));
    if (expired.length) {
      for (const id of expired) { URL.revokeObjectURL(photoUrlsRef.current[id]); fetchedPhotoIdsRef.current.delete(id); }
      setPhotoUrls(prev => Object.fromEntries(Object.entries(prev).filter(([id]) => valid.has(id))));
    }
    if (viewingPhotoVisitor && !valid.has(viewingPhotoVisitor.visitorId)) setViewingPhotoVisitor(null);
  }, [user, data, viewingPhotoVisitor]);
  // Photos are loaded only when an administrator explicitly opens a photo.

  const handleUpdateConfig = async (patch: Parameters<typeof api.updateConfig>[1]) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const { config } = await api.updateConfig(token, patch);
      setNotice('Safety policy saved.');
      void fetchDashboard(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || rulePhrase.trim().length < 2) return;
    try {
      const token = await user.getIdToken();
      const { rule } = await api.addRule(token, {
        phrase: rulePhrase.trim(),
        language: ruleLang,
        category: ruleCategory,
        severity: ruleSeverity,
        enabled: true,
      });
      setRulePhrase('');
      setNotice('Custom rule added to live moderation engine.');
      void fetchDashboard(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add rule.');
    }
  };

  const handleToggleRule = async (ruleId: string, enabled: boolean) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      const { rule } = await api.toggleRule(token, ruleId, enabled);
      void fetchDashboard(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle rule.');
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (!user) return;
    try {
      const token = await user.getIdToken();
      await api.deleteRule(token, ruleId);
      void fetchDashboard(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete rule.');
    }
  };

  const handleArchiveSnapshot = async () => {
    if (!data) return;
    try {
      const url=URL.createObjectURL(new Blob([JSON.stringify(data.metrics,null,2)],{type:'application/json'}));
      const link=document.createElement('a');link.href=url;link.download='vibematch-analytics.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setNotice('Analytics snapshot downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to archive snapshot.');
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--color-brand)]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[520px] max-w-md flex-col items-center justify-center px-6 py-16 text-center">
        <Shield className="h-10 w-10 text-[var(--color-brand)]" />
        <h1 className="mt-5 font-display text-2xl font-bold text-[var(--color-ink)]">
          Administrator Console
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
          Sign in with your verified Google administrator account to manage visitors, reports, multilingual safety rules, restrictions, and platform analytics.
        </p>
        {error && (
          <p className="mt-4 rounded-lg bg-[var(--color-danger-soft)] px-4 py-2 text-xs text-[var(--color-danger)]">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={() => void handleSignIn()}
          className="mt-7 inline-flex items-center justify-center rounded-lg bg-[#f3f6f4] px-6 py-3 text-sm font-semibold text-[#090d0b] hover:bg-white transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof BarChart3; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'spectators', label: 'Spectators', icon: Eye, count: data?.spectators.length },
    { id: 'visitors', label: 'Visitors', icon: Users, count: data?.visitors.length },
    { id: 'verifications', label: 'Verification', icon: Camera, count: data?.verificationRequests.filter(r => r.status === 'pending').length },
    { id: 'inbox', label: 'Admin Messages', icon: MessageSquare },
    { id: 'live', label: 'Live Chat', icon: MessageSquare, count:data?.activeRoomsList.length||0 },
    { id: 'calls', label: 'Call Applications', icon: Phone },
    { id: 'reports', label: 'Reports', icon: Flag, count: data?.metrics.openReports || undefined },
    { id: 'moderation', label: 'Moderation Logs', icon: Activity },
    { id: 'restrictions', label: 'Restrictions', icon: Shield },
    { id: 'safety', label: 'Trust & Appeals', icon: Shield, count: data?.appeals.filter(a=>a.status==='open').length },
    { id: 'usage', label: 'Usage & Cost', icon: Database },
    { id: 'rules', label: 'Rules & Policy', icon: SlidersHorizontal },
  ];

  const filteredVisitors = (data?.visitors || []).filter(
    (v) =>
      v.verified &&
      (!search.trim() ||
        v.displayHandle.toLowerCase().includes(search.toLowerCase()) ||
        v.visitorId.toLowerCase().includes(search.toLowerCase()) ||
        v.country.name.toLowerCase().includes(search.toLowerCase()))
  );

  const filteredSpectators = (data?.spectators || []).filter((s) => {
    if (!spectatorSearch.trim()) return true;
    const q = spectatorSearch.toLowerCase();
    return (
      s.displayHandle.toLowerCase().includes(q) ||
      s.visitorId.toLowerCase().includes(q) ||
      s.country.name.toLowerCase().includes(q) ||
      formatViewLabel(s.currentView).toLowerCase().includes(q)
    );
  });

  const queuedSpectatorsCount = (data?.spectators || []).filter((s) => s.status === 'queued').length;
  const adminSpectatorsCount = (data?.spectators || []).filter((s) => s.status === 'admin').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--color-line)] pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
            VibeMatch BD Administration
          </h1>
          <p className="mt-1 text-xs text-[var(--color-ink-muted)] tabular-nums">
            Signed in as {user.email} · {syncIssue?.kind==='temporary'?'Sync temporarily paused':data?'Live server data':syncIssue?.kind==='denied'?'Access not verified':'Connecting'}{lastSummary ? ` · Last updated ${formatClock(lastSummary.generatedAt)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setLiveSync((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              liveSync
                ? 'border-[var(--color-brand)]/35 bg-[var(--color-brand-soft)] text-[var(--color-brand)]'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)]'
            }`}
          >
            {liveSync ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{!liveSync?'Paused':syncIssue?.kind==='temporary'?'Auto-Sync waiting':syncIssue?.kind==='denied'?'Access check required':'Auto-Sync On'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleArchiveSnapshot()}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-3 py-2 text-xs font-medium text-[var(--color-ink)] whitespace-nowrap shrink-0 hover:bg-[var(--color-surface-muted)] disabled:opacity-40"
          >
            <Database className="h-3.5 w-3.5" />
            <span>Archive Snapshot</span>
          </button>
          <button
            type="button"
            onClick={() => void fetchDashboard(user)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-medium text-[var(--color-ink)] whitespace-nowrap shrink-0 hover:bg-[var(--color-surface-muted)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => void signOutAdmin()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs font-medium text-[var(--color-ink-secondary)] whitespace-nowrap shrink-0 hover:text-[var(--color-danger)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {syncIssue?.kind==='temporary'&&<div role="status" className="mb-4 rounded-lg border border-[var(--color-warn)]/35 bg-[var(--color-warn-soft)] px-4 py-3 text-sm text-[var(--color-warn)]">
        {syncIssue.message} {liveSync?`Next attempt after ${formatClock(new Date(syncIssue.retryAt!).toISOString())}.`:'Auto-sync is paused. Refresh after the waiting period.'} Private records and photos are hidden until access is checked again.
      </div>}
      {error && (
        <div className="mb-4 rounded-lg border border-[var(--color-danger)]/25 bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-[var(--color-brand)]/25 bg-[var(--color-brand-soft)] px-4 py-2.5 text-sm text-[var(--color-brand)]">
          {notice}
        </div>
      )}

      {!data ? (
        syncIssue?.kind==='denied'?(
          <div role="alert" className="rounded-xl border border-[var(--color-danger)]/25 bg-[var(--color-surface)] p-8 text-center text-sm text-[var(--color-ink-secondary)]">{syncIssue.message}</div>
        ):syncIssue?.kind==='temporary'?(
          <div className="space-y-4">
            {lastSummary?<section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
              <h2 className="font-semibold">Last successful overview</h2>
              <p className="mt-1 text-xs text-[var(--color-ink-muted)]">Read-only snapshot · {formatClock(lastSummary.generatedAt)}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {Object.entries({'Online visitors':lastSummary.metrics.onlineVisitors,'Verified visitors':lastSummary.metrics.verifiedVisitors,'Active rooms':lastSummary.metrics.activeRooms,'Open reports':lastSummary.metrics.openReports}).map(([label,count])=><div key={label} className="rounded-lg border border-[var(--color-line)] p-3"><p className="text-xs text-[var(--color-ink-muted)]">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{count}</p></div>)}
              </div>
            </section>:<div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center text-sm">Waiting for the first successful admin connection.</div>}
            {loading&&<p className="text-xs text-[var(--color-ink-muted)]">Rechecking connection…</p>}
          </div>
        ):(
          <div className="flex min-h-[300px] items-center justify-center gap-3 text-sm text-[var(--color-ink-muted)]">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--color-brand)]" /> Checking administrator access…
          </div>
        )
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <aside className="lg:col-span-2">
            <nav className="flex gap-1 overflow-x-auto lg:flex-col">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    tab === item.id
                      ? 'bg-[var(--color-brand-soft)] text-[var(--color-brand)]'
                      : 'text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1 text-left">{item.label}</span>
                  {typeof item.count === 'number' && (
                    <span className="font-mono text-[11px] opacity-75 tabular-nums">{item.count}</span>
                  )}
                </button>
              ))}
            </nav>
          </aside>

          <main className="min-w-0 lg:col-span-10">
            {tab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-line)] md:grid-cols-4">
                  {[
                    { label: 'Spectators (Browsing)', val: data.metrics.spectatorCount },
                    { label: 'Online Right Now', val: data.metrics.onlineVisitors },
                    { label: 'In Queue', val: data.metrics.queuedTotal },
                    { label: 'In Active Chat', val: data.metrics.inChatCount },
                    { label: 'Active Rooms', val: data.metrics.activeRooms },
                    { label: 'Total Visitors', val: data.metrics.totalVisitors },
                    { label: '18+ Verified', val: data.metrics.verifiedVisitors },
                    { label: 'Mutual Friendships', val: data.metrics.totalFriendships },
                    { label: 'Messages Delivered', val: data.metrics.messagesSent },
                    { label: 'Violations Blocked', val: data.metrics.messagesBlocked },
                    { label: 'Open Reports', val: data.metrics.openReports },
                    { label: 'Voice / Video Calls', val: data.metrics.voiceCalls + data.metrics.videoCalls },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-[var(--color-surface)] p-5">
                      <p className="text-xs text-[var(--color-ink-muted)]">{kpi.label}</p>
                      <p className="mt-1.5 font-mono text-2xl font-semibold text-[var(--color-ink)] tabular-nums">
                        {kpi.val}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 lg:col-span-7">
                    <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                      Hourly Platform Activity
                    </h2>
                    <div className="mt-4 h-64">
                      {data.hourlyActivity.length === 0 ? (
                        <div className="flex h-full items-center justify-center text-sm text-[var(--color-ink-muted)]">
                          Activity chart will populate as visitors match and chat.
                        </div>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data.hourlyActivity}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#202a25" />
                            <XAxis dataKey="hour" tick={{ fontSize: 11, fill: '#84948c' }} stroke="#2d3a33" />
                            <YAxis tick={{ fontSize: 11, fill: '#84948c' }} stroke="#2d3a33" />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#111714',
                                borderColor: '#2d3a33',
                                color: '#f3f6f4',
                                borderRadius: '8px',
                                fontSize: '12px',
                              }}
                              itemStyle={{ color: '#f3f6f4' }}
                            />
                            <Bar dataKey="messages" name="Messages" fill="#138a5e" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="blocked" name="Blocked" fill="#f05a52" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="matches" name="Matches" fill="#7b8f86" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 lg:col-span-5">
                    <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                      Visitor Country Breakdown
                    </h2>
                    <div className="mt-4 divide-y divide-[var(--color-line)]">
                      {data.countryBreakdown.length === 0 ? (
                        <p className="py-6 text-sm text-[var(--color-ink-muted)]">No visitors recorded yet.</p>
                      ) : (
                        data.countryBreakdown.slice(0, 8).map((c) => (
                          <div key={c.code} className="flex items-center justify-between py-2.5 text-sm">
                            <span className="text-[var(--color-ink)]">
                              {c.flag} {c.name}
                            </span>
                            <span className="font-mono font-medium text-[var(--color-ink-secondary)] tabular-nums">
                              {c.count}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                    <p className="mt-4 border-t border-[var(--color-line)] pt-3 text-xs text-[var(--color-ink-muted)] tabular-nums">
                      Queues — Text: {data.metrics.queueText} · Voice: {data.metrics.queueVoice} · Video: {data.metrics.queueVideo}
                    </p>
                  </div>
                </div>
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                          Live Spectators
                        </h2>
                        <p className="mt-0.5 text-xs text-[var(--color-ink-muted)] tabular-nums">
                          {data.metrics.spectatorCount} browsing · {queuedSpectatorsCount} queued · {adminSpectatorsCount} admin
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('spectators')}
                        className="text-xs font-medium text-[var(--color-brand)] hover:underline whitespace-nowrap shrink-0"
                      >
                        View all
                      </button>
                    </div>
                    <div className="mt-4 divide-y divide-[var(--color-line)]">
                      {data.spectators.length === 0 ? (
                        <p className="py-6 text-sm text-[var(--color-ink-muted)]">
                          No spectators online right now. Live visitors appear here automatically as they open the site.
                        </p>
                      ) : (
                        data.spectators.slice(0, 8).map((s) => (
                          <div key={s.visitorId} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[var(--color-ink)]">{s.displayHandle}</p>
                              <p className="mt-0.5 truncate text-[var(--color-ink-muted)]">
                                {s.country.flag} {s.country.name}{s.country.source==='timezone-estimate'?' (estimated)':''} · {formatViewLabel(s.currentView)} · {s.deviceType}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 font-medium whitespace-nowrap ${
                                s.status === 'queued'
                                  ? 'text-[var(--color-warn)]'
                                  : s.status === 'admin'
                                    ? 'text-[var(--color-ink-secondary)]'
                                    : s.verified
                                      ? 'text-[var(--color-brand)]'
                                      : 'text-[var(--color-ink-muted)]'
                              }`}
                            >
                              {s.status === 'spectator'
                                ? s.verified
                                  ? 'Verified'
                                  : 'Unverified'
                                : formatSpectatorStatusLabel(s.status)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                    <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                      Live Active Conversations
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--color-ink-muted)] tabular-nums">
                      {data.activeRoomsList.length} active {data.activeRoomsList.length === 1 ? 'room' : 'rooms'} · Metadata only (private content hidden)
                    </p>
                    <div className="mt-4 divide-y divide-[var(--color-line)]">
                      {data.activeRoomsList.length === 0 ? (
                        <p className="py-6 text-sm text-[var(--color-ink-muted)]">
                          No active conversations right now.
                        </p>
                      ) : (
                        data.activeRoomsList.map((room) => (
                          <div key={room.roomId} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[var(--color-ink)]">
                                {room.userACountry.flag} {room.userAHandle} &harr; {room.userBCountry.flag} {room.userBHandle}
                              </p>
                              <p className="mt-0.5 capitalize text-[var(--color-ink-muted)] tabular-nums">
                                {room.mode} · Started {formatClock(room.startedAt)}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono text-[var(--color-ink-secondary)] tabular-nums whitespace-nowrap">
                              {room.messageCount} msgs
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'spectators' && (
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] p-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                      Live Spectators &amp; Online Presence
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--color-ink-muted)] tabular-nums">
                      {data.metrics.spectatorCount} browsing · {queuedSpectatorsCount} in queue · {adminSpectatorsCount} admin · {data.metrics.inChatCount} in active chat
                    </p>
                  </div>
                  <input
                    type="search"
                    value={spectatorSearch}
                    onChange={(e) => setSpectatorSearch(e.target.value)}
                    placeholder="Filter by handle, ID, country, or page…"
                    className="w-64 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Visitor</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Page</th>
                        <th className="px-4 py-3 font-medium">Country</th>
                        <th className="px-4 py-3 font-medium">Device</th>
                        <th className="px-4 py-3 font-medium">Verification</th>
                        <th className="px-4 py-3 font-medium">Connected</th>
                        <th className="px-4 py-3 font-medium">Last Active</th>
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {filteredSpectators.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-10 text-center text-[var(--color-ink-muted)]">
                            No live spectators currently connected. Visitors will appear here automatically as they open VibeMatch BD.
                          </td>
                        </tr>
                      ) : (
                        filteredSpectators.map((s) => (
                          <tr key={s.visitorId} className="hover:bg-[var(--color-canvas)]">
                            <td className="px-4 py-3">
                              <p className="font-medium text-[var(--color-ink)]">{s.displayHandle}</p>
                              <p className="font-mono text-[11px] text-[var(--color-ink-muted)]">{s.visitorId}</p>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`font-medium ${
                                  s.status === 'queued'
                                    ? 'text-[var(--color-warn)]'
                                    : s.status === 'admin'
                                      ? 'text-[var(--color-ink-secondary)]'
                                      : 'text-[var(--color-brand)]'
                                }`}
                              >
                                {formatSpectatorStatusLabel(s.status)}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-[var(--color-ink-secondary)]">
                              {formatViewLabel(s.currentView)}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-[var(--color-ink-secondary)]">
                              {s.country.flag} {s.country.name}{s.country.source==='timezone-estimate'?' (estimated)':''}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-[var(--color-ink-secondary)]">
                              {s.deviceType}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={s.verified ? 'font-medium text-[var(--color-brand)]' : 'text-[var(--color-ink-muted)]'}>
                                {s.verified ? 'Verified' : 'Unverified'}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono whitespace-nowrap text-[var(--color-ink-secondary)] tabular-nums">
                              {formatClock(s.connectedAt)}
                            </td>
                            <td className="px-4 py-3 font-mono whitespace-nowrap text-[var(--color-ink-secondary)] tabular-nums">
                              {formatClock(s.lastActiveAt)}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleRestriction(s.visitorId, 'warning', 'Administrative safety warning')}
                                  className="rounded border border-[var(--color-line)] px-2 py-1 hover:bg-[var(--color-surface-muted)]"
                                >
                                  Warn
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRestriction(s.visitorId, 'temp_ban_24h', '24-hour moderation suspension')}
                                  className="rounded border border-[var(--color-warn)]/30 px-2 py-1 text-[var(--color-warn)] hover:bg-[var(--color-warn-soft)]"
                                >
                                  24h Ban
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRestriction(s.visitorId, 'perm_ban', 'Permanent policy ban')}
                                  className="rounded border border-[var(--color-danger)]/30 px-2 py-1 text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]"
                                >
                                  Ban
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingRemoval({ visitorId: s.visitorId, displayHandle: s.displayHandle })}
                                  disabled={removingId === s.visitorId}
                                  className="inline-flex items-center gap-1 rounded border border-[var(--color-danger)]/40 bg-[var(--color-danger-soft)]/50 px-2 py-1 font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] disabled:opacity-50"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>Remove</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'live'&&<AdminLiveRooms rooms={data.activeRoomsList} user={user} onProfile={setProfileVisitor} onMessage={openInbox} onChanged={()=>void fetchDashboard(user)}/>}
            {tab === 'calls' && <AdminCallApprovals user={user} onChanged={()=>void fetchDashboard(user)}/>}
            {tab === 'inbox' && <AdminInbox key={inboxVisitor||'inbox'} user={user} initialVisitorId={inboxVisitor} onChanged={()=>void fetchDashboard(user)} />}
            {tab === 'usage' && <UsageControl data={data} user={user} refresh={()=>void fetchDashboard(user)} />}
            {tab === 'safety' && <SafetyReview data={data} user={user} refresh={()=>void fetchDashboard(user)} />}
            {tab === 'verifications' && <><button className="mb-3 rounded border border-[var(--color-line)] px-3 py-2 text-xs" onClick={async()=>{if(!('Notification' in window)){setNotice('This browser does not support desktop alerts.');return;}const permission=await Notification.requestPermission();setNotice(permission==='granted'?'Desktop alerts enabled while this dashboard stays open.':'Desktop alerts not enabled.');}}>Enable new selfie alerts</button><VerificationReview requests={data.verificationRequests} user={user} onReviewed={() => void fetchDashboard(user)} onMessage={openInbox} /></>}

            {tab === 'visitors' && (
              <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] p-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                      Verified Visitors
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                      Showing 18+ verified participants only. Unverified browsers appear under Spectators.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by handle, ID, or country…"
                    className="w-64 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-1.5 text-xs"
                  />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Photo</th>
                        <th className="px-4 py-3 font-medium">Visitor</th>
                        <th className="px-4 py-3 font-medium">Country</th>
                        <th className="px-4 py-3 font-medium">Live Status</th>
                        <th className="px-4 py-3 font-medium">Verification</th>
                        <th className="px-4 py-3 font-medium text-right">Violations</th>
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {filteredVisitors.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-[var(--color-ink-muted)]">
                            {search.trim()
                              ? 'No matching verified visitors found.'
                              : 'No verified visitors yet. Participants appear here automatically once they pass live 18+ selfie verification.'}
                          </td>
                        </tr>
                      ) : (
                        filteredVisitors.map((v) => {
                          const restricted = v.permanentBan || (v.bannedUntil && new Date(v.bannedUntil).getTime() > Date.now());
                          const photoUrl = photoUrls[v.visitorId];
                          return (
                            <tr key={v.visitorId} className="hover:bg-[var(--color-canvas)]">
                              <td className="px-4 py-3">
                                {v.hasVerificationPhoto ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setViewingPhotoVisitor(v);
                                      void ensureVisitorPhoto(v.visitorId);
                                    }}
                                    title="View verification photo"
                                    aria-label={`View verification photo for ${v.displayHandle}`}
                                    className="group relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface-muted)] hover:border-[var(--color-brand)] transition-colors"
                                  >
                                    {photoUrl ? (
                                      <img
                                        src={photoUrl}
                                        alt={`${v.displayHandle} verification`}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <Camera className="h-4 w-4 text-[var(--color-ink-muted)]" />
                                    )}
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-[var(--color-ink-muted)]">No photo</span>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-[var(--color-ink)]">{v.displayHandle}</p>
                                <p className="text-xs text-[var(--color-ink-muted)]">{genderLabel(v.gender)}</p><p className="font-mono text-[11px] text-[var(--color-ink-muted)]">{v.visitorId}</p>
                              </td>
                              <td className="px-4 py-3 text-[var(--color-ink-secondary)]">
                                {v.country.flag} {v.country.name}{v.country.source==='timezone-estimate'?' (estimated)':''}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={
                                    v.liveStatus === 'in_chat'
                                      ? 'font-medium text-[var(--color-brand)]'
                                      : v.liveStatus === 'queued'
                                        ? 'font-medium text-[var(--color-warn)]'
                                        : v.liveStatus === 'spectator'
                                          ? 'text-[var(--color-ink)]'
                                          : v.liveStatus === 'admin'
                                            ? 'font-medium text-[var(--color-ink-secondary)]'
                                            : 'text-[var(--color-ink-muted)]'
                                  }
                                >
                                  {formatVisitorLiveStatus(v.liveStatus, v.currentView)}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                {restricted ? (
                                  <span className="font-medium text-[var(--color-danger)]">
                                    {v.permanentBan ? 'Permanent Ban' : 'Suspended'}
                                  </span>
                                ) : v.verified ? (
                                  <span className="font-medium text-[var(--color-brand)]">
                                    Verified {v.verificationAgeEstimate ? `(${v.verificationAgeEstimate})` : ''}
                                  </span>
                                ) : (
                                  <span className="text-[var(--color-ink-muted)]">Unverified</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums">{v.violationCount}</td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button type="button" onClick={()=>openInbox(v.visitorId)} className="inline-flex items-center gap-1 rounded border border-[var(--color-line)] px-2 py-1 hover:bg-[var(--color-surface-muted)]"><MessageSquare className="h-3 w-3"/> Message</button>
                                  <button type="button" onClick={()=>setProfileVisitor(v.visitorId)} className="inline-flex items-center gap-1 rounded border border-[var(--color-line)] px-2 py-1 hover:bg-[var(--color-surface-muted)]">View profile</button>
                                  <button type="button" onClick={() => {setRenameTarget(v);setRenameValue(v.displayHandle);setRenameGender(v.gender);setRenameError('');}} className="inline-flex items-center gap-1 rounded border border-[var(--color-line)] px-2 py-1 hover:bg-[var(--color-surface-muted)]">
                                    <Pencil className="h-3 w-3" /> Edit profile
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRestriction(v.visitorId, 'warning', 'Administrative safety warning')}
                                    className="rounded border border-[var(--color-line)] px-2 py-1 hover:bg-[var(--color-surface-muted)]"
                                  >
                                    Warn
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleRestriction(v.visitorId, 'temp_ban_24h', '24-hour moderation suspension')}
                                    className="rounded border border-[var(--color-warn)]/30 px-2 py-1 text-[var(--color-warn)] hover:bg-[var(--color-warn-soft)]"
                                  >
                                    24h Ban
                                  </button>
                                  {restricted ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleRestriction(v.visitorId, 'lifted', 'Restriction lifted by admin')}
                                      className="rounded border border-[var(--color-brand)]/30 px-2 py-1 text-[var(--color-brand)]"
                                    >
                                      Lift
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => void handleRestriction(v.visitorId, 'perm_ban', 'Permanent policy ban')}
                                      className="rounded border border-[var(--color-danger)]/30 px-2 py-1 text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]"
                                    >
                                      Ban
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setPendingRemoval({ visitorId: v.visitorId, displayHandle: v.displayHandle })}
                                    disabled={removingId === v.visitorId}
                                    className="inline-flex items-center gap-1 rounded border border-[var(--color-danger)]/40 bg-[var(--color-danger-soft)]/50 px-2 py-1 font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>Remove</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'reports' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3"><div className="rounded-lg border border-[var(--color-line)] p-4"><p className="text-xs text-[var(--color-ink-muted)]">Satisfied chats / calls</p><p className="text-xl font-semibold text-[var(--color-brand)]">{data.metrics.feedbackYes}</p></div><div className="rounded-lg border border-[var(--color-line)] p-4"><p className="text-xs text-[var(--color-ink-muted)]">Unsatisfied chats / calls</p><p className="text-xl font-semibold text-[var(--color-warn)]">{data.metrics.feedbackNo}</p></div></div>
                <ReportsWorkspace user={user} refreshKey={data.generatedAt} onChanged={()=>void fetchDashboard(user)} onMessage={openInbox}/>
              </div>
            )}

            {tab === 'moderation' && (
              <div className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Time</th>
                        <th className="px-4 py-3 font-medium">Channel</th>
                        <th className="px-4 py-3 font-medium">Detector</th>
                        <th className="px-4 py-3 font-medium">Severity</th>
                        <th className="px-4 py-3 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {data.moderationLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-[var(--color-ink-muted)]">
                            No moderation interceptions recorded yet.
                          </td>
                        </tr>
                      ) : (
                        data.moderationLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-4 py-3 font-mono whitespace-nowrap tabular-nums">
                              {new Date(log.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </td>
                            <td className="px-4 py-3 capitalize">{log.contextType.replace('_', ' ')}</td>
                            <td className="px-4 py-3 font-mono">{log.detectedBy}</td>
                            <td className="px-4 py-3 font-medium capitalize text-[var(--color-danger)]">{log.severity}</td>
                            <td className="px-4 py-3 text-[var(--color-ink-secondary)]">{log.reason}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'restrictions' && (
              <div className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--color-line)] bg-[var(--color-canvas)] text-[var(--color-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Visitor ID</th>
                        <th className="px-4 py-3 font-medium">Action</th>
                        <th className="px-4 py-3 font-medium">Reason</th>
                        <th className="px-4 py-3 font-medium">Issued By</th>
                        <th className="px-4 py-3 font-medium">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-line)]">
                      {data.restrictions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-[var(--color-ink-muted)]">
                            No visitor restrictions issued yet.
                          </td>
                        </tr>
                      ) : (
                        data.restrictions.map((r) => (
                          <tr key={r.id}>
                            <td className="px-4 py-3 font-mono">{r.visitorId}</td>
                            <td className="px-4 py-3 font-medium capitalize">{r.action.replace(/_/g, ' ')}</td>
                            <td className="px-4 py-3 text-[var(--color-ink-secondary)]">{r.reason}</td>
                            <td className="px-4 py-3">{r.issuedBy}</td>
                            <td className="px-4 py-3">{r.active ? 'Active' : 'Inactive'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {tab === 'rules' && (
              <div className="space-y-6">
                <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                  <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                    Platform Safety Controls
                  </h2>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label className="block text-xs text-[var(--color-ink-muted)]">Rule-based Moderation Strictness</label>
                      <select
                        value={data.config.strictness}
                        onChange={(e) => void handleUpdateConfig({ strictness: e.target.value as StrictnessLevel })}
                        className="mt-1.5 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
                      >
                        <option value="standard">Standard</option>
                        <option value="strict">Strict (Recommended)</option>
                        <option value="maximum">Maximum</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[var(--color-ink-muted)]">Auto-suspend threshold</label>
                      <input
                        type="number"
                        min={1}
                        max={25}
                        defaultValue={data.config.autoSuspendThreshold}
                        onBlur={(e) => void handleUpdateConfig({ autoSuspendThreshold: Number(e.target.value) || 5 })}
                        className="mt-1.5 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div className="flex flex-col justify-end gap-2 text-sm">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={data.config.voiceCallsEnabled}
                          onChange={(e) => void handleUpdateConfig({ voiceCallsEnabled: e.target.checked })}
                          className="accent-[var(--color-brand)]"
                        />
                        <span>Enable voice calls (relay + safety gate)</span>
                      </label><button type="button" onClick={()=>setTab("usage")} className="text-left text-xs text-[var(--color-brand)] underline">Check call setup and budget</button>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={data.config.videoCallsEnabled}
                          onChange={(e) => void handleUpdateConfig({ videoCallsEnabled: e.target.checked })}
                          className="accent-[var(--color-brand)]"
                        />
                        <span>Enable video calls (relay + safety gate)</span>
                      </label>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={data.config.maintenanceMode}
                          onChange={(e) => void handleUpdateConfig({ maintenanceMode: e.target.checked })}
                          className="accent-[var(--color-danger)]"
                        />
                        <span>Maintenance mode</span>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                  <h2 className="font-display text-base font-semibold text-[var(--color-ink)]">
                    Custom Multilingual Blocklist Rules
                  </h2>
                  <form onSubmit={(e) => void handleAddRule(e)} className="mt-4 flex flex-wrap gap-2.5">
                    <input
                      type="text"
                      value={rulePhrase}
                      onChange={(e) => setRulePhrase(e.target.value)}
                      placeholder="Phrase or evasion keyword (English, বাংলা, Banglish)…"
                      className="min-w-[240px] flex-1 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
                    />
                    <select
                      value={ruleLang}
                      onChange={(e) => setRuleLang(e.target.value as 'en' | 'bn' | 'banglish' | 'any')}
                      className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
                    >
                      <option value="banglish">Banglish</option>
                      <option value="bn">Bengali</option>
                      <option value="en">English</option>
                      <option value="any">Any</option>
                    </select>
                    <select
                      value={ruleCategory}
                      onChange={(e) => setRuleCategory(e.target.value as ModerationCategory)}
                      className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
                    >
                      <option value="evasion">Evasion</option>
                      <option value="contact_info">Contact Info</option>
                      <option value="harassment">Harassment</option>
                      <option value="profanity">Profanity</option>
                      <option value="link">Link</option>
                      <option value="nsfw">NSFW</option>
                    </select>
                    <select
                      value={ruleSeverity}
                      onChange={(e) => setRuleSeverity(e.target.value as ModerationSeverity)}
                      className="rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
                    >
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-medium text-white"
                    >
                      <Plus className="h-4 w-4" />
                      <span>Add Rule</span>
                    </button>
                  </form>

                  <div className="mt-5 divide-y divide-[var(--color-line)]">
                    {data.customRules.map((rule) => (
                      <div key={rule.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                        <div>
                          <span className="font-medium text-[var(--color-ink)]">{rule.phrase}</span>
                          <span className="ml-2 text-xs text-[var(--color-ink-muted)]">
                            {rule.language} · {rule.category} · {rule.severity}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleToggleRule(rule.id, !rule.enabled)}
                            className={`rounded border px-2.5 py-1 text-xs font-medium ${
                              rule.enabled
                                ? 'border-[var(--color-brand)]/30 text-[var(--color-brand)]'
                                : 'border-[var(--color-line)] text-[var(--color-ink-muted)]'
                            }`}
                          >
                            {rule.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteRule(rule.id)}
                            aria-label="Delete rule"
                            className="rounded p-1.5 text-[var(--color-ink-muted)] hover:text-[var(--color-danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      )}

      {renameTarget && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="rename-visitor-title">
          <form onSubmit={e=>{e.preventDefault();void handleRenameVisitor();}} className="w-full max-w-md rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 shadow-xl">
            <h2 id="rename-visitor-title" className="font-display text-lg font-semibold text-[var(--color-ink)]">Edit visitor profile</h2>
            <p className="mt-2 text-sm text-[var(--color-ink-secondary)]">Current nickname: <strong>{renameTarget.displayHandle}</strong></p>
            <p className="mt-1 font-mono text-xs text-[var(--color-ink-muted)]">{renameTarget.visitorId}</p>
            <label className="mt-5 block text-sm font-medium">Public nickname
              <input autoFocus autoComplete="off" maxLength={64} value={renameValue} onChange={e=>setRenameValue(e.target.value)} className="mt-2 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-3 text-sm" />
            </label>
            <p className="mt-2 text-xs text-[var(--color-ink-muted)]">2–32 characters. This name is visible to chat partners and friends. Do not use personal contact details or legal identity.</p>
            <label className="mt-4 block text-sm font-medium">Public gender<select value={renameGender} onChange={e=>setRenameGender(e.target.value as Gender)} className="mt-2 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3">{GENDER_OPTIONS.map(g=><option key={g} value={g}>{genderLabel(g)}</option>)}</select><span className="mt-1 block text-xs text-[var(--color-ink-muted)]">Ask the visitor before changing gender. Choose Prefer not to say if uncertain.</span></label>
            {renameError && <p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">{renameError}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" disabled={renameBusy} onClick={()=>setRenameTarget(null)} className="rounded-lg border border-[var(--color-line)] px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={renameBusy || !isValidDisplayName(renameValue)} className="rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{renameBusy?'Saving…':'Save profile'}</button>
            </div>
          </form>
        </div>
      )}

      {pendingRemoval && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-participant-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 shadow-xl">
            <h2 id="remove-participant-title" className="font-display text-lg font-semibold text-[var(--color-ink)]">
              Remove participant?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
              You are about to remove <strong className="text-[var(--color-ink)]">{pendingRemoval.displayHandle}</strong>{' '}
              (<span className="font-mono text-xs">{pendingRemoval.visitorId}</span>). They will be disconnected immediately from any active chat, call, or queue, and their profile, verification selfie, friendships, and direct messages will be deleted from live storage. Safety logs remain preserved; limited backups may expire later.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingRemoval(null)}
                disabled={removingId !== null}
                className="rounded-lg border border-[var(--color-line)] px-4 py-2 text-xs font-medium text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRemoveVisitor()}
                disabled={removingId !== null}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-danger)] px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {removingId === pendingRemoval.visitorId && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Remove Participant</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {profileVisitor&&user&&<VisitorProfileDialog visitorId={profileVisitor} user={user} onChanged={()=>void fetchDashboard(user)} onClose={()=>setProfileVisitor(null)} onMessage={()=>{openInbox(profileVisitor);setProfileVisitor(null);}}/>}
      {viewingPhotoVisitor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="visitor-photo-title"
          onClick={() => setViewingPhotoVisitor(null)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--color-line)] px-5 py-3.5">
              <div>
                <h2 id="visitor-photo-title" className="font-display text-base font-semibold text-[var(--color-ink)]">
                  {viewingPhotoVisitor.displayHandle}
                </h2>
                <p className="text-xs text-[var(--color-ink-muted)]">
                  {viewingPhotoVisitor.country.flag} {viewingPhotoVisitor.country.name}{viewingPhotoVisitor.country.source==='timezone-estimate'?' (estimated)':''} · <span className="capitalize">{genderLabel(viewingPhotoVisitor.gender)}</span>
                  {viewingPhotoVisitor.verificationAgeEstimate ? ` · Est. ${viewingPhotoVisitor.verificationAgeEstimate}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPhotoVisitor(null)}
                aria-label="Close photo"
                className="rounded-lg p-1.5 text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-[280px] items-center justify-center bg-[var(--color-canvas)] p-4">
              {photoUrls[viewingPhotoVisitor.visitorId] ? (
                <img
                  src={photoUrls[viewingPhotoVisitor.visitorId]}
                  alt={`${viewingPhotoVisitor.displayHandle} verification selfie`}
                  className="max-h-[65vh] w-full rounded-lg object-contain"
                />
              ) : loadingPhotoId === viewingPhotoVisitor.visitorId ? (
                <Loader2 className="h-6 w-6 animate-spin text-[var(--color-brand)]" />
              ) : (
                <div className="space-y-2 text-center"><p className="text-xs text-[var(--color-ink-muted)]">Verification photo unavailable.</p><button type="button" onClick={()=>void ensureVisitorPhoto(viewingPhotoVisitor.visitorId)} className="rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs">Retry photo</button></div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-[var(--color-line)] px-5 py-3 text-xs text-[var(--color-ink-muted)]">
              <span className="font-mono">{viewingPhotoVisitor.visitorId}</span>
              {viewingPhotoVisitor.verifiedAt && (
                <span className="tabular-nums">
                  Verified {new Date(viewingPhotoVisitor.verifiedAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
