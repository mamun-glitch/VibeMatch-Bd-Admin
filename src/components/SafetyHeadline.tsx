import {useExperience} from '../lib/experience';
import { AdvertisementTicker } from './AdvertisementTicker';
import { useState } from 'react';
import { Pause, Play, ShieldAlert } from 'lucide-react';

export const SAFETY_WARNING="You are chatting with a stranger. Do not trust anyone easily. Never share personal details, phone numbers, passwords or financial information. Do not arrange in-person meetings through this platform. VibeMatch BD cannot guarantee anyone’s identity or safety. Report or block suspicious behaviour.";

export function SafetyHeadline(){
  const {language}=useExperience();
  const warning=language==='bn'?'আপনি একজন অপরিচিত ব্যক্তির সঙ্গে চ্যাট করছেন। সহজে কাউকে বিশ্বাস করবেন না। ব্যক্তিগত তথ্য, ফোন নম্বর, পাসওয়ার্ড বা আর্থিক তথ্য কখনো শেয়ার করবেন না। এই প্ল্যাটফর্মের মাধ্যমে সরাসরি দেখা করার আয়োজন করবেন না। VibeMatch BD কারও পরিচয় বা নিরাপত্তার নিশ্চয়তা দিতে পারে না। সন্দেহজনক আচরণ রিপোর্ট বা ব্লক করুন।':SAFETY_WARNING;
  const [paused,setPaused]=useState(false);
  return <div className="sticky top-[72px] z-30"><aside aria-label="Safety reminder" className="vibe-safety-headline flex items-center gap-3 border-b border-red-500/40 bg-[#471d23] px-4 py-2 text-red-100">
    <ShieldAlert className="h-5 w-5 shrink-0 text-red-400" aria-hidden="true"/>
    <span className="sr-only">{warning}</span>
    <div className={'vibe-safety-viewport min-w-0 flex-1'+(paused?' vibe-safety-paused':'')} aria-hidden="true">
      <div className="vibe-safety-track text-xs font-medium sm:text-sm">
        <span className="vibe-safety-copy">{warning}</span><span className="vibe-safety-copy">{warning}</span>
      </div>
    </div>
    <button type="button" onClick={()=>setPaused(v=>!v)} className="vibe-safety-toggle shrink-0 rounded border border-red-400/40 px-2 py-1" aria-label={paused?'Resume safety headline':'Pause safety headline'} title={paused?'Resume':'Pause'}>{paused?<Play className="h-3.5 w-3.5"/>:<Pause className="h-3.5 w-3.5"/>}</button>
  </aside><AdvertisementTicker compact/></div>;
}
