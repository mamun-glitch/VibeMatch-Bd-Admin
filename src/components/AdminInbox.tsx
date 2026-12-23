import { NoticePlacementSelect } from './VisitorNotices';
import type { NoticePlacement } from '../../shared/types';
import { useEffect, useState } from 'react';
import { Camera, MessageSquare, Send, ShieldCheck, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AdminSupportMessage, AdminSupportThread, ManualVerificationRequest } from '../../shared/types';
import { InboxSelfieReview } from './InboxSelfieReview';
import { api } from '../lib/api';

const statusLabel=(status:string)=>status==='reupload_required'?'New selfie requested':status==='pending'?'Pending review':status==='approved'?'Verified':status==='rejected'?'Rejected':'Not submitted';
export function AdminInbox({user,initialVisitorId,onChanged}:{user:User;initialVisitorId:string|null;onChanged:()=>void}){
  const [threads,setThreads]=useState<AdminSupportThread[]>([]);
  const [selected,setSelected]=useState(initialVisitorId || '');
  const [review,setReview]=useState<ManualVerificationRequest|null>(null);
  const [messages,setMessages]=useState<AdminSupportMessage[]>([]);
  const [search,setSearch]=useState('');
  const [draft,setDraft]=useState('');
  const [placement,setPlacement]=useState<NoticePlacement>('popup');
  const [requestReason,setRequestReason]=useState('');
  const [requesting,setRequesting]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let live=true;
    const load=async()=>{try{const r=await api.getAdminSupportThreads(await user.getIdToken());if(live)setThreads(r.threads);}catch(e){if(live)setError(e instanceof Error?e.message:'Unable to load inbox.');}};
    void load();const t=window.setInterval(()=>void load(),5000);
    return()=>{live=false;window.clearInterval(t);};
  },[user,refresh]);
  useEffect(()=>{
    if(!selected)return;
    let live=true;
    const load=async()=>{try{const r=await api.getAdminSupportMessages(await user.getIdToken(),selected);if(live){setMessages(r.messages);setReview(r.review);}}catch(e){if(live){setMessages([]);setReview(null);setError(e instanceof Error?e.message:'Unable to load conversation.');}}};
    void load();const t=window.setInterval(()=>void load(),5000);
    return()=>{live=false;window.clearInterval(t);};
  },[user,selected,refresh]);
  const current=threads.find(t=>t.visitorId===selected);
  const send=async()=>{
    if(!selected || !draft.trim() || busy)return;
    setBusy(true);setError('');
    try{const r=await api.sendAdminSupportMessage(await user.getIdToken(),selected,draft.trim(),'message',placement);setMessages(prev=>[...prev.filter(m=>m.id!==r.message.id),r.message]);setDraft('');setRefresh(n=>n+1);}
    catch(e){setError(e instanceof Error?e.message:'Message failed.');}
    finally{setBusy(false);}
  };
  const request=async()=>{
    if(!selected || requestReason.trim().length<3 || busy)return;
    setBusy(true);setError('');
    try{await api.requestNewSelfie(await user.getIdToken(),selected,requestReason.trim(),true);setRequesting(false);setRequestReason('');setRefresh(n=>n+1);onChanged();}
    catch(e){setError(e instanceof Error?e.message:'New selfie request failed.');}
    finally{setBusy(false);}
  };
  const clearChat=async()=>{
    if(!selected||busy||!window.confirm('Delete this entire private Admin Messages conversation for both you and the visitor? This cannot be undone. Verification photos, reports and account are not deleted.'))return;
    setBusy(true);setError('');
    try{await api.clearAdminSupportMessages(await user.getIdToken(),selected);setMessages([]);setDraft('');setRefresh(n=>n+1);onChanged();}
    catch(e){setError(e instanceof Error?e.message:'Conversation deletion failed.');}
    finally{setBusy(false);}
  };
  return <section className="space-y-4">
    <div><h2 className="font-display text-2xl font-bold">Admin messages</h2><p className="mt-1 text-sm text-[var(--color-ink-secondary)]">Private admin history. Visitors only see messages from their current visit; earlier messages do not reappear when they return. Moderation restrictions remain active.</p></div>
    <div className="grid min-h-[500px] gap-4 lg:grid-cols-[minmax(220px,0.85fr)_minmax(0,2fr)]">
      <aside className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3">
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find nickname or visitor ID" className="mb-3 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-xs"/>
        <div className="max-h-[65vh] space-y-1 overflow-y-auto">
          {threads.filter(t=>(t.displayHandle+' '+t.visitorId).toLowerCase().includes(search.toLowerCase())).map(t=><button type="button" key={t.visitorId} disabled={busy} onClick={()=>{setSelected(t.visitorId);setMessages([]);setReview(null);setDraft('');setRequesting(false);setRequestReason('');setError('');}} className={`w-full rounded-lg border p-3 text-left ${selected===t.visitorId?'border-[var(--color-brand)] bg-[var(--color-brand-soft)]':'border-transparent hover:bg-[var(--color-surface-muted)]'}`}><p className="flex items-center gap-2 text-sm font-semibold"><span className={`h-2 w-2 shrink-0 rounded-full ${t.online?'bg-[var(--color-brand)]':'bg-[var(--color-ink-muted)]'}`}/>{t.displayHandle}</p><p className="text-xs text-[var(--color-ink-muted)]">{statusLabel(t.verificationStatus)} · {t.visitorId.slice(-8)}</p>{t.lastMessage&&<p className="mt-1 truncate text-xs text-[var(--color-ink-secondary)]">{t.lastMessage.sender==='visitor'?'Reply: ':'Admin: '}{t.lastMessage.text}</p>}</button>)}
          {!threads.length&&<p className="p-3 text-sm text-[var(--color-ink-muted)]">No submitted visitors yet.</p>}
        </div>
      </aside>
      <div className="flex min-w-0 flex-col rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
        {!selected?<div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center text-[var(--color-ink-muted)]"><MessageSquare className="h-8 w-8"/><p className="text-sm">Choose a visitor to start a private conversation.</p></div>:<>
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-line)] p-4"><div><p className="font-semibold">{current?.displayHandle || 'Visitor'}</p><p className="text-xs text-[var(--color-ink-muted)]">{current?statusLabel(current.verificationStatus):'Loading status'} · {selected}</p></div><button type="button" disabled={busy||current?.verificationStatus==='reupload_required'||!current||current.verificationStatus==='not_submitted'} onClick={()=>setRequesting(v=>!v)} className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-warn)]/40 px-3 py-2 text-xs font-medium text-[var(--color-warn)] disabled:opacity-40"><Camera className="h-4 w-4"/>Request new selfie</button><button type="button" disabled={busy||!messages.length} onClick={()=>void clearChat()} className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-danger)]/40 px-3 py-2 text-xs text-[var(--color-danger)] disabled:opacity-40"><Trash2 className="h-4 w-4"/>Delete chat</button></header>
          {requesting&&<form onSubmit={e=>{e.preventDefault();void request();}} className="m-3 space-y-2 rounded-lg border border-[var(--color-warn)]/40 p-3"><p className="text-sm font-medium text-[var(--color-warn)]">Request a replacement selfie in this conversation</p><p className="text-xs text-[var(--color-ink-muted)]">The old selfie is removed. All member chat and calls are paused until the new selfie is approved.</p><textarea rows={2} maxLength={500} required value={requestReason} onChange={e=>setRequestReason(e.target.value)} placeholder="Reason for re-upload (visible to visitor)" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-sm"/><div className="flex justify-end gap-2"><button type="button" onClick={()=>setRequesting(false)} disabled={busy} className="rounded-md px-3 py-2 text-xs">Cancel</button><button type="submit" disabled={busy||requestReason.trim().length<3} className="rounded-md bg-[var(--color-warn)] px-3 py-2 text-xs font-semibold text-black disabled:opacity-40">Confirm request</button></div></form>}
          <div className="max-h-[48vh] min-h-52 flex-1 space-y-3 overflow-y-auto p-4">
            {!messages.length&&<p className="text-sm text-[var(--color-ink-muted)]">Send the first message in the visitor’s current session. The visitor can then reply.</p>}
            {messages.map(m=><div key={m.id} className={`flex ${m.sender==='admin'?'justify-end':'justify-start'}`}><div className={`max-w-[86%] rounded-lg p-3 text-sm ${m.sender==='admin'?'bg-[#451a1d] border border-[#87373c] text-[#fff0f0]':'bg-[var(--color-canvas)] border border-[var(--color-line)]'}`}><p className={'mb-1 text-xs font-semibold '+(m.sender==='admin'?'text-[#ffbfc4]':'text-[var(--color-ink-muted)]')}>{m.sender==='admin'?'Admin':'Visitor'}{m.kind==='warning'?' · Warning':m.kind==='restriction_notice'?' · Restriction':m.kind==='reupload_request'?' · New selfie request':m.kind==='selfie_submitted'?' · Selfie submitted':''}</p><p className="whitespace-pre-wrap break-words">{m.text}</p><p className={'mt-1 text-[10px] '+(m.sender==='admin'?'text-[#e8aeb4]':'text-[var(--color-ink-muted)]')}>{new Date(m.createdAt).toLocaleString()}</p></div></div>)}
            {review?.hasPhoto&&(review.status==='pending'||review.status==='approved')&&<InboxSelfieReview key={review.requestId+review.status} user={user} review={review} onReviewed={()=>{setRefresh(n=>n+1);onChanged();}}/>}
          </div>
          <form onSubmit={e=>{e.preventDefault();void send();}} className="border-t border-[var(--color-line)] p-4"><div className="mb-2 flex items-center gap-1 text-xs text-[var(--color-ink-muted)]"><ShieldCheck className="h-3.5 w-3.5"/>Use for safety and account support. Never ask for passwords or payment details.</div>{error&&<p role="alert" className="mb-2 text-xs text-[var(--color-danger)]">{error}</p>}<div className="mb-3"><NoticePlacementSelect value={placement} onChange={setPlacement} disabled={busy}/></div><div className="flex gap-2"><textarea maxLength={1200} value={draft} onChange={e=>setDraft(e.target.value)} rows={2} placeholder="Message this visitor…" className="min-w-0 flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3 text-sm"/><button type="submit" disabled={busy||!draft.trim()} className="flex items-center gap-2 self-end rounded-lg bg-[var(--color-brand)] px-3 py-3 text-sm font-semibold text-white disabled:opacity-40"><Send className="h-4 w-4"/>Send</button></div></form>
        </>}
      </div>
    </div>
  </section>;
}
