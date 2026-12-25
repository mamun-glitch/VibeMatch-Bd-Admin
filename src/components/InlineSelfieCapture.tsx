import { AuditConsent } from './AuditConsent';
import { GENDER_OPTIONS, genderLabel, type Gender } from '../../shared/types';
import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { api } from '../lib/api';
import type { VisitorPublicProfile } from '../../shared/types';
import { TurnstileWidget } from './TurnstileWidget';

export function InlineSelfieCapture({profile,onSubmitted}:{profile:VisitorPublicProfile;onSubmitted:(p:VisitorPublicProfile)=>void}){
  const stream=useRef<MediaStream|null>(null);
  const video=useRef<HTMLVideoElement|null>(null);
  const alive=useRef(true);
  const auditAllowed=useRef(Boolean(profile.textReviewConsentAccepted));
  auditAllowed.current=Boolean(profile.textReviewConsentAccepted);
  const [auditDeclined,setAuditDeclined]=useState(false);
  const [gender,setGender]=useState<Gender>(profile.gender);
  const [camera,setCamera]=useState(false);
  const [image,setImage]=useState('');
  const [consent,setConsent]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [siteKey,setSiteKey]=useState('');
  const [turnstileOpen,setTurnstileOpen]=useState(false);
  const stop=()=>{stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;};
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;stop();};},[]);
  useEffect(()=>{if(camera&&video.current)video.current.srcObject=stream.current;},[camera]);
  useEffect(()=>{if(!profile.textReviewConsentAccepted){stop();setCamera(false);setImage('');}},[profile.textReviewConsentAccepted]);
  useEffect(()=>{void api.getVerificationStatus().then(r=>setSiteKey(r.turnstileSiteKey||'')).catch(()=>setSiteKey(''));},[]);
  async function start(){
    if(!profile.textReviewConsentAccepted)return;
    setError('');setBusy(true);
    try{const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});
      if(!alive.current||!auditAllowed.current){media.getTracks().forEach(t=>t.stop());return;}stop();stream.current=media;setImage('');setConsent(false);setCamera(true);
    }catch{setError('Camera unavailable. Allow camera access and try again.');}
    finally{if(alive.current)setBusy(false);}
  }
  function capture(){
    const v=video.current;if(!v?.videoWidth){setError('Wait until the camera is ready.');return;}
    const c=document.createElement('canvas'),scale=Math.min(1,720/Math.max(v.videoHeight,v.videoWidth));c.width=Math.round(v.videoWidth*scale);c.height=Math.round(v.videoHeight*scale);
    c.getContext('2d')?.drawImage(v,0,0,c.width,c.height);setImage(c.toDataURL('image/jpeg',0.85));stop();setCamera(false);setError('');
  }
  function submit(){
    if(!image||!consent||busy)return;
    if(!siteKey){setError('Human verification is unavailable. Please retry later.');return;}
    setTurnstileOpen(true);
  }
  async function submitWithTurnstile(turnstileToken:string){
    if(!image||!consent||busy)return;
    setTurnstileOpen(false);
    setBusy(true);setError('');
    try{const r=await api.verifySelfie(gender,image,turnstileToken);setImage('');onSubmitted(r.profile);}
    catch(e){setError(e instanceof Error?e.message:'Upload failed.');}
    finally{if(alive.current)setBusy(false);}
  }
  if(!profile.textReviewConsentAccepted)return auditDeclined?<button type="button" onClick={()=>setAuditDeclined(false)} className="text-xs underline">Review audit policy before resubmitting</button>:<AuditConsent onAccepted={onSubmitted} onDecline={()=>setAuditDeclined(true)}/>;
  return <div className="mt-2 space-y-2">
    {camera&&<video ref={video} autoPlay playsInline muted className="max-h-44 w-full rounded-lg bg-black object-contain"/>}
    {image&&<img src={image} alt="Your new selfie preview" className="max-h-44 w-full rounded-lg object-contain"/>}
    {image&&<label className="block text-xs">Confirm public gender<select value={gender} onChange={e=>setGender(e.target.value as Gender)} className="mt-1 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] p-2">{GENDER_OPTIONS.map(g=><option key={g} value={g}>{genderLabel(g)}</option>)}</select></label>}
    {image&&<label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I consent to this selfie being privately stored for admin verification while my visitor account exists, subject to the privacy policy.</label>}
    {error&&<p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {!camera&&<button type="button" disabled={busy} onClick={()=>void start()} className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-line)] px-3 py-2 text-xs"><Camera className="h-4 w-4"/>{image?'Retake selfie':'Open camera'}</button>}
      {camera&&<button type="button" onClick={capture} className="rounded-lg bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white">Capture selfie</button>}
      {camera&&<button type="button" onClick={()=>{stop();setCamera(false);}} className="px-3 py-2 text-xs">Cancel camera</button>}
      {image&&<button type="button" disabled={!consent||busy} onClick={submit} className="rounded-lg bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">{busy?'Submitting…':'Retake & Submit Selfie'}</button>}
    </div>
    {turnstileOpen&&siteKey&&<TurnstileWidget siteKey={siteKey} onToken={token=>void submitWithTurnstile(token)} onError={message=>{setTurnstileOpen(false);setError(message);}}/>}
  </div>;
}
