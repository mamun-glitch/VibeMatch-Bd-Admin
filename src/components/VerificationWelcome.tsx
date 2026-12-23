import {useExperience} from '../lib/experience';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { VisitorPublicProfile } from '../../shared/types';

export function VerificationWelcome({profile,onContinue}:{profile:VisitorPublicProfile;onContinue:()=>void}){
  const {t}=useExperience();
  const reduceMotion=useReducedMotion();
  const initial=(y:number)=>reduceMotion?false:{opacity:0,y};
  return <motion.div initial={reduceMotion?false:{opacity:0}} animate={{opacity:1}} transition={{duration:0.35}} className="fixed inset-0 z-[95] flex min-h-0 items-center justify-center overflow-y-auto bg-[#030b07] px-5 py-8 text-white" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,rgba(28,150,81,0.24),transparent_60%),radial-gradient(ellipse_at_95%_90%,rgba(190,32,43,0.11),transparent_50%)]"/>
    <motion.div initial={initial(20)} animate={{opacity:1,y:0}} transition={{duration:0.65,ease:'easeOut'}} className="relative my-auto w-full max-w-xl text-center">
      <motion.div initial={reduceMotion?false:{opacity:0,scale:0.9}} animate={{opacity:1,scale:1}} transition={{duration:0.8,ease:'easeOut'}} className="mx-auto max-w-lg overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_0_70px_rgba(34,197,94,0.14)]">
        <img className="w-full object-contain" src="/assets/aistudio/VibeMatch_BD_Signature_Logo_3ec6d2fd.png" alt="VibeMatch BD"/>
      </motion.div>
      <motion.div initial={initial(10)} animate={{opacity:1,y:0}} transition={{duration:0.45,delay:reduceMotion?0:0.18}} className="mx-auto mt-6 inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-4 py-2 text-xs font-semibold tracking-wide text-emerald-200"><ShieldCheck className="h-4 w-4"/> {t("Admin approved")}</motion.div>
      <motion.h1 id="welcome-title" initial={initial(14)} animate={{opacity:1,y:0}} transition={{duration:0.6,delay:reduceMotion?0:0.27}} className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">Welcome, <span className="break-words text-emerald-300">{profile.displayHandle}</span></motion.h1>
      <p className="mt-3 text-sm leading-relaxed text-white/75 sm:text-base">{t("Your review is complete. You can now start chatting with other approved members.")}</p>
      <button autoFocus onClick={onContinue} className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-7 py-3.5 text-sm font-bold text-[#062211] shadow-[0_8px_40px_rgba(34,197,94,0.25)] hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-200">{t("Enter VibeMatch BD")} <ArrowRight className="h-4 w-4"/></button>
      <div className="mt-8 border-t border-white/10 pt-5">
        <p className="text-xs uppercase tracking-[0.23em] text-white/65">Developed By</p>
        <p className="mt-1 font-serif text-2xl font-semibold italic text-[#fff3d2] sm:text-3xl">Pranto Sarder</p>
      </div>
    </motion.div>
  </motion.div>;
}
