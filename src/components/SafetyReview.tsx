import { useState } from 'react';
import type { User } from 'firebase/auth';
import type { AdminDashboardData } from '../../shared/types';
import { api } from '../lib/api';

const signed=(value:number)=>value>0?'+'+value:String(value);
export function SafetyReview({data,user,refresh}:{data:AdminDashboardData;user:User;refresh:()=>void}) {
  const [visitor,setVisitor]=useState('');
  const [search,setSearch]=useState('');
  const [change,setChange]=useState('');
  const [reason,setReason]=useState('');
  const [note,setNote]=useState('');
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const verified=data.visitors.filter(v=>v.verified);
  const selected=verified.find(v=>v.visitorId===visitor);
  const filtered=verified.filter(v=>v.visitorId===visitor||(`${v.displayHandle} ${v.visitorId}`).toLowerCase().includes(search.trim().toLowerCase()));
  const delta=Number(change);
  const validDelta=/^[+-]?\d{1,3}$/.test(change.trim())&&Number.isInteger(delta)&&delta!==0&&Math.abs(delta)<=100;
  const preview=selected&&validDelta?Math.max(0,Math.min(100,selected.trustScore+delta)):null;
  async function perform(action:()=>Promise<string|void>){
    if(busy)return;
    setBusy(true);setStatus('');
    try{const message=await action();setStatus(message||'Decision saved.');refresh();}catch(e){setStatus(e instanceof Error?e.message:'Could not save.');refresh();}finally{setBusy(false);}
  }
  function apply(){
    if(!selected||!validDelta||reason.trim().length<5||preview===null)return;
    const target=selected;
    if(!window.confirm(`Update ${target.displayHandle} (${target.visitorId}): ${target.trustScore}/100 → ${preview}/100? Requested change: ${signed(delta)}. Save this reviewed decision?`))return;
    void perform(async()=>{
      const {review}=await api.reviewTrust(await user.getIdToken(),target.visitorId,delta,reason.trim(),target.trustScore);
      setChange('');setReason('');
      return `Decision saved: ${target.displayHandle} · ${review.previousScore ?? target.trustScore}/100 → ${review.score}/100 (${signed(review.appliedDelta ?? delta)})`;
    });
  }
  const field='mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-3 text-sm';
  return <section className="space-y-5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
    <h2 className="font-display text-xl font-bold">Trust & appeals</h2>
    <p className="text-sm text-[var(--color-ink-secondary)]">Review confirmed behaviour, not unconfirmed reports. New verified visitors start at 50. Ten minutes of reciprocal conversation earns +10; each positive feedback earns +3 (maximum 100). Below 40, matching is disabled. Video requires 80 and a separate safety gate.</p>
    <form id="trust-adjustment" className="space-y-4 rounded-lg border border-[var(--color-line)] p-4" onSubmit={e=>{e.preventDefault();apply();}}>
      <h3 className="font-semibold">Adjust trust score</h3>
      <label className="block text-sm font-medium">Find visitor<input disabled={busy} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by nickname or visitor ID" className={field}/></label>
      <label className="block text-sm font-medium">Visitor<select disabled={busy} className={field} value={visitor} onChange={e=>{setVisitor(e.target.value);setStatus('');}}>
        <option value="">Choose verified visitor</option>{filtered.map(v=><option key={v.visitorId} value={v.visitorId}>{v.displayHandle} · {v.trustScore}/100 · {v.visitorId}</option>)}
      </select></label>
      <label className="block text-sm font-medium">Point adjustment<input value={change} onChange={e=>setChange(e.target.value)} disabled={busy} autoComplete="off" maxLength={4} placeholder="e.g. +40 or -20" className={field}/><span className="mt-1 block text-xs text-[var(--color-ink-muted)]">Enter any non-zero whole number between −100 and +100.</span></label>
      {selected&&preview!==null&&<div className="rounded-lg bg-[var(--color-surface-muted)] p-3 text-sm"><p className="font-medium">Current score → New score</p><p className="mt-1 text-lg font-semibold">{selected.trustScore}/100 → {preview}/100 <span className={delta>0?'text-[var(--color-brand)]':'text-[var(--color-warn)]'}>({signed(preview-selected.trustScore)} points)</span></p>{preview!==selected.trustScore+delta&&<p className="mt-1 text-xs text-[var(--color-ink-muted)]">Score capped at 0–100; the actual change is shown above.</p>}{preview<40&&<p className="mt-1 text-xs text-[var(--color-warn)]">Matching and active calls will be stopped.</p>}</div>}
      <label className="block text-sm font-medium">Decision note (required)<textarea value={reason} onChange={e=>setReason(e.target.value)} disabled={busy} maxLength={500} rows={3} placeholder="Describe the reviewed evidence and why you are adjusting trust." className={field}/></label>
      <button type="submit" disabled={busy||!selected||!validDelta||reason.trim().length<5} className="rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy?'Saving…':'Save trust decision'}</button>
    </form>
    <p role="status" className="text-sm">{status}</p>
    <h3 className="font-semibold">Appeals</h3>
    <p className="text-xs text-[var(--color-ink-muted)]">Resolving an appeal records the decision. Restore trust or lift a suspension separately if justified.</p>
    <input value={note} onChange={e=>setNote(e.target.value)} maxLength={600} placeholder="Decision note" className="w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] p-2"/>
    {data.appeals.length===0&&<p className="text-sm">No appeals yet.</p>}
    {data.appeals.map(a=><article key={a.id} className="rounded-lg border border-[var(--color-line)] p-3 text-sm"><strong>{verified.find(v=>v.visitorId===a.visitorId)?.displayHandle||a.visitorId} · {a.status}</strong><p className="text-xs break-all text-[var(--color-ink-muted)]">{a.visitorId}</p><p className="my-2 whitespace-pre-wrap break-words">{a.reason}</p>{a.note&&<p>{a.note}</p>}<div className="mt-2 flex flex-wrap gap-2">{verified.some(v=>v.visitorId===a.visitorId)&&<button type="button" disabled={busy} onClick={()=>{setVisitor(a.visitorId);setSearch('');setStatus('');document.getElementById('trust-adjustment')?.scrollIntoView({behavior:'smooth'});}} className="rounded border px-3 py-1 disabled:opacity-40">Adjust trust</button>}{a.status==='open'&&(['resolved','dismissed'] as const).map(s=><button key={s} disabled={busy||note.trim().length<3} onClick={()=>void perform(async()=>{await api.reviewAppeal(await user.getIdToken(),a.id,s,note);setNote('');})} className="rounded border px-3 py-1 disabled:opacity-40">{s}</button>)}</div></article>)}
    <h3 className="font-semibold">Recent trust decisions</h3>
    {data.trustReviews.length===0&&<p className="text-sm text-[var(--color-ink-muted)]">No trust decisions yet.</p>}
    {data.trustReviews.slice(0,25).map(r=><div key={r.id} className="rounded-lg border border-[var(--color-line)] p-3 text-xs"><p className="font-medium text-sm">{verified.find(v=>v.visitorId===r.visitorId)?.displayHandle||r.visitorId} · {signed(r.delta)} requested</p><p>{r.previousScore!==undefined?`${r.previousScore}/100 → `:''}{r.score}/100{r.appliedDelta!==undefined?` · applied ${signed(r.appliedDelta)}`:''}</p><p className="mt-1 whitespace-pre-wrap break-words">{r.reason}</p><p className="mt-1 break-all text-[var(--color-ink-muted)]">{r.visitorId} · {new Date(r.createdAt).toLocaleString()} · {r.source?'Automatic reward':'Admin '+r.reviewer}</p></div>)}
  </section>;
}
