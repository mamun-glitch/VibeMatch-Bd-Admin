import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import type { PublicStats } from '../lib/api';
import type { CountryInfo } from '../../shared/types';

interface LandingViewProps {
  stats: PublicStats | null;
  country: CountryInfo | null;
  verified: boolean;
  onStartMatching: () => void;
}

const RIVER_BG_IMG = '/assets/aistudio/Golden_Sunset_Over_Bangladesh_River_d8905546.png';

const easeOutExpo = [0.16, 1, 0.3, 1] as const;

export function LandingView({ onStartMatching }: LandingViewProps) {
  return (
    <main className="relative flex h-dvh w-full flex-col justify-between overflow-hidden bg-[#0a4430] text-white">
      {/* Full-bleed clean golden sunset Bangladesh river background */}
      <motion.div
        aria-hidden="true"
        initial={{ scale: 1.035 }}
        animate={{ scale: 1 }}
        transition={{ duration: 1.6, ease: easeOutExpo }}
        className="pointer-events-none absolute inset-0 select-none"
      >
        <img
          src={RIVER_BG_IMG}
          alt=""
          className="h-full w-full object-cover object-[62%_50%]"
        />
      </motion.div>

      {/* Light, classy translucent emerald veil on the left so trees and river stay visible */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(7,58,40,0.72)_0%,rgba(9,70,48,0.52)_34%,rgba(11,76,52,0.18)_58%,rgba(11,76,52,0)_76%)]"
      />
      {/* Gentle vertical framing scrim for crisp top logo and bottom credit legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(5,42,29,0.34)_0%,rgba(5,42,29,0)_22%,rgba(5,42,29,0)_78%,rgba(5,42,29,0.44)_100%)]"
      />
      {/* Balanced readability veil on narrow mobile viewports */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#073a28]/45 md:hidden"
      />

      {/* Top-left brand mark */}
      <motion.header
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.65, ease: easeOutExpo }}
        className="relative z-10 px-7 pt-7 sm:px-12 sm:pt-9 lg:px-14 lg:pt-10"
      >
        <div className="inline-flex items-center gap-2 select-none drop-shadow-[0_2px_12px_rgba(0,0,0,0.4)]">
          <span className="font-display text-[23px] font-bold italic tracking-[-0.025em] sm:text-[27px]">
            <span className="text-white">VibeMatch</span>{' '}
            <span className="text-[#45de84]">BD</span>
          </span>
          <span
            aria-hidden="true"
            className="inline-block h-4 w-4 rounded-full bg-[#f0262d] shadow-[0_2px_10px_rgba(240,38,45,0.45)] sm:h-[18px] sm:w-[18px]"
          />
        </div>
      </motion.header>

      {/* Main left-aligned hero content with modern staggered text reveals */}
      <section
        aria-label="VibeMatch BD"
        className="relative z-10 flex max-w-2xl flex-col items-start px-7 sm:px-12 lg:px-14"
      >
        <h1 className="text-[clamp(2.4rem,5vw,4.25rem)] leading-[1.06] tracking-[-0.028em]">
          <span className="block overflow-hidden pb-1">
            <motion.span
              initial={{ y: '105%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.72, delay: 0.08, ease: easeOutExpo }}
              className="block font-display font-semibold text-white drop-shadow-[0_4px_22px_rgba(0,0,0,0.35)]"
            >
              Meet as strangers.
            </motion.span>
          </span>
          <span className="block overflow-hidden pb-2 -mt-1">
            <motion.span
              initial={{ y: '105%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.78, delay: 0.2, ease: easeOutExpo }}
              className="block bg-gradient-to-r from-[#fff8e6] via-[#ffe5aa] to-[#f4ca75] bg-clip-text font-serif italic font-semibold text-transparent drop-shadow-[0_6px_22px_rgba(0,0,0,0.38)]"
            >
              Stay as friends.
            </motion.span>
          </span>
        </h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.36, ease: easeOutExpo }}
          className="mt-4 max-w-[400px] text-[15px] leading-[1.52] text-white/95 drop-shadow-[0_2px_14px_rgba(0,0,0,0.45)] sm:text-[17px]"
        >
          Connect with Bangladeshis worldwide through text, voice and video.
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.48, ease: easeOutExpo }}
          className="mt-7"
        >
          <button
            type="button"
            onClick={onStartMatching}
            className="group inline-flex items-center justify-center gap-2.5 rounded-2xl border border-white/25 bg-gradient-to-r from-[#16bd5e] to-[#0fa252] px-9 py-4 font-display text-[17px] font-semibold tracking-[0.01em] text-white shadow-[0_14px_34px_-10px_rgba(0,0,0,0.5)] transition-all duration-200 hover:-translate-y-0.5 hover:brightness-105 sm:px-11 sm:text-[18px]"
          >
            <span>Start Chatting</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1 sm:h-5 sm:w-5" />
          </button>
        </motion.div>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.62, ease: easeOutExpo }}
          className="mt-5 text-[13px] font-medium text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)] sm:text-[15px]"
        >
          18+ <span className="mx-1.5 opacity-75">•</span> No registration required
        </motion.p>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.72, ease: easeOutExpo }}
          className="mt-2 font-serif text-[13px] italic text-[#f8eed2]/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)] sm:text-[15px]"
        >
          Respectful conversations. No contact sharing.
        </motion.p>
      </section>

      {/* Bottom-left developer credit */}
      <motion.footer
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.7, delay: 0.8, ease: easeOutExpo }}
        className="relative z-10 px-7 pb-6 sm:px-12 sm:pb-8 lg:px-14 lg:pb-9"
      >
        <p className="text-[13px] text-white/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)] sm:text-[14px]">
          <span>Developed By </span>
          <span className="font-serif italic font-semibold text-[#fff3d2]">
            Pranto Sarder
          </span>
        </p>
      </motion.footer>
    </main>
  );
}
