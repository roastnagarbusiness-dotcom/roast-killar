import { ChangeEvent, FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Image as ImageIcon,
  KeyRound,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  BUILT_IN_BANNERS,
  DEFAULT_MATCH_RULES,
  DepositRequest,
  FIELD_LIMITS,
  PaymentSettings,
  Registration,
  Tournament,
  TournamentMode,
  WithdrawalRequest,
} from '../types';
import {
  approveDepositAtomic,
  approveWithdrawalAtomic,
  createTournament,
  deleteTournament,
  distributeMatchResultsAtomic,
  fetchAllDeposits,
  fetchAllWithdrawals,
  fetchPaymentSettings,
  fetchRoomCredentials,
  fetchTournamentRegistrations,
  rejectDepositAtomic,
  rejectWithdrawalAtomic,
  savePaymentSettings,
  saveRoomCredentials,
  seedStarterTournaments,
  updateTournamentStatus,
} from '../lib/db';
import { extractFriendlyError } from '../lib/firebase';
import {
  copyToClipboard,
  formatCoins,
  formatDateTimeShort,
  formatMatchDate,
  formatMatchTime,
  toDateTimeLocalInput,
} from '../lib/formatters';
import { CompressedImage, compressImageFile } from '../lib/imageUtils';
import { ArenaImage } from './ArenaImage';

type AdminTab = 'matches' | 'create' | 'requests' | 'payments';

interface AdminCommandPanelProps {
  adminUid: string;
  tournaments: Tournament[];
  onRefreshTournaments: () => Promise<void>;
}

