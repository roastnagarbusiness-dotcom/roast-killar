import { KeyRound, Trophy } from 'lucide-react';
import { Tournament, getModeDisplayLabel } from '../types';
import { formatCoins, formatMatchDate, formatMatchTime } from '../lib/formatters';
import { ArenaImage } from './ArenaImage';

interface TournamentCardProps {
  tournament: Tournament;
  isJoined: boolean;
  onViewRules: (t: Tournament) => void;
  onJoinMatch: (t: Tournament) => void;
  onOpenRoom: (t: Tournament) => void;
  onViewResults: (t: Tournament) => void;
}

export function TournamentCard({
  tournament,
  isJoined,
  onViewRules,
  onJoinMatch,
  onOpenRoom,
  onViewResults,
}: TournamentCardProps) {
  const slotsLeft = Math.max(0, tournament.totalSlots - tournament.filledSlots);
  const fillPct =
    tournament.totalSlots > 0
      ? Math.min(100, Math.round((tournament.filledSlots / tournament.totalSlots) * 100))
      : 0;
  const isFull = slotsLeft === 0;
  const isCompleted = tournament.status === 'completed';
  const isLive = tournament.status === 'live';

  const statusText = isCompleted
    ? 'Completed'
    : isLive
    ? 'Live Now'
    : isFull
    ? 'Slots Full'
    : isJoined
    ? 'Joined'
    : 'Upcoming';

  const statusColor = isCompleted
    ? 'text-slate-400'
    : isLive
    ? 'text-[#FB923C]'
    : isJoined
    ? 'text-emerald-400'
    : isFull
    ? 'text-red-400'
    : 'text-slate-300';

  return (
    <article className="group flex flex-col h-full bg-[#12151B] border border-white/[0.08] rounded-xl overflow-hidden transition-colors duration-200 hover:border-white/[0.16]">
      {/* 16:9 Banner */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#181C24] shrink-0">
        <ArenaImage
          src={tournament.thumbnailUrl}
          mediaId={tournament.thumbnailMediaId}
          alt={tournament.title}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#12151B] via-[#12151B]/25 to-transparent"
          aria-hidden="true"
        />
        <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 text-xs font-medium">
          <span className="text-slate-200 truncate">
            {tournament.mapName}
            <span className="mx-1.5 text-slate-500" aria-hidden="true">
              ·
            </span>
            {getModeDisplayLabel(tournament.mode)}
          </span>
          <span className={`shrink-0 ${statusColor}`}>{statusText}</span>
        </div>
      </div>

      {/* Body */}
      <div className="flex flex-col flex-1 p-5">
        <h3 className="font-display text-[22px] leading-tight font-bold tracking-wide text-white line-clamp-2 min-h-[2.75rem]">
          {tournament.title}
        </h3>

        <p className="mt-1.5 text-xs text-slate-400 tabular-nums">
          {formatMatchDate(tournament.startTime)}
          <span className="mx-1.5 text-slate-600" aria-hidden="true">
            ·
          </span>
          {formatMatchTime(tournament.startTime)}
        </p>

        {/* Metrics row (single hairline grid, no nested cards) */}
        <div className="mt-4 pt-4 border-t border-white/[0.07] grid grid-cols-3 gap-3">
          <div>
            <p className="text-[11px] text-slate-400">Entry Fee</p>
            <p className="mt-0.5 text-sm font-mono-num font-semibold text-white">
              {tournament.entryFee === 0 ? 'Free' : `₹${formatCoins(tournament.entryFee)}`}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Prize Pool</p>
            <p className="mt-0.5 text-sm font-mono-num font-semibold text-[#FB923C]">
              ₹{formatCoins(tournament.prizePool)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Per Kill</p>
            <p className="mt-0.5 text-sm font-mono-num font-semibold text-white">
              {tournament.perKillPrize > 0 ? `₹${formatCoins(tournament.perKillPrize)}` : '—'}
            </p>
          </div>
        </div>

        {/* Slots hairline progress */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs tabular-nums mb-1.5">
            <span className="text-slate-400">
              {tournament.filledSlots}/{tournament.totalSlots} filled
            </span>
            <span className={slotsLeft <= 5 && slotsLeft > 0 ? 'text-amber-400 font-medium' : 'text-slate-300'}>
              {isFull ? 'Full' : `${slotsLeft} slots left`}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className={`h-full transition-transform duration-300 ${
                isFull ? 'bg-red-500/80' : 'bg-[#F97316]'
              }`}
              style={{ width: `${fillPct}%` }}
            />
          </div>
        </div>

        {/* Completed winner note */}
        {isCompleted && tournament.winnerIgn && (
          <div className="mt-3 pt-3 border-t border-white/[0.06] flex items-center justify-between text-xs">
            <span className="text-slate-400">Winner: <span className="text-white font-medium">{tournament.winnerIgn}</span></span>
            <span className="font-mono-num text-emerald-400">₹{formatCoins(tournament.winnerPrize)}</span>
          </div>
        )}

        {/* Actions */}
        <div className="mt-auto pt-5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onViewRules(tournament)}
            className="flex-1 py-2.5 px-3 text-xs font-semibold rounded-lg border border-white/12 text-slate-200 hover:bg-white/[0.05] hover:text-white transition-colors whitespace-nowrap"
          >
            View Rules
          </button>

          {isCompleted ? (
            <button
              type="button"
              onClick={() => onViewResults(tournament)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-lg bg-[#1F242E] hover:bg-[#272D39] text-white transition-colors whitespace-nowrap"
            >
              <Trophy className="w-3.5 h-3.5 text-[#FB923C]" />
              Results
            </button>
          ) : isJoined ? (
            <button
              type="button"
              onClick={() => onOpenRoom(tournament)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-lg bg-emerald-600/90 hover:bg-emerald-600 text-white transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Room Details
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onJoinMatch(tournament)}
              disabled={isFull || tournament.status !== 'upcoming'}
              className="flex-1 py-2.5 px-3 text-xs font-semibold rounded-lg bg-[#F97316] hover:bg-[#EA580C] disabled:bg-white/[0.06] disabled:text-slate-500 disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap"
            >
              {isFull ? 'Full' : tournament.status === 'live' ? 'In Progress' : 'Join Match'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
