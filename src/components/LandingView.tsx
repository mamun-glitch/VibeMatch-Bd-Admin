import {useExperience} from '../lib/experience';
import {Settings} from 'lucide-react';
import { ArrowRight, Facebook, Instagram, Mail, MessageCircle, Mic, Video } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { PublicStats } from '../lib/api';
import type { CountryInfo } from '../../shared/types';
import './LandingView.css';

interface LandingViewProps {
  stats: PublicStats | null;
  country: CountryInfo | null;
  verified: boolean;
  onStartMatching: () => void;
  sessionStatus?:'loading'|'retrying'|'ready';
  entryBlocked?:boolean;
  onSettings?:()=>void;
}

// Fixed positions keep the decorative field stable between renders.
const sparks = [
  [53, 29], [61, 17], [73, 9], [89, 12], [96, 26],
  [59, 58], [84, 28], [91, 43], [82, 63], [72, 76],
  [65, 85], [96, 70], [54, 74], [87, 82], [78, 48],
  [45, 67], [99, 50], [90, 93], [68, 41], [82, 15],
  [99, 8], [75, 59], [57, 91], [95, 88],
];

export function LandingView(props: LandingViewProps) {
  const {t}=useExperience();
  return <LandingContent {...props} translate={t}/>;
}
export function LandingContent({ onStartMatching,verified,sessionStatus='ready',entryBlocked=false,onSettings,translate:t=(v:string)=>v }: LandingViewProps&{translate?:(v:string)=>string}) {
  return (
    <main className="vm-home">
      <div className="vm-network" aria-hidden="true">
        <div className="vm-dot-field vm-dot-field--upper" />
        <div className="vm-dot-field vm-dot-field--lower" />
        <div className="vm-network-arc vm-network-arc--one" />
        <div className="vm-network-arc vm-network-arc--two" />
        <div className="vm-network-arc vm-network-arc--three" />
        {sparks.map(([x, y], i) => (
          <span key={i} className="vm-spark" style={{ left: x + '%', top: y + '%', '--delay': (-i * 0.61) + 's', '--duration': (4 + i % 5) + 's' } as CSSProperties} />
        ))}
      </div>

      <header className="vm-home-header">
        <div className="vm-signature">
          <img src="/assets/brand/vibematch-signature.webp" alt="VibeMatch BD" width={2048} height={682} fetchPriority="high" draggable={false} />
        </div>
        {onSettings&&<button type="button" onClick={onSettings} aria-label={t('Settings')} className="inline-flex items-center gap-2 rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-surface)] p-2 text-sm text-[var(--color-ink)]"><Settings size={19}/><span className="hidden sm:inline">{t('Settings')}</span></button>}
      </header>

      <section className="vm-hero" aria-label="Welcome to VibeMatch BD">
        <div className="vm-hero-copy">
          <h1>{t('Meet as strangers.')}<em>{t('Stay as friends.')}</em></h1>
          <p className="vm-hero-description">{t('Connect with Bangladeshis worldwide through text, voice and video.')}</p>
          <button type="button" className="vm-start" disabled={entryBlocked||sessionStatus!=='ready'} onClick={onStartMatching}>
            <span>{t(sessionStatus==='loading'?'Checking access…':sessionStatus==='retrying'?'Reconnecting…':verified?'Enter Chat':'Get Started')}</span><ArrowRight aria-hidden="true" />
          </button>
          <ul className="vm-entry-requirements" aria-label="Entry requirements">
            <li>{t('18+ only')}</li>
            <li>{t(verified?'Verified access':'Verification required')}</li>
            <li>{t('No account registration')}</li>
          </ul>
        </div>

        <div className="vm-hero-visual">
          <div className="vm-orbit-stage" aria-hidden="true">
            <div className="vm-halo" />
            <div className="vm-orbit vm-orbit--outer"><span /><span /></div>
            <div className="vm-orbit vm-orbit--tilt"><span /><span /></div>
            <div className="vm-orbit vm-orbit--reverse"><span /></div>
            <div className="vm-hover-shadow" />
            <div className="vm-floating-mark">
              <img src="/assets/brand/vibematch-monogram.webp" alt="" width={1254} height={1254} draggable={false} />
            </div>
          </div>
          <ul className="vm-feature-list" aria-label="Platform features">
            <li><MessageCircle aria-hidden="true" /><span>{t('Text chat')}</span></li>
            <li><Mic aria-hidden="true" /><span>{t('Voice calls')}</span></li>
            <li><Video aria-hidden="true" /><span>{t('Video calls')}</span></li>
          </ul>
        </div>
      </section>

      <footer className="vm-home-footer">
        <div className="vm-social-links">
          <a href="https://www.instagram.com/teamvibex52/" target="_blank" rel="noopener noreferrer" aria-label="Team VibeX 52 on Instagram (opens in a new tab)">
            <Instagram aria-hidden="true" /><span>@teamvibex52</span>
          </a>
          <a href="https://www.facebook.com/TeamVibeX52" target="_blank" rel="noopener noreferrer" aria-label="Team VibeX 52 on Facebook (opens in a new tab)">
            <Facebook aria-hidden="true" /><span>TeamVibeX52</span>
          </a>
          <a className="vm-enquiry" href="mailto:teamvibex52@gmail.com">
            <Mail aria-hidden="true" /><span><span className="vm-contact-label">{t('For any enquiries, contact:')}</span> teamvibex52@gmail.com</span>
          </a>
        </div>
        <p className="vm-powered">{t('Powered by')} <strong>Team VibeX 52</strong></p>
      </footer>
    </main>
  );
}