export function AdminCommandPanel({
  adminUid,
  tournaments,
  onRefreshTournaments,
}: AdminCommandPanelProps) {
  const [tab, setTab] = useState<AdminTab>('matches');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  /* ── Deposit & Withdrawal State ── */
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loadingReq, setLoadingReq] = useState(false);
  const [reqFilter, setReqFilter] = useState<'pending' | 'all'>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [previewMediaId, setPreviewMediaId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  /* ── Create Tournament State ── */
  const [title, setTitle] = useState('');
  const [mapName, setMapName] = useState('Bermuda');
  const [mode, setMode] = useState<TournamentMode>('Squad');
  const [selectedBannerUrl, setSelectedBannerUrl] = useState(BUILT_IN_BANNERS[0].url);
  const [customThumb, setCustomThumb] = useState<CompressedImage | null>(null);
  const [startLocal, setStartLocal] = useState(() =>
    toDateTimeLocalInput(new Date(Date.now() + 2 * 3600 * 1000))
  );
  const [entryFee, setEntryFee] = useState('30');
  const [prizePool, setPrizePool] = useState('1200');
  const [perKillPrize, setPerKillPrize] = useState('15');
  const [totalSlots, setTotalSlots] = useState('48');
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

  const loadPayments = useCallback(async () => {
    try {
      const s = await fetchPaymentSettings();
      setPaySettings(s);
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Could not load payment settings.'));
    }
  }, [showToast]);

  useEffect(() => {
    void loadRequests();
    void loadPayments();
  }, [loadRequests, loadPayments]);

  const pendingDepCount = deposits.filter((d) => d.status === 'pending').length;
  const pendingWdCount = withdrawals.filter((w) => w.status === 'pending').length;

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
      showToast('ok', 'Room ID & Password saved.');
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
      const rows = resultRegs.map((reg) => {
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

  /* ── Handlers: Deposit / Withdrawal Actions ── */
  async function handleDepositAction(dep: DepositRequest, action: 'approve' | 'reject') {
    setBusyId(dep.id);
    try {
      const note = adminNotes[dep.id] || '';
      if (action === 'approve') {
        await approveDepositAtomic(dep, note);
        showToast('ok', `Approved ₹${dep.amount} deposit for ${dep.playerName}.`);
      } else {
        await rejectDepositAtomic(dep, note);
        showToast('ok', `Rejected deposit request for ${dep.playerName}.`);
      }
      await loadRequests();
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
        showToast('ok', `Marked ₹${wd.amount} payout as paid.`);
      } else {
        await rejectWithdrawalAtomic(wd, note);
        showToast('ok', `Rejected withdrawal and refunded ₹${wd.amount} to player wallet.`);
      }
      await loadRequests();
    } catch (err) {
      showToast('err', extractFriendlyError(err, 'Action failed.'));
    } finally {
      setBusyId(null);
    }
  }

  const visibleDeposits =
    reqFilter === 'pending' ? deposits.filter((d) => d.status === 'pending') : deposits;
  const visibleWithdrawals =
    reqFilter === 'pending' ? withdrawals.filter((w) => w.status === 'pending') : withdrawals;

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 space-y-6">
      {/* Command Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-wide text-white">
            COMMAND Panel
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage tournaments, room credentials, deposits, withdrawals, results, and payment QR.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#12151B] border border-white/[0.08]">
          {(
            [
              { id: 'matches', label: `Matches (${tournaments.length})` },
              { id: 'create', label: 'Create Tournament' },
              {
                id: 'requests',
                label: `Requests (${pendingDepCount + pendingWdCount})`,
              },
              { id: 'payments', label: 'Payment Settings' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === item.id ? 'bg-[#F97316] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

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

      {/* Compact Stats Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Active Matches</p>
          <p className="mt-1 font-display text-3xl font-bold text-white tabular-nums">
            {tournaments.filter((t) => t.status === 'upcoming' || t.status === 'live').length}
          </p>
        </div>
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Completed Matches</p>
          <p className="mt-1 font-display text-3xl font-bold text-white tabular-nums">
            {tournaments.filter((t) => t.status === 'completed').length}
          </p>
        </div>
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Pending Deposits</p>
          <p className="mt-1 font-display text-3xl font-bold text-amber-400 tabular-nums">
            {pendingDepCount}
          </p>
        </div>
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl p-4">
          <p className="text-xs text-slate-400">Pending Withdrawals</p>
          <p className="mt-1 font-display text-3xl font-bold text-[#FB923C] tabular-nums">
            {pendingWdCount}
          </p>
        </div>
      </div>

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
                          {t.mapName} · {t.mode} ·{' '}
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
                Mode
              </label>
              <select
                id="c-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as TournamentMode)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              >
                <option value="Solo">Solo</option>
                <option value="Duo">Duo</option>
                <option value="Squad">Squad</option>
                <option value="Clash Squad 4v4">Clash Squad 4v4</option>
                <option value="Lone Wolf">Lone Wolf</option>
              </select>
            </div>

            <div>
              <label htmlFor="c-date" className="block text-xs font-medium text-slate-300 mb-1.5">
                Date & Start Timing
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
                Total Slots
              </label>
              <input
                id="c-slots"
                type="number"
                min={FIELD_LIMITS.MIN_SLOTS}
                max={FIELD_LIMITS.MAX_SLOTS}
                required
                value={totalSlots}
                onChange={(e) => setTotalSlots(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
              />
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
                Total Prize Pool (₹)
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
                Per Kill Prize (₹)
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

      {/* ─────────────── TAB 3: DEPOSIT & WITHDRAWAL REQUESTS ─────────────── */}
      {tab === 'requests' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#12151B] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setReqFilter('pending')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  reqFilter === 'pending' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Pending Only ({pendingDepCount + pendingWdCount})
              </button>
              <button
                type="button"
                onClick={() => setReqFilter('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                  reqFilter === 'all' ? 'bg-white/10 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                All History
              </button>
            </div>
            <button
              type="button"
              onClick={() => void loadRequests()}
              disabled={loadingReq}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-white/12 text-slate-300 hover:bg-white/[0.05]"
            >
              Refresh
            </button>
          </div>

          {/* Deposit Queue */}
          <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h2 className="font-display text-2xl font-bold text-white">Deposit Requests</h2>
            </div>
            {visibleDeposits.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                No {reqFilter === 'pending' ? 'pending ' : ''}deposit requests.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {visibleDeposits.map((dep) => (
                  <div
                    key={dep.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono-num text-base font-semibold text-white">
                          ₹{formatCoins(dep.amount)}
                        </span>
                        <span className="text-sm text-slate-300">{dep.playerName}</span>
                        <span
                          className={`text-xs font-medium ${
                            dep.status === 'approved'
                              ? 'text-emerald-400'
                              : dep.status === 'rejected'
                              ? 'text-red-400'
                              : 'text-amber-400'
                          }`}
                        >
                          {dep.status.charAt(0).toUpperCase() + dep.status.slice(1)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span className="font-mono-num text-slate-300">UTR: {dep.utr}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(dep.utr, dep.id)}
                          className="inline-flex items-center gap-1 text-[#FB923C] hover:underline"
                        >
                          {copiedKey === dep.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedKey === dep.id ? 'Copied' : 'Copy'}
                        </button>
                        <span>{formatDateTimeShort(dep.createdAt)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewMediaId(dep.screenshotMediaId)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        View Proof
                      </button>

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
                            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === dep.id}
                            onClick={() => void handleDepositAction(dep, 'reject')}
                            className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-red-500/40 text-red-300 hover:bg-red-500/15 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Withdrawal Queue */}
          <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h2 className="font-display text-2xl font-bold text-white">Withdrawal Requests</h2>
            </div>
            {visibleWithdrawals.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                No {reqFilter === 'pending' ? 'pending ' : ''}withdrawal requests.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {visibleWithdrawals.map((wd) => (
                  <div
                    key={wd.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-mono-num text-base font-semibold text-white">
                          ₹{formatCoins(wd.amount)}
                        </span>
                        <span className="text-sm text-slate-300">{wd.playerName}</span>
                        <span
                          className={`text-xs font-medium ${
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
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span className="font-mono-num text-slate-200">{wd.upiId}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(wd.upiId, wd.id)}
                          className="inline-flex items-center gap-1 text-[#FB923C] hover:underline"
                        >
                          {copiedKey === wd.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedKey === wd.id ? 'Copied' : 'Copy UPI'}
                        </button>
                        <span>{formatDateTimeShort(wd.createdAt)}</span>
                      </div>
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
                          placeholder="UTR / reason"
                          className="w-36 px-2.5 py-2 text-xs rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600"
                        />
                        <button
                          type="button"
                          disabled={busyId === wd.id}
                          onClick={() => void handleWithdrawalAction(wd, 'approve')}
                          className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
                        >
                          Approve & Mark Paid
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
                ))}
              </div>
            )}
          </div>
        </div>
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
              placeholder="Enter your UPI ID (e.g. merchant@upi)"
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
              placeholder="e.g. Pay exact amount and enter your 12-digit UTR for quick coin approval."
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
              Registered players will automatically see these credentials 15 minutes before the
              match start time.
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
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
              >
                {savingRoom ? 'Saving...' : 'Save Credentials'}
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
                    {resultRegs.map((reg) => {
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
    </section>
  );
}
