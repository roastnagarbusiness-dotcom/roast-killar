import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Coins,
  Copy,
  History,
  Image as ImageIcon,
  KeyRound,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BATTLEGROUND_MODES,
  BUILT_IN_BANNERS,
  DEFAULT_FAMPAY_UPI,
  DEFAULT_MATCH_RULES,
  DepositRequest,
  FIELD_LIMITS,
  LobbySlot,
  PaymentSettings,
  PublicStats,
  Registration,
  Tournament,
  TournamentMode,
  UserProfile,
  WithdrawalRequest,
  getModeConfig,
  getModeDisplayLabel,
  getSlotAssignment,
  isTeamVersusMode,
} from '../types';
import {
  adminAddPlayerToTournamentAtomic,
  approveDepositAtomic,
  approveWithdrawalAtomic,
  createTournament,
  deleteTournament,
  distributeMatchResultsAtomic,
  fetchAllDeposits,
  fetchAllUsers,
  fetchAllWithdrawals,
  fetchPaymentSettings,
  fetchRoomCredentials,
  fetchTournamentRegistrations,
  isWithdrawalEligible,
  kickPlayerFromTournamentAtomic,
  refundPlayerEntryAtomic,
  rejectDepositAtomic,
  rejectWithdrawalAtomic,
  resetAppLogo,
  savePaymentSettings,
  saveRoomCredentials,
  seedStarterTournaments,
  sendCoinsToUserAtomic,
  setPlayerMatchWinner,
  subscribeAllDeposits,
  subscribeAllUsers,
  subscribeAllWithdrawals,
  subscribeTournamentRegistrations,
  syncMissingLobbySlots,
  syncPublicRegisteredUsers,
  updateTournamentStatus,
  uploadAndSaveAppLogo,
} from '../lib/db';
import { TeamLobbyBoard } from './TeamLobbyBoard';
import { extractFriendlyError } from '../lib/firebase';
import {
  copyToClipboard,
  formatCoins,
  formatDateTimeShort,
  formatExactDateTime,
  formatMatchDate,
  formatMatchTime,
  toDateTimeLocalInput,
} from '../lib/formatters';
import { CompressedImage, compressImageFile } from '../lib/imageUtils';
import { ArenaImage } from './ArenaImage';
import { AppLogo } from './AppLogo';
import { useAppConfig } from '../context/AppConfigContext';

type AdminTab =
  | 'matches'
  | 'users'
  | 'joined'
  | 'history'
  | 'create'
  | 'deposits'
  | 'withdraws'
  | 'send-coins'
  | 'logo'
  | 'payments';

interface AdminCommandPanelProps {
  adminUid: string;
  tournaments: Tournament[];
  onRefreshTournaments: () => Promise<void>;
  publicStats: PublicStats;
  activeUsersOnline: number;
}

