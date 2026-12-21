import { GENDER_OPTIONS, genderLabel, type Gender } from '../../shared/types';
import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ManualVerificationRequest } from '../../shared/types';
import { api } from '../lib/api';

export function InboxSelfieReview({user,review,onReviewed}:{user:User;review:ManualVerificationRequest;onReviewed:()=>void}){
  const [url,setUrl]=useState('');
  const [gender,setGender]=useState<Gender>(review.gender);
  const [name,setName]=useState(review.displayHandle);
  const [age,setAge]=useState(false);
  const [reason,setReason]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
  async function view(){
    setBusy(true);setError('');
    try{const result=await api.fetchVisitorPhotoBlob(await user.getIdToken(),review.visitorId,review.requestId);
      if(!alive.current){if(result)URL.revokeObjectURL(result);return;}if(!result)throw Error('Photo unavailable. Refresh the inbox.');setUrl(result);
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'Photo unavailable');}
    finally{if(alive.current)setBusy(false);}
  }
  async function action(kind:'approve'|'reject'){
    setBusy(true);setError('');
    try{await api.reviewVerification(await user.getIdToken(),review.visitorId,{requestId:review.requestId,action:kind,ageAssuranceConfirmed:age,reason:reason.trim(),displayName:kind==='approve'?name.trim():undefined,gender:kind==='approve'?gender:undefined});onReviewed();}
    catch(e){if(alive.current)setError(e instanceof Error?e.message:'Review failed.');}
    finally{if(alive.current)setBusy(false);}
  }
  return <div className="space-y-2 rounded-lg border border-[var(--color-brand)]/40 bg-[var(--color-surface)] p-3 text-sm">
    <p className="font-semibold">Private selfie · {review.status==='pending'?'Awaiting review':'Verified'}</p>
    {url?<img src={url} alt="Visitor verification selfie" className="max-h-56 rounded-lg object-contain"/>:<button disabled={busy} onClick={()=>void view()} className="rounded-md border border-[var(--color-line)] px-3 py-2 text-xs">View selfie</button>}
    {review.status==='pending'&&<>
      <label className="block text-xs">Assign display name<input value={name} onChange={e=>setName(e.target.value)} maxLength={32} className="mt-1 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] p-2"/></label>
      <label className="block text-xs">Public gender (declared: {genderLabel(review.declaredGender||review.gender)})<select value={gender} onChange={e=>setGender(e.target.value as Gender)} className="mt-1 w-full rounded border border-[var(--color-line)] bg-[var(--color-canvas)] p-2">{GENDER_OPTIONS.map(g=><option key={g} value={g}>{genderLabel(g)}</option>)}</select><span>Confirm privately before changing; use Prefer not to say if uncertain.</span></label>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={age} onChange={e=>setAge(e.target.checked)}/>I have independently confirmed the visitor is 18+ through appropriate age assurance. Appearance alone is not proof.</label>
      <input value={reason} onChange={e=>setReason(e.target.value)} placeholder="Review reason (required for rejection)" maxLength={500} className="w-full rounded-md border border-[var(--color-line)] bg-[var(--color-canvas)] p-2 text-xs"/>
      <div className="flex gap-2"><button disabled={busy||!url||!age||!name.trim()} onClick={()=>void action('approve')} className="rounded-md bg-[var(--color-brand)] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Approve & assign name</button><button disabled={busy||reason.trim().length<3} onClick={()=>void action('reject')} className="rounded-md border border-[var(--color-danger)]/50 px-3 py-2 text-xs text-[var(--color-danger)] disabled:opacity-40">Reject</button></div>
    </>}
    {error&&<p className="text-xs text-[var(--color-danger)]">{error}</p>}
  </div>;
}
