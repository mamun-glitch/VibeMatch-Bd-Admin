import { useEffect, useState } from 'react';
import type { SafetyAppeal } from '../../shared/types';
import { api } from '../lib/api';
export function AppealPanel(){
 const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[status,setStatus]=useState(''),[appeals,setAppeals]=useState<SafetyAppeal[]>([]),[busy,setBusy]=useState(false);
 useEffect(()=>{if(open)void api.getAppeals().then(r=>setAppeals(r.appeals)).catch(e=>setStatus(e.message));},[open]);
 return <div className="mx-auto my-3 max-w-xl rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm">
  <button className="font-semibold underline" onClick={()=>setOpen(v=>!v)}>{open?'Close':'Request admin review / appeal'}</button>
  {open&&<form className="mt-3 space-y-2" onSubmit={async e=>{e.preventDefault();setBusy(true);try{const r=await api.submitAppeal(reason);setAppeals(a=>[r.appeal,...a]);setReason('');setStatus('Submitted for manual review.');}catch(e){setStatus(e instanceof Error?e.message:'Failed to submit.');}finally{setBusy(false);}}}>
   {appeals.map(a=><p key={a.id}>{a.status}: {a.note||a.reason}</p>)}
   <textarea value={reason} onChange={e=>setReason(e.target.value)} minLength={10} maxLength={1000} placeholder="Explain why your account should be reviewed" className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2"/>
   <button disabled={busy||reason.trim().length<10||appeals.some(a=>a.status==='open')} className="rounded bg-[var(--color-brand)] px-4 py-2 text-white disabled:opacity-40">Submit appeal</button><p role="status">{status}</p>
  </form>}
 </div>
}
