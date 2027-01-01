import { Clock, KeyRound, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Registration, Tournament } from '../types';
import { AppLogo } from './AppLogo';
import {
  formatCoins,
  formatCountdown,
  formatMatchDate,
  formatMatchTime,
  getRoomUnlockTimeMs,
  isRoomWindowOpen,
} from '../lib/formatters';
import { ArenaImage } from './ArenaImage';

interface MyMatchesViewProps {
  tournaments: Tournament[];
  registrationsByTid: Record<string, Registration>;
  loading: boolean;
  isSignedIn: boolean;
  onSignIn: () => void;
  onBrowseTournaments: () => void;
  onOpenRoom: (t: Tournament) => void;
  onViewRules: (t: Tournament) => void;
  onViewResults: (t: Tournament) => void;
}

export function MyMatchesView({
  tournaments,
  registrationsByTid,
  loading,
  isSignedIn,
  onSignIn,
  onBrowseTournaments,
  onOpenRoom,
  onViewRules,
  onViewResults,
}: MyMatchesViewProps) {
  const [nowMs, setNowMs] = useState(Date.now());
  const [tab, setTab] = useState<'active' | 'completed'>('active');

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!isSignedIn) {
    return (
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 text-center">
        <AppLogo className="w-16 h-16 rounded-2xl object-cover border border-white/15 mx-auto mb-4 shadow-lg" />
        <h1 className="font-display text-4xl font-bold tracking-wide text-white">My Matches</h1>
        <p className="mt-2 text-sm text-slate-400 max-w-md mx-auto">
          Sign in with Google to view your registered Free Fire tournaments, slot numbers, and
          private Room ID & Password details.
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

  const joinedTournaments = tournaments.filter((t) => Boolean(registrationsByTid[t.id]));
  const activeList = joinedTournaments.filter((t) => t.status !== 'completed');
  const completedList = joinedTournaments.filter((t) => t.status === 'completed');
  const displayList = tab === 'active' ? activeList : completedList;

  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-wide text-white">My Matches</h1>
          <p className="text-sm text-slate-400 mt-1">
            Private Room ID &amp; Password unlock 5 minutes before match start (or as soon as Admin
            publishes them).
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-[#12151B] border border-white/[0.08] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('active')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'active' ? 'bg-[#F97316] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Upcoming & Live ({activeList.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('completed')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'completed' ? 'bg-[#F97316] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Completed ({completedList.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid md:grid-cols-2 gap-5">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-44 rounded-xl bg-[#12151B] border border-white/[0.08] animate-pulse"
            />
          ))}
        </div>
      ) : displayList.length === 0 ? (
        <div className="py-16 text-center bg-[#12151B] border border-white/[0.08] rounded-xl px-6">
          <p className="font-display text-2xl font-bold text-white">
            {tab === 'active' ? 'No Upcoming Matches Yet' : 'No Completed Matches Yet'}
          </p>
          <p className="text-sm text-slate-400 mt-1.5 max-w-sm mx-auto">
            {tab === 'active'
              ? 'Join any open tournament to reserve your slot and unlock room access here.'
              : 'Your finished tournament results, kills, and prize earnings will appear here.'}
          </p>
          {tab === 'active' && (
            <button
              type="button"
              onClick={onBrowseTournaments}
              className="mt-5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
            >
              Browse Tournaments
            </button>
          )}
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {displayList.map((t) => {
            const reg = registrationsByTid[t.id];
            const roomOpen = t.roomReleased || isRoomWindowOpen(t.startTime, nowMs);
            const unlockAtMs = getRoomUnlockTimeMs(t.startTime);

            return (
              <article
                key={t.id}
                className="flex flex-col sm:flex-row bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden"
              >
                <div className="sm:w-44 aspect-[16/9] sm:aspect-auto shrink-0 bg-[#181C24]">
                  <ArenaImage
                    src={t.thumbnailUrl}
                    mediaId={t.thumbnailMediaId}
                    alt={t.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex flex-col flex-1 p-5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-xl font-bold text-white leading-snug truncate">
                      {t.title}
                    </h3>
                    <span className="font-mono-num text-xs font-semibold text-[#FB923C] shrink-0">
                      Slot #{reg.slotNumber}
                    </span>
                  </div>

                  <p className="text-xs text-slate-400 mt-1 tabular-nums">
                    {t.mapName} · {t.mode} · {formatMatchDate(t.startTime)}, {formatMatchTime(t.startTime)}
                  </p>

                  <p className="text-xs text-slate-300 mt-2.5 font-mono-num truncate">
                    IGN: {reg.ffIgn} · UID: {reg.ffUid}
                  </p>

                  {reg.payoutStatus === 'refunded' ? (
                    <div className="mt-3 pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs tabular-nums">
                      <span className="text-amber-400 font-medium">Entry Refunded</span>
                      <span className="font-mono-num font-semibold text-emerald-400">
                        +₹{formatCoins(reg.entryPaid)} returned
                      </span>
                    </div>
                  ) : t.status === 'completed' ? (
                    <div className="mt-3 pt-3 border-t border-white/[0.07] flex items-center justify-between text-xs tabular-nums">
                      <span className="text-slate-400">
                        Rank #{reg.rank || '—'} · {reg.kills} Kills
                      </span>
                      <span className="font-mono-num font-semibold text-emerald-400">
                        Won ₹{formatCoins(reg.totalPrize)}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-3 pt-3 border-t border-white/[0.07] flex items-center gap-2 text-xs">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {roomOpen ? (
                        <span className="text-emerald-400 font-medium">
                          Room window open — view ID & Password
                        </span>
                      ) : (
                        <span className="text-slate-400 tabular-nums">
                          Room unlocks in{' '}
                          <span className="font-mono-num text-white">
                            {formatCountdown(unlockAtMs, nowMs)}
                          </span>
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-auto pt-4 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onViewRules(t)}
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05]"
                    >
                      Rules
                    </button>
                    {reg.payoutStatus === 'refunded' ? null : t.status === 'completed' ? (
                      <button
                        type="button"
                        onClick={() => onViewResults(t)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1F242E] hover:bg-[#272D39] text-white"
                      >
                        <Trophy className="w-3.5 h-3.5 text-[#FB923C]" />
                        Leaderboard
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenRoom(t)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Room Details
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
