import { Check, Copy, Download, Share2, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { copyToClipboard } from '../lib/formatters';

const PUBLIC_SHARED_URL = 'https://ais-pre-ycegbzsvsucjcmwfj7gla2-1052580452991.asia-east1.run.app';

interface InstallAppModalProps {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstall: () => Promise<boolean>;
  onClose: () => void;
}

export function getOfficialAppUrl(): string {
  if (typeof window === 'undefined') return PUBLIC_SHARED_URL;
  if (window.location.hostname.includes('ais-dev-')) return PUBLIC_SHARED_URL;
  return window.location.origin;
}

export function InstallAppModal({
  isInstallable,
  isInstalled,
  isIOS,
  onInstall,
  onClose,
}: InstallAppModalProps) {
  const [copied, setCopied] = useState(false);
  const [installing, setInstalling] = useState(false);
  const appUrl = getOfficialAppUrl();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function handleCopy() {
    const ok = await copyToClipboard(appUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleShare() {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'ROAST KILLAR — Free Fire Tournaments',
          text: 'Join Free Fire custom room tournaments and win prizes on ROAST KILLAR.',
          url: appUrl,
        });
        return;
      } catch {
        // User dismissed native share sheet — fall back gracefully
      }
    }
    await handleCopy();
  }

  async function handleInstallClick() {
    setInstalling(true);
    try {
      await onInstall();
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Download ROAST KILLAR App"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#12151B] border border-white/12 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="ROAST KILLAR app icon"
              className="w-11 h-11 rounded-xl border border-white/10 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold tracking-wide text-white leading-none">
                Download App
              </h2>
              <p className="text-xs text-slate-400 mt-1 truncate">
                Install ROAST KILLAR on Android, iOS, or Desktop
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
            aria-label="Close download modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Primary Install Action */}
          {isInstalled ? (
            <div className="px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-300 font-medium flex items-center gap-2.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>ROAST KILLAR is already installed on this device.</span>
            </div>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              disabled={installing}
              className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white transition-colors"
            >
              <Download className="w-4 h-4" />
              {installing ? 'Opening Installer...' : 'Install ROAST KILLAR Now'}
            </button>
          ) : (
            <div className="p-4 rounded-xl bg-[#0A0C0F] border border-white/[0.08] space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Smartphone className="w-4 h-4 text-[#FB923C]" />
                <span>{isIOS ? 'How to install on iPhone / iPad' : 'How to install on your phone'}</span>
              </div>
              {isIOS ? (
                <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>Open this link in Safari.</li>
                  <li>Tap the <strong>Share</strong> icon in the bottom toolbar.</li>
                  <li>Tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li>
                </ol>
              ) : (
                <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                  <li>Open this link in Google Chrome.</li>
                  <li>Tap the <strong>three-dot menu</strong> in the top-right corner.</li>
                  <li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                </ol>
              )}
            </div>
          )}

          {/* Shareable Official Download Link */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-300">Official App Link</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={appUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Official ROAST KILLAR app link"
                className="flex-1 min-w-0 px-3 py-2.5 text-xs font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-slate-200 truncate"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/12 text-white shrink-0 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => void handleShare()}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-lg border border-white/15 text-white hover:bg-white/[0.05] transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-[#FB923C]" />
              Share Link
            </button>
            <a
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/12 text-slate-200 transition-colors"
            >
              Open Direct Link
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
