import { CheckCircle2, Coins, Download, Search, Share2, ShieldCheck, Users, WifiOff, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BATTLEGROUND_MODES,
  HERO_BANNER_URL,
  PublicStats,
  ROOM_UNLOCK_WINDOW_MS,
  Registration,
  Tournament,
  TournamentMode,
} from './types';
import {
  DepositSubmitResult,
  collectDepositCoinsAtomic,
  fetchPlayerRegistration,
  fetchTournaments,
  fetchWalletTransactions,
  incrementAppDownloads,
  subscribeActiveUsersCount,
  subscribePendingDepositCount,
  subscribePublicStats,
  subscribeTournaments,
  upsertActiveSession,
} from './lib/db';
import { extractFriendlyError } from './lib/firebase';
import { copyToClipboard, formatCoins, makeSafeId } from './lib/formatters';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppConfigProvider } from './context/AppConfigContext';
import { AppLogo } from './components/AppLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ActiveView, Header } from './components/Header';
import { TournamentCard } from './components/TournamentCard';
import { MyMatchesView } from './components/MyMatchesView';
import { WalletView } from './components/WalletView';
import { AdminCommandPanel } from './components/AdminCommandPanel';
import {
  DepositModal,
  JoinMatchModal,
  LeaderboardModal,
  MatchReadyAlertModal,
  RoomCredentialsModal,
  RulesModal,
  WithdrawModal,
  WithdrawSubmittedInfo,
} from './components/Modals';
import { InstallAppModal, OFFICIAL_APP_URL } from './components/InstallAppModal';
import { SupportModal } from './components/SupportModal';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';

const MATCH_READY_MESSAGE =
  'ROAST KILLAR App: Your Match is Ready in 5 Minutes! Open the app now to see Custom Room ID & Password.';

function triggerMatchReadyDeviceAlert(tournament: Tournament) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([300, 150, 300, 150, 500]);
    }
  } catch {
    // Ignore unsupported vibration
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const notes = [659.25, 880, 1174.66];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.14;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 900);
    }
  } catch {
    // Ignore audio restrictions before user gesture
  }

  try {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      new Notification('ROAST KILLAR App — Match Ready!', {
        body: `${MATCH_READY_MESSAGE} (${tournament.title})`,
        tag: `rk-match-ready-${tournament.id}`,
        renotify: true,
      } as NotificationOptions);
    }
  } catch {
    // Ignore browser notification restrictions
  }
}

function triggerUserCoinCollectAlert(deposit: DepositSubmitResult) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // Ignore unsupported vibration
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const notes = [783.99, 1046.5, 1318.51];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.1;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 800);
    }
  } catch {
    // Ignore audio restrictions before user gesture
  }

  const showNotif = () => {
    try {
      new Notification('Your Coin Collect!', {
        body: `Your QR payment of ₹${formatCoins(deposit.amount)} is verified. Tap Accept to add ${formatCoins(deposit.amount)} Coins to your account.`,
        tag: `rk-collect-${deposit.depositId}`,
        renotify: true,
        vibrate: [200, 100, 200],
      } as NotificationOptions);
    } catch {
      // Ignore browser notification restrictions
    }
  };

  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        showNotif();
      } else if (Notification.permission === 'default') {
        void Notification.requestPermission()
          .then((perm) => {
            if (perm === 'granted') showNotif();
          })
          .catch(() => {});
      }
    }
  } catch {
    // Ignore permission errors
  }
}

