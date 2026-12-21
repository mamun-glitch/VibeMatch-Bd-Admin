import { useState } from 'react';
import type { ChatFeedbackPrompt, ChatFeedbackAnswer } from '../../shared/types';
import { api } from '../lib/api';

export function ChatFeedbackDialog({prompt,onComplete}:{prompt:ChatFeedbackPrompt;onComplete:(id:string)=>void}){
  const [negative,setNegative]=useState(false);
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function submit(answer:ChatFeedbackAnswer){
    if(busy||(answer==='no'&&reason.trim().length<3))return;
    setBusy(true);setError('');
    try{
      await api.submitChatFeedback(prompt.id,answer,answer==='no'?reason.trim():'');
      onComplete(prompt.id);
    }catch(e){setError(e instanceof Error?e.message:'Unable to submit feedback. Please try again.');}
    finally{setBusy(false);}
  }
  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="chat-feedback-title">
    <div className="w-full max-w-md rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 shadow-xl">
      <h2 id="chat-feedback-title" className="font-display text-xl font-bold text-[var(--color-ink)]">Are you satisfied with this {prompt.kind&&prompt.kind!=='chat'?'call':'chat'}?</h2>
      <p className="mt-2 text-sm text-[var(--color-ink-muted)]">Your {prompt.kind==='audio_call'?'audio call':prompt.kind==='video_call'?'video call':'conversation'} with {prompt.peerHandle} has ended.</p>
      {!negative&&<p className="mt-2 text-xs text-[var(--color-brand)]">A Yes review awards the other verified member +3 trust points, up to 100.</p>}
      {!negative?<div className="mt-5 grid grid-cols-2 gap-3">
        <button disabled={busy} onClick={()=>void submit('yes')} className="rounded-lg bg-[var(--color-brand)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Yes</button>
        <button disabled={busy} onClick={()=>setNegative(true)} className="rounded-lg border border-[var(--color-line-strong)] px-4 py-3 text-sm font-semibold">No</button>
      </div>:<form className="mt-4 space-y-3" onSubmit={e=>{e.preventDefault();void submit('no');}}>
        <label className="block text-sm font-medium">Why were you not satisfied? (Required)
          <textarea autoFocus required minLength={3} maxLength={500} rows={4} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Tell us what happened, without sharing private contact details." className="mt-2 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3 text-sm"/>
        </label>
        <p className="text-xs text-[var(--color-ink-muted)]">Only authorized administrators review your feedback. A negative rating does not automatically reduce another member's trust score.</p>
        <div className="flex justify-end gap-2">
          <button disabled={busy} type="button" onClick={()=>setNegative(false)} className="rounded-lg px-3 py-2 text-sm">Back</button>
          <button disabled={busy||reason.trim().length<3} type="submit" className="rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy?'Submitting…':'Submit feedback'}</button>
        </div>
      </form>}
      {error&&<p role="alert" className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>}

    </div>
  </div>;
}
