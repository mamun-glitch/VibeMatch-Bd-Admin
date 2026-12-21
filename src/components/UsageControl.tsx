import { useState } from 'react';
import type { User } from 'firebase/auth';
import type { AdminDashboardData, PlatformConfig } from '../../shared/types';
import { api } from '../lib/api';

export function UsageControl({data,user,refresh}:{data:AdminDashboardData;user:User;refresh:()=>void}){
  const b=data.turnBudget,c=data.config;
  const [warning,setWarning]=useState(String(c.turnWarningGB));
  const [cutoff,setCutoff]=useState(String(c.turnCutoffGB));
  const [concurrent,setConcurrent]=useState(String(c.maxConcurrentCalls));
  const [minutes,setMinutes]=useState(String(c.maxCallMinutes));
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const inputs=[Number(warning),Number(cutoff),Number(concurrent),Number(minutes)];
  const valid=inputs.every(Number.isInteger)&&inputs[0]>=1&&inputs[1]>inputs[0]&&inputs[1]<=900&&inputs[2]>=1&&inputs[2]<=25&&inputs[3]>=1&&inputs[3]<=60;
  async function action(run:(token:string)=>Promise<unknown>,success:string){
    setBusy(true);setNotice('');
    try{await run(await user.getIdToken());setNotice(success);refresh();}
    catch(e){setNotice(e instanceof Error?e.message:'Request failed.');refresh();}
    finally{setBusy(false);}
  }
  const statusColor=b.allowed?(b.state==='warning'?'text-amber-400':'text-[var(--color-brand)]'):'text-[var(--color-danger)]';
  const label=b.allowed?(b.state==='warning'?'Usage warning':'Budget available'):'Calls locked';
  const box='rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4';
  const inputClass='mt-1 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2';
  const buttonClass='rounded-lg border border-[var(--color-line-strong)] px-4 py-2 text-sm font-medium disabled:opacity-40';
  return <section className="space-y-4">
    <div className={box}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-display text-xl font-bold">Usage & Cost Control</h2><p className="mt-1 text-sm text-[var(--color-ink-secondary)]">Cloudflare TURN • conservative rolling usage window</p></div>
        <button disabled={busy} className={buttonClass} onClick={()=>void action(api.refreshTurnUsage,'Usage checked. Requests are rate-limited.')}>Refresh usage</button>
      </div>
      <p role="status" className={'mt-4 font-semibold '+statusColor}>{label}</p><p className="mt-1 text-sm text-[var(--color-ink-secondary)]">{b.reason}</p>
      {b.state==='unconfigured'&&<p className="mt-3 rounded-lg bg-[var(--color-surface-muted)] p-3 text-sm">Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_ANALYTICS_API_TOKEN in the private server .env. The token must have Account Analytics Read access.</p>}
      <div className="mt-3 grid gap-2 rounded-lg border border-[var(--color-line)] p-3 text-xs sm:grid-cols-3">
        <p>TURN credentials: <strong className={b.turnConfigured?'text-[var(--color-brand)]':'text-[var(--color-warn)]'}>{b.turnConfigured?'Configured':'Missing'}</strong></p>
        <p>Media safety gate: <strong className={b.mediaSafetyReady?'text-[var(--color-brand)]':'text-[var(--color-warn)]'}>{b.mediaSafetyReady?'Ready':'Off'}</strong></p>
        <p>Video safety gate: <strong>{b.videoSafetyReady?'Ready':'Off'}</strong></p>
      </div>
      {!b.turnConfigured&&<p className="mt-2 text-xs">Set TURN_KEY_ID and TURN_KEY_API_TOKEN privately in .env and restart.</p>}
      {!b.mediaSafetyReady&&<p className="mt-2 text-xs">Complete media safety checks before setting MEDIA_SAFETY_READY=true in .env and restarting.</p>}
      {b.state==='unconfigured'&&<a href="https://dash.cloudflare.com/profile/api-tokens" target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-[var(--color-brand)] underline">Cloudflare API Tokens</a>}
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={box}><p className="text-xs text-[var(--color-ink-muted)]">TURN egress (rolling)</p><p className="mt-1 text-xl font-bold">{b.usedGB===null?'—':b.usedGB.toFixed(3)+' GB'}</p></div>
        <div className={box}><p className="text-xs text-[var(--color-ink-muted)]">Warning / stop</p><p className="mt-1 text-xl font-bold">{c.turnWarningGB} / {c.turnCutoffGB} GB</p></div>
        <div className={box}><p className="text-xs text-[var(--color-ink-muted)]">Accepted calls</p><p className="mt-1 text-xl font-bold">{b.activeCalls} / {c.maxConcurrentCalls}</p></div>
        <div className={box}><p className="text-xs text-[var(--color-ink-muted)]">Potential overage estimate*</p><p className="mt-1 text-xl font-bold">{b.estimatedOverageUSD===null?'—':'$'+b.estimatedOverageUSD.toFixed(2)}</p></div>
      </div>
      <div className="mt-4 h-3 overflow-hidden rounded-full bg-[var(--color-surface-muted)]"><div className={'h-full rounded-full '+(b.allowed?'bg-emerald-500':'bg-red-500')} style={{width:Math.min(100,Math.max(0,(b.usedGB||0)/1000*100))+'%'}}/></div>
      <p className="mt-2 text-xs text-[var(--color-ink-muted)]">Window: {b.windowFrom} to {b.windowThrough} UTC. Last successful query: {b.lastCheckedAt?new Date(b.lastCheckedAt).toLocaleString():'Never'}.</p>
    </div>
    <form className={box+' space-y-3'} onSubmit={e=>{e.preventDefault();if(valid)void action(t=>api.updateConfig(t,{turnWarningGB:inputs[0],turnCutoffGB:inputs[1],maxConcurrentCalls:inputs[2],maxCallMinutes:inputs[3]}),'Budget settings saved.');}}>
      <h3 className="font-semibold">Limits</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Warning (GB)<input type="number" min={1} max={899} value={warning} onChange={e=>setWarning(e.target.value)} className={inputClass}/></label>
        <label className="text-sm">Stop (GB, max 900)<input type="number" min={2} max={900} value={cutoff} onChange={e=>setCutoff(e.target.value)} className={inputClass}/></label>
        <label className="text-sm">Maximum simultaneous calls (incl. invitations)<input type="number" min={1} max={25} value={concurrent} onChange={e=>setConcurrent(e.target.value)} className={inputClass}/></label>
        <label className="text-sm">Maximum minutes per call<input type="number" min={1} max={60} value={minutes} onChange={e=>setMinutes(e.target.value)} className={inputClass}/></label>
      </div>
      {!valid&&<p className="text-xs text-[var(--color-danger)]">Warning must be lower than stop; use whole numbers within the displayed ranges.</p>}
      <button type="submit" disabled={!valid||busy} className="rounded-lg bg-[var(--color-brand)] px-4 py-2 font-semibold text-white disabled:opacity-40">Save limits</button>
    </form>
    <div className={box+' space-y-3'}>
      <h3 className="font-semibold">Emergency pause & call switches</h3>
      <p className="text-sm text-[var(--color-ink-secondary)]">A budget cutoff remains paused even after restart. Reset only when fresh usage is below the cutoff; resetting does not turn calls on.</p>
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass+' text-[var(--color-danger)]'} disabled={busy} onClick={()=>void action(t=>api.updateConfig(t,{turnBudgetPaused:true,voiceCallsEnabled:false,videoCallsEnabled:false}),'Calls paused. Text chat stays available.')}>Stop all media calls</button>
        <button className={buttonClass} disabled={busy||!c.turnBudgetPaused} onClick={()=>void action(t=>api.updateConfig(t,{turnBudgetPaused:false}),'Budget lock reset. Calls remain off until enabled.')}>Reset budget lock</button>
      </div>
      {!c.voiceCallsEnabled&&<button className="block rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40" disabled={busy||c.turnBudgetPaused} onClick={()=>void action(t=>api.updateConfig(t,{voiceCallsEnabled:true}),"Audio enabled. Pair approval, consent and safety requirements still apply.")}>Check &amp; enable audio</button>}
      <label className="mr-5 inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy||(!c.voiceCallsEnabled&&c.turnBudgetPaused)} checked={c.voiceCallsEnabled} onChange={e=>void action(t=>api.updateConfig(t,{voiceCallsEnabled:e.target.checked}), 'Voice setting saved.')}/>Voice calls</label>
      <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy||(!c.videoCallsEnabled&&(!b.videoSafetyReady||c.turnBudgetPaused))} checked={c.videoCallsEnabled} onChange={e=>void action(t=>api.updateConfig(t,{videoCallsEnabled:e.target.checked}),'Video setting saved.')}/>Video calls</label>
      <p className="text-xs text-[var(--color-ink-muted)]">Existing media safety gates in .env and trust eligibility still apply. Keep public video disabled until independent safeguards are tested.</p>
    </div>
    <div className={box+' text-xs leading-relaxed text-[var(--color-ink-secondary)]'}>* This estimate treats the rolling usage as if it fell in a single billing period and uses $0.05/GB after 1,000 GB. It is not your Cloudflare invoice. The free allowance is shared; SFU, MoQ, RealtimeKit and other product usage are not monitored here. Analytics can be delayed or sampled; revocation can fail or take time. The cutoff reduces risk, but cannot promise zero overage. A modified client may misuse credentials before expiry. Review the Cloudflare billing dashboard directly.</div>
    {notice&&<p role="status" className="text-sm">{notice}</p>}
  </section>
}
