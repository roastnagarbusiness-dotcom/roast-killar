import { ChangeEvent, FormEvent, ReactNode, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  KeyRound,
  Lock,
  Trophy,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  DEFAULT_FAMPAY_UPI,
  FAMPAY_QUICK_AMOUNTS,
  FIELD_LIMITS,
  LeaderboardEntry,
  PaymentSettings,
  PayoutMethod,
  REGEX_PATTERNS,
  Registration,
  RoomCredentials,
  Tournament,
  UserProfile,
  getModeDisplayLabel,
} from '../types';
import {
  fetchPaymentSettings,
  fetchRoomCredentials,
  fetchTournamentLeaderboard,
  joinTournamentAtomic,
  submitDepositRequest,
  submitWithdrawalRequest,
} from '../lib/db';
import { extractFriendlyError } from '../lib/firebase';
import {
  copyToClipboard,
  formatCoins,
  formatCountdown,
  formatMatchDate,
  formatMatchTime,
  getRoomUnlockTimeMs,
  isRoomWindowOpen,
} from '../lib/formatters';
import { CompressedImage, compressImageFile } from '../lib/imageUtils';
import { ArenaImage } from './ArenaImage';

function ModalFrame({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-[#12151B] border border-white/12 rounded-2xl shadow-2xl overflow-hidden`}
      >
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-2xl font-bold tracking-wide text-white truncate">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

/* ─────────────────────────── RULES MODAL ─────────────────────────── */
export function RulesModal({
  tournament,
  onClose,
  onJoin,
  isJoined,
}: {
  tournament: Tournament;
  onClose: () => void;
  onJoin: () => void;
  isJoined: boolean;
}) {
  return (
    <ModalFrame
      title={tournament.title}
      subtitle={`${tournament.mapName} · ${getModeDisplayLabel(tournament.mode)} · ${formatMatchDate(
        tournament.startTime
      )} at ${formatMatchTime(tournament.startTime)}`}
      onClose={onClose}
    >
      <div className="grid grid-cols-3 gap-4 pb-4 mb-5 border-b border-white/[0.08]">
        <div>
          <p className="text-xs text-slate-400">Entry Fee</p>
          <p className="text-base font-mono-num font-semibold text-white mt-0.5">
            {tournament.entryFee === 0 ? 'Free' : `₹${formatCoins(tournament.entryFee)}`}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Prize Pool</p>
          <p className="text-base font-mono-num font-semibold text-[#FB923C] mt-0.5">
            ₹{formatCoins(tournament.prizePool)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Per Kill</p>
          <p className="text-base font-mono-num font-semibold text-white mt-0.5">
            {tournament.perKillPrize > 0 ? `₹${formatCoins(tournament.perKillPrize)}` : '—'}
          </p>
        </div>
      </div>

      <h3 className="text-xs font-semibold tracking-wider text-slate-300 uppercase mb-2.5">
        Match Rules
      </h3>
      <div className="bg-[#0A0C0F] border border-white/[0.07] rounded-xl p-4 text-sm text-slate-300 leading-relaxed whitespace-pre-line">
        {tournament.rules}
      </div>

      <p className="mt-4 text-xs text-slate-400">
        Room ID and Password are released privately to registered players 15 minutes before match
        start time.
      </p>

      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
        >
          Close
        </button>
        {!isJoined &&
          tournament.status === 'upcoming' &&
          tournament.filledSlots < tournament.totalSlots && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onJoin();
              }}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
            >
              Join Match
            </button>
          )}
      </div>
    </ModalFrame>
  );
}

/* ─────────────────────────── JOIN MATCH MODAL ─────────────────────────── */
export function JoinMatchModal({
  tournament,
  profile,
  onClose,
  onJoined,
  onOpenDeposit,
}: {
  tournament: Tournament;
  profile: UserProfile;
  onClose: () => void;
  onJoined: (slotNumber: number) => void;
  onOpenDeposit: () => void;
}) {
  const [ffUid, setFfUid] = useState(profile.ffUid || '');
  const [ffIgn, setFfIgn] = useState(profile.ffIgn || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const insufficient = profile.walletBalance < tournament.entryFee;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result = await joinTournamentAtomic(profile, tournament.id, ffUid, ffIgn);
      onJoined(result.slotNumber);
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not complete registration.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Join Tournament"
      subtitle={`${tournament.title} · Entry: ${
        tournament.entryFee === 0 ? 'Free' : `${formatCoins(tournament.entryFee)} Coins`
      }`}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#0A0C0F] border border-white/[0.08] mb-5">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Wallet className="w-4 h-4 text-[#FB923C]" />
          <span>Your Wallet Balance</span>
        </div>
        <span className="font-mono-num text-sm font-semibold text-white">
          {formatCoins(profile.walletBalance)} Coins
        </span>
      </div>

      {insufficient ? (
        <div className="space-y-4">
          <p className="text-sm text-amber-300 leading-relaxed">
            You need{' '}
            <span className="font-mono-num font-semibold">
              {formatCoins(tournament.entryFee - profile.walletBalance)} more coins
            </span>{' '}
            to join this match (1 Coin = ₹1).
          </p>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDeposit();
              }}
              className="px-5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
            >
              Add Money / Deposit
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="join-ff-uid" className="block text-xs font-medium text-slate-300 mb-1.5">
              Free Fire UID
            </label>
            <input
              id="join-ff-uid"
              type="text"
              inputMode="numeric"
              required
              value={ffUid}
              onChange={(e) => setFfUid(e.target.value.replace(/[^0-9]/g, '').slice(0, FIELD_LIMITS.FF_UID_MAX))}
              placeholder="e.g. 1234567890"
              className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="join-ff-ign" className="block text-xs font-medium text-slate-300 mb-1.5">
              In-Game Name (IGN)
            </label>
            <input
              id="join-ff-ign"
              type="text"
              required
              maxLength={FIELD_LIMITS.FF_IGN_MAX}
              value={ffIgn}
              onChange={(e) => setFfIgn(e.target.value)}
              placeholder="Exact name shown in Free Fire"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white"
            >
              {submitting
                ? 'Joining...'
                : `Confirm & Pay ${
                    tournament.entryFee === 0 ? 'Free' : `₹${formatCoins(tournament.entryFee)}`
                  }`}
            </button>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}

/* ─────────────────────────── ROOM CREDENTIALS MODAL ─────────────────────────── */
export function RoomCredentialsModal({
  tournament,
  registration,
  onClose,
}: {
  tournament: Tournament;
  registration: Registration | null;
  onClose: () => void;
}) {
  const [nowMs, setNowMs] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [creds, setCreds] = useState<RoomCredentials | null>(null);
  const [state, setState] = useState<'locked' | 'missing' | 'ok'>('locked');
  const [copiedKey, setCopiedKey] = useState<'id' | 'pass' | null>(null);

  const unlockAtMs = getRoomUnlockTimeMs(tournament.startTime);
  const unlockedByClock = isRoomWindowOpen(tournament.startTime, nowMs);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!unlockedByClock) {
      setState('locked');
      return;
    }
    let active = true;
    setLoading(true);
    fetchRoomCredentials(tournament.id).then((res) => {
      if (!active) return;
      setState(res.status);
      if (res.status === 'ok') setCreds(res.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [tournament.id, unlockedByClock]);

  async function handleCopy(val: string, key: 'id' | 'pass') {
    const ok = await copyToClipboard(val);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  }

  return (
    <ModalFrame
      title="Room Credentials"
      subtitle={`${tournament.title} · ${formatMatchDate(tournament.startTime)}, ${formatMatchTime(
        tournament.startTime
      )}`}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      {registration && (
        <div className="mb-5 pb-4 border-b border-white/[0.08] flex items-center justify-between text-xs">
          <div>
            <span className="text-slate-400">Registered IGN: </span>
            <span className="text-white font-medium">{registration.ffIgn}</span>
          </div>
          <span className="font-mono-num text-[#FB923C] font-semibold">
            Slot #{registration.slotNumber}
          </span>
        </div>
      )}

      {!unlockedByClock || state === 'locked' ? (
        <div className="text-center py-6 space-y-3">
          <div className="w-12 h-12 rounded-xl bg-white/[0.05] border border-white/10 inline-flex items-center justify-center text-amber-400">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="font-display text-xl font-bold text-white">Locked Until 15 Min Before Start</h3>
          <p className="text-xs text-slate-400 max-w-xs mx-auto">
            For fair play, Room ID and Password unlock automatically 15 minutes before the match
            begins.
          </p>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0A0C0F] border border-white/10 font-mono-num text-base font-semibold text-[#FB923C]">
            <Clock className="w-4 h-4" />
            <span>{formatCountdown(unlockAtMs, nowMs)}</span>
          </div>
        </div>
      ) : loading ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading room details...</div>
      ) : state === 'missing' || !creds || (!creds.roomId && !creds.roomPassword) ? (
        <div className="text-center py-6 space-y-2">
          <KeyRound className="w-8 h-8 text-amber-400 mx-auto mb-2" />
          <h3 className="font-display text-xl font-bold text-white">Room Being Created</h3>
          <p className="text-xs text-slate-400">
            The admin has not posted the Room ID & Password yet. Reopen this window in a minute.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#0A0C0F] border border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">Room ID</p>
              <p className="font-mono-num text-lg font-semibold text-white tracking-wider truncate">
                {creds.roomId || '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(creds.roomId, 'id')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/10 text-slate-200 shrink-0"
            >
              {copiedKey === 'id' ? (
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

          <div className="p-4 rounded-xl bg-[#0A0C0F] border border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">Password</p>
              <p className="font-mono-num text-lg font-semibold text-[#FB923C] tracking-wider truncate">
                {creds.roomPassword || '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(creds.roomPassword, 'pass')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/10 text-slate-200 shrink-0"
            >
              {copiedKey === 'pass' ? (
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

          <p className="text-xs text-slate-400">
            Do not share these credentials outside the tournament. Unregistered players will be
            kicked by the admin.
          </p>
        </div>
      )}
    </ModalFrame>
  );
}

/* ─────────────────────────── LEADERBOARD MODAL ─────────────────────────── */
export function LeaderboardModal({
  tournament,
  onClose,
}: {
  tournament: Tournament;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchTournamentLeaderboard(tournament.id)
      .then((rows) => {
        if (active) setEntries(rows);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tournament.id]);

  return (
    <ModalFrame
      title="Match Results"
      subtitle={`${tournament.title} · Completed`}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      {loading ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading leaderboard...</div>
      ) : entries.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400">
          No result entries recorded for this match.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                <th className="py-2.5 pr-3 font-medium">Rank</th>
                <th className="py-2.5 px-3 font-medium">Player IGN</th>
                <th className="py-2.5 px-3 font-medium text-right">Kills</th>
                <th className="py-2.5 pl-3 font-medium text-right">Prize Won</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {entries.map((entry) => (
                <tr key={entry.id} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-3 font-mono-num text-slate-300">
                    {entry.rank === 1 ? (
                      <span className="inline-flex items-center gap-1 text-[#FB923C] font-semibold">
                        <Trophy className="w-3.5 h-3.5" /> #1
                      </span>
                    ) : (
                      `#${entry.rank}`
                    )}
                  </td>
                  <td className="py-3 px-3 text-white font-medium">{entry.ffIgn}</td>
                  <td className="py-3 px-3 text-right font-mono-num text-slate-300">
                    {entry.kills}
                  </td>
                  <td className="py-3 pl-3 text-right font-mono-num font-semibold text-emerald-400">
                    ₹{formatCoins(entry.prizeWon)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ModalFrame>
  );
}

/* ─────────────────────────── DEPOSIT MODAL (ALL UPI APPS) ─────────────────────────── */
export function DepositModal({
  profile,
  onClose,
  onSubmitted,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const [amount, setAmount] = useState('40');
  const [utr, setUtr] = useState('');
  const [payerUpiId, setPayerUpiId] = useState(profile.savedUpiId || '');
  const [screenshot, setScreenshot] = useState<CompressedImage | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetchPaymentSettings()
      .then((res) => {
        if (active) setSettings(res);
      })
      .finally(() => {
        if (active) setLoadingSettings(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const effectiveUpiId = settings?.upiId?.trim() || DEFAULT_FAMPAY_UPI;
  const effectivePayee = settings?.payeeName?.trim() || 'ROAST KILLAR Official';
  const numericAmount =
    Number.isFinite(Number(amount)) && Number(amount) > 0 ? Math.round(Number(amount)) : 0;

  const upiIntentUrl = `upi://pay?pa=${effectiveUpiId}&pn=${encodeURIComponent(
    effectivePayee
  )}${numericAmount > 0 ? `&am=${encodeURIComponent(String(numericAmount))}` : ''}&cu=INR`;

  const upiApps = [
    {
      id: 'phonepe',
      label: 'Pay via PhonePe',
      href: upiIntentUrl,
      accent: 'hover:border-violet-400/70 hover:bg-violet-500/15',
    },
    {
      id: 'gpay',
      label: 'Pay via Google Pay',
      href: upiIntentUrl,
      accent: 'hover:border-sky-400/70 hover:bg-sky-500/15',
    },
    {
      id: 'fampay',
      label: 'Pay via FamPay',
      href: upiIntentUrl,
      accent: 'hover:border-[#F97316]/80 hover:bg-[#F97316]/15',
    },
  ] as const;

  async function handleCopyUpi() {
    const ok = await copyToClipboard(effectiveUpiId);
    if (ok) {
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 1800);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 720,
        maxHeight: 1100,
        quality: 0.65,
      });
      setScreenshot(compressed);
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not process screenshot.'));
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const numAmount = Math.round(Number(amount));
    if (
      !Number.isFinite(numAmount) ||
      numAmount < FIELD_LIMITS.DEPOSIT_MIN ||
      numAmount > FIELD_LIMITS.DEPOSIT_MAX
    ) {
      setError(
        `Please enter a deposit amount between ₹${FIELD_LIMITS.DEPOSIT_MIN} and ₹${formatCoins(
          FIELD_LIMITS.DEPOSIT_MAX
        )}.`
      );
      return;
    }
    const cleanPayerUpi = payerUpiId.trim();
    if (cleanPayerUpi && !cleanPayerUpi.includes('@')) {
      setError('Please enter a valid UPI ID (e.g., yourname@ybl, @okaxis, or @fam).');
      return;
    }
    if (!REGEX_PATTERNS.UTR_12.test(utr.trim())) {
      setError('Please enter your exact 12-digit UTR / Transaction ID.');
      return;
    }

    setSubmitting(true);
    try {
      await submitDepositRequest(
        profile,
        numAmount,
        utr.trim(),
        cleanPayerUpi,
        screenshot?.dataUrl,
        screenshot?.mimeType
      );
      onSubmitted();
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not submit payment request.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Add Money / Deposit"
      subtitle="₹1 = 1 Coin · Pay via PhonePe, Google Pay, or FamPay"
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      {loadingSettings ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading UPI details...</div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Quick-select Amount Buttons + Custom Amount */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Select or Enter Amount (₹)</span>
              <span className="text-[11px] font-mono-num text-[#FB923C]">
                You get {numericAmount} Coins
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {FAMPAY_QUICK_AMOUNTS.map((preset) => {
                const selected = Number(amount) === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAmount(String(preset))}
                    className={`py-2.5 text-sm font-mono-num font-semibold rounded-lg border transition-colors ${
                      selected
                        ? 'bg-[#F97316] border-[#F97316] text-white'
                        : 'bg-[#0A0C0F] border-white/12 text-slate-200 hover:border-[#F97316]/60'
                    }`}
                  >
                    ₹{preset}
                  </button>
                );
              })}
            </div>
            <input
              id="dep-amount"
              type="number"
              min={FIELD_LIMITS.DEPOSIT_MIN}
              max={FIELD_LIMITS.DEPOSIT_MAX}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Custom amount (₹${FIELD_LIMITS.DEPOSIT_MIN} – ₹${formatCoins(
                FIELD_LIMITS.DEPOSIT_MAX
              )})`}
              className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          {/* Admin UPI QR + Copyable UPI ID */}
          <div className="grid sm:grid-cols-[148px_1fr] gap-4 p-4 rounded-xl bg-[#0A0C0F] border border-white/[0.08]">
            <div className="aspect-square w-36 sm:w-[148px] mx-auto sm:mx-0 rounded-lg overflow-hidden bg-white flex items-center justify-center">
              {settings?.qrMediaId ? (
                <ArenaImage
                  mediaId={settings.qrMediaId}
                  alt="Admin UPI Payment QR Code"
                  className="w-full h-full object-contain bg-white"
                />
              ) : (
                <div className="text-center px-3 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-800">Admin UPI</p>
                  <p className="text-[10px] text-slate-500 leading-snug">
                    Copy UPI ID or tap an app below to pay
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col justify-center space-y-3 min-w-0">
              <div>
                <p className="text-[11px] text-slate-400">Payee Name</p>
                <p className="text-sm font-medium text-white truncate">{effectivePayee}</p>
              </div>

              <div>
                <p className="text-[11px] text-slate-400 mb-1">Admin UPI ID</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 truncate px-3 py-2 rounded-lg bg-[#12151B] border border-white/10 font-mono-num text-xs text-white">
                    {effectiveUpiId}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyUpi()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white shrink-0"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy UPI
                      </>
                    )}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                {settings?.instructions ||
                  'Pay exact amount via any UPI app below, then enter your UPI ID and 12-digit UTR to receive coins.'}
              </p>
            </div>
          </div>

          {/* Direct Pay via UPI App Intent Buttons */}
          <div>
            <p className="text-xs font-medium text-slate-300 mb-2">
              Pay Directly via UPI App{' '}
              {numericAmount > 0 ? (
                <span className="font-mono-num text-[#FB923C]">(₹{numericAmount})</span>
              ) : null}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {upiApps.map((app) => (
                <a
                  key={app.id}
                  href={app.href}
                  className={`inline-flex items-center justify-center py-2.5 px-3 text-xs font-semibold rounded-lg bg-[#181C24] border border-white/15 text-white transition-colors whitespace-nowrap ${app.accent}`}
                >
                  {app.label}
                </a>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Tapping a button opens your UPI app with{' '}
              <span className="font-mono-num text-slate-400">{effectiveUpiId}</span> (
              {effectivePayee}) and{' '}
              <span className="font-mono-num text-slate-400">₹{numericAmount || 'Amount'}</span>{' '}
              pre-filled.
            </p>
          </div>

          {/* After Paying: UTR + Payer UPI ID */}
          <div className="grid sm:grid-cols-2 gap-4 pt-1 border-t border-white/[0.08]">
            <div>
              <label htmlFor="dep-utr" className="block text-xs font-medium text-slate-300 mb-1.5">
                12-Digit UTR / Transaction ID
              </label>
              <input
                id="dep-utr"
                type="text"
                inputMode="numeric"
                required
                maxLength={12}
                value={utr}
                onChange={(e) => setUtr(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
                placeholder="000000000000"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>

            <div>
              <label htmlFor="dep-payer-upi" className="block text-xs font-medium text-slate-300 mb-1.5">
                Your UPI ID (Optional)
              </label>
              <input
                id="dep-payer-upi"
                type="text"
                maxLength={FIELD_LIMITS.UPI_ID_MAX}
                value={payerUpiId}
                onChange={(e) => setPayerUpiId(e.target.value)}
                placeholder="yourname@ybl or @fam"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>
          </div>

          {/* Optional Payment Screenshot */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-300">
                Payment Screenshot (Optional)
              </span>
              {screenshot && (
                <button
                  type="button"
                  onClick={() => setScreenshot(null)}
                  className="text-[11px] text-red-400 hover:underline"
                >
                  Remove
                </button>
              )}
            </div>
            <label className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#0A0C0F] border border-dashed border-white/20 hover:border-[#F97316]/60 transition-colors cursor-pointer">
              <div className="flex items-center gap-3 min-w-0">
                <Upload className="w-4 h-4 text-[#FB923C] shrink-0" />
                <span className="text-xs text-slate-300 truncate">
                  {compressing
                    ? 'Compressing screenshot...'
                    : screenshot
                    ? `Screenshot attached (${Math.round(screenshot.sizeBytes / 1024)} KB)`
                    : 'Attach proof screenshot if available'}
                </span>
              </div>
              <span className="text-xs font-semibold text-[#FB923C] shrink-0">Choose</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>
            {screenshot && (
              <img
                src={screenshot.dataUrl}
                alt="Uploaded payment proof preview"
                className="mt-3 max-h-40 rounded-lg border border-white/10 object-contain"
              />
            )}
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || compressing}
              className="px-6 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white"
            >
              {submitting ? 'Submitting...' : 'Submit'}
            </button>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}

/* ─────────────────────────── WITHDRAW MODAL ─────────────────────────── */
export function WithdrawModal({
  profile,
  onClose,
  onSubmitted,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [method, setMethod] = useState<PayoutMethod>('upi');
  const [upiId, setUpiId] = useState(profile.savedUpiId || '');
  const [bankHolderName, setBankHolderName] = useState(profile.displayName || '');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [amount, setAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const numAmount = Math.round(Number(amount));
    if (!Number.isFinite(numAmount) || numAmount < FIELD_LIMITS.WITHDRAW_MIN) {
      setError(`Minimum withdrawal is ₹${FIELD_LIMITS.WITHDRAW_MIN} (${FIELD_LIMITS.WITHDRAW_MIN} Coins).`);
      return;
    }
    if (numAmount > profile.walletBalance) {
      setError('Amount exceeds your available coin balance.');
      return;
    }
    if (method === 'upi' && !upiId.trim().includes('@')) {
      setError('Enter a valid UPI ID (e.g., player@fam or player@upi).');
      return;
    }
    if (method === 'bank') {
      if (bankHolderName.trim().length < 2) {
        setError('Enter the bank account holder name.');
        return;
      }
      if (bankAccountNumber.trim().length < 6) {
        setError('Enter a valid bank account number.');
        return;
      }
      if (bankIfsc.trim().length < 4) {
        setError('Enter a valid bank IFSC code.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await submitWithdrawalRequest(profile, numAmount, {
        payoutMethod: method,
        upiId,
        bankHolderName,
        bankAccountNumber,
        bankIfsc,
      });
      onSubmitted();
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not submit withdrawal request.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Withdraw Coins"
      subtitle="1 Coin = ₹1 · Paid via FamPay to your UPI ID or Bank Account"
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#0A0C0F] border border-white/[0.08] mb-5">
        <span className="text-xs text-slate-400">Available Balance</span>
        <span className="font-mono-num text-sm font-semibold text-[#FB923C]">
          {formatCoins(profile.walletBalance)} Coins (₹{formatCoins(profile.walletBalance)})
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Payout Method Toggle */}
        <div className="grid grid-cols-2 p-1 rounded-lg bg-[#0A0C0F] border border-white/10">
          <button
            type="button"
            onClick={() => {
              setMethod('upi');
              setError('');
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              method === 'upi' ? 'bg-[#F97316] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            UPI ID
          </button>
          <button
            type="button"
            onClick={() => {
              setMethod('bank');
              setError('');
            }}
            className={`py-2 text-xs font-semibold rounded-md transition-colors ${
              method === 'bank' ? 'bg-[#F97316] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Bank Account
          </button>
        </div>

        <div>
          <label htmlFor="wd-amount" className="block text-xs font-medium text-slate-300 mb-1.5">
            Withdrawal Amount (Coins / ₹)
          </label>
          <input
            id="wd-amount"
            type="number"
            min={FIELD_LIMITS.WITHDRAW_MIN}
            max={Math.max(FIELD_LIMITS.WITHDRAW_MIN, Math.floor(profile.walletBalance))}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Enter coin amount"
            className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
          />
        </div>

        {method === 'upi' ? (
          <div>
            <label htmlFor="wd-upi" className="block text-xs font-medium text-slate-300 mb-1.5">
              Your UPI ID
            </label>
            <input
              id="wd-upi"
              type="text"
              required
              maxLength={FIELD_LIMITS.UPI_ID_MAX}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="yourname@fam or yourname@upi"
              className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label htmlFor="wd-holder" className="block text-xs font-medium text-slate-300 mb-1.5">
                Account Holder Name
              </label>
              <input
                id="wd-holder"
                type="text"
                required
                maxLength={FIELD_LIMITS.BANK_HOLDER_MAX}
                value={bankHolderName}
                onChange={(e) => setBankHolderName(e.target.value)}
                placeholder="Name as on bank passbook"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>

            <div>
              <label htmlFor="wd-acc" className="block text-xs font-medium text-slate-300 mb-1.5">
                Bank Account Number
              </label>
              <input
                id="wd-acc"
                type="text"
                inputMode="numeric"
                required
                maxLength={FIELD_LIMITS.BANK_ACCOUNT_MAX}
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Enter account number"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>

            <div>
              <label htmlFor="wd-ifsc" className="block text-xs font-medium text-slate-300 mb-1.5">
                IFSC Code
              </label>
              <input
                id="wd-ifsc"
                type="text"
                required
                maxLength={FIELD_LIMITS.BANK_IFSC_MAX}
                value={bankIfsc}
                onChange={(e) => setBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="e.g. SBIN0001234"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>
          </div>
        )}

        <p className="text-xs text-slate-400 leading-relaxed">
          Requested coins are deducted immediately while pending. If Admin rejects the request, the
          full coin amount is refunded automatically.
        </p>

        {error && <p className="text-xs text-red-400">{error}</p>}

        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || profile.walletBalance < FIELD_LIMITS.WITHDRAW_MIN}
            className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white"
          >
            {submitting ? 'Submitting...' : 'Submit Withdrawal'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
