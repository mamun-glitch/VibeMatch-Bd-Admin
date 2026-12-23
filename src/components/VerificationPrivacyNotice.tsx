import { useEffect } from 'react';
import { ShieldCheck, X } from 'lucide-react';

export const VERIFICATION_PRIVACY_NOTICE='Your selfie is stored encrypted and processed locally by an automated face/quality detector and accessible only to authorized administrators. Approved selfies are kept while your visitor account exists. Rejected or expired submissions are deleted. To request deletion of your visitor account and selfie, contact the platform administrator. Limited backup copies may expire later. No automated identity matching or gender estimation is used. Local face detection checks whether a clear face is visible. A selfie alone cannot establish age, liveness or gender. Your gender is self-declared. You may choose Prefer not to say; administrators can correct or hide your public gender after clarification.';

export function VerificationPrivacyNotice({onClose}:{onClose:()=>void}){
  useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[onClose]);
  return <div role="dialog" aria-modal="true" aria-labelledby="verification-privacy-title" className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
    <section className="w-full max-w-lg max-h-[85dvh] overflow-auto rounded-2xl border border-white/15 bg-[#0d1713] p-6 shadow-2xl text-white">
      <header className="flex items-center gap-3"><ShieldCheck className="h-7 w-7 shrink-0 text-emerald-400"/><h2 id="verification-privacy-title" className="flex-1 text-lg font-semibold">Private verification selfie</h2><button autoFocus onClick={onClose} aria-label="Close privacy notice" className="rounded-lg p-2 hover:bg-white/10"><X className="h-5 w-5"/></button></header>
      <p className="mt-5 text-sm leading-7 text-emerald-50/85">{VERIFICATION_PRIVACY_NOTICE}</p>
      <button onClick={onClose} className="mt-6 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold">Understood</button>
    </section>
  </div>;
}
