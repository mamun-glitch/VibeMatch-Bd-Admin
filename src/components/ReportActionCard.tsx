import { NoticePlacementSelect } from './VisitorNotices';
import type { NoticePlacement } from '../../shared/types';
import { useState } from 'react';
import type { User } from 'firebase/auth';
import type { ReportRecord, ReportAction, ReportStatus } from '../../shared/types';
import { api } from '../lib/api';
import { VisitorProfileDialog } from './VisitorProfileDialog';
const labels:Record<ReportAction,string>={warning:'Warn',temp_ban_1h:'Ban 1 hour',temp_ban_24h:'Ban 24 hours',perm_ban:'Permanent ban',trust_plus_10:'Trust +10',trust_minus_10:'Trust −10',trust_minus_20:'Trust −20'};
export function ReportActionCard({report:r,visitor,reporter,user,onChanged,onStatus,onMessage}:{report:ReportRecord;visitor?:ReportRecord["reportedAccount"];reporter?:ReportRecord["reporterAccount"];user:User;onChanged:()=>void;onStatus:(status:ReportStatus,note:string)=>void;onMessage:()=>void}){
  const [action,setAction]=useState<ReportAction>('warning');
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [showProfile,setShowProfile]=useState(false);
  const [editingNotice,setEditingNotice]=useState(false);
  const [placement,setPlacement]=useState<NoticePlacement>('popup');
  const [decisionMessage,setDecisionMessage]=useState('We reviewed your report and took appropriate action. Thank you for helping keep VibeMatch BD safe.');
  const lastAction=r.actions?.at(-1);
  const alreadyNotified=!!r.notifications?.some(n=>n.actionResultId===lastAction?.resultId);
  async function notifyReporter(){
    if(!lastAction||alreadyNotified||busy||decisionMessage.trim().length<3)return;
    setBusy(true);setNotice('');
    try{await api.notifyReportReporter(await user.getIdToken(),r.id,decisionMessage.trim(),placement);setNotice('Decision sent privately to the reporter.');setEditingNotice(false);onChanged();}
    catch(e){setNotice(e instanceof Error?e.message:'Unable to send decision.');}
    finally{setBusy(false);}
  }
  const closed=r.status==='resolved'||r.status==='dismissed';
  async function apply(){
    if(!visitor||closed||busy||reason.trim().length<5)return;
    if(!window.confirm('Apply '+labels[action]+' to '+(visitor.displayHandle||r.reportedId)+' ('+r.reportedId+')? Confirm based on reviewed evidence.'))return;
    setBusy(true);setNotice('');
    try{await api.applyReportAction(await user.getIdToken(),r.id,action,reason.trim());setNotice('Action recorded.');setReason('');onChanged();}
    catch(e){setNotice(e instanceof Error?e.message:'Action failed.');}
    finally{setBusy(false);}
  }
  const button='rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs font-medium disabled:opacity-40';
  return <article className="space-y-4 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{r.reason}</h3>{r.source==='chat_feedback'&&<p className="mt-1 text-xs font-semibold text-[var(--color-warn)]">{r.reason==='Unsatisfied call feedback'?'Call':'Chat'} satisfaction · No</p>}<p className="mt-1 text-xs text-[var(--color-ink-muted)]">{r.contextType.replaceAll('_',' ')} · {new Date(r.createdAt).toLocaleString()} · <strong className="capitalize">{r.status}</strong></p></div><span className="text-xs font-mono text-[var(--color-ink-muted)]">{r.id}</span></div>
    <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-lg border border-[var(--color-danger)]/35 p-3"><p className="text-xs font-semibold text-[var(--color-danger)]">Reported visitor (action target)</p><p className="mt-1 font-semibold">{visitor?.displayHandle||r.reportedHandle||'Unknown / removed visitor'}</p><p className="break-all font-mono text-xs">{r.reportedId}</p>{visitor&&<p className="mt-1 text-xs text-[var(--color-ink-muted)]">{visitor.verified?'Verified':'Not verified'} · {visitor.trustScore??0} trust</p>}</div><div className="rounded-lg border border-[var(--color-line)] p-3"><p className="text-xs font-semibold text-[var(--color-ink-muted)]">Reported by</p><p className="mt-1 font-semibold">{reporter?.displayHandle||r.reporterHandle||'Unknown / removed visitor'}</p><p className="break-all font-mono text-xs">{r.reporterId}</p></div></div>
    {r.details&&<p className="whitespace-pre-wrap break-words text-sm">{r.details}</p>}
    {r.transcriptExcerpt&&<div className="rounded-lg bg-[var(--color-surface-muted)] p-3 text-xs"><p className="mb-1 font-semibold">Available text excerpt</p><p className="whitespace-pre-wrap break-words">{r.transcriptExcerpt}</p></div>}
    {r.actions?.length? <div className="space-y-1 text-xs"><p className="font-semibold">Recorded actions</p>{r.actions.map(a=><p key={a.resultId} className="break-words text-[var(--color-ink-secondary)]">{labels[a.action]}{a.score!==undefined?' · score '+a.score:''} · {a.reason} · {new Date(a.createdAt).toLocaleString()}</p>)}</div>:null}
    {visitor&&!closed&&<form onSubmit={e=>{e.preventDefault();void apply();}} className="space-y-2 rounded-lg border border-[var(--color-line)] p-3"><p className="text-xs font-semibold">Take action against reported visitor</p><p className="text-xs text-[var(--color-ink-muted)]">Review the evidence before acting. Reports and dissatisfaction alone do not prove a violation. Confirm an actual safety or conduct violation before reducing trust.</p><div className="flex flex-wrap gap-2"><select value={action} onChange={e=>setAction(e.target.value as ReportAction)} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-xs">{Object.entries(labels).map(([id,label])=><option key={id} value={id} disabled={(id.startsWith('trust_')&&!visitor.verified)||(r.source==='chat_feedback'&&id.startsWith('trust_minus_')&&r.actions?.some(a=>a.action.startsWith('trust_minus_')))}>{label}</option>)}</select><button type="button" onClick={onMessage} className={button}>Message visitor</button><button type="button" onClick={()=>setShowProfile(true)} className={button}>View profile</button></div><textarea rows={2} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reviewed reason for this action" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-sm"/><button disabled={busy||reason.trim().length<5} className="rounded-lg bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Confirm action</button></form>}
    {visitor&&closed&&<div className="flex flex-wrap gap-2"><button className={button} onClick={onMessage}>Message visitor</button><button className={button} onClick={()=>setShowProfile(true)}>View profile</button></div>}
    {r.archivedAt&&<p className="text-xs text-[var(--color-ink-muted)]">Archived {new Date(r.archivedAt).toLocaleString()} · {r.archivedBy}</p>}
    {r.notifications?.map(n=><div key={n.messageId} className="rounded-lg border border-[var(--color-line)] p-3 text-xs"><p className="font-semibold">Decision sent to reporter · {new Date(n.sentAt).toLocaleString()}</p><p className="mt-1 whitespace-pre-wrap break-words">{n.text}</p></div>)}
    {reporter&&lastAction&&!alreadyNotified&&<div className="space-y-2 rounded-lg border border-[var(--color-line)] p-3"><p className="text-xs text-[var(--color-ink-muted)]">Privately notify {reporter.displayHandle} about the reviewed decision. Do not disclose the other user's private information.</p>{editingNotice?<><NoticePlacementSelect value={placement} onChange={setPlacement} disabled={busy}/><textarea value={decisionMessage} onChange={e=>setDecisionMessage(e.target.value)} maxLength={1200} rows={3} className="w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-sm"/><div className="flex gap-2"><button disabled={busy||decisionMessage.trim().length<3} onClick={()=>void notifyReporter()} className="rounded bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Send action message</button><button onClick={()=>setEditingNotice(false)} className={button}>Cancel</button></div></>:<button className={button} onClick={()=>setEditingNotice(true)}>Notify reporter</button>}</div>}
    {notice&&<p role="status" className="text-xs">{notice}</p>}
    {showProfile&&<VisitorProfileDialog visitorId={r.reportedId} user={user} report={r} onChanged={onChanged} onClose={()=>setShowProfile(false)} onMessage={()=>{setShowProfile(false);onMessage();}}/>}
    {!visitor&&<p className="text-xs text-[var(--color-ink-muted)]">Reported account is unavailable. Its historical ID is retained for review.</p>}
    <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>onStatus('reviewing',closed?'Reopened by admin':'Under review')}>{closed?'Reopen':'Mark reviewing'}</button>{!closed&&<><button className={button} onClick={()=>onStatus('resolved','Review completed')}>Resolve</button><button className={button} onClick={()=>onStatus('dismissed','No violation confirmed')}>Dismiss</button></>}</div>
  </article>;
}
