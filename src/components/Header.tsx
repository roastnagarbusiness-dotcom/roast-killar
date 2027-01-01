import { Coins, Download, Menu, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { formatCoins } from '../lib/formatters';
import { AppLogo } from './AppLogo';

export type ActiveView = 'tournaments' | 'my-matches' | 'wallet' | 'command';

interface HeaderProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onOpenSupport: () => void;
  onOpenDeposit: () => void;
  showDownloadApp?: boolean;
  onDownloadApp?: () => void;
  pendingDepositCount?: number;
}

export function Header({
  activeView,
  onNavigate,
  onOpenSupport,
  onOpenDeposit,
  showDownloadApp = false,
  onDownloadApp,
  pendingDepositCount = 0,
}: HeaderProps) {
  const { user, profile, isAdmin, signingIn, signInWithGoogle, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'tournaments', label: 'Tournaments' },
    { id: 'my-matches', label: 'My Matches' },
    { id: 'wallet', label: 'Wallet' },
  ];
  if (isAdmin) {
    navItems.push({ id: 'command', label: 'COMMAND' });
  }

  function handleSelect(view: ActiveView) {
    onNavigate(view);
    setMobileOpen(false);
  }

  return (
    <header className="sticky top-0 z-40 h-16 bg-[#0A0C0F]/92 backdrop-blur-md border-b border-white/[0.08]">
      <div className="max-w-[1280px] mx-auto h-full px-3.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-6 lg:gap-8">
        {/* Zone 1: Official app logo (no separate text wordmark) */}
        <button
          type="button"
          onClick={() => handleSelect('tournaments')}
          aria-label="ROAST KILLAR Home"
          className="inline-flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] transition-transform hover:scale-105 shrink-0"
        >
          <AppLogo
            alt="ROAST KILLAR"
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full object-cover border border-red-500/40 shadow-[0_0_12px_rgba(239,68,68,0.28)] shrink-0"
          />
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`relative py-1 inline-flex items-center gap-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <span>{item.label}</span>
                {item.id === 'command' && pendingDepositCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-mono-num font-bold rounded-full bg-[#F97316] text-white">
                    {pendingDepositCount}
                  </span>
                )}
                {isActive && (
                  <span
                    className="absolute left-0 right-0 -bottom-[21px] h-[2px] bg-[#F97316]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onOpenSupport()}
            className="py-1 text-sm font-medium text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Support
          </button>
        </nav>

        {/* Zone 3: Download App + Live coin balance badge + primary action */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {showDownloadApp && onDownloadApp && (
            <button
              type="button"
              onClick={onDownloadApp}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-extrabold rounded-lg bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-[#0A0C0F] shadow-[0_0_14px_rgba(251,191,36,0.35)] transition-all whitespace-nowrap shrink-0"
              aria-label="Download App"
              title="Install ROAST KILLAR app on your device"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span className="hidden sm:inline">Download App</span>
              <span className="sm:hidden">App</span>
            </button>
          )}
          {user && profile ? (
            <>
              <button
                type="button"
                onClick={onOpenDeposit}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Money
              </button>
              <button
                type="button"
                onClick={() => handleSelect('wallet')}
                className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-bold rounded-full bg-[#1C1608] hover:bg-[#271F0A] border border-amber-400/50 hover:border-amber-300/80 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.2)] transition-colors whitespace-nowrap shrink-0 tabular-nums"
                title="Open Coin Wallet"
                aria-label={`Wallet balance: ${formatCoins(profile.walletBalance)} Coins`}
              >
                <span className="inline-flex items-center justify-center w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-gradient-to-br from-yellow-300 via-amber-400 to-yellow-600 text-[#1C1400] shadow-inner shrink-0">
                  <Coins className="w-2.5 h-2.5 sm:w-3 sm:h-3 stroke-[2.5]" />
                </span>
                <span className="font-mono-num">
                  {formatCoins(profile.walletBalance)} Coins
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signingIn}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0"
            >
              {signingIn ? 'Signing in...' : 'Sign In'}
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={() => void logout()}
              className="hidden lg:inline-flex items-center text-xs font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Sign Out
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-200 hover:bg-white/5 transition-colors"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="md:hidden bg-[#0F1218] border-b border-white/10 px-4 py-4 space-y-2 shadow-xl">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                activeView === item.id
                  ? 'bg-[#F97316]/15 text-[#FB923C]'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span>{item.label}</span>
              {item.id === 'command' && pendingDepositCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-mono-num font-bold rounded-full bg-[#F97316] text-white">
                  {pendingDepositCount}
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenSupport();
            }}
            className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white transition-colors"
          >
            Support / Help & Contact
          </button>
          {showDownloadApp && onDownloadApp && (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onDownloadApp();
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-extrabold rounded-lg bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-[#0A0C0F] shadow-lg"
            >
              <Download className="w-4 h-4 stroke-[2.5]" />
              Download App
            </button>
          )}
          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
            {user && profile ? (
              <div className="w-full space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onOpenDeposit();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
                >
                  <Plus className="w-4 h-4" />
                  Add Money / Deposit
                </button>
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleSelect('wallet')}
                    className="text-sm font-mono-num text-[#FB923C] font-semibold"
                  >
                    {formatCoins(profile.walletBalance)} Coins
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      void logout();
                    }}
                    className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-white"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void signInWithGoogle();
                }}
                disabled={signingIn}
                className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
              >
                {signingIn ? 'Signing in...' : 'Sign In with Google'}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