function ArenaShell() {
  const { user, profile, isAdmin, authReady, authError, signInWithGoogle, clearAuthError } =
    useAuth();

  const [activeView, setActiveView] = useState<ActiveView>('tournaments');
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loadingTournaments, setLoadingTournaments] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [registrationsByTid, setRegistrationsByTid] = useState<Record<string, Registration>>({});
  const [loadingRegs, setLoadingRegs] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'live' | 'completed'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | TournamentMode>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal state
  const [rulesTarget, setRulesTarget] = useState<Tournament | null>(null);
  const [joinTarget, setJoinTarget] = useState<Tournament | null>(null);
  const [roomTarget, setRoomTarget] = useState<Tournament | null>(null);
  const [resultsTarget, setResultsTarget] = useState<Tournament | null>(null);
  const [depositOpen, setDepositOpen] = useState(false);
  const [depositSuccess, setDepositSuccess] = useState<DepositSubmitResult | null>(null);
  const [collectingCoins, setCollectingCoins] = useState(false);
  const [collectError, setCollectError] = useState('');
  const [collectedInfo, setCollectedInfo] = useState<{
    amount: number;
    newBalance: number;
    paymentApp: string;
  } | null>(null);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawSuccess, setWithdrawSuccess] = useState<WithdrawSubmittedInfo | null>(null);
  const [installOpen, setInstallOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [matchReadyAlert, setMatchReadyAlert] = useState<{
    tournament: Tournament;
    reason: 'published' | '5min';
  } | null>(null);
  const seenAlertKeysRef = useRef<Set<string>>(new Set());

  const pwa = usePWAInstall();
  const isOnline = useOnlineStatus();

  const [toast, setToast] = useState<string | null>(null);
  const [walletRefreshSignal, setWalletRefreshSignal] = useState(0);
  const [pendingDepositCount, setPendingDepositCount] = useState(0);
  const [publicStats, setPublicStats] = useState<PublicStats>({
    registeredUsers: 0,
    appDownloads: 0,
    updatedAt: null,
  });
  const [activeUsersOnline, setActiveUsersOnline] = useState(0);

  // Real-time public aggregate stats & online players count (visible to everyone, zero PII)
  useEffect(() => {
    const unsubStats = subscribePublicStats(setPublicStats);
    const unsubOnline = subscribeActiveUsersCount(setActiveUsersOnline);
    return () => {
      unsubStats();
      unsubOnline();
    };
  }, []);

  // Track signed-in user presence with an anonymous ephemeral session ID (90s visible heartbeat)
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    let sessionId = '';
    try {
      sessionId = window.sessionStorage.getItem('rk_sess_id') || '';
      if (!sessionId) {
        sessionId = makeSafeId('sess');
        window.sessionStorage.setItem('rk_sess_id', sessionId);
      }
    } catch {
      sessionId = makeSafeId('sess');
    }

    const markOnline = () => {
      if (document.visibilityState === 'visible') {
        void upsertActiveSession(sessionId, true);
      }
    };
    const markOffline = () => {
      void upsertActiveSession(sessionId, false);
    };

    markOnline();
    const interval = window.setInterval(markOnline, 90000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        markOnline();
      } else {
        markOffline();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', markOffline);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', markOffline);
      markOffline();
    };
  }, [authReady, user?.uid]);

  // Count unique PWA app installs once per device when user installs
  useEffect(() => {
    const onInstalled = () => {
      if (!user?.uid) return;
      try {
        if (window.localStorage.getItem('rk_dl_counted') === '1') return;
        window.localStorage.setItem('rk_dl_counted', '1');
      } catch {
        // Proceed with best-effort increment
      }
      void incrementAppDownloads();
    };
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  }, [user?.uid]);

  useEffect(() => {
    if (!authReady || !isAdmin) {
      setPendingDepositCount(0);
      return;
    }
    return subscribePendingDepositCount(setPendingDepositCount);
  }, [authReady, isAdmin]);

  const notify = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  const handleShareApp = useCallback(async () => {
    const shareData = {
      title: 'ROAST KILLAR — Free Fire Tournaments',
      text: 'Join daily Free Fire custom room tournaments and win prizes on ROAST KILLAR.',
      url: OFFICIAL_APP_URL,
    };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    const ok = await copyToClipboard(OFFICIAL_APP_URL);
    if (ok) {
      notify(`App link copied! Ready to share: ${OFFICIAL_APP_URL}`);
    }
  }, [notify]);

  const refreshTournaments = useCallback(async () => {
    setLoadingTournaments(true);
    setLoadError('');
    try {
      const list = await fetchTournaments();
      setTournaments(list);
    } catch (err) {
      setLoadError(extractFriendlyError(err, 'Could not load tournaments.'));
    } finally {
      setLoadingTournaments(false);
    }
  }, []);

  useEffect(() => {
    setLoadingTournaments(true);
    const unsub = subscribeTournaments(
      (list) => {
        setTournaments(list);
        setLoadError('');
        setLoadingTournaments(false);
      },
      (err) => {
        setLoadError(extractFriendlyError(err, 'Could not load tournaments.'));
        setLoadingTournaments(false);
      }
    );
    return unsub;
  }, []);

  // Load player's joined registrations cleanly via their ledger entry_fee IDs (1 list query)
  const refreshPlayerRegistrations = useCallback(async (uid: string) => {
    setLoadingRegs(true);
    try {
      const txs = await fetchWalletTransactions(uid);
      const joinedTids = Array.from(
        new Set(txs.filter((tx) => tx.type === 'entry_fee' && tx.tournamentId).map((tx) => tx.tournamentId))
      );
      if (joinedTids.length === 0) {
        setRegistrationsByTid({});
        return;
      }
      const fetched = await Promise.all(
        joinedTids.map(async (tid) => {
          const reg = await fetchPlayerRegistration(tid, uid);
          return reg ? ([tid, reg] as const) : null;
        })
      );
      const map: Record<string, Registration> = {};
      fetched.forEach((pair) => {
        if (pair) map[pair[0]] = pair[1];
      });
      setRegistrationsByTid(map);
    } catch {
      // Keep UI responsive
    } finally {
      setLoadingRegs(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user?.uid) {
      setRegistrationsByTid({});
      return;
    }
    void refreshPlayerRegistrations(user.uid);
  }, [authReady, user?.uid, walletRefreshSignal, refreshPlayerRegistrations]);

  // Redirect away from command if not admin
  useEffect(() => {
    if (activeView === 'command' && authReady && !isAdmin) {
      setActiveView('tournaments');
    }
  }, [activeView, authReady, isAdmin]);

  // Real-time 5-minute match-ready & room-published alert with vibration, sound, and browser notification
  useEffect(() => {
    if (!authReady || !user?.uid || !profile) return;

    const hasSeenKey = (key: string): boolean => {
      if (seenAlertKeysRef.current.has(key)) return true;
      try {
        return window.localStorage.getItem(key) === '1';
      } catch {
        return false;
      }
    };

    const markSeenKey = (key: string): void => {
      seenAlertKeysRef.current.add(key);
      try {
        window.localStorage.setItem(key, '1');
      } catch {
        // Ref fallback already recorded
      }
    };

    const checkMatchAlerts = () => {
      if (matchReadyAlert) return;
      const nowMs = Date.now();

      for (const t of tournaments) {
        const reg = registrationsByTid[t.id];
        if (!reg || reg.payoutStatus === 'refunded') continue;
        if (t.status === 'completed' || t.status === 'cancelled') continue;

        if (t.roomReleased === true) {
          const pubStamp = t.updatedAt?.toMillis?.() ?? '1';
          const pubKey = `rk_room_pub_${t.id}_${pubStamp}`;
          if (!hasSeenKey(pubKey)) {
            markSeenKey(pubKey);
            triggerMatchReadyDeviceAlert(t);
            setMatchReadyAlert({ tournament: t, reason: 'published' });
            return;
          }
          continue;
        }

        const startMs = t.startTime?.toMillis?.() ?? 0;
        if (
          startMs > 0 &&
          nowMs >= startMs - ROOM_UNLOCK_WINDOW_MS &&
          nowMs < startMs + 30 * 60 * 1000
        ) {
          const key5m = `rk_room_5m_${t.id}`;
          if (!hasSeenKey(key5m)) {
            markSeenKey(key5m);
            triggerMatchReadyDeviceAlert(t);
            setMatchReadyAlert({ tournament: t, reason: '5min' });
            return;
          }
        }
      }
    };

    checkMatchAlerts();
    const interval = window.setInterval(checkMatchAlerts, 15000);
    return () => window.clearInterval(interval);
  }, [authReady, user?.uid, profile, tournaments, registrationsByTid, matchReadyAlert]);

  const filteredTournaments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (modeFilter !== 'all' && t.mode !== modeFilter) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.mapName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tournaments, statusFilter, modeFilter, searchQuery]);

  const totalAppUsers = Math.max(publicStats.registeredUsers, publicStats.appDownloads);

  function handleJoinClick(t: Tournament) {
    if (!user || !profile) {
      void signInWithGoogle();
      return;
    }
    setJoinTarget(t);
  }

  function handleOpenDeposit() {
    if (!user || !profile) {
      void signInWithGoogle();
      return;
    }
    setDepositOpen(true);
  }

  function handleOpenWithdraw() {
    if (!user || !profile) {
      void signInWithGoogle();
      return;
    }
    setWithdrawOpen(true);
  }

  // Keep canonical URL and og:url synced with the active origin/path for SEO
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentUrl = window.location.origin + window.location.pathname;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = currentUrl;

    let ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = currentUrl;
  }, []);

  async function handleDownloadApp() {
    if (pwa.isInstallable) {
      const accepted = await pwa.install();
      if (accepted) {
        setToast('ROAST KILLAR installed! Launch it anytime from your home screen.');
      }
      return;
    }
    setInstallOpen(true);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0C0F] text-[#F1F5F9]">
      <Header
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenSupport={() => setSupportOpen(true)}
        onOpenDeposit={handleOpenDeposit}
        showDownloadApp={!pwa.isInstalled}
        onDownloadApp={() => void handleDownloadApp()}
        pendingDepositCount={pendingDepositCount}
      />

      {/* Global feedback banners */}
      {authError && (
        <div className="bg-red-500/10 border-b border-red-500/25 px-4 py-2.5">
          <div className="max-w-[1280px] mx-auto flex items-center justify-between gap-3 text-xs text-red-300">
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="text-red-300 hover:text-white"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-[#181C24] border border-emerald-500/40 text-xs font-medium text-emerald-300 shadow-2xl">
          {toast}
        </div>
      )}

      <main className="flex-1">
        {activeView === 'tournaments' && (
          <>
            {/* Hero Arena Banner */}
            <section className="relative overflow-hidden border-b border-white/[0.08]">
              <img
                src={HERO_BANNER_URL}
                alt="ROAST KILLAR Free Fire tournament battleground"
                className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
                referrerPolicy="no-referrer"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#0A0C0F] via-[#0A0C0F]/82 to-[#0A0C0F]/35"
                aria-hidden="true"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-[#0A0C0F] via-transparent to-transparent"
                aria-hidden="true"
              />

              <div className="relative max-w-[1280px] mx-auto px-4 sm:px-6 py-16 sm:py-24 lg:py-28">
                <div className="max-w-2xl space-y-5">
                  <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#FB923C]">
                    Free Fire Custom Room Esports
                  </p>
                  <h1 className="font-display text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[0.98] text-white [text-wrap:balance]">
                    Drop In. Squad Up. Claim Real Winnings.
                  </h1>
                  <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                    Enter verified daily Free Fire custom rooms using your Coin Wallet, receive
                    private Room ID &amp; Password 5 minutes before launch (or once published), and
                    withdraw winnings straight to your UPI ID.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <a
                      href="#active-tournaments"
                      className="inline-flex items-center justify-center px-6 py-3 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white transition-colors whitespace-nowrap"
                    >
                      Explore Tournaments
                    </a>
                    {!pwa.isInstalled && (
                      <button
                        type="button"
                        onClick={() => void handleDownloadApp()}
                        className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-extrabold rounded-lg bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-[#0A0C0F] shadow-[0_0_18px_rgba(251,191,36,0.35)] transition-all whitespace-nowrap"
                      >
                        <Download className="w-4 h-4 stroke-[2.5]" />
                        Download App
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleShareApp()}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg border border-white/18 bg-[#0A0C0F]/60 hover:bg-white/[0.08] text-white transition-colors whitespace-nowrap"
                    >
                      <Share2 className="w-4 h-4 text-[#FB923C]" />
                      Share App
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Public Live Stats Bar (Strictly 2 non-private counters) */}
            <section
              aria-label="Live community stats"
              className="border-b border-white/[0.08] bg-[#0D1015]"
            >
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-2 divide-x divide-white/[0.08]">
                <div className="pr-4 sm:pr-8 flex items-center justify-center sm:justify-start gap-3.5">
                  <div className="w-10 h-10 rounded-lg bg-[#12151B] border border-white/[0.08] flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5 text-[#FB923C]" />
                  </div>
                  <div>
                    <p className="text-[11px] sm:text-xs text-slate-400">
                      Total Downloads / Registered Users
                    </p>
                    <p className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-white tabular-nums leading-none">
                      {formatCoins(totalAppUsers)}
                    </p>
                  </div>
                </div>
                <div className="pl-4 sm:pl-8 flex items-center justify-center sm:justify-start gap-3.5">
                  <div className="w-10 h-10 rounded-lg bg-[#12151B] border border-white/[0.08] flex items-center justify-center shrink-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-emerald-400"
                      aria-hidden="true"
                    />
                  </div>
                  <div>
                    <p className="text-[11px] sm:text-xs text-slate-400">
                      Currently Active Players Online
                    </p>
                    <p className="mt-0.5 font-display text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums leading-none">
                      {formatCoins(activeUsersOnline)}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Tournaments Directory */}
            <section
              id="active-tournaments"
              className="max-w-[1280px] mx-auto px-4 sm:px-6 py-12 space-y-6"
            >
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-wide text-white">
                    Tournaments Arena
                  </h2>
                  <p className="text-sm text-slate-400 mt-1">
                    Register your Free Fire UID & IGN to lock your slot before rooms fill up.
                  </p>
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="inline-flex items-center p-1 rounded-lg bg-[#12151B] border border-white/[0.08]">
                    {(['all', 'upcoming', 'live', 'completed'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setStatusFilter(status)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors capitalize whitespace-nowrap ${
                          statusFilter === status
                            ? 'bg-[#F97316] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Filter by mode"
                    value={modeFilter}
                    onChange={(e) => setModeFilter(e.target.value as 'all' | TournamentMode)}
                    className="px-3 py-2 text-xs font-medium rounded-lg bg-[#12151B] border border-white/[0.08] text-slate-200"
                  >
                    <option value="all">All Modes</option>
                    {BATTLEGROUND_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search match or map"
                      className="pl-8 pr-3 py-2 text-xs rounded-lg bg-[#12151B] border border-white/[0.08] text-white placeholder:text-slate-500 w-44 focus:border-[#F97316]"
                    />
                  </div>
                </div>
              </div>

              {loadError && (
                <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-300">
                  {loadError}
                </div>
              )}

              {loadingTournaments ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-[410px] rounded-xl bg-[#12151B] border border-white/[0.08] animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredTournaments.length === 0 ? (
                <div className="py-16 px-6 text-center bg-[#12151B] border border-white/[0.08] rounded-2xl">
                  <p className="font-display text-2xl font-bold text-white">
                    {tournaments.length === 0
                      ? 'No Active Tournaments Scheduled Yet'
                      : 'No Matches Found'}
                  </p>
                  <p className="text-sm text-slate-400 mt-1.5 max-w-md mx-auto">
                    {tournaments.length === 0
                      ? 'New Free Fire custom rooms are posted by the admin. Sign in and check back soon.'
                      : 'Try clearing your search or switching status filters to view all tournaments.'}
                  </p>
                  {tournaments.length === 0 && isAdmin && (
                    <button
                      type="button"
                      onClick={() => setActiveView('command')}
                      className="mt-5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
                    >
                      Open COMMAND to Publish
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredTournaments.map((t) => (
                    <TournamentCard
                      key={t.id}
                      tournament={t}
                      isJoined={Boolean(
                        registrationsByTid[t.id] &&
                          registrationsByTid[t.id].payoutStatus !== 'refunded'
                      )}
                      onViewRules={setRulesTarget}
                      onJoinMatch={handleJoinClick}
                      onOpenRoom={setRoomTarget}
                      onViewResults={setResultsTarget}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* Featured Battlegrounds Showcase */}
            <section className="max-w-[1280px] mx-auto px-4 sm:px-6 pb-12">
              <div className="border-t border-white/[0.08] pt-12 space-y-6">
                <div className="flex items-end justify-between gap-4">
                  <h2 className="font-display text-3xl font-bold tracking-wide text-white">
                    Featured Battlegrounds
                  </h2>
                  <p className="text-xs text-slate-400 hidden sm:block">
                    Lone Wolf 1v1, Clash Squad 1v1–4v4 &amp; Bermuda Full Map
                  </p>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {BATTLEGROUND_MODES.map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => {
                        setModeFilter(bg.id);
                        setSearchQuery('');
                        document
                          .getElementById('active-tournaments')
                          ?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="group relative aspect-[16/9] rounded-xl overflow-hidden border border-white/[0.08] hover:border-[#F97316]/60 transition-colors text-left"
                    >
                      <img
                        src={bg.bannerUrl}
                        alt={bg.label}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        referrerPolicy="no-referrer"
                      />
                      <div
                        className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent"
                        aria-hidden="true"
                      />
                      <div className="absolute inset-x-3.5 bottom-3 flex flex-col gap-0.5">
                        <span className="font-display text-xl sm:text-2xl font-bold text-white leading-tight tracking-wide">
                          {bg.label}
                        </span>
                        <span className="text-xs font-mono-num font-medium text-[#FB923C]">
                          {bg.slotsLabel}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* How It Works */}
            <section className="border-t border-white/[0.08] bg-[#0D1015]">
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-14">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wider uppercase text-[#FB923C] mb-3">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Fair Play & Instant Wallet</span>
                </div>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mb-10">
                  How ROAST KILLAR Works
                </h2>
                <div className="grid md:grid-cols-3 gap-8">
                  <div className="space-y-2 border-t border-white/[0.1] pt-5">
                    <p className="font-mono-num text-xs text-[#FB923C]">01</p>
                    <h3 className="font-display text-2xl font-bold text-white">Add Coins via UPI</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">
                      Scan the QR code or tap PhonePe, Google Pay, or FamPay to pay directly,
                      upload your payment screenshot, and tap Submit Deposit for instant approval.
                    </p>
                  </div>
                  <div className="space-y-2 border-t border-white/[0.1] pt-5">
                    <p className="font-mono-num text-xs text-[#FB923C]">02</p>
                    <h3 className="font-display text-2xl font-bold text-white">Join & Unlock Room</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">
                      Submit your Free Fire UID and In-Game Name to lock a slot. Private Room ID
                      and Password appear automatically 5 minutes before start (or once published by
                      Admin) with an instant alert and vibration.
                    </p>
                  </div>
                  <div className="space-y-2 border-t border-white/[0.1] pt-5">
                    <p className="font-mono-num text-xs text-[#FB923C]">03</p>
                    <h3 className="font-display text-2xl font-bold text-white">Win & Withdraw</h3>
                    <p className="text-sm text-slate-400 leading-relaxed">
                      Kill rewards and rank prizes are credited directly to your Coin Wallet after
                      match completion. Withdraw anytime to your UPI ID or Bank Account.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {activeView === 'my-matches' && (
          <MyMatchesView
            tournaments={tournaments}
            registrationsByTid={registrationsByTid}
            loading={loadingTournaments || loadingRegs}
            isSignedIn={Boolean(user)}
            onSignIn={() => void signInWithGoogle()}
            onBrowseTournaments={() => setActiveView('tournaments')}
            onOpenRoom={setRoomTarget}
            onViewRules={setRulesTarget}
            onViewResults={setResultsTarget}
          />
        )}

        {activeView === 'wallet' && (
          <WalletView
            profile={profile}
            isSignedIn={Boolean(user)}
            refreshSignal={walletRefreshSignal}
            onSignIn={() => void signInWithGoogle()}
            onOpenDeposit={handleOpenDeposit}
            onOpenWithdraw={handleOpenWithdraw}
          />
        )}

        {activeView === 'command' && isAdmin && user && (
          <AdminCommandPanel
            adminUid={user.uid}
            tournaments={tournaments}
            onRefreshTournaments={refreshTournaments}
            publicStats={publicStats}
            activeUsersOnline={activeUsersOnline}
          />
        )}
      </main>

      <footer className="border-t border-white/[0.08] bg-[#0A0C0F]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <AppLogo className="w-7 h-7 rounded-lg object-cover border border-white/15 shrink-0" />
            <span className="font-display text-lg font-bold tracking-[0.06em] text-slate-200">
              ROAST KILLAR
            </span>
            <span className="hidden sm:inline">Free Fire Custom Room Tournaments</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-5">
            <button
              type="button"
              onClick={() => setActiveView('tournaments')}
              className="hover:text-slate-200 transition-colors"
            >
              Tournaments
            </button>
            <button
              type="button"
              onClick={() => setActiveView('my-matches')}
              className="hover:text-slate-200 transition-colors"
            >
              My Matches
            </button>
            <button
              type="button"
              onClick={() => setActiveView('wallet')}
              className="hover:text-slate-200 transition-colors"
            >
              Wallet
            </button>
            {!pwa.isInstalled && (
              <button
                type="button"
                onClick={() => void handleDownloadApp()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold rounded-lg bg-gradient-to-r from-amber-400 via-yellow-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-[#0A0C0F] shadow-[0_0_14px_rgba(251,191,36,0.3)] transition-all whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                Download App
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleShareApp()}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-[#FB923C]" />
              Share App
            </button>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="hover:text-slate-200 transition-colors"
            >
              Support
            </button>
            <span>© 2026 ROAST KILLAR</span>
          </div>
        </div>
      </footer>

      {/* ── Modals ── */}
      {rulesTarget && (
        <RulesModal
          tournament={rulesTarget}
          isJoined={Boolean(
            registrationsByTid[rulesTarget.id] &&
              registrationsByTid[rulesTarget.id].payoutStatus !== 'refunded'
          )}
          onClose={() => setRulesTarget(null)}
          onJoin={() => handleJoinClick(rulesTarget)}
        />
      )}

      {joinTarget && profile && (
        <JoinMatchModal
          tournament={joinTarget}
          profile={profile}
          onClose={() => setJoinTarget(null)}
          onOpenDeposit={handleOpenDeposit}
          onJoined={(slotNumber, label) => {
            setJoinTarget(null);
            notify(`Joined match! Your seat is ${label || `Slot #${slotNumber}`}.`);
            setWalletRefreshSignal((n) => n + 1);
            void refreshTournaments();
            try {
              if (
                typeof window !== 'undefined' &&
                'Notification' in window &&
                Notification.permission === 'default'
              ) {
                void Notification.requestPermission().catch(() => {});
              }
            } catch {
              // Optional native notification permission
            }
          }}
        />
      )}

      {roomTarget && (
        <RoomCredentialsModal
          tournament={roomTarget}
          registration={registrationsByTid[roomTarget.id] || null}
          onClose={() => setRoomTarget(null)}
        />
      )}

      {matchReadyAlert && (
        <MatchReadyAlertModal
          tournament={matchReadyAlert.tournament}
          reason={matchReadyAlert.reason}
          onOpenRoom={() => {
            const target = matchReadyAlert.tournament;
            setMatchReadyAlert(null);
            setRoomTarget(target);
          }}
          onClose={() => setMatchReadyAlert(null)}
        />
      )}

      {resultsTarget && (
        <LeaderboardModal tournament={resultsTarget} onClose={() => setResultsTarget(null)} />
      )}

      {depositOpen && profile && (
        <DepositModal
          profile={profile}
          onClose={() => setDepositOpen(false)}
          onSubmitted={(result) => {
            setDepositOpen(false);
            if (!result.screenshotMediaId) return;
            setWalletRefreshSignal((n) => n + 1);
            setCollectError('');
            setCollectedInfo(null);
            setDepositSuccess(result);
            triggerUserCoinCollectAlert(result);
            notify(
              `Your Coin Collect! Tap Accept to add ${formatCoins(result.amount)} Coins.`
            );
          }}
        />
      )}

      {depositSuccess && depositSuccess.screenshotMediaId && profile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Your Coin Collect"
          onClick={(e) => {
            if (e.target === e.currentTarget && !collectingCoins) {
              setDepositSuccess(null);
              setCollectedInfo(null);
              setCollectError('');
            }
          }}
        >
          <div
            className={`w-full max-w-md bg-[#12151B] border-2 rounded-2xl shadow-2xl p-6 space-y-4 ${
              collectedInfo ? 'border-emerald-500/70' : 'border-amber-400/70'
            }`}
          >
            {collectedInfo ? (
              <div className="text-center space-y-4">
                <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center border bg-emerald-500/15 border-emerald-400/50 text-emerald-400">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-3xl font-extrabold tracking-wide text-white">
                    Coins Added!
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    <span className="font-mono-num font-bold text-emerald-400">
                      +{formatCoins(collectedInfo.amount)} Coins
                    </span>{' '}
                    added to your wallet balance and logged in Coin History.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1C1608] border border-amber-400/45 text-amber-200">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-gradient-to-br from-yellow-300 via-amber-400 to-yellow-600 text-[#1C1400] shrink-0">
                    <Coins className="w-3 h-3 stroke-[2.5]" />
                  </span>
                  <span className="text-xs text-amber-200/80">Updated Balance:</span>
                  <span className="font-mono-num text-sm font-bold text-amber-300">
                    {formatCoins(profile.walletBalance ?? collectedInfo.newBalance)} Coins
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDepositSuccess(null);
                      setCollectedInfo(null);
                      setActiveView('tournaments');
                    }}
                    className="py-2.5 px-4 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
                  >
                    Join a Match
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDepositSuccess(null);
                      setCollectedInfo(null);
                      setActiveView('wallet');
                    }}
                    className="py-2.5 px-4 text-xs font-semibold rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.06]"
                  >
                    View History
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full flex items-center justify-center border bg-amber-400/15 border-amber-300/60 text-amber-300 shrink-0">
                    <Coins className="w-6 h-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl font-extrabold tracking-wide text-amber-300 leading-tight">
                      Your Coin Collect!
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      Payment proof attached via {depositSuccess.paymentApp}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0A0C0F] border border-amber-400/35">
                  <p className="text-sm text-slate-100 leading-snug">
                    Your QR payment of{' '}
                    <span className="font-mono-num font-bold text-white">
                      ₹{formatCoins(depositSuccess.amount)}
                    </span>{' '}
                    is verified. Tap Accept to add{' '}
                    <span className="font-mono-num font-bold text-amber-300">
                      {formatCoins(depositSuccess.amount)} Coins
                    </span>{' '}
                    to your account.
                  </p>
                  <button
                    type="button"
                    disabled={collectingCoins}
                    onClick={async () => {
                      setCollectError('');
                      setCollectingCoins(true);
                      try {
                        const res = await collectDepositCoinsAtomic(
                          depositSuccess.depositId,
                          profile.uid
                        );
                        setCollectedInfo(res);
                        setWalletRefreshSignal((n) => n + 1);
                        try {
                          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                            navigator.vibrate([100, 50, 100]);
                          }
                        } catch {
                          // Ignore unsupported vibration
                        }
                        notify(
                          `+${formatCoins(res.amount)} Coins added to your wallet!`
                        );
                      } catch (err) {
                        const msg = extractFriendlyError(err, 'Could not collect coins.');
                        if (msg.toLowerCase().includes('already been credited')) {
                          setCollectedInfo({
                            amount: depositSuccess.amount,
                            newBalance: profile.walletBalance,
                            paymentApp: depositSuccess.paymentApp,
                          });
                          setWalletRefreshSignal((n) => n + 1);
                        } else {
                          setCollectError(msg);
                        }
                      } finally {
                        setCollectingCoins(false);
                      }
                    }}
                    className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-extrabold rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white shadow-lg shrink-0 whitespace-nowrap"
                  >
                    {collectingCoins ? 'Adding...' : 'Accept'}
                  </button>
                </div>

                {collectError && <p className="text-xs text-red-400">{collectError}</p>}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={collectingCoins}
                    onClick={() => {
                      setDepositSuccess(null);
                      setCollectError('');
                    }}
                    className="text-xs font-medium text-slate-400 hover:text-slate-200"
                  >
                    Wait for Admin
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {withdrawOpen && profile && (
        <WithdrawModal
          profile={profile}
          onClose={() => setWithdrawOpen(false)}
          onSubmitted={(info) => {
            setWithdrawOpen(false);
            setWalletRefreshSignal((n) => n + 1);
            setWithdrawSuccess(info);
            notify('Withdrawal request submitted!');
          }}
        />
      )}

      {withdrawSuccess && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Withdrawal Request Submitted"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWithdrawSuccess(null);
          }}
        >
          <div className="w-full max-w-sm bg-[#12151B] border border-emerald-500/40 rounded-2xl shadow-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="font-display text-3xl font-extrabold tracking-wide text-white">
                Request Submitted!
              </h2>
              <p className="text-sm text-slate-200 leading-relaxed">
                Request Submitted! Please wait 10 minutes — your money will be sent to your UPI /
                Bank Account.
              </p>
            </div>
            <div className="px-4 py-3 rounded-xl bg-[#0A0C0F] border border-white/[0.08] text-left space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Amount Deducted</span>
                <span className="font-mono-num font-bold text-[#FB923C]">
                  ₹{formatCoins(withdrawSuccess.amount)} ({formatCoins(withdrawSuccess.amount)} Coins)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400 shrink-0">Payout To</span>
                <span className="font-mono-num text-white truncate">
                  {withdrawSuccess.destination}
                </span>
              </div>
              {withdrawSuccess.bankIfsc && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">IFSC</span>
                  <span className="font-mono-num text-slate-200">{withdrawSuccess.bankIfsc}</span>
                </div>
              )}
              {withdrawSuccess.bankMobileNumber && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Mobile</span>
                  <span className="font-mono-num text-slate-200">
                    {withdrawSuccess.bankMobileNumber}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setWithdrawSuccess(null)}
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {installOpen && (
        <InstallAppModal
          isInstallable={pwa.isInstallable}
          isInstalled={pwa.isInstalled}
          isIOS={pwa.isIOS}
          onInstall={pwa.install}
          onClose={() => setInstallOpen(false)}
        />
      )}

      {supportOpen && <SupportModal onClose={() => setSupportOpen(false)} />}

      {!isOnline && (
        <div className="fixed bottom-5 left-5 z-50 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-600/95 text-white text-xs font-medium shadow-xl">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Offline — showing cached content</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppConfigProvider>
        <AuthProvider>
          <ArenaShell />
        </AuthProvider>
      </AppConfigProvider>
    </ErrorBoundary>
  );
}
