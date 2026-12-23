import {useExperience} from '../lib/experience';
import { Menu, X, Settings, Shield } from 'lucide-react';
import { useState } from 'react';

export type AppView = 'landing' | 'verify' | 'chat' | 'friends' | 'admin';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView, anchor?: string) => void;
  onStartMatching: () => void;
  friendsCount: number;
  onPrivacy?:()=>void;
  onSettings?:()=>void;
}

export function Navbar({ currentView, onNavigate, onStartMatching, friendsCount, onPrivacy, onSettings }: NavbarProps) {
  const {t}=useExperience();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLink = (view: AppView, anchor?: string) => {
    setMobileOpen(false);
    onNavigate(view, anchor);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-line)] bg-[var(--color-canvas)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-2 px-3 sm:gap-6 sm:px-6">
        {/* Zone 1: Signature brand logo */}
        <button
          type="button"
          onClick={() => handleLink('landing')}
          aria-label="VibeMatch BD Home"
          className="inline-flex items-center shrink-0 hover:opacity-90 transition-opacity"
        >
          <img
            src="/assets/aistudio/VibeMatch_BD_Signature_Logo_3ec6d2fd.png"
            alt="VibeMatch BD"
            className="h-10 w-[150px] sm:h-14 sm:w-[240px] object-cover object-center mix-blend-lighten"
          />
        </button>

        {/* Zone 2: Concise single-line text nav links */}
        <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-[var(--color-ink-secondary)]">
          <button
            type="button"
            onClick={() => handleLink('landing')}
            className="whitespace-nowrap shrink-0 hover:text-[var(--color-ink)] transition-colors"
          >
            {t('Home')}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onStartMatching();
            }}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              currentView === 'chat' || currentView === 'verify'
                ? 'text-[var(--color-brand)] font-semibold'
                : 'hover:text-[var(--color-ink)]'
            }`}
          >
            {t('Live Chat')}
          </button>
          <button
            type="button"
            onClick={() => handleLink('friends')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              currentView === 'friends'
                ? 'text-[var(--color-brand)] font-semibold'
                : 'hover:text-[var(--color-ink)]'
            }`}
          >
            {t('Friends')}{friendsCount>0?` (${friendsCount})`:''}
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-2 shrink-0">
          {onPrivacy&&<button type="button" onClick={onPrivacy} aria-label="Privacy Settings" title="Privacy Settings" className="rounded-lg p-2 text-[var(--color-ink-secondary)] hover:text-[var(--color-ink)]"><Shield className="h-5 w-5"/></button>}
          {onSettings&&<button type="button" onClick={onSettings} aria-label={t('Settings')} title={t('Settings')} className="rounded-lg border border-[var(--color-line)] p-2 text-[var(--color-ink)]"><Settings className="h-5 w-5"/></button>}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onStartMatching();
            }}
            className="hidden lg:inline-flex items-center justify-center rounded-lg bg-[var(--color-brand)] px-4 py-2 text-sm font-medium text-white whitespace-nowrap shrink-0 hover:bg-[var(--color-brand-hover)] transition-colors"
          >
            {t('Start Chatting')}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex lg:hidden items-center justify-center rounded-lg p-2 text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-4 lg:hidden">
          <nav className="flex flex-col gap-1 text-sm font-medium text-[var(--color-ink-secondary)]">
            <button
              type="button"
              onClick={() => handleLink('landing')}
              className="py-2.5 text-left hover:text-[var(--color-ink)]"
            >
              {t('Home')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onStartMatching();
              }}
              className="py-2.5 text-left hover:text-[var(--color-ink)]"
            >
              {t('Live Chat')}
            </button>
            <button
              type="button"
              onClick={() => handleLink('friends')}
              className="py-2.5 text-left hover:text-[var(--color-ink)]"
            >
              {t('Friends')}{friendsCount>0?` (${friendsCount})`:''}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onStartMatching();
              }}
              className="mt-2 w-full rounded-lg bg-[var(--color-brand)] px-4 py-2.5 text-center text-sm font-medium text-white"
            >
              {t('Start Chatting')}
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
