import {recordDelivered} from '../lib/display-receipts';
import { useEffect, useState } from 'react';
import { ShieldCheck, MessageSquare, X, Camera, Send } from 'lucide-react';
import type { AdminSupportMessage, VisitorPublicProfile } from '../../shared/types';
import { InlineSelfieCapture } from './InlineSelfieCapture';
import { api } from '../lib/api';

export function VisitorAdminInbox({profile,updateSignal,onProfileUpdate}:{profile:VisitorPublicProfile;updateSignal:number;onProfileUpdate:(profile:VisitorPublicProfile)=>void}){
  const [messages,setMessages]=useState<AdminSupportMessage[]>([]);
  const [open,setOpen]=useState(false);
  const [seen,setSeen]=useState('');
  const [draft,setDraft]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    const load=()=>void api.getSupportMessages().then(r=>{if(live){setMessages(r.messages);recordDelivered("support",r.messages.filter(m=>m.sender==="admin"));}}).catch(()=>{});
    load();const t=window.setInterval(load,open?5000:15000);
    return()=>{live=false;window.clearInterval(t);};
  },[updateSignal,open]);
  const newest=messages.filter(m=>m.sender==='admin').at(-1)?.id || '';
  const unread=!!newest && newest!==seen;
  useEffect(()=>{if(open && newest)setSeen(newest);},[open,newest]);
  const needsPhoto=profile.verificationStatus==='reupload_required';
  useEffect(()=>{if(!messages.length&&!needsPhoto){setOpen(false);setDraft('');}},[messages.length,needsPhoto]);
  const reply=async()=>{
    if(!draft.trim()||busy)return;
    setBusy(true);setError('');
    try{const r=await api.replyToAdmin(draft.trim());setMessages(prev=>[...prev.filter(m=>m.id!==r.message.id),r.message]);setDraft('');}
    catch(e){setError(e instanceof Error?e.message:'Could not send reply.');}
    finally{setBusy(false);}
  };
  if(!messages.length && !needsPhoto)return null;
  return <>
    <button type="button" onClick={()=>setOpen(true)} className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full border border-[#94434a] bg-[#451a1d] px-4 py-3 text-sm font-semibold text-[#fff0f0] shadow-xl">
      <ShieldCheck className="h-5 w-5 text-[#ffc9cc]"/>{needsPhoto?'New selfie requested':unread?'New message from Admin':'Admin messages'}{unread&&<span className="h-2 w-2 rounded-full bg-[#ff858d]"/>}
    </button>
    {open&&<div role="dialog" aria-modal="true" aria-label="Private admin messages" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <section className="flex w-full max-w-lg max-h-[92vh] flex-col overflow-y-auto rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] shadow-xl">
        <header className="flex items-center justify-between gap-3 border-b border-[var(--color-line)] p-4"><div><div className="flex items-center gap-2 font-semibold"><ShieldCheck className="h-5 w-5 text-[#ffc9cc]"/>VibeMatch Admin</div><p className="mt-1 text-xs text-[var(--color-ink-muted)]">Private support conversation · Current session</p></div><button onClick={()=>setOpen(false)} aria-label="Close messages" className="p-2"><X className="h-5 w-5"/></button></header>
        {needsPhoto&&<div className="m-3 rounded-lg border border-[var(--color-warn)]/40 p-3 text-sm"><p className="font-semibold text-[var(--color-warn)]">A new selfie is required.</p><p className="mt-1 text-xs">Stranger and friend chat are paused until the new selfie is approved. You can still reply and upload here.</p><p className="mt-1 text-xs">{profile.verificationReason}</p><InlineSelfieCapture profile={profile} onSubmitted={p=>{onProfileUpdate(p);void api.getSupportMessages().then(r=>setMessages(r.messages)).catch(()=>{});}}/></div>}
        <div className="max-h-[45vh] min-h-32 space-y-3 overflow-y-auto p-4">
          {messages.map(m=><div key={m.id} data-display-source={m.sender==="admin"?"support":undefined} data-display-id={m.sender==="admin"?m.id:undefined} className={`flex ${m.sender==='visitor'?'justify-end':'justify-start'}`}><div className={`max-w-[88%] rounded-lg p-3 text-sm ${m.sender==='visitor'?'bg-[var(--color-brand-soft)]':'bg-[#451a1d] border border-[#87373c] text-[#fff0f0]'}`}><p className={'mb-1 text-xs font-semibold '+(m.sender==='admin'?'text-[#ffbfc4]':'text-[var(--color-ink-muted)]')}>{m.sender==='admin'?'Admin':'You'}{m.kind==='warning'?' · Warning':m.kind==='restriction_notice'?' · Restriction':m.kind==='reupload_request'?' · New selfie request':m.kind==='selfie_submitted'?' · Selfie submitted':''}</p><p className="whitespace-pre-wrap break-words">{m.text}</p><p className={'mt-1 text-[10px] '+(m.sender==='admin'?'text-[#e8aeb4]':'text-[var(--color-ink-muted)]')}>{new Date(m.createdAt).toLocaleString()}</p></div></div>)}
        </div>
        <form onSubmit={e=>{e.preventDefault();void reply();}} className="border-t border-[var(--color-line)] p-4"><p className="mb-2 text-xs text-[var(--color-ink-muted)]">Never share passwords, payment details or identity documents in messages.</p>{error&&<p className="mb-2 text-xs text-[var(--color-danger)]">{error}</p>}<div className="flex items-end gap-2"><textarea value={draft} onChange={e=>setDraft(e.target.value)} rows={2} maxLength={1200} placeholder="Reply to Admin…" className="min-w-0 flex-1 resize-none rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3 text-sm"/><button type="submit" disabled={busy||!draft.trim()||(!messages.length&&!needsPhoto)} className="rounded-lg bg-[var(--color-brand)] p-3 text-white disabled:opacity-40" aria-label="Send reply"><Send className="h-5 w-5"/></button></div></form>
      </section>
    </div>}
  </>;
}
