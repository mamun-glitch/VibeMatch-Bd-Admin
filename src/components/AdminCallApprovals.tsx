import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { AdminCallApplication } from '../../shared/types';
import { api } from '../lib/api';

export function AdminCallApprovals({user,onChanged}:{user:User;onChanged:()=>void}){
  const [applications,setApplications]=useState<AdminCallApplication[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState('');
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let live=true;
    const load=async()=>{try{const r=await api.getAdminCallApprovals(await user.getIdToken());if(live)setApplications(r.applications);}catch(e){if(live)setError(e instanceof Error?e.message:'Could not load applications.');}};
    void load();const t=window.setInterval(()=>void load(),5000);
    return()=>{live=false;window.clearInterval(t);};
  },[user,refresh]);
  async function review(id:string,action:'approve'|'deny'|'revoke'){
    setBusy(id);setError('');
    try{await api.reviewCallApproval(await user.getIdToken(),id,action);setRefresh(n=>n+1);onChanged();}
    catch(e){setError(e instanceof Error?e.message:'Review failed.');}
    finally{setBusy('');}
  }
  return <section className="space-y-4">
    <div><h2 className="font-display text-2xl font-bold">Call Applications</h2><p className="mt-1 text-sm text-[var(--color-ink-muted)]">Approve a call mode for a specific pair after 40 two-way exchanges (one message per member). Both visitors must still consent to each call and meet all safety and usage limits.</p></div>
    {error&&<p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
    {!applications.length&&<p className="rounded-xl border border-[var(--color-line)] p-6 text-sm text-[var(--color-ink-muted)]">No call applications yet.</p>}
    {applications.map(a=><article key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
      <div><p className="font-semibold">{a.nameA} &amp; {a.nameB}</p><p className="text-xs text-[var(--color-ink-muted)]">{a.userA} · {a.userB}</p><p className="mt-1 text-sm capitalize">{a.mode==='voice'?'Audio':a.mode} · {a.totalMessages}/40 · {a.status} · {a.bothVerified?'Both approved':'Verification required'}</p><p className="text-xs text-[var(--color-ink-muted)]">Requested {new Date(a.createdAt).toLocaleString()}</p></div>
      <div className="flex gap-2">{a.status==='pending'&&<><button disabled={!!busy||!a.bothVerified} onClick={()=>void review(a.id,'approve')} className="rounded-lg bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Approve</button><button disabled={!!busy} onClick={()=>void review(a.id,'deny')} className="rounded-lg border border-[var(--color-danger)]/40 px-3 py-2 text-xs text-[var(--color-danger)]">Deny</button></>}{a.status==='approved'&&<button disabled={!!busy} onClick={()=>void review(a.id,'revoke')} className="rounded-lg border border-[var(--color-danger)]/40 px-3 py-2 text-xs text-[var(--color-danger)]">Revoke access</button>}</div>
    </article>)}
  </section>;
}