export function AdminCommandPanel({
  adminUid,
  tournaments,
  onRefreshTournaments,
  publicStats,
  activeUsersOnline,
}: AdminCommandPanelProps) {
  const [tab, setTab] = useState<AdminTab>('matches');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);
  const initializedDepsRef = useRef(false);
  const seenDepositIdsRef = useRef<Set<string>>(new Set());

  const [notifPermission, setNotifPermission] = useState<
    'default' | 'granted' | 'denied' | 'unsupported'
  >(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const triggerAlertVibration = useCallback(() => {
    if (!soundEnabledRef.current || typeof navigator === 'undefined') return;
    if (typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([300, 150, 300]);
      } catch {
        // Device/browser blocked vibration
      }
    }
  }, []);

  const triggerBrowserDepositAlert = useCallback((dep: DepositRequest) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;
    try {
      const ffUidDisplay = dep.playerFfUid || '—';
      const title = `New Deposit Alert: ${dep.playerName} (UID: ${ffUidDisplay}) deposited ₹${formatCoins(dep.amount)}!`;
      const refText = dep.utr ? ` · UTR: ${dep.utr}` : '';
      const body = `₹${formatCoins(dep.amount)} (${formatCoins(dep.amount)} Coins) via ${dep.paymentApp || 'UPI App'}${refText} · User ID: ${dep.userId}`;
      const notif = new Notification(title, {
        body,
        tag: `rk-deposit-${dep.id}`,
        requireInteraction: true,
        renotify: true,
        vibrate: [300, 150, 300],
      } as NotificationOptions);
      notif.onclick = () => {
        try {
          window.focus();
          notif.close();
        } catch {
          // Ignore window focus restrictions
        }
      };
    } catch {
      // Ignore browser push notification errors
    }
  }, []);

  const requestAdminNotifications = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
    } catch {
      // Ignore permission request failure
    }
  }, []);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const playDepositAlertChime = useCallback(() => {
    if (!soundEnabledRef.current || typeof window === 'undefined') return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const notes = [880, 1174.66];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.3);
      });
      window.setTimeout(() => {
        void ctx.close().catch(() => undefined);
      }, 700);
    } catch {
      // Autoplay blocked until user interacts with the page
    }
  }, []);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 3500);
  }, []);

  /* ── Payment Settings State ── */
  const [paySettings, setPaySettings] = useState<PaymentSettings>({
    upiId: '',
    payeeName: '',
    instructions: '',
    qrMediaId: '',
    updatedAt: null,
  });
  const [newQr, setNewQr] = useState<CompressedImage | null>(null);
  const [clearQr, setClearQr] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [compressingQr, setCompressingQr] = useState(false);
  const [payFeedback, setPayFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  /* ── Dynamic App Logo (Branding) State ── */
  const { logoUrl: currentAppLogoUrl, customLogoUrl } = useAppConfig();
  const [selectedLogoFile, setSelectedLogoFile] = useState<File | null>(null);
  const [selectedLogoPreview, setSelectedLogoPreview] = useState<string>('');
  const [savingLogo, setSavingLogo] = useState(false);
  const [logoFeedback, setLogoFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  /* ── Deposit & Withdrawal State ── */
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loadingReq, setLoadingReq] = useState(false);
  const [reqFilter, setReqFilter] = useState<'pending' | 'all'>('pending');
  const [depFilter, setDepFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [previewMediaId, setPreviewMediaId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [livePopupDeposit, setLivePopupDeposit] = useState<DepositRequest | null>(null);
  const [recentAutoAlerts, setRecentAutoAlerts] = useState<DepositRequest[]>([]);
  const [allUsersSearch, setAllUsersSearch] = useState('');
  const [allUsersSort, setAllUsersSort] = useState<'balance-desc' | 'balance-asc' | 'name'>('balance-desc');

  /* ── Create Tournament State ── */
  const [title, setTitle] = useState('');
  const [mapName, setMapName] = useState('Bermuda');
  const [mode, setMode] = useState<TournamentMode>('Bermuda Full Map');
  const [selectedBannerUrl, setSelectedBannerUrl] = useState(BATTLEGROUND_MODES[5].bannerUrl);
  const [customThumb, setCustomThumb] = useState<CompressedImage | null>(null);
  const [startLocal, setStartLocal] = useState(() =>
    toDateTimeLocalInput(new Date(Date.now() + 2 * 3600 * 1000))
  );
  const [entryFee, setEntryFee] = useState('30');
  const [prizePool, setPrizePool] = useState('1200');
  const [perKillPrize, setPerKillPrize] = useState('15');
  const [totalSlots, setTotalSlots] = useState('45');
  const [rules, setRules] = useState(DEFAULT_MATCH_RULES);
  const [initRoomId, setInitRoomId] = useState('');
  const [initRoomPass, setInitRoomPass] = useState('');
  const [creating, setCreating] = useState(false);
  const [seeding, setSeeding] = useState(false);

  /* ── Room Edit Modal State ── */
  const [roomTarget, setRoomTarget] = useState<Tournament | null>(null);
  const [editRoomId, setEditRoomId] = useState('');
  const [editRoomPass, setEditRoomPass] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);

  /* ── Result Distribution Modal State ── */
  const [resultTarget, setResultTarget] = useState<Tournament | null>(null);
  const [resultRegs, setResultRegs] = useState<Registration[]>([]);
  const [resultInputs, setResultInputs] = useState<
    Record<string, { kills: string; rank: string; rankPrize: string }>
  >({});
  const [loadingRegs, setLoadingRegs] = useState(false);
  const [distributing, setDistributing] = useState(false);

  /* ── Joined Players & Refund Modal State ── */
  const [playersTarget, setPlayersTarget] = useState<Tournament | null>(null);
  const [playersRegs, setPlayersRegs] = useState<Registration[]>([]);
  const [loadingPlayers, setLoadingPlayers] = useState(false);
  const [refundingUid, setRefundingUid] = useState<string | null>(null);

  /* ── Kick Player Confirmation Modal State ── */
  const [kickTarget, setKickTarget] = useState<{
    tournament: Tournament;
    reg: Registration;
  } | null>(null);
  const [kicking, setKicking] = useState(false);

  /* ── Admin Manually Add Player Modal State ── */
  const [addPlayerTarget, setAddPlayerTarget] = useState<Tournament | null>(null);
  const [addMode, setAddMode] = useState<'registered' | 'manual'>('registered');
  const [selectedAddUid, setSelectedAddUid] = useState('');
  const [addPlayerSearch, setAddPlayerSearch] = useState('');
  const [addFfUid, setAddFfUid] = useState('');
  const [addFfIgn, setAddFfIgn] = useState('');
  const [addPlayerName, setAddPlayerName] = useState('');
  const [addPreferredSlot, setAddPreferredSlot] = useState('');
  const [addingPlayer, setAddingPlayer] = useState(false);
  const [addPlayerError, setAddPlayerError] = useState('');

  /* ── Live All Joined Players State ── */
  const [regsByTid, setRegsByTid] = useState<Record<string, Registration[]>>({});
  const [joinedSearch, setJoinedSearch] = useState('');
  const [joinedModeFilter, setJoinedModeFilter] = useState<string>('ALL');
  const [selectedLobbyTid, setSelectedLobbyTid] = useState<string>('');
  const [syncingLobby, setSyncingLobby] = useState(false);
  const [refundingKey, setRefundingKey] = useState<string | null>(null);

  /* ── Send Coins to Winner State ── */
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [coinInputs, setCoinInputs] = useState<Record<string, { amount: string; note: string }>>({});
  const [sendingUid, setSendingUid] = useState<string | null>(null);
  const [winnerBusyUid, setWinnerBusyUid] = useState<string | null>(null);
  const syncedRegCountRef = useRef(0);

  /* ── All History & Logs Filter State ── */
  const [historyFilter, setHistoryFilter] = useState<'all' | 'deposits' | 'joins' | 'withdrawals'>('all');
  const [historySearch, setHistorySearch] = useState('');

  const loadRequests = useCallback(async () => {
    setLoadingReq(true);
    try {
      const [deps, wds] = await Promise.all([fetchAllDeposits(), fetchAllWithdrawals()]);
      setDeposits(deps);
      setWithdrawals(wds);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not load requests.'));
    } finally {
      setLoadingReq(false);
    }
  }, [showToast]);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const users = await fetchAllUsers();
      setAllUsers(users);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not load player list.'));
    } finally {
      setLoadingUsers(false);
    }
  }, [showToast]);

  const loadPayments = useCallback(async () => {
    try {
      const s = await fetchPaymentSettings();
      setPaySettings(s);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not load payment settings.'));
    }
  }, [showToast]);

  // Real-time listeners for instant auto-approved & pending deposit alerts + sound/vibration
  useEffect(() => {
    const unsubDeps = subscribeAllDeposits(
      (rows) => {
        setDeposits(rows);
        if (!initializedDepsRef.current) {
          initializedDepsRef.current = true;
          seenDepositIdsRef.current = new Set(rows.map((r) => r.id));
          return;
        }
        const newlyAdded: DepositRequest[] = [];
        for (const r of rows) {
          if (!seenDepositIdsRef.current.has(r.id)) {
            seenDepositIdsRef.current.add(r.id);
            if (r.status === 'approved' || r.status === 'pending') {
              newlyAdded.push(r);
            }
          }
        }
        if (newlyAdded.length > 0) {
          const latest = newlyAdded[0];
          playDepositAlertChime();
          triggerAlertVibration();
          triggerBrowserDepositAlert(latest);
          setLivePopupDeposit(latest);
          const autoApproved = newlyAdded.filter((d) => d.status === 'approved');
          if (autoApproved.length > 0) {
            setRecentAutoAlerts((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              const fresh = autoApproved.filter((d) => !existingIds.has(d.id));
              return [...fresh, ...prev].slice(0, 8);
            });
          }
        }
        setLivePopupDeposit((prev) => {
          if (!prev) return null;
          if (prev.status === 'approved') {
            return rows.find((r) => r.id === prev.id) || prev;
          }
          const stillPending = rows.find((r) => r.id === prev.id && r.status === 'pending');
          return stillPending || null;
        });
      },
      (err) => showToast('err', extractFriendlyError(err, 'Real-time deposit listener error.'))
    );
    const unsubWds = subscribeAllWithdrawals(
      (rows) => setWithdrawals(rows),
      (err) => showToast('err', extractFriendlyError(err, 'Real-time withdraw listener error.'))
    );
    const unsubUsers = subscribeAllUsers(
      (rows) => setAllUsers(rows),
      (err) => showToast('err', extractFriendlyError(err, 'Could not sync player balances.'))
    );
    return () => {
      unsubDeps();
      unsubWds();
      unsubUsers();
    };
  }, [playDepositAlertChime, triggerAlertVibration, triggerBrowserDepositAlert, showToast]);

  // Real-time listeners for joined players across recent/active matches
  const trackedTournamentsKey = tournaments
    .slice(0, 25)
    .map((t) => t.id)
    .join(',');

  useEffect(() => {
    const ids = trackedTournamentsKey ? trackedTournamentsKey.split(',') : [];
    if (ids.length === 0) {
      setRegsByTid({});
      return;
    }
    const idSet = new Set(ids);
    setRegsByTid((prev) => {
      const next: Record<string, Registration[]> = {};
      for (const key of Object.keys(prev)) {
        if (idSet.has(key)) next[key] = prev[key];
      }
      return next;
    });
    const unsubs = ids.map((tid) =>
      subscribeTournamentRegistrations(
        tid,
        (rows) => {
          setRegsByTid((prev) => ({ ...prev, [tid]: rows }));
        },
        (err) => showToast('err', extractFriendlyError(err, 'Could not sync joined players.'))
      )
    );
    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [trackedTournamentsKey, showToast]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  // Keep public registeredUsers counter reconciled with real user docs
  useEffect(() => {
    if (
      allUsers.length > publicStats.registeredUsers &&
      allUsers.length > syncedRegCountRef.current
    ) {
      syncedRegCountRef.current = allUsers.length;
      void syncPublicRegisteredUsers(allUsers.length);
    }
  }, [allUsers.length, publicStats.registeredUsers]);

  const pendingDeposits = deposits.filter((d) => d.status === 'pending');
  const pendingDepCount = pendingDeposits.length;
  const pendingWdCount = withdrawals.filter((w) => w.status === 'pending').length;

  const tournamentById = new Map(tournaments.map((t) => [t.id, t]));
  const allJoinedEntries = Object.entries(regsByTid)
    .flatMap(([tid, regs]) => {
      const t = tournamentById.get(tid);
      if (!t) return [];
      return regs.map((reg) => ({ tournament: t, reg }));
    })
    .sort((a, b) => {
      const msA = a.reg.createdAt?.toMillis?.() ?? 0;
      const msB = b.reg.createdAt?.toMillis?.() ?? 0;
      return msB - msA;
    });
  const activeJoinedCount = allJoinedEntries.filter(
    (entry) => entry.reg.payoutStatus !== 'refunded'
  ).length;

  async function handleCopy(text: string, key: string) {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    }
  }

  /* ── Handlers: Create Tournament ── */
  async function handleThumbUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 960,
        maxHeight: 540,
        quality: 0.72,
      });
      setCustomThumb(compressed);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Failed to process thumbnail.'));
    }
  }

  function handleModeSelect(nextMode: TournamentMode) {
    setMode(nextMode);
    const cfg = getModeConfig(nextMode);
    if (cfg) {
      setTotalSlots(String(cfg.defaultSlots));
      setMapName(cfg.defaultMap);
      if (!customThumb) {
        setSelectedBannerUrl(cfg.bannerUrl);
      }
    }
  }

  async function handleCreateTournament(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      showToast('err', 'Please enter a tournament title.');
      return;
    }
    const parsedDate = new Date(startLocal);
    if (Number.isNaN(parsedDate.getTime())) {
      showToast('err', 'Please select a valid match date and time.');
      return;
    }
    setCreating(true);
    try {
      await createTournament(adminUid, {
        title,
        mapName,
        mode,
        thumbnailUrl: selectedBannerUrl,
        uploadedThumbnail: customThumb
          ? { dataUrl: customThumb.dataUrl, mimeType: customThumb.mimeType }
          : null,
        startTimeDate: parsedDate,
        entryFee: Number(entryFee) || 0,
        prizePool: Number(prizePool) || 0,
        perKillPrize: Number(perKillPrize) || 0,
        totalSlots: Number(totalSlots) || 48,
        rules,
        roomId: initRoomId,
        roomPassword: initRoomPass,
      });
      showToast('ok', 'Tournament published to the arena.');
      setTitle('');
      setCustomThumb(null);
      setInitRoomId('');
      setInitRoomPass('');
      await onRefreshTournaments();
      setTab('matches');
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Failed to create tournament.'));
    } finally {
      setCreating(false);
    }
  }

  async function handleSeedStarters() {
    setSeeding(true);
    try {
      await seedStarterTournaments(adminUid);
      await onRefreshTournaments();
      showToast('ok', '4 starter tournaments created.');
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not seed starter tournaments.'));
    } finally {
      setSeeding(false);
    }
  }

  /* ── Handlers: Room Credentials ── */
  async function openRoomEditor(t: Tournament) {
    setRoomTarget(t);
    setEditRoomId('');
    setEditRoomPass('');
    const res = await fetchRoomCredentials(t.id);
    if (res.status === 'ok') {
      setEditRoomId(res.data.roomId);
      setEditRoomPass(res.data.roomPassword);
    }
  }

  async function handleSaveRoom(e: FormEvent) {
    e.preventDefault();
    if (!roomTarget) return;
    setSavingRoom(true);
    try {
      await saveRoomCredentials(roomTarget.id, editRoomId, editRoomPass);
      await onRefreshTournaments();
      setRoomTarget(null);
      showToast('ok', 'Room ID & Password published! Joined players have been notified.');
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not save room credentials.'));
    } finally {
      setSavingRoom(false);
    }
  }

  /* ── Handlers: Match Results Distribution ── */
  async function openResultModal(t: Tournament) {
    setResultTarget(t);
    setLoadingRegs(true);
    try {
      const regs = await fetchTournamentRegistrations(t.id);
      setResultRegs(regs);
      const initial: Record<string, { kills: string; rank: string; rankPrize: string }> = {};
      regs.forEach((r) => {
        initial[r.userId] = {
          kills: String(r.kills || 0),
          rank: r.rank ? String(r.rank) : '',
          rankPrize: String(r.rankPrize || 0),
        };
      });
      setResultInputs(initial);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not load registered players.'));
    } finally {
      setLoadingRegs(false);
    }
  }

  async function handleDistributeResults(e: FormEvent) {
    e.preventDefault();
    if (!resultTarget) return;
    setDistributing(true);
    try {
      const activeRegs = resultRegs.filter((reg) => reg.payoutStatus !== 'refunded');
      const rows = activeRegs.map((reg) => {
        const entry = resultInputs[reg.userId] || { kills: '0', rank: '0', rankPrize: '0' };
        return {
          registration: reg,
          kills: Number(entry.kills) || 0,
          rank: Number(entry.rank) || 0,
          rankPrize: Number(entry.rankPrize) || 0,
        };
      });
      await distributeMatchResultsAtomic(resultTarget, rows);
      await onRefreshTournaments();
      setResultTarget(null);
      showToast('ok', 'Match marked completed and prizes distributed.');
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not distribute match prizes.'));
    } finally {
      setDistributing(false);
    }
  }

  /* ── Handlers: Joined Players & Refund ── */
  async function openPlayersModal(t: Tournament) {
    setPlayersTarget(t);
    setLoadingPlayers(true);
    try {
      const regs = await fetchTournamentRegistrations(t.id);
      setPlayersRegs(regs);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not load joined players.'));
    } finally {
      setLoadingPlayers(false);
    }
  }

  async function handleRefundPlayer(reg: Registration) {
    if (!playersTarget) return;
    setRefundingUid(reg.userId);
    try {
      await refundPlayerEntryAtomic(playersTarget, reg);
      setPlayersRegs((prev) =>
        prev.map((r) => (r.userId === reg.userId ? { ...r, payoutStatus: 'refunded' } : r))
      );
      await onRefreshTournaments();
      showToast('ok', `Refunded ₹${formatCoins(reg.entryPaid)} to ${reg.ffIgn}'s wallet.`);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not refund player.'));
    } finally {
      setRefundingUid(null);
    }
  }

  async function handleRefundFromList(tournament: Tournament, reg: Registration) {
    const key = `${tournament.id}_${reg.userId}`;
    setRefundingKey(key);
    try {
      await refundPlayerEntryAtomic(tournament, reg);
      await onRefreshTournaments();
      showToast('ok', `Refunded ₹${formatCoins(reg.entryPaid)} to ${reg.ffIgn}'s wallet.`);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not refund player.'));
    } finally {
      setRefundingKey(null);
    }
  }

  /* ── Handlers: Kick Player & Manually Add Player ── */
  async function handleConfirmKick(refundEntryFee: boolean) {
    if (!kickTarget) return;
    const { tournament, reg } = kickTarget;
    setKicking(true);
    try {
      const refunded = await kickPlayerFromTournamentAtomic(tournament, reg, refundEntryFee);
      if (playersTarget?.id === tournament.id) {
        setPlayersRegs((prev) => prev.filter((r) => r.userId !== reg.userId));
      }
      await onRefreshTournaments();
      setKickTarget(null);
      if (refundEntryFee && refunded > 0) {
        showToast(
          'ok',
          `Kicked ${reg.ffIgn} from ${tournament.title} and refunded ₹${formatCoins(refunded)} Coins.`
        );
      } else {
        showToast('ok', `Kicked ${reg.ffIgn} from ${tournament.title}. Slot is now open.`);
      }
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not kick player.'));
    } finally {
      setKicking(false);
    }
  }

  function openAddPlayerModal(t: Tournament) {
    setAddPlayerTarget(t);
    setAddMode('registered');
    setSelectedAddUid('');
    setAddPlayerSearch('');
    setAddFfUid('');
    setAddFfIgn('');
    setAddPlayerName('');
    setAddPreferredSlot('');
    setAddPlayerError('');
  }

  async function handleAddPlayerSubmit(e: FormEvent) {
    e.preventDefault();
    if (!addPlayerTarget) return;
    setAddPlayerError('');
    const parsedSlot = addPreferredSlot ? Math.round(Number(addPreferredSlot)) : null;

    if (addMode === 'registered' && !selectedAddUid) {
      setAddPlayerError('Select a registered player or switch to Manual FF UID & IGN.');
      return;
    }

    setAddingPlayer(true);
    try {
      const result = await adminAddPlayerToTournamentAtomic(addPlayerTarget, {
        userId: addMode === 'registered' ? selectedAddUid : undefined,
        playerName: addPlayerName.trim() || addFfIgn.trim(),
        ffUid: addFfUid.trim(),
        ffIgn: addFfIgn.trim(),
        preferredSlot: parsedSlot,
      });
      await onRefreshTournaments();
      if (playersTarget?.id === addPlayerTarget.id) {
        const freshRegs = await fetchTournamentRegistrations(addPlayerTarget.id);
        setPlayersRegs(freshRegs);
      }
      showToast(
        'ok',
        `Added ${addFfIgn.trim()} to ${addPlayerTarget.title} (${result.slotLabel}).`
      );
      setAddPlayerTarget(null);
    } catch (err) {
      setAddPlayerError(extractFriendlyError(err, 'Could not add player to tournament.'));
    } finally {
      setAddingPlayer(false);
    }
  }

  /* ── Handlers: Send Coins to Winner ── */
  async function handleSendCoins(u: UserProfile) {
    const input = coinInputs[u.uid] || { amount: '', note: '' };
    const amt = Math.round(Number(input.amount));
    if (!Number.isFinite(amt) || amt < 1) {
      showToast('err', 'Enter a valid coin amount (minimum 1).');
      return;
    }
    setSendingUid(u.uid);
    try {
      const res = await sendCoinsToUserAtomic(u.uid, amt, input.note);
      setAllUsers((prev) =>
        prev.map((p) =>
          p.uid === u.uid
            ? {
                ...p,
                walletBalance: res.newBalance,
                totalWinnings: (p.totalWinnings || 0) + amt,
                matchesWon: res.matchesWon,
              }
            : p
        )
      );
      setCoinInputs((prev) => ({ ...prev, [u.uid]: { amount: '', note: '' } }));
      showToast(
        'ok',
        `Sent ${formatCoins(amt)} Coins to ${u.displayName}. Withdrawals unlocked!`
      );
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not send coins.'));
    } finally {
      setSendingUid(null);
    }
  }

  async function handleToggleMatchWinner(u: UserProfile, markWinner: boolean) {
    setWinnerBusyUid(u.uid);
    try {
      const nextWins = await setPlayerMatchWinner(u.uid, markWinner);
      setAllUsers((prev) =>
        prev.map((p) => (p.uid === u.uid ? { ...p, matchesWon: nextWins } : p))
      );
      showToast(
        'ok',
        markWinner
          ? `${u.displayName} marked as Match Winner (withdrawals unlocked).`
          : `Removed manual winner flag from ${u.displayName}.`
      );
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not update winner status.'));
    } finally {
      setWinnerBusyUid(null);
    }
  }

  async function handleDeleteMatch(t: Tournament) {
    try {
      await deleteTournament(t.id);
      await onRefreshTournaments();
      showToast('ok', `Deleted "${t.title}".`);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not delete match.'));
    }
  }

  /* ── Handlers: Payment Settings ── */
  async function handleQrUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPayFeedback(null);
    setCompressingQr(true);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 420,
        maxHeight: 420,
        quality: 0.78,
        maxDataUrlLength: 195000,
        backgroundColor: '#FFFFFF',
        forceJpeg: true,
      });
      setNewQr(compressed);
      setClearQr(false);
    } catch (err) {
      const msg = extractFriendlyError(err, 'Could not process QR code image.');
      setPayFeedback({ type: 'err', text: msg });
      showToast('err', msg);
    } finally {
      setCompressingQr(false);
    }
  }

  async function handleSavePayment(e: FormEvent) {
    e.preventDefault();
    setPayFeedback(null);
    if (!paySettings.upiId.trim() && !newQr && (clearQr || !paySettings.qrMediaId)) {
      const msg = 'Please upload a QR Code image or enter a Custom UPI ID before saving.';
      setPayFeedback({ type: 'err', text: msg });
      showToast('err', msg);
      return;
    }
    setSavingPay(true);
    try {
      const updated = await savePaymentSettings(adminUid, {
        upiId: paySettings.upiId,
        payeeName: paySettings.payeeName,
        instructions: paySettings.instructions,
        existingQrMediaId: paySettings.qrMediaId,
        newQrDataUrl: newQr?.dataUrl,
        newQrMimeType: newQr?.mimeType,
        clearQr,
      });
      setPaySettings(updated);
      setNewQr(null);
      setClearQr(false);
      setPayFeedback({ type: 'ok', text: 'Payment settings saved!' });
      showToast('ok', 'Payment settings saved!');
    } catch (err) {
      const msg = extractFriendlyError(err, 'Could not save payment settings.');
      setPayFeedback({ type: 'err', text: msg });
      showToast('err', msg);
    } finally {
      setSavingPay(false);
    }
  }

  /* ── Handlers: Dynamic App Logo ── */
  function handleLogoFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setLogoFeedback({
        type: 'err',
        text: 'Please choose a valid image file (PNG, JPG, WebP, SVG, or GIF).',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLogoFeedback({ type: 'err', text: 'Logo image must be smaller than 5 MB.' });
      return;
    }
    if (selectedLogoPreview) {
      URL.revokeObjectURL(selectedLogoPreview);
    }
    setSelectedLogoFile(file);
    setSelectedLogoPreview(URL.createObjectURL(file));
    setLogoFeedback(null);
  }

  async function handleSaveAppLogo(e: FormEvent) {
    e.preventDefault();
    if (!selectedLogoFile) {
      setLogoFeedback({ type: 'err', text: 'Please select a logo image first.' });
      return;
    }
    setSavingLogo(true);
    setLogoFeedback(null);
    try {
      await uploadAndSaveAppLogo(selectedLogoFile);
      if (selectedLogoPreview) {
        URL.revokeObjectURL(selectedLogoPreview);
      }
      setSelectedLogoFile(null);
      setSelectedLogoPreview('');
      setLogoFeedback({
        type: 'ok',
        text: 'App logo uploaded to Firebase Storage & updated live for all users!',
      });
      showToast('ok', 'App logo updated live across the entire app!');
    } catch (err) {
      const msg = extractFriendlyError(err, 'Could not upload app logo.');
      setLogoFeedback({ type: 'err', text: msg });
      showToast('err', msg);
    } finally {
      setSavingLogo(false);
    }
  }

  async function handleResetAppLogo() {
    setSavingLogo(true);
    setLogoFeedback(null);
    try {
      await resetAppLogo();
      if (selectedLogoPreview) {
        URL.revokeObjectURL(selectedLogoPreview);
      }
      setSelectedLogoFile(null);
      setSelectedLogoPreview('');
      setLogoFeedback({
        type: 'ok',
        text: 'Reverted to default ROAST KILLAR app logo for all users.',
      });
      showToast('ok', 'App logo reset to default.');
    } catch (err) {
      const msg = extractFriendlyError(err, 'Could not reset app logo.');
      setLogoFeedback({ type: 'err', text: msg });
      showToast('err', msg);
    } finally {
      setSavingLogo(false);
    }
  }

  /* ── Handlers: Deposit / Withdrawal Actions ── */
  async function handleDepositAction(dep: DepositRequest, action: 'approve' | 'reject') {
    setBusyId(dep.id);
    try {
      const note = adminNotes[dep.id] || '';
      if (action === 'approve') {
        await approveDepositAtomic(dep, note);
        setLivePopupDeposit((prev) => (prev?.id === dep.id ? null : prev));
        showToast(
          'ok',
          `Accepted! Added ${formatCoins(dep.amount)} Coins to ${dep.playerName}'s wallet.`
        );
      } else {
        await rejectDepositAtomic(dep, note);
        setLivePopupDeposit((prev) => (prev?.id === dep.id ? null : prev));
        showToast('ok', `Rejected deposit request for ${dep.playerName}. 0 Coins added.`);
      }
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Action failed.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleWithdrawalAction(wd: WithdrawalRequest, action: 'approve' | 'reject') {
    setBusyId(wd.id);
    try {
      const note = adminNotes[wd.id] || '';
      if (action === 'approve') {
        await approveWithdrawalAtomic(wd, note);
        showToast('ok', `Marked ₹${formatCoins(wd.amount)} payout as Paid.`);
      } else {
        await rejectWithdrawalAtomic(wd, note);
        showToast('ok', `Rejected withdrawal and refunded ${formatCoins(wd.amount)} Coins.`);
      }
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Action failed.'));
    } finally {
      setBusyId(null);
    }
  }

  const approvedDepCount = deposits.filter((d) => d.status === 'approved').length;
  const visibleDeposits =
    depFilter === 'all'
      ? deposits
      : depFilter === 'approved'
      ? deposits.filter((d) => d.status === 'approved')
      : pendingDeposits;
  const visibleWithdrawals =
    reqFilter === 'pending' ? withdrawals.filter((w) => w.status === 'pending') : withdrawals;

  const filteredUsers = (() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return allUsers.slice(0, 20);
    return allUsers.filter((u) => {
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.phoneNumber || '').toLowerCase().includes(q) ||
        (u.uid || '').toLowerCase().includes(q) ||
        (u.ffUid || '').toLowerCase().includes(q) ||
        (u.ffIgn || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    });
  })();

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* TOP-OF-DASHBOARD PROMINENT 'SEND COINS / QUICK ACCEPT' BANNER */}
      {pendingDeposits.length > 0 && (() => {
        const usersByUid = new Map(allUsers.map((u) => [u.uid, u]));
        return (
          <div
            role="alert"
            className="bg-[#1B1209] border-2 border-[#F97316] rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xl shadow-[#F97316]/15"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#F97316]/25 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#F97316]/20 border border-[#F97316]/50 text-[#FB923C] shrink-0">
                  <Bell className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#FB923C]">
                    New Deposit Request — Action Needed ({pendingDeposits.length})
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Verify payment in your UPI / FamPay app, then tap Send Coins / Accept to credit instantly.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {notifPermission === 'default' && (
                  <button
                    type="button"
                    onClick={() => void requestAdminNotifications()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-[#F97316]/20 border border-[#F97316]/50 text-[#FB923C] hover:bg-[#F97316]/30"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    Enable Push Alerts
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-lg border border-white/15 bg-[#0A0C0F] text-slate-200 hover:bg-white/[0.06]"
                  title={soundEnabled ? 'Mute alert sound & vibration' : 'Enable alert sound & vibration'}
                >
                  {soundEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-[#FB923C]" />
                      Sound &amp; Vibrate On
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                      Muted
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {pendingDeposits.map((dep) => {
                const prof = usersByUid.get(dep.userId);
                const ffUidDisplay = dep.playerFfUid || prof?.ffUid || '—';
                return (
                  <div
                    key={dep.id}
                    className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xl bg-[#0A0C0F] border border-[#F97316]/35"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {dep.screenshotMediaId && (
                        <button
                          type="button"
                          onClick={() => setPreviewMediaId(dep.screenshotMediaId)}
                          className="shrink-0 w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border border-[#F97316]/50 bg-[#12151B] hover:opacity-90 transition-opacity"
                          title="Tap to enlarge payment screenshot proof"
                        >
                          <ArenaImage
                            mediaId={dep.screenshotMediaId}
                            alt="Payment screenshot proof"
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <div className="space-y-1.5 min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-[#FB923C] leading-snug">
                          New Deposit Alert: {dep.playerName} (UID: {ffUidDisplay}) deposited ₹{formatCoins(dep.amount)}!
                        </p>
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide text-amber-300 font-mono-num leading-none">
                            ₹{formatCoins(dep.amount)} = {formatCoins(dep.amount)} Coins
                          </span>
                          <span className="text-xs font-semibold text-emerald-400">
                            via {dep.paymentApp || 'UPI App'}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono-num text-slate-400 break-all">
                          User ID: {dep.userId}
                          {' · '}
                          {dep.utr ? (
                            <span className="text-amber-200 font-semibold">UTR / Ref: {dep.utr}</span>
                          ) : (
                            <span>Paid via QR/UPI</span>
                          )}
                          {' · '}
                          {formatExactDateTime(dep.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === dep.id}
                        onClick={() => void handleDepositAction(dep, 'approve')}
                        className="inline-flex items-center justify-center gap-1.5 px-5 py-3 text-xs sm:text-sm font-extrabold rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white shadow-lg whitespace-nowrap"
                      >
                        <Coins className="w-4 h-4" />
                        {busyId === dep.id
                          ? 'Sending...'
                          : `Send Coins / Accept (+${formatCoins(dep.amount)})`}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === dep.id}
                        onClick={() => void handleDepositAction(dep, 'reject')}
                        className="px-4 py-3 text-xs sm:text-sm font-bold rounded-xl bg-red-600/90 hover:bg-red-500 disabled:opacity-50 text-white whitespace-nowrap"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Command Header */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-wide text-white">
            COMMAND Panel
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-time FamPay deposits, match refunds, winner coin transfers, withdrawals, and rooms.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#12151B] border border-white/[0.08]">
          {(
            [
              { id: 'matches', label: `Matches (${tournaments.length})` },
              { id: 'users', label: `All Users / Players (${allUsers.length})` },
              {
                id: 'joined',
                label: 'Joined Players',
                badge: activeJoinedCount,
              },
              { id: 'history', label: 'All History & Logs' },
              { id: 'create', label: 'Create' },
              {
                id: 'deposits',
                label: 'Deposits',
                badge: pendingDepCount || undefined,
              },
              {
                id: 'withdraws',
                label: 'Withdraw Requests',
                badge: pendingWdCount,
              },
              { id: 'send-coins', label: 'Send Coins' },
              { id: 'logo', label: 'Change App Logo' },
              { id: 'payments', label: 'Payment Settings' },
            ] as Array<{ id: AdminTab; label: string; badge?: number }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === item.id ? 'bg-[#F97316] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <span>{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span
                  className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-mono-num font-bold rounded-full ${
                    tab === item.id ? 'bg-white text-[#0A0C0F]' : 'bg-[#F97316] text-white'
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {/* Real-Time Auto-Approved Deposit Alerts Banner */}
      {recentAutoAlerts.length > 0 && (() => {
        const usersByUid = new Map(allUsers.map((u) => [u.uid, u]));
        return (
          <div
            role="alert"
            className="bg-[#0F1814] border border-emerald-500/50 rounded-xl p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <Bell className="w-4 h-4" />
                <span>
                  New Auto-Approved Deposits ({recentAutoAlerts.length})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-white/15 text-slate-200 hover:bg-white/[0.06]"
                  title={soundEnabled ? 'Mute alert sound & vibration' : 'Enable alert sound & vibration'}
                >
                  {soundEnabled ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                      Sound &amp; Vibrate On
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                      Muted
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setRecentAutoAlerts([])}
                  className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-white/15 text-slate-300 hover:bg-white/[0.06]"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="space-y-2.5">
              {recentAutoAlerts.map((dep) => {
                const prof = usersByUid.get(dep.userId);
                const ffUidDisplay = dep.playerFfUid || prof?.ffUid || '—';
                return (
                  <div
                    key={dep.id}
                    className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 p-3.5 rounded-lg bg-[#0A0C0F] border border-emerald-500/25"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {dep.screenshotMediaId && (
                        <button
                          type="button"
                          onClick={() => setPreviewMediaId(dep.screenshotMediaId)}
                          className="w-16 h-16 rounded-lg overflow-hidden border border-white/15 bg-[#12151B] shrink-0 hover:border-emerald-400 transition-colors"
                          title="Click to enlarge payment screenshot"
                        >
                          <ArenaImage
                            mediaId={dep.screenshotMediaId}
                            alt={`Payment screenshot from ${dep.playerName}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      )}
                      <div className="text-sm text-white min-w-0 space-y-1">
                        <p className="leading-snug">
                          <span className="font-semibold text-emerald-400">New Auto-Approved Deposit: </span>
                          <span className="font-semibold">{dep.playerName}</span> added{' '}
                          <span className="font-mono-num font-bold text-amber-300">
                            ₹{formatCoins(dep.amount)} ({formatCoins(dep.amount)} Coins)
                          </span>{' '}
                          <span className="text-xs text-slate-300">
                            via {dep.paymentApp || 'UPI App'}
                          </span>
                        </p>
                        <p className="text-xs text-slate-400 font-mono-num">
                          UID: {ffUidDisplay} · {formatExactDateTime(dep.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {dep.screenshotMediaId && (
                        <button
                          type="button"
                          onClick={() => setPreviewMediaId(dep.screenshotMediaId)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.06]"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          View Proof
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setRecentAutoAlerts((prev) => prev.filter((item) => item.id !== dep.id))
                        }
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/15"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Live Popup Notification for Newly Submitted Deposits */}
      {livePopupDeposit && (() => {
        const usersByUid = new Map(allUsers.map((u) => [u.uid, u]));
        const prof = usersByUid.get(livePopupDeposit.userId);
        const ffUidDisplay = livePopupDeposit.playerFfUid || prof?.ffUid || '—';
        const isAutoApproved = livePopupDeposit.status === 'approved';
        return (
          <div
            role="alertdialog"
            aria-label="New deposit notification"
            className={`fixed top-20 right-4 z-50 w-[calc(100%-2rem)] max-w-md bg-[#12151B] border-2 rounded-2xl shadow-2xl overflow-hidden ${
              isAutoApproved ? 'border-emerald-500' : 'border-[#F97316]'
            }`}
          >
            <div
              className={`px-4 py-2.5 border-b flex items-center justify-between gap-2 ${
                isAutoApproved
                  ? 'bg-[#0E1E17] border-emerald-500/30'
                  : 'bg-[#1E150E] border-[#F97316]/30'
              }`}
            >
              <span
                className={`inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider ${
                  isAutoApproved ? 'text-emerald-400' : 'text-[#FB923C]'
                }`}
              >
                <Bell className="w-4 h-4" />
                {isAutoApproved ? 'New Auto-Approved Deposit' : 'New Deposit Request'}
              </span>
              <button
                type="button"
                onClick={() => setLivePopupDeposit(null)}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08]"
                aria-label="Dismiss popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              {isAutoApproved ? (
                <div className="space-y-1.5">
                  <p className="text-xs sm:text-sm font-bold text-emerald-400 leading-snug">
                    New Deposit Alert: {livePopupDeposit.playerName} (UID: {ffUidDisplay}) deposited ₹{formatCoins(livePopupDeposit.amount)}!
                  </p>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    <span className="font-mono-num font-bold text-amber-300">
                      ₹{formatCoins(livePopupDeposit.amount)} ({formatCoins(livePopupDeposit.amount)} Coins)
                    </span>{' '}
                    via{' '}
                    <span className="font-semibold text-white">
                      {livePopupDeposit.paymentApp || 'UPI App'}
                    </span>{' '}
                    — credited to wallet.
                    <span className="block text-[11px] font-mono-num text-slate-400 mt-1 break-all">
                      User ID: {livePopupDeposit.userId} · {formatExactDateTime(livePopupDeposit.createdAt)}
                    </span>
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-xs sm:text-sm font-bold text-[#FB923C] leading-snug">
                    New Deposit Alert: {livePopupDeposit.playerName} (UID: {ffUidDisplay}) deposited ₹{formatCoins(livePopupDeposit.amount)}!
                  </p>
                  <p className="font-display text-3xl font-extrabold font-mono-num text-amber-300 leading-none">
                    ₹{formatCoins(livePopupDeposit.amount)} = {formatCoins(livePopupDeposit.amount)} Coins
                  </p>
                  <p className="text-xs text-emerald-400 font-semibold">
                    via {livePopupDeposit.paymentApp || 'UPI App'}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-400 break-all">
                    User ID: {livePopupDeposit.userId} · FF UID: {ffUidDisplay}
                    {livePopupDeposit.utr ? ` · UTR: ${livePopupDeposit.utr}` : ''}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500">
                    {formatExactDateTime(livePopupDeposit.createdAt)}
                  </p>
                </div>
              )}

              {livePopupDeposit.screenshotMediaId && (
                <button
                  type="button"
                  onClick={() => setPreviewMediaId(livePopupDeposit.screenshotMediaId)}
                  className="block w-full rounded-lg overflow-hidden border border-white/12 bg-[#0A0C0F] hover:border-emerald-400 transition-colors"
                  title="Click to enlarge screenshot"
                >
                  <ArenaImage
                    mediaId={livePopupDeposit.screenshotMediaId}
                    alt={`Payment proof from ${livePopupDeposit.playerName}`}
                    className="w-full max-h-44 object-contain bg-[#0A0C0F]"
                  />
                </button>
              )}

              {isAutoApproved ? (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  {livePopupDeposit.screenshotMediaId ? (
                    <button
                      type="button"
                      onClick={() => setPreviewMediaId(livePopupDeposit.screenshotMediaId)}
                      className="py-2.5 px-4 text-xs font-semibold rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.06]"
                    >
                      View Screenshot
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => setLivePopupDeposit(null)}
                    className={`py-2.5 px-4 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white ${
                      livePopupDeposit.screenshotMediaId ? '' : 'col-span-2'
                    }`}
                  >
                    Got It
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={busyId === livePopupDeposit.id}
                    onClick={() => void handleDepositAction(livePopupDeposit, 'approve')}
                    className="py-2.5 px-3 text-xs font-extrabold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                  >
                    {busyId === livePopupDeposit.id
                      ? 'Sending...'
                      : `Send Coins / Accept (+${formatCoins(livePopupDeposit.amount)})`}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === livePopupDeposit.id}
                    onClick={() => void handleDepositAction(livePopupDeposit, 'reject')}
                    className="py-2.5 px-4 text-xs font-bold rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Floating Toast (always visible on mobile & desktop) */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl text-xs font-semibold border shadow-2xl ${
            toast.type === 'ok'
              ? 'bg-[#12151B] border-emerald-500/50 text-emerald-300'
              : 'bg-[#12151B] border-red-500/50 text-red-300'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Admin Live Analytics Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Total Downloads / Registered Users</p>
          <p className="mt-1 font-display text-3xl font-bold text-white tabular-nums">
            {formatCoins(
              Math.max(publicStats.registeredUsers, publicStats.appDownloads, allUsers.length)
            )}
          </p>
        </div>
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Currently Active Users</p>
          <p className="mt-1 font-display text-3xl font-bold text-emerald-400 tabular-nums">
            {formatCoins(activeUsersOnline)}
          </p>
        </div>
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Total Players Joined in Matches</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#FB923C] tabular-nums">
            {formatCoins(
              Math.max(
                activeJoinedCount,
                tournaments.reduce((sum, t) => sum + (Number(t.filledSlots) || 0), 0)
              )
            )}
          </p>
        </div>
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Total Deposits Received</p>
          <p className="mt-1 font-display text-3xl font-bold text-amber-400 tabular-nums">
            ₹
            {formatCoins(
              deposits
                .filter((d) => d.status === 'approved')
                .reduce((sum, d) => sum + (Number(d.amount) || 0), 0)
            )}
          </p>
        </div>
      </div>

      {/* ─────────────── TAB 1A: ALL USERS / PLAYERS ─────────────── */}
      {tab === 'users' && (() => {
        const q = allUsersSearch.trim().toLowerCase();
        const totalCoinsAcrossUsers = allUsers.reduce(
          (sum, u) => sum + Math.max(0, Number(u.walletBalance) || 0),
          0
        );
        const list = allUsers
          .filter((u) => {
            if (!q) return true;
            return (
              (u.displayName || '').toLowerCase().includes(q) ||
              (u.email || '').toLowerCase().includes(q) ||
              (u.ffUid || '').toLowerCase().includes(q) ||
              (u.ffIgn || '').toLowerCase().includes(q) ||
              (u.uid || '').toLowerCase().includes(q)
            );
          })
          .sort((a, b) => {
            if (allUsersSort === 'balance-desc') {
              return (Number(b.walletBalance) || 0) - (Number(a.walletBalance) || 0);
            }
            if (allUsersSort === 'balance-asc') {
              return (Number(a.walletBalance) || 0) - (Number(b.walletBalance) || 0);
            }
            return (a.displayName || '').localeCompare(b.displayName || '');
          });

        return (
          <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                    <Users className="w-5 h-5 text-amber-400" />
                    All Users / Players ({allUsers.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Live directory of every registered player with their Name, Email, Free Fire UID,
                    and exact current coin balance.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={allUsersSearch}
                      onChange={(e) => setAllUsersSearch(e.target.value)}
                      placeholder="Search Name, Email, FF UID..."
                      className="w-56 pl-8 pr-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                    />
                  </div>
                  <select
                    aria-label="Sort players"
                    value={allUsersSort}
                    onChange={(e) =>
                      setAllUsersSort(e.target.value as 'balance-desc' | 'balance-asc' | 'name')
                    }
                    className="px-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-slate-200 focus:border-[#F97316]"
                  >
                    <option value="balance-desc">Highest Coins</option>
                    <option value="balance-asc">Lowest Coins</option>
                    <option value="name">Name (A–Z)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadUsers()}
                    disabled={loadingUsers}
                    className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-300 hover:bg-white/[0.05]"
                  >
                    {loadingUsers ? 'Syncing...' : 'Refresh'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-xs pt-1 border-t border-white/[0.06]">
                <div>
                  <span className="text-slate-400">Showing: </span>
                  <span className="font-mono-num font-semibold text-white">
                    {list.length} / {allUsers.length} Players
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-slate-400">Total Coins Held by Players: </span>
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-mono-num font-bold text-amber-300">
                    {formatCoins(totalCoinsAcrossUsers)} Coins
                  </span>
                </div>
              </div>
            </div>

            {list.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                {allUsers.length === 0
                  ? 'No registered users found yet.'
                  : `No players matched "${allUsersSearch}".`}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                      <th className="py-3 px-5 font-medium">Name</th>
                      <th className="py-3 px-3 font-medium">Email</th>
                      <th className="py-3 px-3 font-medium">Free Fire UID</th>
                      <th className="py-3 px-3 font-medium text-right">Matches</th>
                      <th className="py-3 px-3 font-medium">Winner / Withdraw</th>
                      <th className="py-3 px-5 font-medium text-right">Current Coin Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {list.map((u) => {
                      const eligible = isWithdrawalEligible(u);
                      const hasPrizeWinnings = (Number(u.totalWinnings) || 0) > 0;
                      const manualWinner = (Number(u.matchesWon) || 0) >= 1;
                      return (
                        <tr key={u.uid} className="hover:bg-white/[0.02]">
                          <td className="py-3.5 px-5 min-w-[160px]">
                            <p className="text-xs font-semibold text-white">{u.displayName || 'Player'}</p>
                            {u.ffIgn && (
                              <p className="text-[11px] text-slate-500">IGN: {u.ffIgn}</p>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-xs text-slate-300 min-w-[190px]">
                            {u.email || '—'}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {u.ffUid ? (
                              <div className="inline-flex items-center gap-2">
                                <span className="font-mono-num text-xs text-slate-200">{u.ffUid}</span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(u.ffUid || '', `au_uid_${u.uid}`)}
                                  className="inline-flex items-center gap-0.5 text-[11px] text-[#FB923C] hover:underline"
                                  title="Copy Free Fire UID"
                                >
                                  {copiedKey === `au_uid_${u.uid}` ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  {copiedKey === `au_uid_${u.uid}` ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono-num text-xs text-slate-300 whitespace-nowrap">
                            {u.matchesPlayed || 0}
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              {eligible ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                                  <Trophy className="w-3 h-3" />
                                  Unlocked
                                </span>
                              ) : (
                                <span className="text-[11px] font-medium text-slate-500">Locked</span>
                              )}
                              {!manualWinner ? (
                                <button
                                  type="button"
                                  disabled={winnerBusyUid === u.uid}
                                  onClick={() => void handleToggleMatchWinner(u, true)}
                                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                                >
                                  {winnerBusyUid === u.uid ? 'Saving...' : 'Mark Winner'}
                                </button>
                              ) : !hasPrizeWinnings ? (
                                <button
                                  type="button"
                                  disabled={winnerBusyUid === u.uid}
                                  onClick={() => void handleToggleMatchWinner(u, false)}
                                  className="px-2 py-1 text-[10px] font-semibold rounded-md border border-white/12 text-slate-400 hover:text-white disabled:opacity-50"
                                >
                                  Unmark
                                </button>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C1608] border border-amber-400/40 font-mono-num text-xs font-bold text-amber-300">
                              <Coins className="w-3.5 h-3.5 text-amber-400" />
                              {formatCoins(u.walletBalance)} Coins
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* ─────────────── TAB 1C: ALL HISTORY & LOGS ─────────────── */}
      {tab === 'history' && (() => {
        const usersByUid = new Map(allUsers.map((u) => [u.uid, u]));
        type HistoryRow = {
          id: string;
          category: 'deposits' | 'joins' | 'withdrawals';
          typeLabel: string;
          playerName: string;
          email: string;
          ffUid: string;
          currentBalance: number | null;
          screenshotMediaId: string;
          upiOrAccount: string;
          utr: string;
          amount: number;
          amountSign: '+' | '-' | '';
          modeLabel: string;
          matchTitle: string;
          timestamp: DepositRequest['createdAt'] | null;
          timeMs: number;
          statusLabel: 'Accepted' | 'Approved' | 'Successful' | 'Pending' | 'Rejected' | 'Completed' | 'Refunded';
        };

        const rows: HistoryRow[] = [
          ...deposits.map((d): HistoryRow => {
            const prof = usersByUid.get(d.userId);
            const statusLabel: HistoryRow['statusLabel'] =
              d.status === 'approved'
                ? 'Accepted'
                : d.status === 'rejected'
                ? 'Rejected'
                : 'Pending';
            return {
              id: `dep_${d.id}`,
              category: 'deposits',
              typeLabel: 'Deposit',
              playerName: d.playerName || prof?.displayName || 'Player',
              email: d.playerEmail || prof?.email || '',
              ffUid: d.playerFfUid || prof?.ffUid || '',
              currentBalance: prof ? Number(prof.walletBalance) || 0 : null,
              screenshotMediaId: d.screenshotMediaId || '',
              upiOrAccount: d.paymentApp ? `via ${d.paymentApp}` : d.payerUpiId || '',
              utr: d.utr || '',
              amount: Number(d.amount) || 0,
              amountSign: '+',
              modeLabel: '',
              matchTitle: '',
              timestamp: d.createdAt ?? null,
              timeMs: d.createdAt?.toMillis?.() ?? 0,
              statusLabel,
            };
          }),
          ...allJoinedEntries.map(({ tournament, reg }): HistoryRow => {
            const prof = usersByUid.get(reg.userId);
            const statusLabel: HistoryRow['statusLabel'] =
              reg.payoutStatus === 'refunded'
                ? 'Refunded'
                : reg.payoutStatus === 'paid' || reg.payoutStatus === 'no_prize'
                ? 'Completed'
                : tournament.status === 'completed'
                ? 'Completed'
                : 'Approved';
            return {
              id: `join_${tournament.id}_${reg.userId}`,
              category: 'joins',
              typeLabel: 'Match Join',
              playerName: reg.ffIgn || reg.playerName || 'Player',
              email: prof?.email || '',
              ffUid: reg.ffUid || '',
              currentBalance: prof ? Number(prof.walletBalance) || 0 : null,
              screenshotMediaId: '',
              upiOrAccount: '',
              utr: '',
              amount: Number(reg.entryPaid) || 0,
              amountSign: '-',
              modeLabel: getModeDisplayLabel(tournament.mode),
              matchTitle: `${tournament.title} (Slot #${reg.slotNumber})`,
              timestamp: reg.createdAt ?? null,
              timeMs: reg.createdAt?.toMillis?.() ?? 0,
              statusLabel,
            };
          }),
          ...withdrawals.map((w): HistoryRow => {
            const prof = usersByUid.get(w.userId);
            const isBank = w.payoutMethod === 'bank';
            const upiOrAccount = isBank
              ? `Bank ${w.bankAccountNumber || ''} (${w.bankIfsc || ''})${
                  w.bankMobileNumber ? ` · Mob: ${w.bankMobileNumber}` : ''
                }`.trim()
              : w.upiId || '';
            const statusLabel: HistoryRow['statusLabel'] =
              w.status === 'approved'
                ? 'Completed'
                : w.status === 'rejected'
                ? 'Rejected'
                : 'Pending';
            return {
              id: `wd_${w.id}`,
              category: 'withdrawals',
              typeLabel: 'Withdrawal',
              playerName: w.playerName || prof?.displayName || 'Player',
              email: w.playerEmail || prof?.email || '',
              ffUid: w.playerFfUid || prof?.ffUid || '',
              currentBalance: prof ? Number(prof.walletBalance) || 0 : null,
              screenshotMediaId: '',
              upiOrAccount,
              utr: w.adminNote || '',
              amount: Number(w.amount) || 0,
              amountSign: '-',
              modeLabel: '',
              matchTitle: '',
              timestamp: w.createdAt ?? null,
              timeMs: w.createdAt?.toMillis?.() ?? 0,
              statusLabel,
            };
          }),
        ].sort((a, b) => b.timeMs - a.timeMs);

        const q = historySearch.trim().toLowerCase();
        const filteredRows = rows.filter((r) => {
          if (historyFilter !== 'all' && r.category !== historyFilter) return false;
          if (!q) return true;
          return (
            r.playerName.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.ffUid.toLowerCase().includes(q) ||
            r.upiOrAccount.toLowerCase().includes(q) ||
            r.utr.toLowerCase().includes(q) ||
            r.modeLabel.toLowerCase().includes(q) ||
            r.matchTitle.toLowerCase().includes(q) ||
            r.statusLabel.toLowerCase().includes(q)
          );
        });

        const depCount = rows.filter((r) => r.category === 'deposits').length;
        const joinCount = rows.filter((r) => r.category === 'joins').length;
        const wdCount = rows.filter((r) => r.category === 'withdrawals').length;

        return (
          <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                    <History className="w-5 h-5 text-[#FB923C]" />
                    All History &amp; Logs ({filteredRows.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Complete chronological log of FamPay deposits, match joins, and withdrawals
                    with exact timestamps.
                  </p>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search Name, UID, UPI, UTR, Mode..."
                    className="w-full sm:w-64 pl-8 pr-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${rows.length})` },
                    { id: 'deposits', label: `Deposits (${depCount})` },
                    { id: 'joins', label: `Match Joins (${joinCount})` },
                    { id: 'withdrawals', label: `Withdrawals (${wdCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHistoryFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      historyFilter === f.id
                        ? 'bg-[#F97316] text-white'
                        : 'bg-[#0A0C0F] border border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredRows.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                No history records match your current filter.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-3 font-medium">Name, Email &amp; FF UID</th>
                      <th className="py-3 px-3 font-medium">Payment Proof / Details</th>
                      <th className="py-3 px-3 font-medium text-right">Coins Added / Used</th>
                      <th className="py-3 px-3 font-medium text-right">Wallet Balance</th>
                      <th className="py-3 px-3 font-medium">Match Mode Joined</th>
                      <th className="py-3 px-3 font-medium">Exact Date &amp; Time</th>
                      <th className="py-3 px-4 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredRows.map((row) => {
                      const statusCls =
                        row.statusLabel === 'Accepted' ||
                        row.statusLabel === 'Approved' ||
                        row.statusLabel === 'Successful' ||
                        row.statusLabel === 'Completed'
                          ? 'text-emerald-400'
                          : row.statusLabel === 'Rejected'
                          ? 'text-red-400'
                          : row.statusLabel === 'Refunded'
                          ? 'text-sky-400'
                          : 'text-amber-400';

                      const typeCls =
                        row.category === 'deposits'
                          ? 'text-emerald-400'
                          : row.category === 'withdrawals'
                          ? 'text-[#FB923C]'
                          : 'text-slate-200';

                      return (
                        <tr key={row.id} className="hover:bg-white/[0.02]">
                          <td className={`py-3.5 px-4 text-xs font-semibold whitespace-nowrap ${typeCls}`}>
                            {row.typeLabel}
                          </td>
                          <td className="py-3.5 px-3 min-w-[180px]">
                            <p className="text-xs font-semibold text-white">{row.playerName}</p>
                            {row.email && (
                              <p className="text-[11px] text-slate-400 truncate max-w-[200px]">
                                {row.email}
                              </p>
                            )}
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-num text-slate-400">
                              <span>{row.ffUid ? `UID: ${row.ffUid}` : 'UID: —'}</span>
                              {row.ffUid && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(row.ffUid, `huid_${row.id}`)}
                                  className="text-[#FB923C] hover:underline"
                                  title="Copy Free Fire UID"
                                >
                                  {copiedKey === `huid_${row.id}` ? 'Copied' : 'Copy'}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-3 min-w-[190px] text-xs">
                            {row.upiOrAccount && (
                              <div className="flex items-center gap-1.5 font-mono-num text-slate-200">
                                <span className="truncate max-w-[170px]">{row.upiOrAccount}</span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(row.upiOrAccount, `hupi_${row.id}`)}
                                  className="text-[11px] text-[#FB923C] hover:underline shrink-0"
                                >
                                  {copiedKey === `hupi_${row.id}` ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            )}
                            {row.utr && (
                              <div className="flex items-center gap-1.5 font-mono-num text-slate-300 mt-0.5">
                                <span className="truncate max-w-[170px]">
                                  {row.category === 'deposits' ? `UTR: ${row.utr}` : `Ref: ${row.utr}`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(row.utr, `hutr_${row.id}`)}
                                  className="text-[11px] text-[#FB923C] hover:underline shrink-0"
                                >
                                  {copiedKey === `hutr_${row.id}` ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            )}
                            {row.screenshotMediaId && (
                              <button
                                type="button"
                                onClick={() => setPreviewMediaId(row.screenshotMediaId)}
                                className="inline-flex items-center gap-1 mt-1 text-[11px] font-semibold text-sky-400 hover:underline"
                              >
                                <ImageIcon className="w-3 h-3" />
                                View Proof
                              </button>
                            )}
                            {!row.upiOrAccount && !row.utr && !row.screenshotMediaId && (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td
                            className={`py-3.5 px-3 text-right font-mono-num text-xs font-semibold whitespace-nowrap ${
                              row.amountSign === '+' ? 'text-emerald-400' : 'text-white'
                            }`}
                          >
                            {row.amountSign}₹{formatCoins(row.amount)}
                            <span className="block text-[10px] font-normal text-slate-400">
                              {row.amountSign}{formatCoins(row.amount)} Coins
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono-num text-xs text-amber-300 whitespace-nowrap">
                            {row.currentBalance !== null
                              ? `${formatCoins(row.currentBalance)} Coins`
                              : '—'}
                          </td>
                          <td className="py-3.5 px-3 min-w-[170px] text-xs">
                            {row.modeLabel ? (
                              <>
                                <p className="font-medium text-[#FB923C]">{row.modeLabel}</p>
                                <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                  {row.matchTitle}
                                </p>
                              </>
                            ) : (
                              <span className="text-slate-600">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-[11px] font-mono-num text-slate-300 whitespace-nowrap">
                            {formatExactDateTime(row.timestamp)}
                          </td>
                          <td className={`py-3.5 px-4 text-right text-xs font-semibold whitespace-nowrap ${statusCls}`}>
                            {row.statusLabel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })()}

      {/* ─────────────── TAB 1: MATCHES & RESULTS ─────────────── */}
      {tab === 'matches' && (
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold text-white">
              Match History & Management
            </h2>
            <div className="flex items-center gap-2.5">
              {tournaments.length === 0 && (
                <button
                  type="button"
                  onClick={() => void handleSeedStarters()}
                  disabled={seeding}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.05] disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FB923C]" />
                  {seeding ? 'Loading...' : 'Load 4 Starter Matches'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('create')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                New Match
              </button>
            </div>
          </div>

          {tournaments.length === 0 ? (
            <div className="py-14 text-center px-6">
              <p className="text-sm text-slate-400">
                No tournaments created yet. Publish a new match or load 4 starter arenas above.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                    <th className="py-3 px-5 font-medium">Match</th>
                    <th className="py-3 px-3 font-medium">Schedule</th>
                    <th className="py-3 px-3 font-medium text-right">Fee / Pool</th>
                    <th className="py-3 px-3 font-medium text-right">Slots</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 px-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {tournaments.map((t) => (
                    <tr key={t.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 min-w-[220px]">
                        <p className="text-white font-medium leading-snug">{t.title}</p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {t.mapName} · {getModeDisplayLabel(t.mode)} ·{' '}
                          <span className={t.roomReleased ? 'text-emerald-400' : 'text-amber-400'}>
                            {t.roomReleased ? 'Room set' : 'Room pending'}
                          </span>
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {formatMatchDate(t.startTime)}
                        <br />
                        <span className="text-slate-500">{formatMatchTime(t.startTime)}</span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-xs whitespace-nowrap">
                        <span className="text-white">₹{formatCoins(t.entryFee)}</span>
                        <br />
                        <span className="text-[#FB923C]">₹{formatCoins(t.prizePool)}</span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono-num text-xs text-slate-300 whitespace-nowrap">
                        {t.filledSlots}/{t.totalSlots}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Status for ${t.title}`}
                          value={t.status}
                          disabled={t.status === 'completed'}
                          onChange={(e) =>
                            void updateTournamentStatus(
                              t.id,
                              e.target.value as Tournament['status']
                            ).then(() => {
                              showToast('ok', 'Status updated.');
                              return onRefreshTournaments();
                            })
                          }
                          className="text-xs px-2.5 py-1.5 rounded-md bg-[#0A0C0F] border border-white/12 text-slate-200 disabled:opacity-60"
                        >
                          <option value="upcoming">Upcoming</option>
                          <option value="live">Live</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void openPlayersModal(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[#181C24] hover:bg-[#1F242E] border border-white/10 text-slate-200"
                            title="View joined players, kick or refund entry fee"
                          >
                            <Users className="w-3.5 h-3.5" />
                            Players
                          </button>
                          <button
                            type="button"
                            onClick={() => openAddPlayerModal(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-300"
                            title="Manually add a player into this match"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Add Player
                          </button>
                          <button
                            type="button"
                            onClick={() => void openRoomEditor(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[#181C24] hover:bg-[#1F242E] border border-white/10 text-slate-200"
                            title="Set Room ID & Password"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Room
                          </button>
                          {t.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => void openResultModal(t)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-[#F97316]/15 hover:bg-[#F97316]/25 border border-[#F97316]/30 text-[#FB923C]"
                              title="Enter results and pay winners"
                            >
                              <Trophy className="w-3.5 h-3.5" />
                              Results
                            </button>
                          )}
                          {t.filledSlots === 0 && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteMatch(t)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/10"
                              title="Delete empty tournament"
                              aria-label={`Delete ${t.title}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─────────────── TAB 1B: LIVE JOINED PLAYERS ─────────────── */}
      {tab === 'joined' && (() => {
        const q = joinedSearch.trim().toLowerCase();
        const filteredJoined = allJoinedEntries.filter(({ tournament, reg }) => {
          if (joinedModeFilter !== 'ALL' && tournament.mode !== joinedModeFilter) {
            return false;
          }
          if (!q) return true;
          return (
            reg.ffIgn.toLowerCase().includes(q) ||
            reg.ffUid.toLowerCase().includes(q) ||
            reg.playerName.toLowerCase().includes(q) ||
            tournament.title.toLowerCase().includes(q) ||
            getModeDisplayLabel(tournament.mode).toLowerCase().includes(q)
          );
        });

        const activeLobbyTournament =
          tournaments.find((t) => t.id === selectedLobbyTid) ||
          tournaments.find((t) => t.status === 'upcoming' || t.status === 'live') ||
          tournaments[0] ||
          null;

        const lobbySlotsFromRegs: LobbySlot[] = activeLobbyTournament
          ? (regsByTid[activeLobbyTournament.id] || [])
              .filter((r) => r.payoutStatus !== 'refunded')
              .map((r) => {
                const assign = getSlotAssignment(
                  r.slotNumber,
                  activeLobbyTournament.mode,
                  activeLobbyTournament.totalSlots
                );
                return {
                  id: String(r.slotNumber),
                  tournamentId: activeLobbyTournament.id,
                  slotNumber: r.slotNumber,
                  team: r.team || assign.team,
                  teamSlotNumber: r.teamSlotNumber || assign.teamSlotNumber,
                  ffIgn: r.ffIgn,
                  ffUid: r.ffUid,
                  createdAt: r.createdAt || null,
                };
              })
          : [];

        const handleCopyRoster = async () => {
          if (!activeLobbyTournament) return;
          const isTeam = isTeamVersusMode(
            activeLobbyTournament.mode,
            activeLobbyTournament.totalSlots
          );
          let text = `${activeLobbyTournament.title} (${getModeDisplayLabel(
            activeLobbyTournament.mode
          )})\n`;
          if (isTeam) {
            const teamA = lobbySlotsFromRegs
              .filter((s) => s.team === 'A')
              .sort((a, b) => a.teamSlotNumber - b.teamSlotNumber);
            const teamB = lobbySlotsFromRegs
              .filter((s) => s.team === 'B')
              .sort((a, b) => a.teamSlotNumber - b.teamSlotNumber);
            text += `\nTEAM A:\n${
              teamA.length > 0
                ? teamA.map((s) => `  Slot ${s.teamSlotNumber}: ${s.ffIgn} (UID: ${s.ffUid})`).join('\n')
                : '  (No players yet)'
            }\n\nTEAM B:\n${
              teamB.length > 0
                ? teamB.map((s) => `  Slot ${s.teamSlotNumber}: ${s.ffIgn} (UID: ${s.ffUid})`).join('\n')
                : '  (No players yet)'
            }`;
          } else {
            const sorted = [...lobbySlotsFromRegs].sort((a, b) => a.slotNumber - b.slotNumber);
            text += `\nSLOTS:\n${
              sorted.length > 0
                ? sorted.map((s) => `  #${s.slotNumber}: ${s.ffIgn} (UID: ${s.ffUid})`).join('\n')
                : '  (No players yet)'
            }`;
          }
          await handleCopy(text, `roster_${activeLobbyTournament.id}`);
        };

        const handleSyncPublicLobby = async () => {
          if (!activeLobbyTournament) return;
          setSyncingLobby(true);
          try {
            const synced = await syncMissingLobbySlots(
              activeLobbyTournament,
              regsByTid[activeLobbyTournament.id] || []
            );
            showToast(
              'ok',
              synced > 0
                ? `Synced ${synced} legacy slot${synced === 1 ? '' : 's'} to the public lobby.`
                : 'Public Team A / Team B lobby is already up to date.'
            );
          } catch (err) {
            showToast('err', extractFriendlyError(err, 'Could not sync lobby slots.'));
          } finally {
            setSyncingLobby(false);
          }
        };

        return (
          <div className="space-y-5">
            {/* Team A vs Team B Live Room Lobby for Admin Custom Room Setup */}
            {activeLobbyTournament && (
              <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                      <Users className="w-5 h-5 text-sky-400" />
                      Team A vs Team B Room Lobby
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Use this exact team &amp; slot layout when creating the Free Fire Custom Room.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Select match lobby"
                      value={activeLobbyTournament.id}
                      onChange={(e) => setSelectedLobbyTid(e.target.value)}
                      className="px-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-slate-200 max-w-[260px] focus:border-[#F97316]"
                    >
                      {tournaments.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({t.filledSlots}/{t.totalSlots})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => openAddPlayerModal(activeLobbyTournament)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      + Add Player
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyRoster()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
                    >
                      {copiedKey === `roster_${activeLobbyTournament.id}` ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === `roster_${activeLobbyTournament.id}`
                        ? 'Copied Roster!'
                        : 'Copy Room Roster'}
                    </button>
                    <button
                      type="button"
                      disabled={syncingLobby}
                      onClick={() => void handleSyncPublicLobby()}
                      className="px-3 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-300 hover:bg-white/[0.05] disabled:opacity-50"
                      title="Backfill older player registrations into public lobby slots"
                    >
                      {syncingLobby ? 'Syncing...' : 'Sync Legacy Slots'}
                    </button>
                  </div>
                </div>

                <TeamLobbyBoard
                  tournament={activeLobbyTournament}
                  slots={lobbySlotsFromRegs}
                  adminMode
                  onKickSlot={(slot) => {
                    const matchReg = (regsByTid[activeLobbyTournament.id] || []).find(
                      (r) => r.slotNumber === slot.slotNumber && r.payoutStatus !== 'refunded'
                    );
                    const fallbackReg: Registration = {
                      tournamentId: activeLobbyTournament.id,
                      userId: `manual_${slot.ffUid}`,
                      playerName: slot.ffIgn,
                      ffUid: slot.ffUid,
                      ffIgn: slot.ffIgn,
                      slotNumber: slot.slotNumber,
                      team: slot.team,
                      teamSlotNumber: slot.teamSlotNumber,
                      entryPaid: 0,
                      kills: 0,
                      rank: 0,
                      rankPrize: 0,
                      totalPrize: 0,
                      payoutStatus: 'pending',
                      createdAt: slot.createdAt as Registration['createdAt'],
                      updatedAt: slot.createdAt as Registration['updatedAt'],
                    };
                    setKickTarget({
                      tournament: activeLobbyTournament,
                      reg: matchReg || fallbackReg,
                    });
                  }}
                />
              </div>
            )}

            <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#FB923C]" />
                  Joined Players ({activeJoinedCount} Active)
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Live feed showing every player&apos;s Game UID, In-Game Name, team slot, and
                  chosen mode as soon as they join.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={joinedSearch}
                    onChange={(e) => setJoinedSearch(e.target.value)}
                    placeholder="Search IGN, UID, or match..."
                    className="w-56 pl-8 pr-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                  />
                </div>
                <select
                  aria-label="Filter joined players by mode"
                  value={joinedModeFilter}
                  onChange={(e) => setJoinedModeFilter(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-slate-200 focus:border-[#F97316]"
                >
                  <option value="ALL">All Modes</option>
                  {BATTLEGROUND_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredJoined.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                {allJoinedEntries.length === 0
                  ? 'No players have joined any match yet. New entries will appear here instantly.'
                  : 'No joined players match your current filter.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                      <th className="py-3 px-5 font-medium">In-Game Name</th>
                      <th className="py-3 px-3 font-medium">Game UID</th>
                      <th className="py-3 px-3 font-medium">Chosen Mode</th>
                      <th className="py-3 px-3 font-medium">Match / Team Slot</th>
                      <th className="py-3 px-3 font-medium text-right">Entry</th>
                      <th className="py-3 px-3 font-medium">Joined</th>
                      <th className="py-3 px-5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredJoined.map(({ tournament, reg }) => {
                      const rowKey = `${tournament.id}_${reg.userId}`;
                      const isRefunded = reg.payoutStatus === 'refunded';
                      const isPaid = reg.payoutStatus === 'paid';
                      const assign = getSlotAssignment(
                        reg.slotNumber,
                        tournament.mode,
                        tournament.totalSlots
                      );
                      const teamSide = reg.team || assign.team;
                      const teamBadgeClass =
                        teamSide === 'A'
                          ? 'text-sky-300'
                          : teamSide === 'B'
                          ? 'text-[#FB923C]'
                          : 'text-slate-400';
                      return (
                        <tr key={rowKey} className="hover:bg-white/[0.02]">
                          <td className="py-3.5 px-5 min-w-[160px]">
                            <p className="text-white font-semibold text-xs">{reg.ffIgn}</p>
                            <p className="text-[11px] text-slate-500">{reg.playerName}</p>
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <span className="font-mono-num text-xs text-slate-200">
                                {reg.ffUid}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopy(reg.ffUid, `uid_${rowKey}`)}
                                className="inline-flex items-center gap-0.5 text-[11px] text-[#FB923C] hover:underline"
                                title="Copy Game UID"
                              >
                                {copiedKey === `uid_${rowKey}` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                {copiedKey === `uid_${rowKey}` ? 'Copied' : 'Copy'}
                              </button>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-xs font-medium text-[#FB923C] whitespace-nowrap">
                            {getModeDisplayLabel(tournament.mode)}
                          </td>
                          <td className="py-3.5 px-3 min-w-[170px]">
                            <p className="text-xs text-slate-200 truncate max-w-[220px]">
                              {tournament.title}
                            </p>
                            <p className={`text-[11px] font-mono-num font-semibold ${teamBadgeClass}`}>
                              {assign.label} ({reg.slotNumber}/{tournament.totalSlots})
                            </p>
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono-num text-xs text-slate-200 whitespace-nowrap">
                            ₹{formatCoins(reg.entryPaid)}
                          </td>
                          <td className="py-3.5 px-3 text-[11px] text-slate-400 whitespace-nowrap tabular-nums">
                            {formatDateTimeShort(reg.createdAt)}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isRefunded ? (
                                <span className="text-xs font-medium text-amber-400">Refunded</span>
                              ) : isPaid ? (
                                <span className="text-xs font-medium text-emerald-400">Paid</span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={refundingKey === rowKey}
                                  onClick={() => void handleRefundFromList(tournament, reg)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-amber-500/40 text-amber-300 hover:bg-amber-500/15 disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {refundingKey === rowKey ? 'Refunding...' : 'Refund'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setKickTarget({ tournament, reg })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-300"
                              >
                                <Trash2 className="w-3 h-3" />
                                Kick
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            </div>
          </div>
        );
      })()}

      {/* ─────────────── TAB 2: CREATE TOURNAMENT ─────────────── */}
      {tab === 'create' && (
        <form
          onSubmit={handleCreateTournament}
          className="bg-[#12151B] border border-white/[0.08] rounded-xl p-6 space-y-6"
        >
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Create New Tournament</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload a custom thumbnail or choose an arena banner. Room ID & Password can be added
              now or anytime later.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            <div className="md:col-span-2">
              <label htmlFor="c-title" className="block text-xs font-medium text-slate-300 mb-1.5">
                Match Title
              </label>
              <input
                id="c-title"
                type="text"
                required
                maxLength={FIELD_LIMITS.TOURNAMENT_TITLE_MAX}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Bermuda Midnight Cup — Squad"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>

            <div>
              <label htmlFor="c-map" className="block text-xs font-medium text-slate-300 mb-1.5">
                Map
              </label>
              <input
                id="c-map"
                type="text"
                required
                maxLength={FIELD_LIMITS.MAP_NAME_MAX}
                value={mapName}
                onChange={(e) => setMapName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              />
            </div>

            <div>
              <label htmlFor="c-mode" className="block text-xs font-medium text-slate-300 mb-1.5">
                Battleground Mode
              </label>
              <select
                id="c-mode"
                value={mode}
                onChange={(e) => handleModeSelect(e.target.value as TournamentMode)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              >
                {BATTLEGROUND_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.slotsLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="c-date" className="block text-xs font-medium text-slate-300 mb-1.5">
                Match Date & Time
              </label>
              <input
                id="c-date"
                type="datetime-local"
                required
                value={startLocal}
                onChange={(e) => setStartLocal(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              />
            </div>

            <div>
              <label htmlFor="c-slots" className="block text-xs font-medium text-slate-300 mb-1.5">
                Max Player Slots
              </label>
              {(() => {
                const modeCfg = getModeConfig(mode);
                const allowed = modeCfg?.allowedSlots ?? [];
                if (allowed.length > 1) {
                  return (
                    <div className="grid grid-cols-2 gap-2" id="c-slots">
                      {allowed.map((slotCount) => {
                        const active = Number(totalSlots) === slotCount;
                        return (
                          <button
                            key={slotCount}
                            type="button"
                            onClick={() => setTotalSlots(String(slotCount))}
                            className={`py-2.5 px-3 text-xs font-mono-num font-semibold rounded-lg border transition-colors ${
                              active
                                ? 'bg-[#F97316]/15 border-[#F97316] text-white'
                                : 'bg-[#0A0C0F] border-white/12 text-slate-400 hover:text-white'
                            }`}
                          >
                            {slotCount} Players Max
                          </button>
                        );
                      })}
                    </div>
                  );
                }
                return (
                  <div
                    id="c-slots"
                    className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F]/60 border border-white/10 text-slate-200 flex items-center justify-between"
                  >
                    <span>{totalSlots} Players Max</span>
                    <span className="text-[11px] text-slate-500">Fixed for mode</span>
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="c-fee" className="block text-xs font-medium text-slate-300 mb-1.5">
                Entry Fee (Coins / ₹)
              </label>
              <input
                id="c-fee"
                type="number"
                min={0}
                required
                value={entryFee}
                onChange={(e) => setEntryFee(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="c-prize" className="block text-xs font-medium text-slate-300 mb-1.5">
                Winning Prize Pool (₹)
              </label>
              <input
                id="c-prize"
                type="number"
                min={0}
                required
                value={prizePool}
                onChange={(e) => setPrizePool(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              />
            </div>
            <div>
              <label htmlFor="c-kill" className="block text-xs font-medium text-slate-300 mb-1.5">
                Per Kill Reward (₹)
              </label>
              <input
                id="c-kill"
                type="number"
                min={0}
                required
                value={perKillPrize}
                onChange={(e) => setPerKillPrize(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              />
            </div>
          </div>

          {/* Thumbnail Upload or Built-in Presets */}
          <div className="space-y-3">
            <span className="block text-xs font-medium text-slate-300">
              Tournament Thumbnail / Banner
            </span>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {BUILT_IN_BANNERS.map((banner) => {
                const active = !customThumb && selectedBannerUrl === banner.url;
                return (
                  <button
                    key={banner.id}
                    type="button"
                    onClick={() => {
                      setCustomThumb(null);
                      setSelectedBannerUrl(banner.url);
                      setMapName(banner.mapName);
                    }}
                    className={`relative aspect-[16/9] rounded-lg overflow-hidden border transition-all ${
                      active
                        ? 'border-[#F97316] ring-2 ring-[#F97316]/40'
                        : 'border-white/10 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={banner.url}
                      alt={banner.label}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 px-2 py-1.5 bg-gradient-to-t from-black/90 to-transparent text-[11px] font-medium text-white text-left truncate">
                      {banner.label}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.05] cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#FB923C]" />
                {customThumb ? 'Change Uploaded Thumbnail' : 'Upload Custom Thumbnail'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleThumbUpload(e)}
                  className="sr-only"
                />
              </label>
              {customThumb && (
                <div className="inline-flex items-center gap-2 text-xs text-emerald-400">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Custom image selected ({Math.round(customThumb.sizeBytes / 1024)} KB)</span>
                  <button
                    type="button"
                    onClick={() => setCustomThumb(null)}
                    className="text-slate-400 hover:text-white underline"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Custom Rules */}
          <div>
            <label htmlFor="c-rules" className="block text-xs font-medium text-slate-300 mb-1.5">
              Custom Match Rules
            </label>
            <textarea
              id="c-rules"
              rows={6}
              required
              maxLength={FIELD_LIMITS.RULES_MAX}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              placeholder="No Hack, No Panel, No Team-up..."
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          {/* Optional Room ID & Password */}
          <div className="pt-4 border-t border-white/[0.08]">
            <p className="text-xs font-medium text-slate-300 mb-3">
              Room ID & Password (Optional — you can also add these later)
            </p>
            <div className="grid sm:grid-cols-2 gap-4">
              <input
                type="text"
                maxLength={FIELD_LIMITS.ROOM_ID_MAX}
                value={initRoomId}
                onChange={(e) => setInitRoomId(e.target.value)}
                placeholder="Room ID (leave blank to add later)"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
              <input
                type="text"
                maxLength={FIELD_LIMITS.ROOM_PASS_MAX}
                value={initRoomPass}
                onChange={(e) => setInitRoomPass(e.target.value)}
                placeholder="Password (leave blank to add later)"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="px-6 py-3 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white transition-colors"
            >
              {creating ? 'Publishing...' : 'Publish Tournament'}
            </button>
          </div>
        </form>
      )}

      {/* ─────────────── TAB 3: DEPOSITS QUEUE ─────────────── */}
      {tab === 'deposits' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#12151B] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setDepFilter('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  depFilter === 'all' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                All ({deposits.length})
              </button>
              <button
                type="button"
                onClick={() => setDepFilter('approved')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  depFilter === 'approved' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Accepted ({approvedDepCount})
              </button>
              <button
                type="button"
                onClick={() => setDepFilter('pending')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  depFilter === 'pending' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Pending ({pendingDepCount})
              </button>
            </div>
            <button
              type="button"
              onClick={() => void loadRequests()}
              disabled={loadingReq}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/12 text-slate-300 hover:bg-white/[0.05]"
            >
              Sync
            </button>
          </div>

          <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Deposits &amp; Coin Approval Log
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Deposits require a payment screenshot and appear here live for verification.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
              >
                {soundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                    Sound &amp; Vibrate On
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    Alert Sound Off
                  </>
                )}
              </button>
            </div>
            {visibleDeposits.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                No {depFilter === 'all' ? '' : depFilter === 'approved' ? 'accepted ' : 'pending '}
                deposit records.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {(() => {
                  const usersByUid = new Map(allUsers.map((u) => [u.uid, u]));
                  return visibleDeposits.map((dep) => {
                    const prof = usersByUid.get(dep.userId);
                    const ffUidVal = dep.playerFfUid || prof?.ffUid || '';
                    return (
                      <div
                        key={dep.id}
                        className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          {dep.screenshotMediaId && (
                            <button
                              type="button"
                              onClick={() => setPreviewMediaId(dep.screenshotMediaId)}
                              className="w-16 h-16 rounded-lg overflow-hidden border border-white/15 bg-[#0A0C0F] shrink-0 hover:border-[#F97316] transition-colors"
                              title="Click to enlarge payment screenshot"
                            >
                              <ArenaImage
                                mediaId={dep.screenshotMediaId}
                                alt={`Payment proof from ${dep.playerName}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          )}
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="font-mono-num text-base font-bold text-white">
                                ₹{formatCoins(dep.amount)}
                              </span>
                              <span className="text-xs font-mono-num text-[#FB923C]">
                                ({formatCoins(dep.amount)} Coins)
                              </span>
                              <span className="text-sm text-slate-100 font-semibold">
                                {dep.playerName}
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  dep.status === 'approved'
                                    ? 'text-emerald-400'
                                    : dep.status === 'rejected'
                                    ? 'text-red-400'
                                    : 'text-amber-400'
                                }`}
                              >
                                {dep.status === 'approved'
                                  ? 'Accepted'
                                  : dep.status === 'rejected'
                                  ? 'Rejected'
                                  : 'Pending'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                              <span className="font-mono-num text-slate-300">
                                FF UID: {ffUidVal || '—'}
                              </span>
                              {ffUidVal && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopy(ffUidVal, `duid_${dep.id}`)}
                                  className="inline-flex items-center gap-1 text-[#FB923C] hover:underline"
                                >
                                  {copiedKey === `duid_${dep.id}` ? 'Copied' : 'Copy UID'}
                                </button>
                              )}
                              {dep.payerUpiId && (
                                <>
                                  <span className="font-mono-num text-slate-300">
                                    UPI: {dep.payerUpiId}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopy(dep.payerUpiId || '', `dupi_${dep.id}`)}
                                    className="inline-flex items-center gap-1 text-[#FB923C] hover:underline"
                                  >
                                    {copiedKey === `dupi_${dep.id}` ? 'Copied' : 'Copy UPI'}
                                  </button>
                                </>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                              <span className="font-medium text-white">
                                via {dep.paymentApp || 'UPI App'}
                              </span>
                              {dep.utr && (
                                <>
                                  <span className="font-mono-num text-slate-300">
                                    UTR: {dep.utr}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void handleCopy(dep.utr, dep.id)}
                                    className="inline-flex items-center gap-1 text-[#FB923C] hover:underline"
                                  >
                                    {copiedKey === dep.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                    {copiedKey === dep.id ? 'Copied' : 'Copy UTR'}
                                  </button>
                                </>
                              )}
                              <span className="font-mono-num text-slate-400">
                                {formatExactDateTime(dep.createdAt)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          {dep.screenshotMediaId && (
                            <button
                              type="button"
                              onClick={() => setPreviewMediaId(dep.screenshotMediaId)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
                            >
                              <ImageIcon className="w-3.5 h-3.5" />
                              View Proof
                            </button>
                          )}

                          {dep.status === 'pending' && (
                            <>
                              <input
                                type="text"
                                maxLength={FIELD_LIMITS.ADMIN_NOTE_MAX}
                                value={adminNotes[dep.id] || ''}
                                onChange={(e) =>
                                  setAdminNotes((prev) => ({ ...prev, [dep.id]: e.target.value }))
                                }
                                placeholder="Optional note"
                                className="w-36 px-2.5 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600"
                              />
                              <button
                                type="button"
                                disabled={busyId === dep.id}
                                onClick={() => void handleDepositAction(dep, 'approve')}
                                className="px-4 py-2 text-xs font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white whitespace-nowrap"
                              >
                                {busyId === dep.id ? 'Processing...' : 'Accept'}
                              </button>
                              <button
                                type="button"
                                disabled={busyId === dep.id}
                                onClick={() => void handleDepositAction(dep, 'reject')}
                                className="px-4 py-2 text-xs font-bold rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white whitespace-nowrap"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────── TAB 4: WITHDRAW REQUESTS ─────────────── */}
      {tab === 'withdraws' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#12151B] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setReqFilter('pending')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  reqFilter === 'pending' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Pending Only ({pendingWdCount})
              </button>
              <button
                type="button"
                onClick={() => setReqFilter('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  reqFilter === 'all' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                All History ({withdrawals.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => void loadRequests()}
              disabled={loadingReq}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/12 text-slate-300 hover:bg-white/[0.05]"
            >
              Sync
            </button>
          </div>

          <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h2 className="font-display text-2xl font-bold text-white">Withdraw Requests</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Pay players via FamPay using their UPI ID or Bank Account details below, then click
                Mark as Paid.
              </p>
            </div>
            {visibleWithdrawals.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                No {reqFilter === 'pending' ? 'pending ' : ''}withdrawal requests.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {visibleWithdrawals.map((wd) => {
                  const isBank = wd.payoutMethod === 'bank';
                  const playerProfile = allUsers.find((u) => u.uid === wd.userId);
                  const ffUid = wd.playerFfUid || playerProfile?.ffUid || '';
                  const bankSummary = isBank
                    ? `Holder: ${wd.bankHolderName || '-'} | A/C: ${wd.bankAccountNumber || '-'} | IFSC: ${wd.bankIfsc || '-'} | Mobile: ${wd.bankMobileNumber || '-'}`
                    : '';
                  return (
                    <div
                      key={wd.id}
                      className="p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                    >
                      <div className="space-y-2.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-mono-num text-lg font-extrabold text-amber-300">
                            ₹{formatCoins(wd.amount)}
                          </span>
                          <span className="text-sm text-white font-semibold">{wd.playerName}</span>
                          {ffUid ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-mono-num text-slate-300 bg-[#0A0C0F] border border-white/10 rounded-md px-2 py-0.5">
                              UID: {ffUid}
                              <button
                                type="button"
                                onClick={() => void handleCopy(ffUid, `${wd.id}_uid`)}
                                className="text-[#FB923C] hover:underline"
                                title="Copy Free Fire UID"
                              >
                                {copiedKey === `${wd.id}_uid` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                            </span>
                          ) : (
                            <span className="text-xs text-slate-500">UID: —</span>
                          )}
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            {isBank ? 'Bank Transfer' : 'UPI'}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              wd.status === 'approved'
                                ? 'text-emerald-400'
                                : wd.status === 'rejected'
                                ? 'text-red-400'
                                : 'text-amber-400'
                            }`}
                          >
                            {wd.status === 'approved'
                              ? 'Paid'
                              : wd.status === 'rejected'
                              ? 'Rejected (Refunded)'
                              : 'Pending'}
                          </span>
                        </div>

                        {isBank ? (
                          <div className="bg-[#0A0C0F] border border-white/[0.08] rounded-lg p-3 space-y-2.5">
                            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-slate-500 text-[10px] uppercase">Account Holder</p>
                                  <p className="text-slate-100 font-medium truncate">
                                    {wd.bankHolderName || '—'}
                                  </p>
                                </div>
                                {wd.bankHolderName && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopy(wd.bankHolderName || '', `${wd.id}_holder`)
                                    }
                                    className="text-[#FB923C] hover:underline shrink-0 text-[11px]"
                                  >
                                    {copiedKey === `${wd.id}_holder` ? 'Copied' : 'Copy'}
                                  </button>
                                )}
                              </div>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-slate-500 text-[10px] uppercase">Account Number</p>
                                  <p className="font-mono-num text-white break-all">
                                    {wd.bankAccountNumber || '—'}
                                  </p>
                                </div>
                                {wd.bankAccountNumber && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopy(wd.bankAccountNumber || '', `${wd.id}_acc`)
                                    }
                                    className="text-[#FB923C] hover:underline shrink-0 text-[11px]"
                                  >
                                    {copiedKey === `${wd.id}_acc` ? 'Copied' : 'Copy'}
                                  </button>
                                )}
                              </div>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-slate-500 text-[10px] uppercase">IFSC Code</p>
                                  <p className="font-mono-num text-white">{wd.bankIfsc || '—'}</p>
                                </div>
                                {wd.bankIfsc && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopy(wd.bankIfsc || '', `${wd.id}_ifsc`)
                                    }
                                    className="text-[#FB923C] hover:underline shrink-0 text-[11px]"
                                  >
                                    {copiedKey === `${wd.id}_ifsc` ? 'Copied' : 'Copy'}
                                  </button>
                                )}
                              </div>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-slate-500 text-[10px] uppercase">Mobile Number</p>
                                  <p className="font-mono-num text-white">
                                    {wd.bankMobileNumber || '—'}
                                  </p>
                                </div>
                                {wd.bankMobileNumber && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopy(wd.bankMobileNumber || '', `${wd.id}_mob`)
                                    }
                                    className="text-[#FB923C] hover:underline shrink-0 text-[11px]"
                                  >
                                    {copiedKey === `${wd.id}_mob` ? 'Copied' : 'Copy'}
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="pt-2 border-t border-white/[0.06] flex justify-end">
                              <button
                                type="button"
                                onClick={() => void handleCopy(bankSummary, `${wd.id}_all`)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#F97316]/15 border border-[#F97316]/35 text-[#FB923C] hover:bg-[#F97316]/25"
                              >
                                {copiedKey === `${wd.id}_all` ? (
                                  <Check className="w-3 h-3" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                {copiedKey === `${wd.id}_all` ? 'Copied All!' : 'Copy Bank Details'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center gap-3 text-xs bg-[#0A0C0F] border border-white/[0.08] rounded-lg px-3.5 py-2.5 w-fit">
                            <span className="text-slate-500 text-[10px] uppercase font-semibold">
                              UPI ID
                            </span>
                            <span className="font-mono-num text-sm font-semibold text-white">
                              {wd.upiId}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(wd.upiId, wd.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#F97316] hover:bg-[#EA580C] text-white"
                            >
                              {copiedKey === wd.id ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              {copiedKey === wd.id ? 'Copied!' : 'Copy UPI'}
                            </button>
                          </div>
                        )}

                        <p className="text-[11px] text-slate-500">
                          {wd.playerEmail} · {formatDateTimeShort(wd.createdAt)}
                        </p>
                      </div>

                      {wd.status === 'pending' && (
                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          <input
                            type="text"
                            maxLength={FIELD_LIMITS.ADMIN_NOTE_MAX}
                            value={adminNotes[wd.id] || ''}
                            onChange={(e) =>
                              setAdminNotes((prev) => ({ ...prev, [wd.id]: e.target.value }))
                            }
                            placeholder="Payout UTR / note"
                            className="w-36 px-2.5 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600"
                          />
                          <button
                            type="button"
                            disabled={busyId === wd.id}
                            onClick={() => void handleWithdrawalAction(wd, 'approve')}
                            className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                          >
                            Mark as Paid
                          </button>
                          <button
                            type="button"
                            disabled={busyId === wd.id}
                            onClick={() => void handleWithdrawalAction(wd, 'reject')}
                            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/15 disabled:opacity-50"
                          >
                            Reject & Refund
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────── TAB 5: SEND COINS TO WINNER ─────────────── */}
      {tab === 'send-coins' && (
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <Coins className="w-5 h-5 text-[#FB923C]" />
                Send Coins to Winner
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Search any player by Name, Phone Number, Free Fire UID, IGN, Email, or Wallet UID.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadUsers()}
              disabled={loadingUsers}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/12 text-slate-300 hover:bg-white/[0.05] self-start sm:self-auto"
            >
              {loadingUsers ? 'Loading...' : 'Refresh Players'}
            </button>
          </div>

          <div className="p-5 border-b border-white/[0.06]">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search by Name, Phone Number, UID, or IGN..."
                className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>
          </div>

          {loadingUsers ? (
            <p className="py-10 text-center text-sm text-slate-400">Loading registered players...</p>
          ) : filteredUsers.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">
              No players matched &ldquo;{userSearch}&rdquo;.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredUsers.map((u) => {
                const draft = coinInputs[u.uid] || { amount: '', note: '' };
                const eligible = isWithdrawalEligible(u);
                const manualWinner = (Number(u.matchesWon) || 0) >= 1;
                return (
                  <div
                    key={u.uid}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-sm font-semibold text-white">{u.displayName}</span>
                        <span className="font-mono-num text-xs font-semibold text-[#FB923C]">
                          Balance: {formatCoins(u.walletBalance)} Coins
                        </span>
                        {eligible ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                            <Trophy className="w-3 h-3" />
                            Withdrawals Unlocked
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500">Withdrawals Locked</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                        {u.phoneNumber && (
                          <span className="font-mono-num text-slate-300">Phone: {u.phoneNumber}</span>
                        )}
                        {u.ffUid && (
                          <span className="font-mono-num">FF UID: {u.ffUid}</span>
                        )}
                        {u.ffIgn && <span>IGN: {u.ffIgn}</span>}
                        <span className="truncate">{u.email}</span>
                      </div>
                      <p className="text-[11px] font-mono-num text-slate-500 truncate">
                        Wallet UID: {u.uid}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!manualWinner && (
                        <button
                          type="button"
                          disabled={winnerBusyUid === u.uid}
                          onClick={() => void handleToggleMatchWinner(u, true)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                        >
                          <Trophy className="w-3.5 h-3.5" />
                          {winnerBusyUid === u.uid ? 'Marking...' : 'Mark Match Winner'}
                        </button>
                      )}
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={draft.amount}
                        onChange={(e) =>
                          setCoinInputs((prev) => ({
                            ...prev,
                            [u.uid]: { ...draft, amount: e.target.value },
                          }))
                        }
                        placeholder="Coins"
                        className="w-24 px-3 py-2 text-xs font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                      />
                      <input
                        type="text"
                        maxLength={80}
                        value={draft.note}
                        onChange={(e) =>
                          setCoinInputs((prev) => ({
                            ...prev,
                            [u.uid]: { ...draft, note: e.target.value },
                          }))
                        }
                        placeholder="Match / note (optional)"
                        className="w-44 px-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                      />
                      <button
                        type="button"
                        disabled={sendingUid === u.uid}
                        onClick={() => void handleSendCoins(u)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {sendingUid === u.uid ? 'Sending...' : 'Send'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─────────────── TAB 3B: CHANGE APP LOGO (FIREBASE STORAGE + REAL-TIME) ─────────────── */}
      {tab === 'logo' && (
        <form
          onSubmit={(e) => void handleSaveAppLogo(e)}
          className="bg-[#12151B] border border-white/[0.08] rounded-xl p-6 max-w-2xl space-y-6"
        >
          <div>
            <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-[#FB923C]" />
              Change App Logo
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Upload a new official app logo to Firebase Storage (
              <span className="font-mono-num text-slate-300">branding/app-logo</span>) and sync it
              via <span className="font-mono-num text-slate-300">settings/appConfig</span>. It
              updates immediately in the Header, Footer, Login screens, Install modal, and browser
              tab Favicon for all users without refreshing.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#0A0C0F] border border-white/[0.08] flex flex-col items-center gap-3 text-center">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Current Live Logo
              </span>
              <AppLogo className="w-24 h-24 rounded-2xl object-cover border border-white/15 bg-[#12151B]" />
              <span className="text-[11px] text-slate-400">
                {customLogoUrl ? 'Custom Firebase Logo Active' : 'Default ROAST KILLAR Logo'}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#0A0C0F] border border-dashed border-[#F97316]/45 flex flex-col items-center justify-center gap-3 text-center">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#FB923C]">
                New Logo Preview
              </span>
              {selectedLogoPreview ? (
                <img
                  src={selectedLogoPreview}
                  alt="Selected new app logo preview"
                  className="w-24 h-24 rounded-2xl object-cover border border-[#F97316]/60 bg-[#12151B]"
                />
              ) : (
                <div className="w-24 h-24 rounded-2xl border border-white/10 bg-[#12151B] flex flex-col items-center justify-center text-slate-500">
                  <Upload className="w-6 h-6 mb-1" />
                  <span className="text-[10px]">No file chosen</span>
                </div>
              )}
              <span className="text-[11px] text-slate-400 truncate max-w-full px-2">
                {selectedLogoFile
                  ? `${selectedLogoFile.name} (${Math.max(1, Math.round(selectedLogoFile.size / 1024))} KB)`
                  : 'PNG, JPG, WebP, SVG, or GIF (max 5 MB)'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/15 text-white cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-[#FB923C]" />
              <span>{selectedLogoFile ? 'Choose Different Image' : 'Upload Logo Image'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                onChange={handleLogoFileChange}
                className="sr-only"
              />
            </label>

            {selectedLogoFile && (
              <button
                type="button"
                disabled={savingLogo}
                onClick={() => {
                  if (selectedLogoPreview) URL.revokeObjectURL(selectedLogoPreview);
                  setSelectedLogoFile(null);
                  setSelectedLogoPreview('');
                  setLogoFeedback(null);
                }}
                className="px-3.5 py-2.5 text-xs font-medium rounded-lg border border-white/12 text-slate-300 hover:text-white hover:bg-white/[0.05]"
              >
                Clear Selection
              </button>
            )}
          </div>

          {logoFeedback && (
            <div
              role="alert"
              className={`px-4 py-3 rounded-xl text-xs font-medium border break-words ${
                logoFeedback.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/35 text-red-300'
              }`}
            >
              {logoFeedback.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={savingLogo || !selectedLogoFile}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-bold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white shadow-lg"
            >
              <Check className="w-4 h-4" />
              {savingLogo ? 'Uploading & Saving...' : 'OK / Save Logo'}
            </button>

            {customLogoUrl && (
              <button
                type="button"
                disabled={savingLogo}
                onClick={() => void handleResetAppLogo()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg border border-white/15 text-slate-300 hover:text-white hover:bg-white/[0.05] disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset to Default
              </button>
            )}
          </div>

          <p className="text-[11px] text-slate-500 truncate">
            Active source: <span className="font-mono-num">{currentAppLogoUrl}</span>
          </p>
        </form>
      )}

      {/* ─────────────── TAB 4: PAYMENT SETTINGS ─────────────── */}
      {tab === 'payments' && (
        <form
          onSubmit={handleSavePayment}
          className="bg-[#12151B] border border-white/[0.08] rounded-xl p-6 max-w-2xl space-y-5"
        >
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Payment Settings</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload your UPI Payment QR Code and enter your Custom UPI ID. Values remain blank
              until you configure them.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-5 items-start">
            <div className="w-40 h-40 rounded-xl overflow-hidden bg-[#0A0C0F] border border-white/12 flex items-center justify-center shrink-0">
              {newQr ? (
                <img
                  src={newQr.dataUrl}
                  alt="New QR Code Preview"
                  className="w-full h-full object-contain bg-white"
                />
              ) : !clearQr && paySettings.qrMediaId ? (
                <ArenaImage
                  mediaId={paySettings.qrMediaId}
                  alt="Current Payment QR Code"
                  className="w-full h-full object-contain bg-white"
                />
              ) : (
                <span className="text-xs text-slate-500 text-center px-3">No QR Uploaded</span>
              )}
            </div>

            <div className="space-y-3 flex-1">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/12 text-white cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#FB923C]" />
                {compressingQr ? 'Compressing QR...' : 'Upload / Replace QR Code'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleQrUpload(e)}
                  className="sr-only"
                />
              </label>
              {newQr && (
                <p className="text-xs text-emerald-400 font-medium">
                  QR ready to save ({Math.round(newQr.sizeBytes / 1024)} KB compressed)
                </p>
              )}
              {(paySettings.qrMediaId || newQr) && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewQr(null);
                      setClearQr(true);
                      setPayFeedback(null);
                    }}
                    className="text-xs text-red-400 hover:underline"
                  >
                    Remove QR Code
                  </button>
                </div>
              )}
              <p className="text-xs text-slate-400">
                Supports PNG, JPG, or WebP. Automatically resized on a white background and
                compressed under 200 KB for reliable saving and fast scanning.
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="pay-upi" className="block text-xs font-medium text-slate-300 mb-1.5">
              Custom UPI ID
            </label>
            <input
              id="pay-upi"
              type="text"
              maxLength={FIELD_LIMITS.UPI_ID_MAX}
              value={paySettings.upiId}
              onChange={(e) => setPaySettings((prev) => ({ ...prev, upiId: e.target.value }))}
              placeholder={`Leave blank to use ${DEFAULT_FAMPAY_UPI}`}
              className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="pay-name" className="block text-xs font-medium text-slate-300 mb-1.5">
              Payee Display Label (Optional)
            </label>
            <input
              id="pay-name"
              type="text"
              maxLength={FIELD_LIMITS.PAYEE_NAME_MAX}
              value={paySettings.payeeName}
              onChange={(e) => setPaySettings((prev) => ({ ...prev, payeeName: e.target.value }))}
              placeholder="e.g. ROAST KILLAR Official"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="pay-note" className="block text-xs font-medium text-slate-300 mb-1.5">
              Deposit Instructions (Optional)
            </label>
            <textarea
              id="pay-note"
              rows={3}
              maxLength={FIELD_LIMITS.INSTRUCTIONS_MAX}
              value={paySettings.instructions}
              onChange={(e) =>
                setPaySettings((prev) => ({ ...prev, instructions: e.target.value }))
              }
              placeholder="e.g. Pay exact amount via PhonePe, Google Pay, or FamPay, then tap I Have Paid."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          {payFeedback && (
            <div
              role="alert"
              className={`px-4 py-3 rounded-xl text-xs font-medium border break-words ${
                payFeedback.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/35 text-red-300'
              }`}
            >
              {payFeedback.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingPay || compressingQr}
            className="px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white"
          >
            {savingPay ? 'Saving...' : 'Save Payment Settings'}
          </button>
        </form>
      )}

      {/* ─────────────── MODAL: EDIT ROOM ID & PASSWORD ─────────────── */}
      {roomTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRoomTarget(null);
          }}
        >
          <form
            onSubmit={handleSaveRoom}
            className="w-full max-w-md bg-[#12151B] border border-white/12 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-2xl font-bold text-white">Room Credentials</h3>
                <p className="text-xs text-slate-400">{roomTarget.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setRoomTarget(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label htmlFor="edit-rid" className="block text-xs font-medium text-slate-300 mb-1">
                Room ID
              </label>
              <input
                id="edit-rid"
                type="text"
                maxLength={FIELD_LIMITS.ROOM_ID_MAX}
                value={editRoomId}
                onChange={(e) => setEditRoomId(e.target.value)}
                placeholder="Enter custom Room ID"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white"
              />
            </div>
            <div>
              <label htmlFor="edit-rpass" className="block text-xs font-medium text-slate-300 mb-1">
                Room Password
              </label>
              <input
                id="edit-rpass"
                type="text"
                maxLength={FIELD_LIMITS.ROOM_PASS_MAX}
                value={editRoomPass}
                onChange={(e) => setEditRoomPass(e.target.value)}
                placeholder="Enter Room Password"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white"
              />
            </div>
            <p className="text-xs text-slate-400">
              Room ID &amp; Password stay strictly hidden from visitors and unlock ONLY for players
              who paid the entry fee and joined this match. Publishing immediately sends a live
              alert with sound &amp; vibration to all joined players.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRoomTarget(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRoom}
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white whitespace-nowrap"
              >
                {savingRoom ? 'Publishing...' : 'Publish Room & Notify Players'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ─────────────── MODAL: DISTRIBUTE PRIZES & COMPLETE MATCH ─────────────── */}
      {resultTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResultTarget(null);
          }}
        >
          <form
            onSubmit={handleDistributeResults}
            className="w-full max-w-3xl max-h-[88vh] flex flex-col bg-[#12151B] border border-white/12 rounded-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between">
              <div>
                <h3 className="font-display text-2xl font-bold text-white">
                  Complete Match & Distribute Prizes
                </h3>
                <p className="text-xs text-slate-400">
                  {resultTarget.title} · Per Kill: ₹{formatCoins(resultTarget.perKillPrize)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResultTarget(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {loadingRegs ? (
                <p className="text-sm text-slate-400 text-center py-8">Loading players...</p>
              ) : resultRegs.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">
                  No players registered in this match. Submitting will mark it completed.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                      <th className="pb-2.5 pr-3 font-medium">Slot / Player</th>
                      <th className="pb-2.5 px-2 font-medium w-20">Rank</th>
                      <th className="pb-2.5 px-2 font-medium w-20">Kills</th>
                      <th className="pb-2.5 px-2 font-medium w-28">Rank Prize (₹)</th>
                      <th className="pb-2.5 pl-2 font-medium text-right w-24">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {resultRegs
                      .filter((reg) => reg.payoutStatus !== 'refunded')
                      .map((reg) => {
                        const vals = resultInputs[reg.userId] || {
                          kills: '0',
                          rank: '',
                          rankPrize: '0',
                        };
                        const total =
                          (Number(vals.kills) || 0) * resultTarget.perKillPrize +
                          (Number(vals.rankPrize) || 0);
                        return (
                          <tr key={reg.userId}>
                            <td className="py-3 pr-3">
                              <p className="text-white font-medium text-xs">
                                #{reg.slotNumber} · {reg.ffIgn}
                              </p>
                              <p className="text-[11px] font-mono-num text-slate-500">
                                UID: {reg.ffUid}
                              </p>
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={vals.rank}
                                onChange={(e) =>
                                  setResultInputs((prev) => ({
                                    ...prev,
                                    [reg.userId]: { ...vals, rank: e.target.value },
                                  }))
                                }
                                placeholder="1"
                                className="w-16 px-2 py-1.5 text-xs font-mono-num rounded bg-[#0A0C0F] border border-white/12 text-white"
                              />
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={vals.kills}
                                onChange={(e) =>
                                  setResultInputs((prev) => ({
                                    ...prev,
                                    [reg.userId]: { ...vals, kills: e.target.value },
                                  }))
                                }
                                className="w-16 px-2 py-1.5 text-xs font-mono-num rounded bg-[#0A0C0F] border border-white/12 text-white"
                              />
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                min={0}
                                value={vals.rankPrize}
                                onChange={(e) =>
                                  setResultInputs((prev) => ({
                                    ...prev,
                                    [reg.userId]: { ...vals, rankPrize: e.target.value },
                                  }))
                                }
                                className="w-24 px-2 py-1.5 text-xs font-mono-num rounded bg-[#0A0C0F] border border-white/12 text-white"
                              />
                            </td>
                            <td className="py-3 pl-2 text-right font-mono-num text-xs font-semibold text-emerald-400">
                              ₹{formatCoins(total)}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="px-6 py-4 border-t border-white/[0.08] flex justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setResultTarget(null)}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={distributing || loadingRegs}
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white"
              >
                {distributing ? 'Paying Winners...' : 'Distribute Prizes & Complete Match'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ─────────────── MODAL: JOINED PLAYERS & ONE-CLICK REFUND ─────────────── */}
      {playersTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPlayersTarget(null);
          }}
        >
          <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#12151B] border border-white/12 rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
              <div>
                <h3 className="font-display text-2xl font-bold text-white">
                  Joined Players & Refund
                </h3>
                <p className="text-xs text-slate-400">
                  {playersTarget.title} · Entry Fee: ₹{formatCoins(playersTarget.entryFee)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddPlayerModal(playersTarget)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  + Add Player
                </button>
                <button
                  type="button"
                  onClick={() => setPlayersTarget(null)}
                  className="text-slate-400 hover:text-white"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {loadingPlayers ? (
                <p className="text-sm text-slate-400 text-center py-8">Loading joined players...</p>
              ) : playersRegs.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">
                  No players have joined this match yet.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                      <th className="pb-2.5 pr-3 font-medium">Slot</th>
                      <th className="pb-2.5 px-2 font-medium">Player IGN / UID</th>
                      <th className="pb-2.5 px-2 font-medium text-right">Entry Paid</th>
                      <th className="pb-2.5 pl-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {playersRegs.map((reg) => {
                      const isRefunded = reg.payoutStatus === 'refunded';
                      return (
                        <tr key={reg.userId}>
                          <td className="py-3 pr-3 font-mono-num text-xs text-[#FB923C] font-semibold">
                            #{reg.slotNumber}
                          </td>
                          <td className="py-3 px-2">
                            <p className="text-white font-medium text-xs">{reg.ffIgn}</p>
                            <p className="text-[11px] font-mono-num text-slate-400">
                              UID: {reg.ffUid} · {reg.playerName}
                            </p>
                          </td>
                          <td className="py-3 px-2 text-right font-mono-num text-xs text-slate-200">
                            ₹{formatCoins(reg.entryPaid)}
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isRefunded ? (
                                <span className="text-xs font-medium text-amber-400">Refunded</span>
                              ) : reg.payoutStatus === 'paid' ? (
                                <span className="text-xs font-medium text-emerald-400">Paid</span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={refundingUid === reg.userId}
                                  onClick={() => void handleRefundPlayer(reg)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-amber-500/40 text-amber-300 hover:bg-amber-500/15 disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {refundingUid === reg.userId ? 'Refunding...' : 'Refund'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setKickTarget({ tournament: playersTarget, reg })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-red-600/20 hover:bg-red-600/35 border border-red-500/40 text-red-300"
                              >
                                <Trash2 className="w-3 h-3" />
                                Kick
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-white/[0.08] flex items-center justify-between text-xs text-slate-400">
              <span>
                Refunding returns the exact entry fee coins and frees 1 slot automatically.
              </span>
              <button
                type="button"
                onClick={() => setPlayersTarget(null)}
                className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────── MODAL: DEPOSIT PROOF VIEWER ─────────────── */}
      {previewMediaId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewMediaId(null);
          }}
        >
          <div className="max-w-lg w-full bg-[#12151B] border border-white/12 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Payment Screenshot Proof</span>
              <button
                type="button"
                onClick={() => setPreviewMediaId(null)}
                className="text-slate-400 hover:text-white"
                aria-label="Close proof viewer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 flex items-center justify-center bg-[#0A0C0F]">
              <ArenaImage
                mediaId={previewMediaId}
                alt="Player payment confirmation screenshot"
                className="max-h-[70vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* ─────────────── MODAL: KICK PLAYER CONFIRMATION ─────────────── */}
      {kickTarget && (() => {
        const { tournament, reg } = kickTarget;
        const canRefund =
          reg.payoutStatus !== 'refunded' &&
          Number(reg.entryPaid) > 0 &&
          !reg.userId.startsWith('manual_');
        const assign = getSlotAssignment(reg.slotNumber, tournament.mode, tournament.totalSlots);
        return (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget && !kicking) setKickTarget(null);
            }}
          >
            <div className="w-full max-w-md bg-[#12151B] border border-red-500/40 rounded-2xl overflow-hidden shadow-2xl">
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
                <h3 className="font-display text-2xl font-bold text-red-400">
                  Kick Player from Match?
                </h3>
                <button
                  type="button"
                  disabled={kicking}
                  onClick={() => setKickTarget(null)}
                  className="text-slate-400 hover:text-white disabled:opacity-50"
                  aria-label="Close kick modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 space-y-4">
                <div className="p-3.5 rounded-xl bg-[#0A0C0F] border border-white/[0.08] space-y-1 text-xs">
                  <p className="text-sm font-bold text-white">{reg.ffIgn}</p>
                  <p className="text-slate-400 font-mono-num">
                    UID: {reg.ffUid} · {reg.playerName}
                  </p>
                  <p className="text-[#FB923C] font-semibold">
                    {tournament.title} · {assign.label}
                  </p>
                  <p className="text-slate-300 font-mono-num">
                    Entry Paid: ₹{formatCoins(reg.entryPaid)} Coins
                  </p>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Removing this player frees up <strong className="text-white">{assign.label}</strong>{' '}
                  immediately so another player can join.
                </p>
                <div className="flex flex-col gap-2">
                  {canRefund && (
                    <button
                      type="button"
                      disabled={kicking}
                      onClick={() => void handleConfirmKick(true)}
                      className="w-full py-2.5 px-4 text-xs sm:text-sm font-bold rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white"
                    >
                      {kicking
                        ? 'Processing...'
                        : `Kick & Refund (+₹${formatCoins(reg.entryPaid)} Coins)`}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={kicking}
                    onClick={() => void handleConfirmKick(false)}
                    className="w-full py-2.5 px-4 text-xs sm:text-sm font-bold rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white"
                  >
                    {kicking ? 'Kicking...' : 'Kick Only (No Refund)'}
                  </button>
                  <button
                    type="button"
                    disabled={kicking}
                    onClick={() => setKickTarget(null)}
                    className="w-full py-2 px-4 text-xs font-semibold rounded-xl border border-white/12 text-slate-300 hover:bg-white/[0.05] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─────────────── MODAL: MANUALLY ADD PLAYER (ADMIN) ─────────────── */}
      {addPlayerTarget && (() => {
        const occupiedSlots = new Set(
          (regsByTid[addPlayerTarget.id] || [])
            .filter((r) => r.payoutStatus !== 'refunded')
            .map((r) => Number(r.slotNumber))
        );
        const totalSlots = Math.max(2, Number(addPlayerTarget.totalSlots) || 2);
        const openSlotNumbers: number[] = [];
        for (let i = 1; i <= totalSlots; i++) {
          if (!occupiedSlots.has(i)) openSlotNumbers.push(i);
        }
        const searchQ = addPlayerSearch.trim().toLowerCase();
        const filteredUsers = allUsers.filter((u) => {
          if (!searchQ) return true;
          return (
            (u.displayName || '').toLowerCase().includes(searchQ) ||
            (u.email || '').toLowerCase().includes(searchQ) ||
            (u.ffUid || '').toLowerCase().includes(searchQ) ||
            (u.ffIgn || '').toLowerCase().includes(searchQ)
          );
        });

        return (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            onClick={(e) => {
              if (e.target === e.currentTarget && !addingPlayer) setAddPlayerTarget(null);
            }}
          >
            <form
              onSubmit={handleAddPlayerSubmit}
              className="w-full max-w-lg max-h-[90vh] flex flex-col bg-[#12151B] border border-white/12 rounded-2xl overflow-hidden shadow-2xl"
            >
              <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                    <UserPlus className="w-5 h-5 text-emerald-400" />
                    Add Player to Match
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {addPlayerTarget.title} · {openSlotNumbers.length} open slot
                    {openSlotNumbers.length === 1 ? '' : 's'} left
                  </p>
                </div>
                <button
                  type="button"
                  disabled={addingPlayer}
                  onClick={() => setAddPlayerTarget(null)}
                  className="text-slate-400 hover:text-white"
                  aria-label="Close add player modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddMode('registered');
                      setAddPlayerError('');
                    }}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                      addMode === 'registered'
                        ? 'bg-[#F97316] border-[#F97316] text-white'
                        : 'bg-[#0A0C0F] border-white/12 text-slate-300 hover:text-white'
                    }`}
                  >
                    Registered User
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddMode('manual');
                      setSelectedAddUid('');
                      setAddPlayerError('');
                    }}
                    className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                      addMode === 'manual'
                        ? 'bg-[#F97316] border-[#F97316] text-white'
                        : 'bg-[#0A0C0F] border-white/12 text-slate-300 hover:text-white'
                    }`}
                  >
                    Manual FF UID &amp; IGN
                  </button>
                </div>

                {addMode === 'registered' && (
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-300">
                      Select Registered Player
                    </label>
                    <input
                      type="text"
                      value={addPlayerSearch}
                      onChange={(e) => setAddPlayerSearch(e.target.value)}
                      placeholder="Filter by name, email, FF UID, or IGN..."
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                    />
                    <select
                      value={selectedAddUid}
                      onChange={(e) => {
                        const uid = e.target.value;
                        setSelectedAddUid(uid);
                        const u = allUsers.find((item) => item.uid === uid);
                        if (u) {
                          setAddPlayerName(u.displayName || u.ffIgn || '');
                          setAddFfUid(u.ffUid || '');
                          setAddFfIgn(u.ffIgn || u.displayName || '');
                        }
                      }}
                      className="w-full px-3 py-2.5 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
                      required
                    >
                      <option value="">-- Choose a player --</option>
                      {filteredUsers.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName || u.email} {u.ffIgn ? `(${u.ffIgn})` : ''}{' '}
                          {u.ffUid ? `· UID: ${u.ffUid}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Free Fire UID *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={addFfUid}
                      onChange={(e) => setAddFfUid(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="e.g. 1234567890"
                      maxLength={FIELD_LIMITS.FF_UID_MAX}
                      className="w-full px-3 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Free Fire Nickname (IGN) *
                    </label>
                    <input
                      type="text"
                      value={addFfIgn}
                      onChange={(e) => setAddFfIgn(e.target.value)}
                      placeholder="In-game nickname"
                      maxLength={FIELD_LIMITS.FF_IGN_MAX}
                      className="w-full px-3 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                      required
                    />
                  </div>
                </div>

                {addMode === 'manual' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Player Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={addPlayerName}
                      onChange={(e) => setAddPlayerName(e.target.value)}
                      placeholder="Defaults to Free Fire Nickname"
                      maxLength={FIELD_LIMITS.DISPLAY_NAME_MAX}
                      className="w-full px-3 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Choose Slot
                  </label>
                  <select
                    value={addPreferredSlot}
                    onChange={(e) => setAddPreferredSlot(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
                  >
                    <option value="">Auto — Next Open Slot</option>
                    {openSlotNumbers.map((slotNum) => {
                      const info = getSlotAssignment(
                        slotNum,
                        addPlayerTarget.mode,
                        totalSlots
                      );
                      return (
                        <option key={slotNum} value={String(slotNum)}>
                          {info.label} (Slot #{slotNum})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {addPlayerError && (
                  <p className="text-xs font-medium text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
                    {addPlayerError}
                  </p>
                )}
              </div>

              <div className="px-6 py-4 border-t border-white/[0.08] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={addingPlayer}
                  onClick={() => setAddPlayerTarget(null)}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-300 hover:bg-white/[0.05] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingPlayer || openSlotNumbers.length === 0}
                  className="px-5 py-2 text-xs sm:text-sm font-bold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                >
                  {addingPlayer ? 'Adding...' : 'Add Player to Match'}
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </section>
  );
}
