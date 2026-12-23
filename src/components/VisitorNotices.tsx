import {playVibeSound,useExperience} from '../lib/experience';
import {recordDelivered} from '../lib/display-receipts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, CircleAlert, MessageSquare, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { VisitorNotice, NoticePlacement } from '../../shared/types';
import { api } from '../lib/api';
import { NoticeDismissalQueue, noticeStorage, shouldAutoDismiss, selectVisibleNotices, startPopupTimer } from '../lib/notice-dismissal';

export function NoticePlacementSelect({value,onChange,warning=false,disabled=false}:{value:NoticePlacement;onChange:(v:NoticePlacement)=>void;warning?:boolean;disabled?:boolean}){
  return <label className="block text-xs font-medium">Display on visitor's screen
    <select value={warning?'top':value} onChange={e=>onChange(e.target.value as NoticePlacement)} disabled={disabled||warning} className="mt-1 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm text-[var(--color-ink)] disabled:opacity-60">
      <option value="popup">Normal popup (bottom · 5 seconds)</option><option value="top">Top highlight (glowing banner)</option>
    </select>
    {warning&&<span className="mt-1 block text-xs">Warnings always use a prominent red top alert.</span>}
  </label>;
}

export function VisitorNotices({visitorId,updateSignal}:{visitorId:string;updateSignal:number}){
  const {t}=useExperience();
  const sounded=useRef(new Set<string>());
  const [items,setItems]=useState<VisitorNotice[]>([]);
  const [queue]=useState(()=>new NoticeDismissalQueue(visitorId,noticeStorage()));
  const mounted=useRef(false);
  const flush=useCallback(()=>void queue.flush(
    id=>api.dismissVisitorNotice(id,AbortSignal.timeout(10000)),
    ()=>mounted.current
  ),[queue]);
  useEffect(()=>{
    mounted.current=true;
    flush();
    const retry=window.setInterval(flush,5000);
    const online=()=>flush();
    window.addEventListener('online',online);
    return()=>{mounted.current=false;window.clearInterval(retry);window.removeEventListener('online',online);};
  },[flush]);
  useEffect(()=>{
    let alive=true,loading=false;
    const load=async()=>{
      if(loading)return;loading=true;
      try{const r=await api.getVisitorNotices();if(alive){recordDelivered("notice",r.notices);setItems(queue.visible(r.notices));}}
      catch{}finally{loading=false;}
    };
    void load();const interval=window.setInterval(()=>void load(),12000);
    return()=>{alive=false;window.clearInterval(interval);};
  },[updateSignal,queue]);
  const {top,popup}=selectVisibleNotices(items);
  useEffect(()=>{for(const item of [top,popup])if(item?.kind==='reward'&&!sounded.current.has(item.id)){sounded.current.add(item.id);playVibeSound('reward');}},[top?.id,popup?.id]);
  const dismiss=useCallback((id:string)=>{
    // The UI responds immediately, even if the network request is slow or fails.
    queue.hide(id);
    setItems(prev=>prev.filter(x=>x.id!==id));
    flush();
  },[queue,flush]);
  // Schedule each displayed slot independently so refreshing a notice list or
  // showing a second popup does not restart the existing reward countdown.
  const topAutoId=top&&shouldAutoDismiss(top)?top.id:undefined;
  useEffect(()=>{
    if(!topAutoId)return;
    return startPopupTimer(topAutoId,dismiss);
  },[topAutoId,dismiss]);
  const popupId=popup?.id;
  useEffect(()=>{
    if(!popupId)return;
    return startPopupTimer(popupId,dismiss);
  },[popupId,dismiss]);
  function render(n:VisitorNotice,isTop:boolean){
    const danger=n.kind==='warning'||(n.delta??0)<0;
    const success=n.kind==='reward'||n.kind==='trust'||n.kind==='name';
    const Icon=n.badgeReward?Award:n.kind==='warning'?CircleAlert:n.kind==='message'?MessageSquare:n.kind==='reward'?Sparkles:ShieldCheck;
    return <section key={n.id} data-display-source="notice" data-display-id={n.id} role={n.kind==='warning'?'alert':'status'} className={`vm-notice ${n.badgeReward?'vm-notice-badge ':''}${danger?'vm-notice-danger':success?'vm-notice-success':'vm-notice-message'} ${isTop?'vm-notice-top':'vm-notice-popup'}`}>
      <div className="vm-notice-inner">
        <div className="vm-notice-icon"><Icon size={n.kind==='warning'?30:23}/></div>
        <div className="min-w-0 flex-1">
          <p className="vm-notice-kicker">{n.kind==='warning'?'IMPORTANT · VIBEMATCH ADMIN':n.kind==='reward'?'VIBEMATCH REWARDS':'VIBEMATCH BD'}</p>
          <h2 className={n.kind==='warning'?'text-xl font-bold sm:text-2xl':'text-base font-bold sm:text-lg'}>{n.title}</h2>
          {n.badgeReward&&<div className="vm-badge-reward"><Award size={24} aria-hidden="true"/><div><p className="text-lg font-bold">{n.badgeReward.name}</p><p className="text-xs opacity-90">{n.badgeReward.expiresAt===null?'Permanent badge':'Valid until '+new Date(n.badgeReward.expiresAt).toLocaleString()}</p></div></div>}
          {n.delta!==undefined&&<p className="mt-1 text-2xl font-bold tabular-nums">{n.delta>0?'+':''}{n.delta} points <span className="text-sm font-medium opacity-90">· Trust {n.score}/100</span></p>}
          <p className="mt-1 whitespace-pre-wrap break-words text-sm opacity-95">{n.text}</p>
          <button type="button" onClick={()=>dismiss(n.id)} className="mt-3 rounded-lg border border-white/35 px-3 py-1.5 text-xs font-semibold hover:bg-white/10">{n.kind==='warning'?'Acknowledge':t('Dismiss')}</button>
        </div>
        <button type="button" onClick={()=>dismiss(n.id)} aria-label="Dismiss notification" className="sticky top-0 z-10 shrink-0 rounded-lg border border-white/20 p-2 hover:bg-white/10"><X size={20}/></button>
      </div>
    </section>;
  }
  return <>{top&&render(top,true)}{popup&&render(popup,false)}</>;
}
