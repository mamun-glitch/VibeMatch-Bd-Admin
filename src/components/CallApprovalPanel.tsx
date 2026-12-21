import { useEffect, useState } from 'react';
import type { CallApprovalView, CallMode } from '../../shared/types';
import { api } from '../lib/api';
import { LiveRewardProgress } from './LiveRewardProgress';

export function useCallApproval(roomId?:string|null,friendshipId?:string|null){
  const key=roomId?'room:'+roomId:friendshipId?'friend:'+friendshipId:'';
  const [record,setRecord]=useState<{key:string;value:CallApprovalView}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    if(!key)return;let live=true;
    setError('');setBusy(false);
    const load=()=>void api.getCallAccess(roomId?{roomId}:{friendshipId:friendshipId!}).then(r=>{if(live)setRecord({key,value:r.access});}).catch(()=>{if(live)setRecord(null);});
    load();const t=window.setInterval(load,3000);return()=>{live=false;window.clearInterval(t);};
  },[key,roomId,friendshipId]);
  async function apply(mode:CallMode){
    if(!key||busy)return;setBusy(true);setError('');
    try{const r=await api.applyCallApproval(roomId?{roomId}:{friendshipId:friendshipId!},mode);setRecord({key,value:r.access});}
    catch(e){setError(e instanceof Error?e.message:'Application failed.');}
    finally{setBusy(false);}
  }
  return {access:record?.key===key?record.value:null,busy,error,apply};
}
export function CallApprovalPanel({access,busy,error,apply}:ReturnType<typeof useCallApproval>){
  if(!access)return <p className="border-b border-[var(--color-line)] px-5 py-2 text-xs text-[var(--color-ink-secondary)]">Checking live progress…</p>;
  return <div className="space-y-2 border-b border-[var(--color-line)] px-5 py-3 text-xs">
    <LiveRewardProgress progress={access.durationReward} score={access.ownTrustScore}/>
    <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Call access · {Math.min(40,access.totalMessages)}/40 exchanges</p>{!access.enoughMessages&&<span className="text-[var(--color-ink-muted)]">One message from each member = one exchange</span>}</div>
    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-muted)]"><div className="h-full rounded-full bg-[var(--color-brand)]" style={{width:Math.min(100,access.totalMessages/40*100)+'%'}}/></div>
    {access.enoughMessages?<><p className="font-medium text-[var(--color-brand)]">40 two-way exchanges completed. Admin approval is required to call.</p>{!access.eligible&&<p className="text-[var(--color-ink-muted)]">Both users must be fully verified and meet the safety requirements before applying.</p>}</>:<p className="text-[var(--color-ink-muted)]">Complete 40 two-way exchanges to apply for call access (at least 40 messages each). Repeated messages from one person do not increase the exchange count.</p>}
    <p className={access.videoTrustReady?'text-[var(--color-brand)]':'text-[var(--color-warn)]'}>Video call: both users need a trust score of 80/100. Your trust: {access.ownTrustScore}/100.</p>
    {access.videoTrustReady&&!access.videoSafetyReady&&<p className="text-[var(--color-ink-muted)]">Trust requirement met. Video remains locked until the platform's video safety settings are enabled.</p>}
    <div className="flex flex-wrap items-center gap-2">
      {(['voice','video'] as const).map(mode=>{
        const current=access[mode],eligible=mode==='voice'?access.eligible:access.videoEligible;
        if(mode==='video'&&!eligible&&current.status==='none')return <span key={mode} className="rounded-md border border-[var(--color-line)] px-2 py-1 text-[var(--color-ink-muted)]">Video locked</span>;
        const label=mode==='voice'?'Audio':'Video';
        return <div key={mode} className="flex flex-wrap items-center gap-2">
          {current.status==='pending'?<span className="rounded-md bg-[var(--color-surface-muted)] px-2 py-1">{label}: awaiting admin approval</span>:current.status==='approved'?<span className="rounded-md bg-[var(--color-brand-soft)] px-2 py-1 text-[var(--color-brand)]">{label}: {current.canCall?'approved · call available':'approved · currently unavailable'}</span>:eligible?<button type="button" disabled={busy} onClick={()=>void apply(mode)} className="rounded-lg bg-[var(--color-brand)] px-3 py-1.5 font-semibold text-white disabled:opacity-40">{current.status==='none'?'Apply for':'Reapply for'} {label.toLowerCase()} call</button>:current.status!=='none'?<span>{label}: {current.status}</span>:null}
        </div>;
      })}
    </div>
    {error&&<p role="alert" className="text-[var(--color-danger)]">{error}</p>}
  </div>;
}
