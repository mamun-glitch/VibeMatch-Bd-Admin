import {useState} from 'react';
import type {User} from 'firebase/auth';
import {Award,CheckCircle2,Trash2} from 'lucide-react';
import type {AdminDashboardData} from '../../shared/types';
import {MANUAL_BADGES,type ManualBadge,type PublicBadge} from '../../shared/control';
import {api} from '../lib/api';

const input='mt-1 block w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2.5 text-sm text-[var(--color-ink)]';
const button='inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs font-semibold hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed';
const day=86400000;
type BadgeResult={awarded:boolean;changed:boolean;manualBadges:PublicBadge[]};

export function BadgeManagement({data,user,refresh}:{data:AdminDashboardData;user:User;refresh:()=>void}){
 const [query,setQuery]=useState(''),[visitor,setVisitor]=useState(''),[badge,setBadge]=useState<ManualBadge>(MANUAL_BADGES[0]);
 const [days,setDays]=useState('7'),[permanent,setPermanent]=useState(false),[busy,setBusy]=useState(false);
 const [notice,setNotice]=useState(''),[error,setError]=useState('');
 const [override,setOverride]=useState<{id:string;snapshot:string;badges:PublicBadge[]}|null>(null);
 const current=data.visitors.find(v=>v.visitorId===visitor);
 const manual=(override?.id===visitor&&override.snapshot===data.generatedAt?override.badges:data.control?.badges?.[visitor]||[])
  .filter(b=>b.expiresAt===null||b.expiresAt>Date.now());
 const validDays=/^\d+$/.test(days)&&Number(days)>=1&&Number(days)<=365;
 const existing=manual.find(b=>b.name===badge);
 const eligible=!!current?.verified&&!current.permanentBan&&(!current.bannedUntil||Date.parse(current.bannedUntil)<=Date.now());
 const visitors=data.visitors.filter(v=>(v.verified||!!data.control?.badges?.[v.visitorId]?.length)&&(v.visitorId===visitor||(v.displayHandle+' '+v.visitorId).toLowerCase().includes(query.trim().toLowerCase())));
 async function change(name:ManualBadge,action:'assign'|'remove'){
  if(busy||!visitor||action==='assign'&&(!eligible||(!permanent&&!validDays)))return;
  if(action==='remove'&&!window.confirm('Remove the '+name+' badge from '+(current?.displayHandle||'this visitor')+'?'))return;
  setBusy(true);setError('');setNotice('');
  try{
   const result=await api.controlAction<BadgeResult>(await user.getIdToken(),'badges/'+visitor,'POST',{name,action,expiresAt:action==='assign'&&!permanent?Date.now()+Number(days)*day:null});
   setOverride({id:visitor,snapshot:data.generatedAt,badges:result.manualBadges});
   setNotice(action==='remove'?(result.changed?name+' removed.':'Badge was already removed.'):result.awarded?name+' awarded. Reward notification sent.':'Badge duration updated.');
   refresh();
  }catch(e){setError(e instanceof Error?e.message:'Badge update failed. Please try again.');}
  finally{setBusy(false);}
 }
 return <div className="space-y-5">
  <header><h3 className="flex items-center gap-2 font-semibold"><Award className="h-5 w-5 text-amber-300"/> Badge rewards</h3><p className="mt-1 text-xs text-slate-400">Award and revoke community badges. New awards display a VibeMatch Rewards notification. Badges do not change trust score, account verification or permissions.</p></header>
  {notice&&<p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-sm text-emerald-200"><CheckCircle2 size={16}/>{notice}</p>}
  {error&&<p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
  <label className="block text-xs font-semibold">Search visitors<input className={input} placeholder="Nickname or visitor ID" value={query} onChange={e=>setQuery(e.target.value)} disabled={busy}/></label>
  <label className="block text-xs font-semibold">Select visitor<select className={input} value={visitor} disabled={busy} onChange={e=>{setVisitor(e.target.value);setNotice('');setError('');}}><option value="">Select visitor</option>{visitors.map(v=><option value={v.visitorId} key={v.visitorId}>{v.displayHandle} · {v.visitorId}</option>)}</select></label>
  {current&&<div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm"><strong>{current.displayHandle}</strong><span className="ml-2 text-xs text-slate-400">{current.online?'Online':'Offline'} · {eligible?'Eligible for badge rewards':'Awards unavailable; existing manual badges may still be removed'}</span></div>}
  <section className="space-y-3 rounded-xl border border-[var(--color-line)] p-3 sm:p-4">
   <h4 className="text-sm font-semibold">Award badge</h4>
   <label className="block text-xs font-medium">Badge<select className={input} value={badge} disabled={busy} onChange={e=>setBadge(e.target.value as ManualBadge)}>{MANUAL_BADGES.map(b=><option key={b} value={b}>{b}</option>)}</select></label>
   <label className="block text-xs font-medium">Duration (days)<input className={input} type="number" min="1" max="365" step="1" required value={days} disabled={permanent||busy} onChange={e=>setDays(e.target.value)}/></label>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-emerald-400" checked={permanent} disabled={busy} onChange={e=>setPermanent(e.target.checked)}/> Permanent badge (no expiry)</label>
   {!permanent&&validDays&&<p className="text-xs text-slate-400">Expires {new Date(Date.now()+Number(days)*day).toLocaleString()}</p>}
   {!permanent&&!validDays&&<p className="text-xs text-red-300">Enter 1 to 365 whole days.</p>}
   <button type="button" className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-40" disabled={busy||!eligible||(!permanent&&!validDays)} onClick={()=>void change(badge,'assign')}><Award size={16}/>{busy?'Please wait…':existing?'Update badge duration':'Award badge'}</button>
  </section>
  {visitor&&<section className="space-y-2"><h4 className="text-sm font-semibold">Active admin-awarded badges ({manual.length})</h4>
   {!manual.length&&<p className="text-xs text-slate-400">No active manual badges.</p>}
   {manual.map(b=><article key={b.name} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/25 bg-amber-400/5 p-3"><div><p className="flex items-center gap-2 text-sm font-semibold text-amber-200"><Award size={16}/>{b.name}</p><p className="mt-1 text-xs text-slate-400">{b.expiresAt===null?'Permanent':Math.ceil((b.expiresAt-Date.now())/day)+' day(s) remaining · expires '+new Date(b.expiresAt).toLocaleString()}</p></div><button type="button" className={button+' text-red-300'} disabled={busy} onClick={()=>void change(b.name as ManualBadge,'remove')}><Trash2 size={14}/> Remove badge</button></article>)}
  </section>}
  <p className="text-xs text-slate-400">Automatically earned Verified, Trusted and Elite badges are managed by the platform, not manual rewards.</p>
  <section><h4 className="text-sm font-semibold">Badge history</h4><div className="mt-2 max-h-60 overflow-y-auto">{(data.control?.badgeHistory||[]).filter(b=>!visitor||b.visitorId===visitor).map((b,i)=><p key={b.visitorId+'-'+b.at+'-'+i} className="border-b border-[var(--color-line)] py-2 text-xs break-words">{new Date(b.at).toLocaleString()} · {b.visitorId} · {b.name} · {b.action==='assign'?'Assigned / updated':'Removed'}{b.action==='assign'?(b.expiresAt===null?' · Permanent':' · Until '+new Date(b.expiresAt).toLocaleString()):''}</p>)}</div></section>
 </div>;
}
