import { ChangeEvent, FormEvent, ReactNode, useEffect, useState } from 'react';
import {
  Bell,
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
  DepositAppOption,
  FAMPAY_QUICK_AMOUNTS,
  FIELD_LIMITS,
  LeaderboardEntry,
  LobbySlot,
  PaymentSettings,
  PayoutMethod,
  REGEX_PATTERNS,
  Registration,
  RoomCredentials,
  Tournament,
  UserProfile,
  getModeDisplayLabel,
  getSlotAssignment,
} from '../types';
import {
  DepositSubmitResult,
  fetchPaymentSettings,
  fetchRoomCredentials,
  fetchTournamentLeaderboard,
  isWithdrawalEligible,
  joinTournamentAtomic,
  submitDepositRequest,
  submitWithdrawalRequest,
  subscribeLobbySlots,
} from '../lib/db';
import { TeamLobbyBoard } from './TeamLobbyBoard';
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
  const [lobbySlots, setLobbySlots] = useState<LobbySlot[]>([]);

  useEffect(() => {
    return subscribeLobbySlots(tournament.id, setLobbySlots);
  }, [tournament.id]);

  const occupied = Math.max(lobbySlots.length, tournament.filledSlots);
  const isFull = occupied >= tournament.totalSlots;

  return (
    <ModalFrame
      title={tournament.title}
      subtitle={`${tournament.mapName} · ${getModeDisplayLabel(tournament.mode)} · ${formatMatchDate(
        tournament.startTime
      )} at ${formatMatchTime(tournament.startTime)}`}
      onClose={onClose}
      maxWidth="max-w-3xl"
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

      {/* Live Team A vs Team B / Bermuda Lobby */}
      <div className="mb-5 space-y-2.5">
        <h3 className="text-xs font-semibold tracking-wider text-slate-300 uppercase">
          Live Match Lobby
        </h3>
        <TeamLobbyBoard tournament={tournament} slots={lobbySlots} compact />
      </div>

      <h3 className="text-xs font-semibold tracking-wider text-slate-300 uppercase mb-2.5">
        Match Rules
      </h3>
      <div className="bg-[#0A0C0F] border border-white/[0.07] rounded-xl p-4 text-sm text-slate-300 leading-relaxed whitespace-pre-line">
        {tournament.rules}
      </div>

      <p className="mt-4 text-xs text-slate-400">
        Room ID and Password are released privately to registered players 5 minutes before match
        start time (or as soon as the Admin publishes them).
      </p>

      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
        >
          Close
        </button>
        {!isJoined && tournament.status === 'upcoming' && (
          isFull ? (
            <button
              type="button"
              disabled
              className="px-5 py-2 text-xs font-bold rounded-lg bg-red-600/25 border border-red-500/45 text-red-300 cursor-not-allowed"
            >
              MATCH / TEAM FULL
            </button>
          ) : (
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
          )
        )}
      </div>
    </ModalFrame>
  );
}

