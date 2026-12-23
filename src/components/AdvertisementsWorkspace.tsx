import {useCallback,useEffect,useRef,useState} from 'react';
import {Clock3,Megaphone,Pause,Pencil,Play,Plus,RefreshCw,Trash2,X} from 'lucide-react';
import type {User} from 'firebase/auth';
import {adStatus,durationMinutes,MAX_ACTIVE_ADS,MAX_ADS,type Advertisement,type AdsAdminResponse,type AdMedia,validAdDestination} from '../../shared/advertisement';
import {api} from '../lib/api';
import {AdvertisementMedia} from './AdvertisementMedia';
import {parseYouTubeVideo} from '../../shared/vibewatch';
import {AdvertisementStrip} from './AdvertisementTicker';

const INPUT='mt-1.5 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2.5 text-sm text-[var(--color-ink)]';
type Unit='minutes'|'hours'|'days';
type FormMode={kind:'new'}|{kind:'edit'|'publish';id:string};
function timeLeft(ms:number){
  const seconds=Math.max(0,Math.ceil(ms/1000)),d=Math.floor(seconds/86400),h=Math.floor(seconds%86400/3600),m=Math.floor(seconds%3600/60),s=seconds%60;
  return [d?d+'d':'',h?h+'h':'',m?m+'m':'',s||!d&&!h&&!m?s+'s':''].filter(Boolean).join(' ');
}
function asDate(ms:number){return new Date(ms).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});}
export function AdvertisementsWorkspace({user}:{user:User}){
  const [ads,setAds]=useState<Advertisement[]>([]);
  const [now,setNow]=useState(Date.now());
  const clock=useRef({server:Date.now(),local:performance.now()});
  const [mode,setMode]=useState<FormMode>({kind:'new'});
  const [title,setTitle]=useState('');
  const [message,setMessage]=useState('');
  const [mediaKind,setMediaKind]=useState<'text'|'image'|'video'|'youtube'>('text');
  const [file,setFile]=useState<File|null>(null),[savedMedia,setSavedMedia]=useState<AdMedia|null>(null),[videoLink,setVideoLink]=useState(''),[destination,setDestination]=useState(''),[previewUrl,setPreviewUrl]=useState('');
  useEffect(()=>{let active=true,objectUrl='';setPreviewUrl('');if(file){objectUrl=URL.createObjectURL(file);setPreviewUrl(objectUrl);}else if(savedMedia&&savedMedia.kind!=='youtube'){void user.getIdToken().then(token=>fetch('/api/admin/advertisements/media/'+savedMedia.assetId,{headers:{Authorization:'Bearer '+token,'X-Requested-With':'VibeMatch'}})).then(r=>{if(!r.ok)throw Error('Preview unavailable');return r.blob();}).then(blob=>{if(active){objectUrl=URL.createObjectURL(blob);setPreviewUrl(objectUrl);}}).catch(()=>{});}return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};},[file,savedMedia,user]);
  const [value,setValue]=useState('10');
  const [unit,setUnit]=useState<Unit>('minutes');
  const [startsAt,setStartsAt]=useState('');
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [deliveryPaused,setDeliveryPaused]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const form=useRef<HTMLElement>(null);
  const alive=useRef(true);
  const operation=useRef(false);
  const sync=useCallback((data:AdsAdminResponse)=>{
    clock.current={server:data.serverNow,local:performance.now()};
    setAds(data.advertisements);setNow(data.serverNow);setDeliveryPaused(data.deliveryPaused);setLoaded(true);
  },[]);
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    if(operation.current)return;operation.current=true;setBusy(true);setError('');
    try{const r=await api.getAdminAdvertisements(await user.getIdToken(),signal);if(!signal?.aborted&&alive.current)sync(r);}
    catch(e){if(!signal?.aborted&&alive.current)setError(e instanceof Error?e.message:'Unable to load campaigns.');}
    finally{operation.current=false;if(alive.current)setBusy(false);}
  },[user,sync]);
  useEffect(()=>{
    alive.current=true;
    const abort=new AbortController();void refresh(abort.signal);
    const timer=window.setInterval(()=>setNow(clock.current.server+performance.now()-clock.current.local),1000);
    return()=>{alive.current=false;abort.abort();window.clearInterval(timer);};
  },[refresh]);
  useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(''),5000);return()=>window.clearTimeout(timer);},[notice]);
  const active=ads.filter(a=>adStatus(a,now)==='active');
  const mins=durationMinutes(Number(value),unit);
  const reset=()=>{setMode({kind:'new'});setTitle('');setMessage('');setValue('10');setUnit('minutes');setStartsAt('');setConsent(false);setMediaKind('text');setFile(null);setSavedMedia(null);setVideoLink('');setDestination('');};
  function choose(ad:Advertisement,kind:'edit'|'publish'){
    setMode({kind,id:ad.id});setTitle(ad.title);setMessage(ad.message);setConsent(false);setFile(null);setSavedMedia(ad.media||null);setMediaKind(ad.media?.kind||'text');setVideoLink(ad.media?.kind==='youtube'?'https://youtu.be/'+ad.media.videoId:'');setDestination(ad.destination||'');
    const original=Math.max(1,Math.round((ad.endsAt-ad.startsAt)/60000));
    if(original%1440===0){setUnit('days');setValue(String(original/1440));}
    else if(original%60===0){setUnit('hours');setValue(String(original/60));}
    else{setUnit('minutes');setValue(String(original));}
    form.current?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function action(call:(token:string)=>Promise<AdsAdminResponse>,success:string,clear=false){
    if(operation.current)return;
    operation.current=true;setBusy(true);setNotice('');setError('');
    try{const data=await call(await user.getIdToken());if(alive.current){sync(data);if(clear)reset();setNotice(success);}}
    catch(e){if(alive.current)setError(e instanceof Error?e.message:'Unable to save campaign.');}
    finally{operation.current=false;if(alive.current)setBusy(false);}
  }
  const validText=title.trim().length>=2&&message.trim().length>=2;
  const videoId=parseYouTubeVideo(videoLink);
  const previewMedia:AdMedia|null=mediaKind==='text'?null:mediaKind==='youtube'?(videoId?{kind:'youtube',videoId}:null):file?{kind:mediaKind,assetId:'preview'}:savedMedia?.kind===mediaKind?savedMedia:null;
  const validCreative=(mediaKind==='text'||!!previewMedia)&&(!destination.trim()||validAdDestination(destination.trim()));
  const creative=async(token:string)=>({media:file&&['image','video'].includes(mediaKind)?(await api.uploadAdMedia(token,file)).media:previewMedia,destination:destination.trim()||null});
  const canSave=loaded&&!busy&&consent&&(mode.kind==='publish'?!!mins:validText&&validCreative&&(mode.kind==='edit'||!!mins));
  function submit(e:React.FormEvent){
    e.preventDefault();if(!canSave)return;
    if(mode.kind==='edit')void action(async t=>api.changeAdvertisement(t,mode.id,{action:'edit',title,message,allAudiencesConfirmed:true,...await creative(t)}),'Advertisement updated. Expiry unchanged.',true);
    else if(mode.kind==='publish')void action(t=>api.changeAdvertisement(t,mode.id,{action:'publish',durationMinutes:mins!,...(startsAt?{startsAt:new Date(startsAt).getTime()}:{}),allAudiencesConfirmed:true}),'Advertisement timer restarted.',true);
    else void action(async t=>api.createAdvertisement(t,{title,message,durationMinutes:mins!,...await creative(t),...(startsAt?{startsAt:new Date(startsAt).getTime()}:{}),allAudiencesConfirmed:true}),'Advertisement saved.',true);
  }
  return <div className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 className="flex items-center gap-2 font-display text-xl font-bold"><Megaphone className="h-5 w-5 text-emerald-400"/> Advertisement</h2><p className="mt-1 text-sm text-[var(--color-ink-secondary)]">Publish timed promotions on the homepage and below the visitor safety headline.</p></div>
      <button onClick={()=>void refresh()} disabled={busy} className="flex items-center gap-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-medium disabled:opacity-50"><RefreshCw className={'h-4 w-4 '+(busy?'animate-spin':'')}/> Refresh</button>
    </header>
    <div className="grid grid-cols-3 gap-3">
      {[{label:'Active campaigns',count:active.length},{label:'Expired',count:ads.filter(a=>adStatus(a,now)==='expired').length},{label:'Stopped',count:ads.filter(a=>adStatus(a,now)==='stopped').length}].map(x=><div key={x.label} className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 sm:p-4"><p className="text-xs text-[var(--color-ink-secondary)]">{x.label}</p><p className="mt-1 font-display text-2xl font-bold tabular-nums">{loaded?x.count:'—'}</p></div>)}
    </div>
    {loaded&&deliveryPaused&&<p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">Public advertisements are hidden during maintenance or public shutdown. Campaign timers continue to run.</p>}
    {loaded&&!deliveryPaused&&!active.length&&<p className="rounded-lg border border-[var(--color-line)] p-3 text-sm text-[var(--color-ink-secondary)]">No campaigns currently showing. Publish now, resume a paused campaign, or select Run again for an expired campaign.</p>}
    {notice&&<p role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}
    {error&&<p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
    <section ref={form} className="scroll-mt-24 space-y-4 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2"><h3 className="font-display text-base font-semibold">{mode.kind==='new'?'Create advertisement':mode.kind==='edit'?'Edit advertisement':'Restart advertisement timer'}</h3>{mode.kind!=='new'&&<button onClick={reset} className="inline-flex items-center gap-1 text-xs text-[var(--color-ink-secondary)]"><X className="h-4 w-4"/> Cancel</button>}</div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">Topic / title<input className={INPUT} value={title} maxLength={80} onChange={e=>setTitle(e.target.value)} placeholder="e.g. New product launch" required readOnly={mode.kind==='publish'}/></label>
        <label className="block text-sm font-medium">Advertisement message<textarea className={INPUT+' resize-y'} rows={3} maxLength={300} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Write your promotion or announcement…" required readOnly={mode.kind==='publish'}/><span className="mt-1 block text-right text-xs text-[var(--color-ink-muted)]">{message.length}/300</span></label>
        {mode.kind!=='publish'&&<div className="space-y-3 rounded-lg border border-[var(--color-line)] p-3">
          <label className="block text-sm font-medium">Advertisement format<select className={INPUT} value={mediaKind} onChange={e=>{setMediaKind(e.target.value as typeof mediaKind);setFile(null);}}><option value="text">Text advertisement</option><option value="image">Image (JPG, PNG, WebP)</option><option value="video">Video (MP4)</option><option value="youtube">YouTube video link</option></select></label>
          {(mediaKind==='image'||mediaKind==='video')&&<label className="block text-sm">Upload {mediaKind}<input key={mediaKind} type="file" className={INPUT} accept={mediaKind==='image'?'image/jpeg,image/png,image/webp':'video/mp4'} onChange={e=>{const f=e.target.files?.[0];if(!f){setFile(null);return;}const ok=mediaKind==='image'?['image/jpeg','image/png','image/webp'].includes(f.type)&&f.size<=3*1024*1024:f.type==='video/mp4'&&f.size<=20*1024*1024;if(!ok){setError('Choose JPG/PNG/WebP up to 3 MB or MP4 up to 20 MB.');e.target.value='';setFile(null);return;}setError('');setFile(f);}}/><span className="text-xs text-[var(--color-ink-secondary)]">{file?file.name:savedMedia?.kind===mediaKind?'Saved media retained unless replaced':mediaKind==='image'?'Maximum 3 MB':'Maximum 20 MB; visitor videos begin after a 5-second countdown'}</span></label>}
          {mediaKind==='youtube'&&<label className="block text-sm">YouTube video link<input type="url" className={INPUT} value={videoLink} onChange={e=>setVideoLink(e.target.value)} placeholder="https://youtu.be/…"/><span className="text-xs text-[var(--color-ink-secondary)]">Visitor videos automatically start after 5 seconds with sound when permitted by the browser.</span></label>}
          <label className="block text-sm">Sponsor website or social profile (optional)<input type="url" className={INPUT} value={destination} onChange={e=>setDestination(e.target.value)} placeholder="https://…" maxLength={2048}/></label>
        </div>}
        {mode.kind!=='edit'&&<div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">Duration<input className={INPUT} type="number" min={1} max={unit==='minutes'?525600:unit==='hours'?8760:365} step={1} value={value} onChange={e=>setValue(e.target.value)} required/></label>
          <label className="text-sm font-medium">Time unit<select className={INPUT} value={unit} onChange={e=>setUnit(e.target.value as Unit)}><option value="minutes">Minutes</option><option value="hours">Hours</option><option value="days">Days</option></select></label>
        </div>}
        {mode.kind!=='edit'&&<label className="block text-sm font-medium">Schedule start (optional, local time)<input type="datetime-local" className={INPUT} value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label>}
        {mode.kind==='edit'?<p className="text-xs text-[var(--color-ink-secondary)]">Saving text does not extend the current campaign timer.</p>:<p className="flex items-center gap-2 text-xs text-[var(--color-ink-secondary)]"><Clock3 className="h-4 w-4 shrink-0" />{mins?((startsAt?'Starts at scheduled time, runs for ':'Starts on publish and ends after ')+value+' '+unit+'.'):'Choose a whole-number duration up to 365 days.'}</p>}
        <label className="flex items-start gap-2 rounded-lg border border-[var(--color-line)] p-3 text-xs leading-relaxed text-[var(--color-ink-secondary)]"><input className="mt-0.5 accent-[var(--color-brand)]" type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I confirm this advertisement is suitable for all visitors and follows platform safety rules. Do not include sensitive personal details or inappropriate content.</label>
        {validText&&<div><p className="mb-2 text-xs font-medium text-[var(--color-ink-secondary)]">Visitor preview{(mediaKind==='video'||mediaKind==='youtube')?' (manual playback; live ads auto-start)':''}</p><div className="overflow-hidden rounded-lg border border-emerald-500/20">{previewMedia||destination.trim()?<AdvertisementMedia preview previewUrl={previewUrl} ad={{id:'preview',title:title.trim(),message:message.trim(),endsAt:now+60_000,media:previewMedia||undefined,destination:validAdDestination(destination.trim())?destination.trim():undefined}}/>:<AdvertisementStrip ads={[{id:'preview',title:title.trim(),message:message.trim(),endsAt:now+60_000}]}/>}</div></div>}
        <button type="submit" disabled={!canSave} className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--color-brand-hover)] disabled:opacity-40">{mode.kind==='new'?<Plus className="h-4 w-4"/>:<Play className="h-4 w-4"/>}{busy?'Please wait…':mode.kind==='new'?(startsAt?'Schedule campaign':'Publish now'):mode.kind==='edit'?'Save changes':'Start new timer'}</button>
      </form>
    </section>
    <section className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] p-4"><h3 className="font-display font-semibold">Your advertisements</h3><span className="text-xs text-[var(--color-ink-muted)]">{active.length}/{MAX_ACTIVE_ADS} active · {ads.length}/{MAX_ADS} saved</span></div>
      {!loaded?<p className="p-6 text-center text-sm text-[var(--color-ink-secondary)]">{busy?'Loading campaigns…':'Refresh to load advertisements.'}</p>:!ads.length?<p className="p-6 text-center text-sm text-[var(--color-ink-secondary)]">No advertisements published yet.</p>:ads.map(ad=>{
        const status=adStatus(ad,now);
        return <article key={ad.id} className="flex flex-col gap-3 border-b border-[var(--color-line)] p-4 last:border-b-0 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="break-words text-sm font-semibold">{ad.title}</p><span className="text-[10px] uppercase text-emerald-200">{ad.media?.kind||'text'}</span><span className={'rounded-full px-2 py-0.5 text-[10px] font-medium capitalize '+(status==='active'?'bg-emerald-500/15 text-emerald-300':'bg-[var(--color-surface-muted)] text-[var(--color-ink-secondary)]')}>{status}</span></div><p className="mt-1 break-words text-sm text-[var(--color-ink-secondary)]">{ad.message}</p><p className="mt-2 text-xs tabular-nums text-[var(--color-ink-muted)]">{status==='active'?'Ends '+asDate(ad.endsAt)+' · '+timeLeft(ad.endsAt-now)+' remaining':status==='stopped'?'Stopped '+asDate(ad.stoppedAt!):status==='scheduled'?'Starts '+asDate(ad.startsAt):status==='paused'?timeLeft(ad.pausedRemainingMs||0)+' remaining (paused)':'Expired '+asDate(ad.endsAt)}</p><p className="mt-1 text-xs">{ad.impressions||0} impressions · {ad.uniqueReach||0} unique browsers · {ad.clicks||0} sponsor clicks · {ad.mediaViews||0} media opens/plays (estimated)</p></div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button disabled={busy} onClick={()=>choose(ad,'edit')} className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-line)] px-2.5 py-2 text-xs"><Pencil className="h-3.5 w-3.5"/> Edit</button>
            <button disabled={busy} onClick={()=>choose(ad,'publish')} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 px-2.5 py-2 text-xs text-emerald-200"><Play className="h-3.5 w-3.5"/> {status==='active'?'Restart timer':'Run again'}</button>
            {status==='active'&&<button disabled={busy} onClick={()=>void action(t=>api.changeAdvertisement(t,ad.id,{action:'pause'}),'Advertisement paused.')} className="rounded-lg border border-amber-500/30 px-3 py-2 text-xs">Pause</button>}{status==='paused'&&<button disabled={busy} onClick={()=>void action(t=>api.changeAdvertisement(t,ad.id,{action:'resume'}),'Advertisement resumed.')} className="rounded-lg border border-emerald-500/30 px-3 py-2 text-xs">Resume</button>}{['active','paused','scheduled'].includes(status)&&<button disabled={busy} onClick={()=>void action(t=>api.changeAdvertisement(t,ad.id,{action:'stop'}),'Advertisement stopped.')} className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 px-2.5 py-2 text-xs text-amber-200"><Pause className="h-3.5 w-3.5"/> Stop</button>}
            <button disabled={busy} onClick={()=>{if(window.confirm('Permanently delete this advertisement?'))void action(t=>api.deleteAdvertisement(t,ad.id),'Advertisement deleted.',mode.kind!=='new'&&mode.id===ad.id);}} className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-2 text-xs text-red-300"><Trash2 className="h-3.5 w-3.5"/> Delete</button>
          </div>
        </article>;
      })}
    </section>
  </div>;
}
