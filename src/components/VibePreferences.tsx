import {Settings, X, Moon, Sun, Volume2, UserRound} from 'lucide-react';
import {useState,useEffect} from 'react';
import {AVATARS,INTERESTS,DEFAULT_AVATAR,type Avatar,type Interest,type Receipt} from '../../shared/experience';
import type {VisitorPublicProfile} from '../../shared/types';
import {useExperience} from '../lib/experience';
import {BadgeList} from './BadgeList';
import {api} from '../lib/api';
export const avatarIcons:Record<Avatar,string>={vibe:'✦',star:'⭐',moon:'🌙',fox:'🦊',cat:'🐱',panda:'🐼',robot:'🤖',rocket:'🚀'};
const interestNames:Record<Interest,string>={music:'Music',movies:'Movies',gaming:'Gaming',technology:'Technology',sports:'Sports',travel:'Travel',books:'Books',food:'Food',study:'Study',art:'Art'};
export function VibeAvatar({avatar=DEFAULT_AVATAR,size='sm'}:{avatar?:Avatar;size?:'sm'|'lg'}){
 return <span aria-hidden="true" className={'inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--color-line-strong)] bg-[var(--color-brand-soft)] text-[var(--color-brand)] '+(size==='lg'?'h-16 w-16 text-3xl':'h-9 w-9 text-lg')}>{avatarIcons[avatar]||avatarIcons.vibe}</span>;
}
export function InterestChips({interests=[]}:{interests?:Interest[]}){
 const {t}=useExperience();return interests.length?<div className="mt-1 flex flex-wrap gap-1">{interests.map(i=><span key={i} className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface-muted)] px-2 py-0.5 text-[10px] text-[var(--color-ink-secondary)]">{t(interestNames[i]||i)}</span>)}</div>:null;
}
export function ReceiptLabel({receipt}:{receipt?:Receipt}){
 const {t}=useExperience();const value=receipt==='seen'?'Seen':receipt==='delivered'?'Delivered':'Sent';
 return <span title={t(value)} className={receipt==='seen'?'font-semibold text-[var(--color-brand)]':'text-[var(--color-ink-muted)]'}>{receipt==='seen'||receipt==='delivered'?'✓✓':'✓'} {t(value)}</span>;
}
export function VibePreferences({profile,onUpdate,profileOpen=false,externalOpen=false,onClose}:{profile?:VisitorPublicProfile|null;onUpdate?:(v:VisitorPublicProfile)=>void;profileOpen?:boolean;externalOpen?:boolean;onClose?:()=>void}){
 const {t,language,setLanguage,theme,setTheme,sound,setSound}=useExperience();
 const [open,setOpen]=useState(false),[showProfile,setShowProfile]=useState(profileOpen);
 const [avatar,setAvatar]=useState<Avatar>(profile?.avatar||DEFAULT_AVATAR),[interests,setInterests]=useState<Interest[]>(profile?.interests||[]),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const allowed=profile?.verified&&profile.verificationStatus==='approved'&&!profile.banned&&profile.trustScore>=40;
 const shown=open||externalOpen||profileOpen;
 function close(){setOpen(false);onClose?.();}
 useEffect(()=>{if(shown){setAvatar(profile?.avatar||DEFAULT_AVATAR);setInterests(profile?.interests||[]);setNotice('');setShowProfile(profileOpen);}},[shown,profileOpen,profile?.visitorId]);
 useEffect(()=>{if(!shown)return;const f=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};document.addEventListener('keydown',f);return()=>document.removeEventListener('keydown',f);},[shown,onClose]);
 async function save(){
  if(busy||!allowed)return;setBusy(true);setNotice('');
  try{const r=await api.updateVibeProfile({avatar,interests});onUpdate?.(r.profile);setNotice(t('Profile saved.'));}catch(e){setNotice(e instanceof Error?e.message:'Could not save profile.');}finally{setBusy(false);}
 }
 return <>
 {!onClose&&<button type="button" title={t('Settings')} aria-label={t('Settings')} onClick={()=>{setShowProfile(false);setOpen(true);}} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] px-2.5 py-2 text-xs font-semibold text-[var(--color-ink)]"><Settings size={17}/><span className="hidden sm:inline">{t('Settings')}</span></button>}
 {shown&&<div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-3" onClick={e=>{if(e.target===e.currentTarget&&!busy)close();}}>
 <section role="dialog" aria-modal="true" aria-label={t('Settings')} className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-5 text-[var(--color-ink)] shadow-2xl">
 <header className="mb-5 flex items-center justify-between"><h2 className="font-display text-xl font-bold">{t('Settings')}</h2><button type="button" aria-label={t('Close')} onClick={close} className="rounded-lg border border-[var(--color-line)] p-2"><X size={20}/></button></header>
 <div className="space-y-4">
 <label className="flex items-center justify-between gap-3 text-sm font-semibold">{t('Language')}<select value={language} onChange={e=>setLanguage(e.target.value==='bn'?'bn':'en')} className="rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2"><option value="en">English</option><option value="bn">বাংলা</option></select></label>
 <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold"><span>{t('Appearance')}</span><div className="flex gap-2">{(['dark','light'] as const).map(value=><button type="button" key={value} aria-pressed={theme===value} onClick={()=>setTheme(value)} className={'flex items-center gap-1 rounded-lg border px-3 py-2 '+(theme===value?'border-[var(--color-brand)] bg-[var(--color-brand-soft)]':'border-[var(--color-line)]')}>{value==='dark'?<Moon size={15}/>:<Sun size={15}/>} {t(value==='dark'?'Dark':'Light')}</button>)}</div></div>
 <label className="flex items-center justify-between gap-3 text-sm font-semibold"><span className="flex items-center gap-2"><Volume2 size={18}/>{t('Sound effects')}</span><input type="checkbox" checked={sound} onChange={e=>setSound(e.target.checked)} className="h-5 w-5 accent-emerald-600"/></label>
 </div>
 {profile?.verified&&<div className="mt-5 border-t border-[var(--color-line)] pt-4"><button type="button" aria-expanded={showProfile} onClick={()=>setShowProfile(v=>!v)} className="flex w-full items-center gap-2 text-left text-sm font-semibold"><UserRound size={19}/>{t('Vibe Profile')}<span className="ml-auto">{showProfile?'−':'+'}</span></button>
 {showProfile&&<div className="mt-4 space-y-3">
 <div className="flex items-center gap-3"><VibeAvatar avatar={avatar} size="lg"/><div className="min-w-0"><p className="text-xs text-[var(--color-ink-muted)]">{t('Nickname')}</p><p className="break-words font-semibold">{profile.displayHandle} <BadgeList badges={profile.badges}/></p><p className="text-xs text-[var(--color-brand)]">{t('Trust score')} {profile.trustScore}/100</p><p className="text-xs text-[var(--color-ink-muted)]">{t('Your nickname is managed by the admin.')}</p></div></div>
 <p className="text-xs font-semibold">{t('Avatar')}</p><div className="flex flex-wrap gap-2">{AVATARS.map(a=><button type="button" key={a} aria-label={a} aria-pressed={avatar===a} disabled={!allowed||busy} onClick={()=>setAvatar(a)} className={'rounded-full border-2 '+(a===avatar?'border-[var(--color-brand)]':'border-transparent')}><VibeAvatar avatar={a}/></button>)}</div>
 <p className="text-sm font-semibold">{t('Choose up to 5 interests')} ({interests.length}/5)</p><div className="flex flex-wrap gap-2">{INTERESTS.map(i=><button type="button" key={i} aria-pressed={interests.includes(i)} disabled={!allowed||busy||(!interests.includes(i)&&interests.length>=5)} onClick={()=>setInterests(old=>old.includes(i)?old.filter(x=>x!==i):[...old,i])} className={'rounded-full border px-3 py-1.5 text-xs disabled:opacity-50 '+(interests.includes(i)?'border-[var(--color-brand)] bg-[var(--color-brand-soft)]':'border-[var(--color-line)]')}>{t(interestNames[i])}</button>)}</div>
 <p className="text-xs text-[var(--color-ink-secondary)]">{t('Interest matching includes random fallback.')} {t('Public avatar and interests are visible to matched partners and friends.')}</p>
 <button type="button" disabled={!allowed||busy} onClick={()=>void save()} className="w-full rounded-lg bg-[var(--color-brand)] p-3 text-sm font-semibold text-white disabled:opacity-50">{t(busy?'Saving…':'Save profile')}</button>
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 </div>}</div>}
 </section></div>}
 </>;
}
