import { useEffect, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { LiveReviewStatus } from '../../shared/types';
import { api } from '../lib/api';

export function LiveReviewConsent({roomId,event}:{roomId:string;event:{roomId:string;review:LiveReviewStatus|null}|null}){
  const [review,setReview]=useState<LiveReviewStatus|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const generation=useRef(0);
  useEffect(()=>{
    let alive=true;
    const poll=async()=>{const version=generation.current;try{const r=await api.getLiveReview(roomId);if(alive&&version===generation.current)setReview(r.review);}catch{/* Retain warning until a successful update or room end. */}};
    void poll();const interval=window.setInterval(()=>void poll(),4000);
    return()=>{alive=false;clearInterval(interval);};
  },[roomId]);
  useEffect(()=>{if(event?.roomId===roomId){generation.current++;setReview(event.review);}},[event,roomId]);
  async function answer(){
    if(!review||busy)return;
    generation.current++;setBusy(true);setError('');
    try{const r=await api.respondLiveReview(roomId,review.id,'stop');generation.current++;setReview(r.review);}
    catch(e){setError(e instanceof Error?e.message:'Unable to update review. Try again.');}
    finally{setBusy(false);}
  }
  if(!review||review.state!=='active')return null;
  return <section role="status" className="mx-auto mt-4 max-w-6xl rounded-xl border border-[#94434a] bg-[#451a1d] p-4 text-[#fff0f0]">
    <div className="flex items-start gap-3"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#ffbfc4]"/><div className="min-w-0 flex-1">
      <h2 className="font-semibold">VibeMatch Safety Audit · Live text review active</h2>
      <p className="mt-1 text-sm text-[#ffd3d6]">An authorized administrator is reviewing new text under the policy both members accepted before matching. The review lasts up to ten minutes or until stopped. Earlier messages, camera and microphone are not shared.</p>
      {error&&<p role="alert" className="mt-2 text-xs text-white">{error}</p>}
      <button disabled={busy} onClick={()=>void answer()} className="mt-3 rounded-lg border border-[#c16b71] px-4 py-2 text-sm font-semibold disabled:opacity-50">Stop admin review</button>
    </div></div>
  </section>;
}