/* ─────────────────────────── JOIN MATCH MODAL (2-STEP: UID/IGN -> TEAM A/B SLOT PICKER) ─────────────────────────── */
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
  onJoined: (slotNumber: number, label?: string) => void;
  onOpenDeposit: () => void;
}) {
  const [step, setStep] = useState<'details' | 'slot'>('details');
  const [ffUid, setFfUid] = useState(profile.ffUid || '');
  const [ffIgn, setFfIgn] = useState(profile.ffIgn || '');
  const [lobbySlots, setLobbySlots] = useState<LobbySlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    return subscribeLobbySlots(tournament.id, (rows) => {
      setLobbySlots(rows);
      setSelectedSlot((prev) => {
        if (prev === null) return null;
        return rows.some((r) => Number(r.slotNumber) === prev) ? null : prev;
      });
    });
  }, [tournament.id]);

  const insufficient = profile.walletBalance < tournament.entryFee;
  const occupiedCount = Math.max(lobbySlots.length, tournament.filledSlots);
  const isFull = occupiedCount >= tournament.totalSlots;
  const chosenLabel =
    selectedSlot !== null
      ? getSlotAssignment(selectedSlot, tournament.mode, tournament.totalSlots).label
      : 'Auto-Assign Next Open Slot';

  function handleContinueToSlots(e: FormEvent) {
    e.preventDefault();
    setError('');
    const cleanUid = ffUid.trim();
    const cleanIgn = ffIgn.trim();
    if (!REGEX_PATTERNS.FF_UID.test(cleanUid) || cleanUid.length < FIELD_LIMITS.FF_UID_MIN) {
      setError('Enter a valid numeric Free Fire UID (5–20 digits).');
      return;
    }
    if (cleanIgn.length < FIELD_LIMITS.FF_IGN_MIN) {
      setError('Enter your Free Fire Nickname (at least 2 characters).');
      return;
    }
    if (isFull) {
      setError('MATCH / TEAM FULL — all seats in this tournament are taken.');
      return;
    }
    setStep('slot');
  }

  async function handleConfirmJoin() {
    setError('');
    if (isFull) {
      setError('MATCH / TEAM FULL — all seats in this tournament are taken.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await joinTournamentAtomic(
        profile,
        tournament.id,
        ffUid,
        ffIgn,
        selectedSlot
      );
      onJoined(result.slotNumber, result.label);
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not complete registration.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title={step === 'slot' ? 'Select Your Team & Slot' : 'Join Tournament'}
      subtitle={`${tournament.title} · Entry: ${
        tournament.entryFee === 0 ? 'Free' : `${formatCoins(tournament.entryFee)} Coins`
      }`}
      onClose={onClose}
      maxWidth={step === 'slot' ? 'max-w-3xl' : 'max-w-md'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#0A0C0F] border border-white/[0.08] mb-5">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <Wallet className="w-4 h-4 text-[#FB923C]" />
          <span>Your Wallet Balance</span>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="font-mono-num text-sm font-semibold text-white">
            {formatCoins(profile.walletBalance)} Coins
          </span>
          {!insufficient && tournament.entryFee > 0 && (
            <span className="font-mono-num font-bold text-emerald-400">
              → After: {formatCoins(profile.walletBalance - tournament.entryFee)} Coins
            </span>
          )}
        </div>
      </div>

      {isFull ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-red-600/15 border border-red-500/45 text-center space-y-1.5">
            <span className="inline-flex items-center px-3 py-1 rounded-md bg-red-600 text-white text-xs font-extrabold tracking-wider uppercase">
              MATCH / TEAM FULL
            </span>
            <p className="text-xs text-slate-200 pt-1">
              All {tournament.totalSlots} slots have been filled. No more players can join this
              match.
            </p>
          </div>
          <TeamLobbyBoard tournament={tournament} slots={lobbySlots} compact />
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
            >
              Close
            </button>
          </div>
        </div>
      ) : insufficient ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/35 space-y-1.5">
            <p className="text-sm font-bold text-red-400">Insufficient Coins</p>
            <p className="text-xs text-slate-200 leading-relaxed">
              Entry fee is{' '}
              <span className="font-mono-num font-semibold text-white">
                {formatCoins(tournament.entryFee)} Coins
              </span>
              , but you have{' '}
              <span className="font-mono-num font-semibold text-white">
                {formatCoins(profile.walletBalance)} Coins
              </span>
              . Add at least{' '}
              <span className="font-mono-num font-bold text-amber-300">
                {formatCoins(tournament.entryFee - profile.walletBalance)} more Coins
              </span>{' '}
              to join (₹1 = 1 Coin).
            </p>
          </div>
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
      ) : step === 'details' ? (
        <form onSubmit={handleContinueToSlots} className="space-y-4">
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
              Free Fire Nickname (IGN)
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

          <p className="text-xs text-slate-400">
            Next, pick your open seat in Team A / Team B (or let the lobby auto-assign the next
            available slot).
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
              className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
            >
              OK
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-3.5 py-2 rounded-lg bg-[#181C24] border border-white/[0.08]">
            <span className="text-slate-300">
              Player: <strong className="text-white">{ffIgn.trim()}</strong>{' '}
              <span className="font-mono-num text-slate-400">(UID: {ffUid.trim()})</span>
            </span>
            <span className="font-semibold text-[#FB923C]">{chosenLabel}</span>
          </div>

          <TeamLobbyBoard
            tournament={tournament}
            slots={lobbySlots}
            selectedSlot={selectedSlot}
            onSelectSlot={(num) => setSelectedSlot((prev) => (prev === num ? null : num))}
          />

          <p className="text-[11px] text-slate-400">
            Tap any <strong className="text-slate-200">Open / Empty Slot</strong> above to choose
            your exact seat, or leave unselected to auto-assign the next available slot.
          </p>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setStep('details')}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
            >
              Back
            </button>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || isFull}
                onClick={() => void handleConfirmJoin()}
                className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-60 text-white"
              >
                {submitting
                  ? 'Locking Seat...'
                  : `Confirm & Pay ${
                      tournament.entryFee === 0 ? 'Free' : `₹${formatCoins(tournament.entryFee)}`
                    }`}
              </button>
            </div>
          </div>
        </div>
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

  const hasAccess = Boolean(registration && registration.payoutStatus !== 'refunded');
  const unlockAtMs = getRoomUnlockTimeMs(tournament.startTime);
  const unlockedByClock = tournament.roomReleased || isRoomWindowOpen(tournament.startTime, nowMs);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!hasAccess || !unlockedByClock) {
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
  }, [tournament.id, hasAccess, unlockedByClock]);

  async function handleCopy(val: string, key: 'id' | 'pass') {
    const ok = await copyToClipboard(val);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  }

  return (
    <ModalFrame
      title="Private Room Credentials"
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

      {!hasAccess ? (
        <div className="text-center py-6 space-y-3">
          <div className="w-12 h-12 rounded-xl bg-white/[0.05] border border-white/10 inline-flex items-center justify-center text-red-400">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="font-display text-xl font-bold text-white">Joined Players Only</h3>
          <p className="text-xs text-slate-400 max-w-xs mx-auto">
            Private Custom Room ID &amp; Password are strictly hidden and visible only to players
            who paid the entry fee and joined this match.
          </p>
        </div>
      ) : !unlockedByClock || state === 'locked' ? (
        <div className="text-center py-6 space-y-3">
          <div className="w-12 h-12 rounded-xl bg-white/[0.05] border border-white/10 inline-flex items-center justify-center text-amber-400">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="font-display text-xl font-bold text-white">
            Locked Until 5 Min Before Start
          </h3>
          <p className="text-xs text-slate-400 max-w-xs mx-auto">
            For fair play, Room ID and Password unlock automatically 5 minutes before the match
            begins (or as soon as the Admin publishes them).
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
            The admin has not posted the Room ID &amp; Password yet. Reopen this window in a minute.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#0A0C0F] border border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">Custom Room ID</p>
              <p className="font-mono-num text-lg font-semibold text-white tracking-wider truncate">
                {creds.roomId || '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(creds.roomId, 'id')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/10 text-slate-200 shrink-0 whitespace-nowrap"
            >
              {copiedKey === 'id' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Room ID
                </>
              )}
            </button>
          </div>

          <div className="p-4 rounded-xl bg-[#0A0C0F] border border-white/10 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-400">Room Password</p>
              <p className="font-mono-num text-lg font-semibold text-[#FB923C] tracking-wider truncate">
                {creds.roomPassword || '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopy(creds.roomPassword, 'pass')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/10 text-slate-200 shrink-0 whitespace-nowrap"
            >
              {copiedKey === 'pass' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Password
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

/* ─────────────────────────── 5-MINUTE MATCH READY ALERT MODAL ─────────────────────────── */
export function MatchReadyAlertModal({
  tournament,
  reason,
  onOpenRoom,
  onClose,
}: {
  tournament: Tournament;
  reason: 'published' | '5min';
  onOpenRoom: () => void;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [creds, setCreds] = useState<RoomCredentials | null>(null);
  const [copiedKey, setCopiedKey] = useState<'id' | 'pass' | null>(null);

  useEffect(() => {
    let active = true;
    fetchRoomCredentials(tournament.id)
      .then((res) => {
        if (active && res.status === 'ok') {
          setCreds(res.data);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tournament.id, tournament.roomReleased, tournament.updatedAt]);

  async function handleCopy(val: string, key: 'id' | 'pass') {
    const ok = await copyToClipboard(val);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      role="alertdialog"
      aria-modal="true"
      aria-label="Match Ready Alert"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#12151B] border-2 border-[#F97316] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3 bg-[#1F140C] border-b border-[#F97316]/35 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FB923C]">
            <Bell className="w-4 h-4" />
            {reason === 'published' ? 'Custom Room Published!' : 'Match Ready in 5 Minutes!'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08]"
            aria-label="Dismiss alert"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-extrabold text-white leading-tight">
              {tournament.title}
            </h2>
            <p className="text-sm text-slate-200 leading-relaxed">
              ROAST KILLAR App: Your Match is Ready in 5 Minutes! Open the app now to see Custom
              Room ID &amp; Password.
            </p>
          </div>

          {loading ? (
            <div className="py-5 text-center text-xs text-slate-400">
              Loading private room credentials...
            </div>
          ) : creds && (creds.roomId || creds.roomPassword) ? (
            <div className="space-y-2.5">
              <div className="p-3.5 rounded-xl bg-[#0A0C0F] border border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Custom Room ID</p>
                  <p className="font-mono-num text-base font-bold text-white tracking-wider truncate">
                    {creds.roomId || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(creds.roomId, 'id')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white shrink-0 whitespace-nowrap"
                >
                  {copiedKey === 'id' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Room ID
                    </>
                  )}
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0A0C0F] border border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-400">Room Password</p>
                  <p className="font-mono-num text-base font-bold text-[#FB923C] tracking-wider truncate">
                    {creds.roomPassword || '—'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(creds.roomPassword, 'pass')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/15 text-white shrink-0 whitespace-nowrap"
                >
                  {copiedKey === 'pass' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Password
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-[#0A0C0F] border border-white/10 text-xs text-amber-300">
              Admin is setting up the Custom Room right now. Tap Open Room Details in a moment to
              copy Room ID &amp; Password.
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRoom();
              }}
              className="py-2.5 px-4 text-xs font-semibold rounded-lg border border-white/15 text-slate-200 hover:bg-white/[0.06]"
            >
              Open Room Details
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 text-xs font-bold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
            >
              Got It
            </button>
          </div>
        </div>
      </div>
    </div>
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
  onSubmitted: (result: DepositSubmitResult) => void;
}) {
  const [settings, setSettings] = useState<PaymentSettings | null>(null);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const [amount, setAmount] = useState('40');
  const [selectedApp, setSelectedApp] = useState<DepositAppOption>('FamPay');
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

  const upiApps: Array<{
    id: string;
    appName: DepositAppOption;
    label: string;
    href: string;
    activeClass: string;
    idleClass: string;
  }> = [
    {
      id: 'phonepe',
      appName: 'PhonePe',
      label: 'Pay via PhonePe',
      href: upiIntentUrl,
      activeClass: 'border-violet-400 bg-violet-500/20 text-white',
      idleClass: 'border-white/15 bg-[#181C24] text-slate-200 hover:border-violet-400/70 hover:bg-violet-500/15',
    },
    {
      id: 'gpay',
      appName: 'Google Pay',
      label: 'Pay via Google Pay',
      href: upiIntentUrl,
      activeClass: 'border-sky-400 bg-sky-500/20 text-white',
      idleClass: 'border-white/15 bg-[#181C24] text-slate-200 hover:border-sky-400/70 hover:bg-sky-500/15',
    },
    {
      id: 'fampay',
      appName: 'FamPay',
      label: 'Pay via FamPay',
      href: upiIntentUrl,
      activeClass: 'border-[#F97316] bg-[#F97316]/20 text-white',
      idleClass: 'border-white/15 bg-[#181C24] text-slate-200 hover:border-[#F97316]/80 hover:bg-[#F97316]/15',
    },
  ];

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
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a valid image screenshot (JPG, PNG, or WEBP).');
      return;
    }
    setError('');
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 720,
        maxHeight: 1100,
        quality: 0.68,
        maxDataUrlLength: 260000,
      });
      setScreenshot(compressed);
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not process screenshot image.'));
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
        `Please enter a valid amount between ₹${FIELD_LIMITS.DEPOSIT_MIN} and ₹${FIELD_LIMITS.DEPOSIT_MAX}.`
      );
      return;
    }
    if (!screenshot) {
      setError('Upload your real payment screenshot first to unlock Submit Deposit.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitDepositRequest(
        profile,
        numAmount,
        selectedApp,
        screenshot.dataUrl,
        screenshot.mimeType
      );
      onSubmitted(result);
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not submit deposit. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit =
    !submitting &&
    !compressing &&
    Boolean(screenshot) &&
    numericAmount >= FIELD_LIMITS.DEPOSIT_MIN &&
    numericAmount <= FIELD_LIMITS.DEPOSIT_MAX;

  return (
    <ModalFrame
      title="Add Money / Deposit"
      subtitle="₹1 = 1 Coin · Payment screenshot required before coin collection"
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      {loadingSettings ? (
        <div className="py-10 text-center text-sm text-slate-400">Loading UPI details...</div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Quick Amount Buttons + Custom Amount Input */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Deposit Amount (₹)</span>
              <span className="text-[11px] font-mono-num text-amber-300 font-semibold">
                ₹{numericAmount} = {numericAmount} Coins
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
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
            <div>
              <label htmlFor="deposit-custom-amount" className="block text-[11px] text-slate-400 mb-1">
                Or enter custom amount (₹{FIELD_LIMITS.DEPOSIT_MIN}–₹{FIELD_LIMITS.DEPOSIT_MAX})
              </label>
              <input
                id="deposit-custom-amount"
                type="number"
                inputMode="numeric"
                min={FIELD_LIMITS.DEPOSIT_MIN}
                max={FIELD_LIMITS.DEPOSIT_MAX}
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 10, 40, 100, 150"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
              />
            </div>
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
                Complete your payment to <span className="text-slate-200 font-medium">{effectiveUpiId}</span>,
                then upload your real payment screenshot below to unlock <span className="text-slate-200 font-medium">Submit Deposit</span>.
              </p>
            </div>
          </div>

          {/* Direct Pay via UPI App Intent Buttons */}
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {upiApps.map((app) => {
                const isActive = selectedApp === app.appName;
                return (
                  <a
                    key={app.id}
                    href={app.href}
                    onClick={() => setSelectedApp(app.appName)}
                    className={`inline-flex items-center justify-center py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      isActive ? app.activeClass : app.idleClass
                    }`}
                  >
                    {app.label}
                  </a>
                );
              })}
            </div>
          </div>

          {/* Required Real Payment Screenshot Upload */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-slate-200">
                Upload Payment Screenshot <span className="text-red-400">*</span>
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
            <label
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0A0C0F] border border-dashed transition-colors cursor-pointer ${
                screenshot
                  ? 'border-emerald-500/60'
                  : 'border-white/25 hover:border-[#F97316]/70'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Upload
                  className={`w-4 h-4 shrink-0 ${
                    screenshot ? 'text-emerald-400' : 'text-[#FB923C]'
                  }`}
                />
                <span className="text-xs text-slate-300 truncate">
                  {compressing
                    ? 'Verifying image...'
                    : screenshot
                    ? `Payment proof attached (${Math.round(screenshot.sizeBytes / 1024)} KB)`
                    : 'Tap to upload your real payment screenshot (required)'}
                </span>
              </div>
              <span className="text-xs font-semibold text-[#FB923C] shrink-0">
                {screenshot ? 'Change' : 'Choose'}
              </span>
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
                alt="Payment screenshot preview"
                className="mt-3 max-h-44 w-full rounded-lg border border-emerald-500/30 object-contain bg-[#0A0C0F]"
              />
            )}
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}

          <div className="pt-2 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500">
              {screenshot ? 'Proof attached — ready to submit.' : 'Locked until screenshot is uploaded.'}
            </span>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="px-6 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-45 disabled:cursor-not-allowed text-white"
              >
                {submitting ? 'Submitting...' : 'Submit Deposit'}
              </button>
            </div>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}

/* ─────────────────────────── WITHDRAW MODAL ─────────────────────────── */
export interface WithdrawSubmittedInfo {
  amount: number;
  payoutMethod: PayoutMethod;
  destination: string;
  bankHolderName?: string;
  bankIfsc?: string;
  bankMobileNumber?: string;
}

export function WithdrawModal({
  profile,
  onClose,
  onSubmitted,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSubmitted: (info: WithdrawSubmittedInfo) => void;
}) {
  const [method, setMethod] = useState<PayoutMethod>('upi');
  const [upiId, setUpiId] = useState(profile.savedUpiId || '');
  const [bankHolderName, setBankHolderName] = useState(profile.displayName || '');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState('');
  const [bankMobileNumber, setBankMobileNumber] = useState(profile.phoneNumber || '');
  const [amount, setAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const eligible = isWithdrawalEligible(profile);
  const hasMinBalance = profile.walletBalance >= FIELD_LIMITS.WITHDRAW_MIN;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!eligible) {
      setError(
        'Win at least 1 match (or receive winning coins from Admin) to unlock withdrawals.'
      );
      return;
    }
    const numAmount = Math.round(Number(amount));
    if (!Number.isFinite(numAmount) || numAmount < FIELD_LIMITS.WITHDRAW_MIN) {
      setError(
        `Minimum withdrawal is ₹${FIELD_LIMITS.WITHDRAW_MIN} (${FIELD_LIMITS.WITHDRAW_MIN} Coins).`
      );
      return;
    }
    if (numAmount > profile.walletBalance) {
      setError('Amount exceeds your available coin balance.');
      return;
    }
    const cleanUpi = upiId.trim();
    const cleanHolder = bankHolderName.trim();
    const cleanAcc = bankAccountNumber.trim();
    const cleanIfsc = bankIfsc.trim().toUpperCase();
    const cleanMobile = bankMobileNumber.replace(/[^0-9]/g, '');

    if (method === 'upi' && !cleanUpi.includes('@')) {
      setError('Enter a valid UPI ID (e.g., player@fam or player@upi).');
      return;
    }
    if (method === 'bank') {
      if (cleanHolder.length < 2) {
        setError('Enter the bank account holder name.');
        return;
      }
      if (cleanAcc.length < 6) {
        setError('Enter a valid bank account number.');
        return;
      }
      if (cleanIfsc.length < 4) {
        setError('Enter a valid bank IFSC code.');
        return;
      }
      if (cleanMobile.length < 10) {
        setError('Enter a valid 10-digit mobile number.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await submitWithdrawalRequest(profile, numAmount, {
        payoutMethod: method,
        upiId: cleanUpi,
        bankHolderName: cleanHolder,
        bankAccountNumber: cleanAcc,
        bankIfsc: cleanIfsc,
        bankMobileNumber: cleanMobile,
      });
      onSubmitted({
        amount: numAmount,
        payoutMethod: method,
        destination: method === 'upi' ? cleanUpi : `A/C ${cleanAcc}`,
        bankHolderName: method === 'bank' ? cleanHolder : undefined,
        bankIfsc: method === 'bank' ? cleanIfsc : undefined,
        bankMobileNumber: method === 'bank' ? cleanMobile : undefined,
      });
    } catch (err) {
      setError(extractFriendlyError(err, 'Could not submit withdrawal request.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Withdraw Coins"
      subtitle="Minimum ₹50 (50 Coins) · Paid via UPI or Bank Transfer"
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#0A0C0F] border border-white/[0.08] mb-4">
        <span className="text-xs text-slate-400">Available Balance</span>
        <span className="font-mono-num text-sm font-semibold text-[#FB923C]">
          {formatCoins(profile.walletBalance)} Coins (₹{formatCoins(profile.walletBalance)})
        </span>
      </div>

      {/* Match Winner Unlock Status */}
      {!eligible ? (
        <div className="mb-4 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 flex items-start gap-2.5 text-xs text-amber-200 leading-relaxed">
          <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-amber-300">Withdrawal Locked</p>
            <p className="mt-0.5 text-amber-200/85">
              You must win at least 1 match (or receive winning coins from Admin) to unlock
              withdrawals. Minimum withdrawal is ₹{FIELD_LIMITS.WITHDRAW_MIN} (
              {FIELD_LIMITS.WITHDRAW_MIN} Coins).
            </p>
          </div>
        </div>
      ) : (
        <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-300">
          <Trophy className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Withdrawal Unlocked — Winner Verified</span>
        </div>
      )}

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
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="wd-amount" className="block text-xs font-medium text-slate-300">
              Withdrawal Amount (Coins / ₹)
            </label>
            <span className="text-[11px] text-slate-400 font-mono-num">
              Min: ₹{FIELD_LIMITS.WITHDRAW_MIN}
            </span>
          </div>
          <input
            id="wd-amount"
            type="number"
            min={FIELD_LIMITS.WITHDRAW_MIN}
            max={Math.max(FIELD_LIMITS.WITHDRAW_MIN, Math.floor(profile.walletBalance))}
            required
            disabled={!eligible}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={`Minimum ${FIELD_LIMITS.WITHDRAW_MIN} Coins`}
            className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316] disabled:opacity-50"
          />
          {eligible && !hasMinBalance && (
            <p className="mt-1 text-[11px] text-amber-300">
              You need at least {FIELD_LIMITS.WITHDRAW_MIN} Coins (₹{FIELD_LIMITS.WITHDRAW_MIN}) to
              submit a withdrawal.
            </p>
          )}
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
              disabled={!eligible}
              maxLength={FIELD_LIMITS.UPI_ID_MAX}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="yourname@fam or yourname@upi"
              className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316] disabled:opacity-50"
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
                disabled={!eligible}
                maxLength={FIELD_LIMITS.BANK_HOLDER_MAX}
                value={bankHolderName}
                onChange={(e) => setBankHolderName(e.target.value)}
                placeholder="Name as on bank passbook"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316] disabled:opacity-50"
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
                disabled={!eligible}
                maxLength={FIELD_LIMITS.BANK_ACCOUNT_MAX}
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Enter account number"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316] disabled:opacity-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="wd-ifsc" className="block text-xs font-medium text-slate-300 mb-1.5">
                  IFSC Code
                </label>
                <input
                  id="wd-ifsc"
                  type="text"
                  required
                  disabled={!eligible}
                  maxLength={FIELD_LIMITS.BANK_IFSC_MAX}
                  value={bankIfsc}
                  onChange={(e) => setBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="e.g. SBIN0001234"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316] disabled:opacity-50"
                />
              </div>

              <div>
                <label htmlFor="wd-mobile" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Mobile Number
                </label>
                <input
                  id="wd-mobile"
                  type="tel"
                  inputMode="numeric"
                  required
                  disabled={!eligible}
                  maxLength={10}
                  value={bankMobileNumber}
                  onChange={(e) =>
                    setBankMobileNumber(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))
                  }
                  placeholder="10-digit mobile"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316] disabled:opacity-50"
                />
              </div>
            </div>
          </div>
        )}

        <p className="text-xs text-slate-400 leading-relaxed">
          Requested coins are deducted immediately. Payouts are sent within 10 minutes after
          submission (or refunded automatically if rejected).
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
            disabled={submitting || !eligible || !hasMinBalance}
            className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:opacity-50 text-white"
          >
            {submitting ? 'Submitting...' : 'Submit Withdrawal'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
