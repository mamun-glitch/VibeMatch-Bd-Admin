import {useEffect,useState} from 'react';
import type {PublicBadge} from '../../shared/control';
import {ShieldCheck,Award,Star} from 'lucide-react';
export function BadgeList({badges}:{badges?:PublicBadge[]}){
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),10000);return()=>clearInterval(t);},[]);
  return <span className="inline-flex flex-wrap items-center gap-1 align-middle">{badges?.filter(b=>b.expiresAt===null||b.expiresAt>now).map(b=><span key={b.name} title={b.source==='earned'?'Platform achievement; not a guarantee of safety':'Community badge awarded by an administrator'+(b.expiresAt?' · Expires '+new Date(b.expiresAt).toLocaleString():' · Permanent')} className={'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold '+(b.name==='Verified'?'border-cyan-400/30 bg-cyan-500/10 text-cyan-300':(b.name==='Elite'||b.source==='admin')?'border-amber-400/30 bg-amber-400/10 text-amber-200':'border-slate-400/30 bg-slate-400/10 text-slate-200')}>{b.name==='Verified'?<ShieldCheck className="h-3 w-3"/>:b.source==='admin'?<Award className="h-3 w-3"/>:<Star className="h-3 w-3"/>}{b.name}</span>)}</span>;
}
