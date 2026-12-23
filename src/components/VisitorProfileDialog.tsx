import { NoticePlacementSelect } from './VisitorNotices';
import type { NoticePlacement } from '../../shared/types';
import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { genderLabel, type ReportVisitorProfile, type ReportRecord, type RestrictionAction } from '../../shared/types';
import { api } from '../lib/api';

type ProfileAction = Exclude<RestrictionAction, 'lifted'>;
const actions: Record<ProfileAction, string> = {
  warning: 'Warn visitor',
  temp_ban_1h: 'Ban for 1 hour',
  temp_ban_24h: 'Ban for 24 hours',
  perm_ban: 'Permanent ban',
};

interface Props {
  visitorId: string;
  user: User;
  onClose: () => void;
  onMessage?: () => void;
  report?: Pick<ReportRecord, 'id' | 'reportedId' | 'status'>;
  onChanged?: () => void;
}

export function VisitorProfileDialog({visitorId,user,onClose,onMessage,report,onChanged}:Props){
  const [profile,setProfile]=useState<ReportVisitorProfile|null>(null);
  const [photo,setPhoto]=useState<string|null>(null);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(true);
  const [action,setAction]=useState<ProfileAction|''>('');
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [actionError,setActionError]=useState('');
  const [needsRefresh,setNeedsRefresh]=useState(false);
  const [placement,setPlacement]=useState<NoticePlacement>('popup');
  const [messageKind,setMessageKind]=useState<'message'|'warning'>('message');
  const [messageDraft,setMessageDraft]=useState('');
  const [messageNotice,setMessageNotice]=useState('');
  const [messageError,setMessageError]=useState('');
  const warningTemplate='Please follow the VibeMatch BD community rules and treat other visitors respectfully. Further confirmed violations may result in restrictions.';

  const submissionRef=useRef(false);
  const closed=report?.status==='resolved'||report?.status==='dismissed';
  const mismatched=!!report&&report.reportedId!==visitorId;
  useEffect(()=>{
    let alive=true,url:string|null=null;
    setProfile(null);setPhoto(null);setError('');setLoading(true);
    (async()=>{try{
      const token=await user.getIdToken();
      const {profile:p}=await api.reportProfile(token,visitorId);
      if(!alive)return;
      setProfile(p);
      if(p.hasPhoto){url=await api.fetchVisitorPhotoBlob(token,p.visitorId,p.requestId);if(!alive){if(url)URL.revokeObjectURL(url);return;}setPhoto(url);}
    }catch(e){if(alive)setError(e instanceof Error?e.message:'Unable to load profile.');}
    finally{if(alive)setLoading(false);}})();
    return()=>{alive=false;if(url)URL.revokeObjectURL(url);};
  },[visitorId,user]);
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!submissionRef.current)onClose();};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[onClose]);
  async function refreshProfile(){
    const {profile:current}=await api.reportProfile(await user.getIdToken(),visitorId);
    setProfile(current);setNeedsRefresh(false);
  }
  async function submitAction(){
    if(submissionRef.current||!profile||profile.visitorId!==visitorId||closed||mismatched||needsRefresh||action===''||reason.trim().length<5)return;
    const selection=action;
    if(!window.confirm(actions[selection]+' for '+profile.displayHandle+' ('+visitorId+')? Confirm that you reviewed the evidence.'))return;
    submissionRef.current=true;setBusy(true);setNotice('');setActionError('');
    try{
      const token=await user.getIdToken();
      if(report){
        // The server gets the action target from the report, never from an editable visitor ID.
        await api.applyReportAction(token,report.id,selection,reason.trim());
      }else{
        await api.applyRestriction(token,{visitorId,action:selection,reason:reason.trim()});
      }
      setNotice(actions[selection]+': action recorded'+(report?' in report history.':'.'));
      setReason('');setAction('');
      onChanged?.();
      try{await refreshProfile();}catch{setNeedsRefresh(true);setActionError('Action succeeded, but the profile could not refresh. Refresh the profile before another action.');}
    }catch(e){setActionError(e instanceof Error?e.message:'Unable to submit action.');}
    finally{submissionRef.current=false;setBusy(false);}
  }
  async function sendVisitorMessage(){
    if(submissionRef.current||!profile||profile.visitorId!==visitorId||mismatched||!messageDraft.trim())return;
    if(!window.confirm('Send this private '+(messageKind==='warning'?'warning notice':'message')+' to '+profile.displayHandle+' ('+visitorId+')?'))return;
    submissionRef.current=true;setBusy(true);setMessageNotice('');setMessageError('');
    try{
      await api.sendAdminSupportMessage(await user.getIdToken(),visitorId,messageDraft.trim(),messageKind,placement);
      setMessageDraft('');setMessageNotice('Message sent to '+profile.displayHandle+'.');onChanged?.();
    }catch(e){setMessageError(e instanceof Error?e.message:'Message could not be sent.');}
    finally{submissionRef.current=false;setBusy(false);}
  }
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label="Visitor profile">
    <section className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-xl">
      <div className="flex items-center justify-between gap-2"><h2 className="font-display text-xl font-bold">Visitor profile</h2><button autoFocus disabled={busy} className="rounded border border-[var(--color-line)] px-3 py-2 text-xs disabled:opacity-40" onClick={onClose}>Close</button></div>
      {error&&<p role="alert" className="mt-3 text-sm text-[var(--color-danger)]">{error}</p>}
      {profile&&<><div className="mt-4 flex items-start gap-4"><div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)]">{photo?<img src={photo} alt="Private verification selfie" className="h-full w-full object-contain"/>:<span className="p-2 text-center text-xs text-[var(--color-ink-muted)]">{loading?'Loading photo…':'No accessible photo'}</span>}</div><div className="min-w-0"><h3 className="break-words text-lg font-semibold">{profile.displayHandle}</h3><p className="break-all font-mono text-xs">{profile.visitorId}</p><p className="mt-2 text-sm">{profile.country.flag} {profile.country.name} · {genderLabel(profile.gender)}</p><p className="mt-1 text-xs capitalize">{profile.verificationStatus.replaceAll('_',' ')}</p></div></div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        {Object.entries({'Trust score':profile.trustScore+'/100','Warnings':profile.warningCount,'Violations':profile.violationCount,'Restriction':profile.permanentBan?'Permanent ban':profile.bannedUntil&&Date.parse(profile.bannedUntil)>Date.now()?'Banned until '+new Date(profile.bannedUntil).toLocaleString():'None','Joined':new Date(profile.createdAt).toLocaleString()}).map(([label,value])=><div key={label} className="rounded border border-[var(--color-line)] p-3"><dt className="text-xs text-[var(--color-ink-muted)]">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>)}
      </dl>
      <p className="mt-3 text-xs text-[var(--color-ink-muted)]">Private admin review only. Review actual evidence before taking action.</p>
      <div className="mt-4 rounded-xl border border-[var(--color-line)] bg-[var(--color-canvas)] p-4">
        <h3 className="text-sm font-semibold">Moderation action</h3>
        {report&&<p className="mt-1 text-xs text-[var(--color-ink-muted)]">Action will be recorded against this report and visitor.</p>}
        <p className="mt-1 text-xs text-[var(--color-ink-muted)]">Warnings and bans send an official private notice to the visitor.</p>

        {closed?<p className="mt-3 text-xs text-[var(--color-warn)]">This case is closed. Reopen it from Reports to take another action.</p>:mismatched?<p role="alert" className="mt-3 text-xs text-[var(--color-danger)]">Report target does not match this profile.</p>:<form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();void submitAction();}}>
          <label className="block text-xs font-medium">Choose action
            <select value={action} disabled={busy||needsRefresh} onChange={e=>setAction(e.target.value as ProfileAction|'')} className="mt-1.5 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-2.5 text-sm disabled:opacity-50">
              <option value="" disabled>Select an action</option>
              {Object.entries(actions).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium">Reason for action (required, visible to visitor)
            <textarea required minLength={5} maxLength={500} rows={3} value={reason} disabled={busy||needsRefresh} onChange={e=>setReason(e.target.value)} placeholder="Enter the reviewed reason for this warning or ban…" className="mt-1.5 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-2.5 text-sm disabled:opacity-50"/>
          </label>
          <button type="submit" disabled={busy||needsRefresh||loading||action===''||reason.trim().length<5} className="w-full rounded-lg bg-[var(--color-brand)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{busy?'Submitting…':'Submit action'}</button>
        </form>}
        {notice&&<p role="status" className="mt-3 text-xs text-[var(--color-brand)]">{notice}</p>}
        {actionError&&<p role="alert" className="mt-2 text-xs text-[var(--color-danger)]">{actionError}</p>}
        {needsRefresh&&<button type="button" disabled={busy} onClick={async()=>{setBusy(true);try{await refreshProfile();setActionError('');}catch{setActionError('Unable to refresh. Try again.');}finally{setBusy(false);}}} className="mt-2 rounded border border-[var(--color-line)] px-3 py-2 text-xs">Refresh profile</button>}
      </div>
      {!mismatched&&<form onSubmit={e=>{e.preventDefault();void sendVisitorMessage();}} className="mt-4 space-y-3 rounded-xl border border-[#7f2929] bg-[#281415] p-4 text-[#fff0f0]">
        <h3 className="text-sm font-semibold">Send private Admin message</h3>
        <label className="block text-xs font-medium text-[#f4cccc]">Message type
          <select value={messageKind} disabled={busy} onChange={e=>{const kind=e.target.value as 'message'|'warning';setMessageKind(kind);if(kind==='warning'&&!messageDraft.trim())setMessageDraft(warningTemplate);setMessageNotice('');}} className="mt-1.5 w-full rounded-lg border border-[#814242] bg-[#35191a] p-2.5 text-sm text-white disabled:opacity-50">
            <option value="message">Custom message</option><option value="warning">Warning message</option>
          </select>
        </label>
        <NoticePlacementSelect value={placement} onChange={setPlacement} warning={messageKind==='warning'} disabled={busy}/>
        {messageKind==='warning'&&<button type="button" disabled={busy} onClick={()=>setMessageDraft(warningTemplate)} className="text-xs text-[#ffcbcb] underline underline-offset-2">Use warning template</button>}
        <label className="block text-xs font-medium text-[#f4cccc]">Message to {profile.displayHandle}
          <textarea required value={messageDraft} disabled={busy} onChange={e=>setMessageDraft(e.target.value)} maxLength={1200} rows={4} placeholder="Write your own message…" className="mt-1.5 w-full rounded-lg border border-[#814242] bg-[#35191a] p-2.5 text-sm text-white placeholder:text-[#c6a5a5]"/>
        </label>
        <p className="text-xs text-[#ebc9c9]">Visible only in the visitor’s current session. To add a formal warning or ban, use Moderation action above. Restrictions are not cleared when a session ends.</p>
        <button type="submit" disabled={busy||!messageDraft.trim()} className="w-full rounded-lg border border-[#b64e4e] bg-[#751f24] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#93282e] disabled:opacity-40">{busy?'Please wait…':'Send message'}</button>
        {messageNotice&&<p role="status" className="text-xs text-[#ffdfdf]">{messageNotice}</p>}{messageError&&<p role="alert" className="text-xs text-[#ffb5b5]">{messageError}</p>}
      </form>}
      <div className="mt-4 flex flex-wrap gap-2">{onMessage&&<button disabled={busy} onClick={onMessage} className="rounded-lg bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Message visitor</button>}<button disabled={busy} onClick={onClose} className="rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs disabled:opacity-40">Back to review</button></div></>}
      {!profile&&loading&&<p className="mt-4 text-sm">Loading profile…</p>}
    </section>
  </div>;
}
