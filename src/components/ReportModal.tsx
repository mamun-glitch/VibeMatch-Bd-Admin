import { AlertTriangle, X } from 'lucide-react';
import { useState } from 'react';
import type { ContextType } from '../../shared/types';
import { api } from '../lib/api';

interface ReportModalProps {
  open: boolean;
  reportedId: string;
  reportedHandle: string;
  contextType: ContextType;
  roomId?: string | null;
  onClose: () => void;
  onSubmitted: (blocked: boolean) => void;
}

const REASONS = [
  'Harassment or abusive language',
  'Attempted to share phone / social media',
  'Inappropriate or explicit behavior',
  'Spam, scam, or external link',
  'Suspected underage user',
  'Fake video / camera impersonation',
];

export function ReportModal({
  open,
  reportedId,
  reportedHandle,
  contextType,
  roomId,
  onClose,
  onSubmitted,
}: ReportModalProps) {
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.submitReport({
        reportedId,
        reason,
        details: details.trim(),
        contextType,
        roomId: roomId || null,
        alsoBlock,
      });
      setDetails('');
      onSubmitted(alsoBlock);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-[var(--color-danger)]" />
            <h2 className="font-display text-lg font-bold text-[var(--color-ink)]">
              Report {reportedHandle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="rounded-lg p-1.5 text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--color-ink-muted)]">Reason</label>
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2.5 text-sm text-[var(--color-ink)]"
            >
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--color-ink-muted)]">
              Additional context (optional)
            </label>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={3}
              maxLength={600}
              placeholder="Briefly describe what happened…"
              className="mt-1.5 w-full rounded-lg border border-[var(--color-line-strong)] bg-[var(--color-canvas)] px-3 py-2 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)]"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-[var(--color-ink-secondary)]">
            <input
              type="checkbox"
              checked={alsoBlock}
              onChange={(e) => setAlsoBlock(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--color-danger)]"
            />
            <span>Also block this person from matching with me again</span>
          </label>

          {error && <p className="text-xs text-[var(--color-danger)]">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--color-line)] px-4 py-2 text-sm font-medium text-[var(--color-ink-secondary)] hover:bg-[var(--color-surface-muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[var(--color-danger)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? 'Submitting…' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
