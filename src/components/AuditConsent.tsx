import {DeclaredAreaFields} from './DeclaredAreaFields';
import {validDeclaration,type LocationDeclaration} from '../../shared/declared-area';
import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { VisitorPublicProfile } from '../../shared/types';
import { api } from '../lib/api';

export function AuditConsent({onAccepted,onDecline}:{onAccepted:(p:VisitorPublicProfile)=>void;onDecline:()=>void}){
  const [checked,setChecked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function accept(){
    if(!checked||busy)return;
    setBusy(true);setError('');
    try{const r=await api.setTextReviewConsent(true);onAccepted(r.profile);}
    catch(e){setError(e instanceof Error?e.message:'Unable to save your consent. Try again.');}
    finally{setBusy(false);}
  }
  return <section className="mx-auto my-8 max-w-xl space-y-5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
    <ShieldCheck className="h-9 w-9 text-[var(--color-brand)]"/>
    <h1 className="font-display text-2xl font-bold">VibeMatch Safety Audit</h1>
    <p className="text-sm leading-relaxed text-[var(--color-ink-secondary)]">Your stranger text chats may be monitored by authorized VibeMatch BD administrators when a safety review is required. By agreeing, you allow them to review new messages without a separate permission popup each time.</p>
    <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--color-ink-secondary)]">
      <li>A visible notice will appear during a review. It lasts up to 10 minutes and you can stop it at any time.</li>
      <li>Administrators record a reason and audit history. Earlier messages are not included in live review.</li>
      <li>If further verification is required, an administrator may request a fresh camera selfie. Camera activation needs your permission. Private audio and video calls are not monitored or recorded.</li>
      <li>You can withdraw your consent in Privacy Settings. You must agree to this policy to use stranger matching.</li>
    </ul>
    <label className="flex items-start gap-3 rounded-lg border border-[var(--color-line)] p-4 text-sm"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>setChecked(e.target.checked)} className="mt-1 h-4 w-4 accent-[var(--color-brand)]"/><span>I have read and agree to the VibeMatch Safety Audit policy.</span></label>
    {error&&<p role="alert" className="text-sm text-[var(--color-danger)]">{error}</p>}
    <div className="flex flex-wrap gap-3"><button type="button" disabled={!checked||busy} onClick={()=>void accept()} className="flex-1 rounded-lg bg-[var(--color-brand)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?'Saving…':'Agree & continue'}</button><button type="button" disabled={busy} onClick={onDecline} className="rounded-lg border border-[var(--color-line)] px-4 py-3 text-sm">Decline & go home</button></div>
  </section>;
}
export function AuditPolicyStatus({onWithdraw,onClose}:{onWithdraw:(p:VisitorPublicProfile)=>void;onClose:()=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [location,setLocation]=useState<LocationDeclaration>({countryCode:'',district:'',area:''});
  const [locationNotice,setLocationNotice]=useState('');
  async function saveLocation(){
    if(busy||!validDeclaration(location))return;setBusy(true);setError('');setLocationNotice('');
    try{await api.saveDeclaredArea(location);setLocationNotice('Location saved.');}
    catch(e){setError(e instanceof Error?e.message:'Unable to save location.');}
    finally{setBusy(false);}
  }
  async function withdraw(){
    if(busy||!window.confirm('Withdraw audit consent? This ends your current stranger chat or queue and pauses matching until you agree again.'))return;
    setBusy(true);setError('');
    try{const r=await api.setTextReviewConsent(false);onWithdraw(r.profile);}
    catch(e){setError(e instanceof Error?e.message:'Unable to withdraw consent.');}
    finally{setBusy(false);}
  }
  return <dialog open className="fixed inset-x-3 top-[80px] z-[100] mx-auto max-h-[calc(100dvh-100px)] overflow-y-auto w-auto max-w-md rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 text-[var(--color-ink)] shadow-2xl" aria-label="Privacy Settings"><h2 className="text-lg font-semibold">Privacy Settings</h2><p className="my-3 text-sm">Safety Audit consent is active. Stranger text review only. Notification delivery and visibility may be reported; no screen capture. Withdrawing consent also clears your declared location.</p><DeclaredAreaFields value={location} onChange={setLocation} disabled={busy}/><button type="button" disabled={busy||!validDeclaration(location)} onClick={()=>void saveLocation()} className="my-3 rounded-lg bg-[var(--color-brand)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">Save location</button>{locationNotice&&<p role="status" className="mb-3 text-xs">{locationNotice}</p>}<div className="flex flex-wrap gap-3"><button disabled={busy} onClick={()=>void withdraw()} className="rounded-lg border border-red-500/50 px-3 py-2 text-sm text-red-200 disabled:opacity-50">Withdraw consent</button><button type="button" disabled={busy} onClick={onClose} className="rounded-lg border px-3 py-2 text-sm">Close</button></div>{error&&<p role="alert" className="mt-2 text-red-200">{error}</p>}</dialog>;
}
