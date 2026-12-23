import { Check, Copy, Mail, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { copyToClipboard } from '../lib/formatters';

export const SUPPORT_EMAIL = 'roastnagar.business@gmail.com';

interface SupportModalProps {
  onClose: () => void;
}

export function SupportModal({ onClose }: SupportModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleCopy() {
    const ok = await copyToClipboard(SUPPORT_EMAIL);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Help and Support"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#12151B] border border-white/12 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-bold tracking-wide text-white leading-none">
              Help & Support
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Questions about matches, deposits, or withdrawals?
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
            aria-label="Close support modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-sm text-slate-300 leading-relaxed">
            Reach out to the ROAST KILLAR team using our official support email below. Please
            include your Free Fire UID, match title, or 12-digit UTR for faster help.
          </p>

          <div className="p-4 rounded-xl bg-[#0A0C0F] border border-white/10 space-y-1">
            <p className="text-[11px] text-slate-400">Official Support Email</p>
            <p className="font-mono-num text-sm sm:text-base font-semibold text-white break-all">
              {SUPPORT_EMAIL}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('ROAST KILLAR Support Request')}`}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white transition-colors whitespace-nowrap"
            >
              <Mail className="w-4 h-4" />
              Send Email
            </a>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/12 text-white transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-[#FB923C]" />
                  Copy Email
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
