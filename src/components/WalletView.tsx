import { ArrowDownLeft, ArrowUpRight, Check, Lock, Plus, Save, Trophy } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AppLogo } from './AppLogo';
import {
  DepositRequest,
  FIELD_LIMITS,
  UserProfile,
  WalletTransaction,
  WithdrawalRequest,
} from '../types';
import {
  fetchUserDeposits,
  fetchUserWithdrawals,
  fetchWalletTransactions,
  isWithdrawalEligible,
  updatePlayerProfile,
} from '../lib/db';
import { extractFriendlyError } from '../lib/firebase';
import { formatCoins, formatDateTimeShort } from '../lib/formatters';

interface WalletViewProps {
  profile: UserProfile | null;
  isSignedIn: boolean;
  refreshSignal: number;
  onSignIn: () => void;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
}

export function WalletView({
  profile,
  isSignedIn,
  refreshSignal,
  onSignIn,
  onOpenDeposit,
  onOpenWithdraw,
}: WalletViewProps) {
  const [tab, setTab] = useState<'ledger' | 'deposits' | 'withdrawals'>('ledger');
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loading, setLoading] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [ffUid, setFfUid] = useState('');
  const [ffIgn, setFfIgn] = useState('');
  const [savedUpiId, setSavedUpiId] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || '');
    setFfUid(profile.ffUid || '');
    setFfIgn(profile.ffIgn || '');
    setSavedUpiId(profile.savedUpiId || '');
  }, [profile]);

  const loadWalletData = useCallback(async (uid: string) => {
    setLoading(true);
    try {
      const [txs, deps, wds] = await Promise.all([
        fetchWalletTransactions(uid),
        fetchUserDeposits(uid),
        fetchUserWithdrawals(uid),
      ]);
      setTransactions(txs);
      setDeposits(deps);
      setWithdrawals(wds);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!profile?.uid) return;
    void loadWalletData(profile.uid);
  }, [profile?.uid, refreshSignal, loadWalletData]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingProfile(true);
    setProfileError('');
    setProfileSaved(false);
    try {
      await updatePlayerProfile(profile.uid, {
        displayName: displayName || profile.displayName,
        ffUid,
        ffIgn,
        savedUpiId,
      });
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 2400);
    } catch (err) {
      setProfileError(extractFriendlyError(err, 'Could not save player profile.'));
    } finally {
      setSavingProfile(false);
    }
  }

  if (!isSignedIn || !profile) {
    return (
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 text-center">
        <AppLogo className="w-16 h-16 rounded-2xl object-cover border border-white/15 mx-auto mb-4 shadow-lg" />
        <h1 className="font-display text-4xl font-bold tracking-wide text-white">Coin Wallet</h1>
        <p className="mt-2 text-sm text-slate-400 max-w-md mx-auto">
          Sign in with Google to manage your Coins (1 Coin = ₹1), submit deposits, and withdraw
          tournament winnings to your UPI ID.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 px-6 py-2.5 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white transition-colors"
        >
          Sign In with Google
        </button>
      </section>
    );
  }

  const statusLabel = (s: 'pending' | 'approved' | 'rejected', isWithdrawal = false) => {
    if (s === 'approved') {
      return (
        <span className="text-emerald-400 font-medium">{isWithdrawal ? 'Paid' : 'Accepted'}</span>
      );
    }
    if (s === 'rejected') return <span className="text-red-400 font-medium">Rejected</span>;
    return <span className="text-amber-400 font-medium">Pending</span>;
  };

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Header + Balance Strip */}
      <div className="bg-[#12151B] border border-white/[0.08] rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-400">Available Coin Balance (1 Coin = ₹1)</p>
          <p className="font-display text-5xl sm:text-6xl font-extrabold text-white tracking-tight tabular-nums">
            ₹{formatCoins(profile.walletBalance)}
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-400 pt-1 tabular-nums">
            <span>
              Total Winnings:{' '}
              <span className="text-emerald-400 font-mono-num font-medium">
                ₹{formatCoins(profile.totalWinnings)}
              </span>
            </span>
            <span>
              Matches Played:{' '}
              <span className="text-white font-mono-num font-medium">{profile.matchesPlayed}</span>
            </span>
            {isWithdrawalEligible(profile) ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                <Trophy className="w-3.5 h-3.5" />
                Withdrawals Unlocked (Min ₹{FIELD_LIMITS.WITHDRAW_MIN})
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                <Lock className="w-3.5 h-3.5" />
                Win 1 Match to Unlock Withdraw (Min ₹{FIELD_LIMITS.WITHDRAW_MIN})
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenDeposit}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Money / Deposit
          </button>
          <button
            type="button"
            onClick={onOpenWithdraw}
            className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold rounded-lg border border-white/15 text-white hover:bg-white/[0.05] transition-colors whitespace-nowrap"
          >
            <ArrowUpRight className="w-4 h-4 text-[#FB923C]" />
            Withdraw
          </button>
        </div>
      </div>

      {/* Main Split: History Tables + Player Defaults */}
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'ledger', label: `Transactions (${transactions.length})` },
                  { id: 'deposits', label: `Deposits (${deposits.length})` },
                  { id: 'withdrawals', label: `Withdrawals (${withdrawals.length})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    tab === item.id
                      ? 'bg-white/10 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-5 overflow-x-auto">
            {loading ? (
              <div className="py-10 text-center text-sm text-slate-400">Loading wallet records...</div>
            ) : tab === 'ledger' ? (
              transactions.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  No transactions yet. Add coins to join your first Free Fire tournament.
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                      <th className="pb-2.5 pr-4 font-medium">Description</th>
                      <th className="pb-2.5 px-3 font-medium">Date</th>
                      <th className="pb-2.5 pl-3 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {transactions.map((tx) => {
                      const isCredit = tx.direction === 'credit';
                      return (
                        <tr key={tx.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-4 text-slate-200">
                            <span className="inline-flex items-center gap-2">
                              {isCredit ? (
                                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              ) : (
                                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              )}
                              <span>{tx.label}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                            {formatDateTimeShort(tx.createdAt)}
                          </td>
                          <td
                            className={`py-3 pl-3 text-right font-mono-num font-semibold whitespace-nowrap ${
                              isCredit ? 'text-emerald-400' : 'text-slate-200'
                            }`}
                          >
                            {isCredit ? '+' : '-'}₹{formatCoins(tx.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )
            ) : tab === 'deposits' ? (
              deposits.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">No deposit requests yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                      <th className="pb-2.5 pr-3 font-medium">Payment Details</th>
                      <th className="pb-2.5 px-3 font-medium">Date</th>
                      <th className="pb-2.5 px-3 font-medium">Status</th>
                      <th className="pb-2.5 pl-3 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {deposits.map((d) => (
                      <tr key={d.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 pr-3 font-mono-num text-xs text-slate-200">
                          <span className="font-sans font-medium text-white">
                            {d.paymentApp ? `via ${d.paymentApp}` : d.utr ? `UTR: ${d.utr}` : 'UPI Deposit'}
                          </span>
                          {d.paymentApp && d.utr && (
                            <p className="text-[11px] text-slate-400 mt-0.5">UTR: {d.utr}</p>
                          )}
                          {d.payerUpiId && (
                            <p className="text-[11px] text-slate-400 mt-0.5">UPI: {d.payerUpiId}</p>
                          )}
                          {d.adminNote && (
                            <p className="text-[11px] font-sans text-slate-400 mt-0.5">{d.adminNote}</p>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                          {formatDateTimeShort(d.createdAt)}
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap">{statusLabel(d.status)}</td>
                        <td className="py-3 pl-3 text-right font-mono-num font-semibold text-white whitespace-nowrap">
                          ₹{formatCoins(d.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : withdrawals.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">No withdrawal requests yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-slate-400 text-left">
                    <th className="pb-2.5 pr-3 font-medium">Payout Details</th>
                    <th className="pb-2.5 px-3 font-medium">Date</th>
                    <th className="pb-2.5 px-3 font-medium">Status</th>
                    <th className="pb-2.5 pl-3 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {withdrawals.map((w) => (
                    <tr key={w.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-3 font-mono-num text-xs text-slate-200">
                        {w.payoutMethod === 'bank' ? (
                          <div>
                            <p className="font-sans text-slate-200 font-medium">
                              {w.bankHolderName || 'Bank Account'}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              A/C: {w.bankAccountNumber} · IFSC: {w.bankIfsc}
                            </p>
                            {w.bankMobileNumber && (
                              <p className="text-[11px] text-slate-400">
                                Mobile: {w.bankMobileNumber}
                              </p>
                            )}
                          </div>
                        ) : (
                          w.upiId
                        )}
                        {w.adminNote && (
                          <p className="text-[11px] font-sans text-slate-400 mt-0.5">{w.adminNote}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDateTimeShort(w.createdAt)}
                      </td>
                      <td className="py-3 px-3 text-xs whitespace-nowrap">
                        {statusLabel(w.status, true)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono-num font-semibold text-white whitespace-nowrap">
                        ₹{formatCoins(w.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Saved Player Defaults */}
        <form
          onSubmit={handleSaveProfile}
          className="bg-[#12151B] border border-white/[0.08] rounded-xl p-5 space-y-4"
        >
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Player Profile</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Saved defaults autofill faster when joining matches or withdrawing.
            </p>
          </div>

          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-300 mb-1">
              Display Name
            </label>
            <input
              id="prof-name"
              type="text"
              maxLength={FIELD_LIMITS.DISPLAY_NAME_MAX}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="prof-uid" className="block text-xs font-medium text-slate-300 mb-1">
              Default Free Fire UID
            </label>
            <input
              id="prof-uid"
              type="text"
              inputMode="numeric"
              value={ffUid}
              onChange={(e) => setFfUid(e.target.value.replace(/[^0-9]/g, '').slice(0, FIELD_LIMITS.FF_UID_MAX))}
              placeholder="1234567890"
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="prof-ign" className="block text-xs font-medium text-slate-300 mb-1">
              Default In-Game Name
            </label>
            <input
              id="prof-ign"
              type="text"
              maxLength={FIELD_LIMITS.FF_IGN_MAX}
              value={ffIgn}
              onChange={(e) => setFfIgn(e.target.value)}
              placeholder="In-game nickname"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          <div>
            <label htmlFor="prof-upi" className="block text-xs font-medium text-slate-300 mb-1">
              Default UPI ID for Withdrawals
            </label>
            <input
              id="prof-upi"
              type="text"
              maxLength={FIELD_LIMITS.UPI_ID_MAX}
              value={savedUpiId}
              onChange={(e) => setSavedUpiId(e.target.value)}
              placeholder="name@upi"
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg bg-[#0A0C0F] border border-white/12 text-white placeholder:text-slate-600 focus:border-[#F97316]"
            />
          </div>

          {profileError && <p className="text-xs text-red-400">{profileError}</p>}

          <button
            type="submit"
            disabled={savingProfile}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-lg bg-[#181C24] hover:bg-[#1F242E] border border-white/12 text-white transition-colors"
          >
            {profileSaved ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Saved
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                {savingProfile ? 'Saving...' : 'Save Defaults'}
              </>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}
