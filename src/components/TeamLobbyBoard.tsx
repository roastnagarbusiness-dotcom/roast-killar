import { Check, Copy, Shield, UserCheck, Users } from 'lucide-react';
import { useState } from 'react';
import { LobbySlot, Tournament, isTeamVersusMode } from '../types';
import { copyToClipboard } from '../lib/formatters';

interface TeamLobbyBoardProps {
  tournament: Tournament;
  slots: LobbySlot[];
  selectedSlot?: number | null;
  onSelectSlot?: (slotNumber: number) => void;
  onKickSlot?: (slot: LobbySlot) => void;
  highlightFfUid?: string;
  adminMode?: boolean;
  compact?: boolean;
}

export function TeamLobbyBoard({
  tournament,
  slots,
  selectedSlot = null,
  onSelectSlot,
  onKickSlot,
  highlightFfUid,
  adminMode = false,
  compact = false,
}: TeamLobbyBoardProps) {
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  const slotMap = new Map<number, LobbySlot>();
  slots.forEach((s) => {
    slotMap.set(Number(s.slotNumber), s);
  });

  const totalSlots = Math.max(2, Number(tournament.totalSlots) || 2);
  const occupiedCount = Math.max(
    slots.length,
    Math.min(totalSlots, Number(tournament.filledSlots) || 0)
  );
  const slotsLeft = Math.max(0, totalSlots - occupiedCount);
  const isFull = slotsLeft === 0 || occupiedCount >= totalSlots;
  const teamMode = isTeamVersusMode(tournament.mode, totalSlots);
  const teamSize = teamMode ? Math.floor(totalSlots / 2) : totalSlots;

  async function handleCopyUid(uid: string) {
    const ok = await copyToClipboard(uid);
    if (ok) {
      setCopiedUid(uid);
      window.setTimeout(() => setCopiedUid(null), 1600);
    }
  }

  function renderSlotCard(
    slotNumber: number,
    badgeLabel: string,
    teamAccent: 'A' | 'B' | 'BR'
  ) {
    const occupant = slotMap.get(slotNumber);
    const isTaken = Boolean(occupant);
    const isSelected = selectedSlot === slotNumber && !isTaken;
    const isHighlighted = Boolean(
      highlightFfUid && occupant && occupant.ffUid === highlightFfUid
    );
    const clickable = Boolean(onSelectSlot && !isTaken && !isFull);

    const accentRing =
      teamAccent === 'A'
        ? 'border-sky-400/50 bg-sky-500/10'
        : teamAccent === 'B'
        ? 'border-orange-400/50 bg-orange-500/10'
        : 'border-amber-400/50 bg-amber-500/10';

    const badgeStyle =
      teamAccent === 'A'
        ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
        : teamAccent === 'B'
        ? 'bg-orange-500/15 text-[#FB923C] border-orange-500/30'
        : 'bg-white/[0.06] text-slate-300 border-white/12';

    const inner = (
      <>
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span
            className={`inline-flex items-center px-2 py-0.5 text-[10px] font-mono-num font-bold rounded border shrink-0 ${badgeStyle}`}
          >
            {badgeLabel}
          </span>
          {isTaken ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 shrink-0">
              <UserCheck className="w-3 h-3" />
              {isHighlighted ? 'You' : 'Taken'}
            </span>
          ) : isSelected ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#FB923C] shrink-0">
              <Check className="w-3 h-3" />
              Selected
            </span>
          ) : (
            <span className="text-[10px] text-slate-500 shrink-0">
              {clickable ? 'Tap to Pick' : 'Open'}
            </span>
          )}
        </div>

        {isTaken && occupant ? (
          <div className={`${compact ? 'mt-1.5' : 'mt-2'} flex items-center justify-between gap-2 min-w-0`}>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{occupant.ffIgn}</p>
              <p className="text-[11px] font-mono-num text-slate-400 truncate">
                UID: {occupant.ffUid}
              </p>
            </div>
            {adminMode && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCopyUid(occupant.ffUid);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded border border-white/12 text-[#FB923C] hover:bg-white/[0.06]"
                  title="Copy Free Fire UID"
                >
                  {copiedUid === occupant.ffUid ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  {copiedUid === occupant.ffUid ? 'Copied' : 'Copy'}
                </button>
                {onKickSlot && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onKickSlot(occupant);
                    }}
                    className="inline-flex items-center px-2 py-1 text-[10px] font-bold rounded bg-red-600/90 hover:bg-red-500 text-white"
                    title="Kick player from match"
                  >
                    Kick
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className={`${compact ? 'mt-1.5' : 'mt-2'}`}>
            <p className="text-xs font-medium text-slate-400">Open / Empty Slot</p>
            {clickable && (
              <p className="text-[10px] text-slate-500 mt-0.5">
                {isSelected ? 'Your chosen seat' : 'Click to reserve this seat'}
              </p>
            )}
          </div>
        )}
      </>
    );

    const cardClasses = `w-full text-left rounded-xl border transition-all ${
      compact ? 'p-2.5' : 'p-3'
    } ${
      isTaken
        ? isHighlighted
          ? 'bg-emerald-500/10 border-emerald-500/45'
          : 'bg-[#0A0C0F] border-white/[0.12]'
        : isSelected
        ? `${accentRing} ring-2 ring-[#F97316]/60`
        : clickable
        ? 'bg-[#0A0C0F]/60 border-dashed border-white/20 hover:border-[#F97316]/60 hover:bg-white/[0.03] cursor-pointer'
        : 'bg-[#0A0C0F]/45 border-dashed border-white/12'
    }`;

    if (clickable) {
      return (
        <button
          key={slotNumber}
          type="button"
          onClick={() => onSelectSlot?.(slotNumber)}
          className={cardClasses}
        >
          {inner}
        </button>
      );
    }

    return (
      <div key={slotNumber} className={cardClasses}>
        {inner}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Live Counter Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0A0C0F] border border-white/[0.08]">
        <div className="flex items-center gap-2 text-xs">
          <Users className="w-4 h-4 text-[#FB923C] shrink-0" />
          <span className="font-mono-num font-bold text-white">
            {occupiedCount}/{totalSlots} Players Joined
          </span>
          <span className="text-slate-500" aria-hidden="true">
            •
          </span>
          <span className={`font-semibold ${isFull ? 'text-red-400' : 'text-amber-300'}`}>
            {isFull ? '0 Slots Left' : `${slotsLeft} ${slotsLeft === 1 ? 'Slot' : 'Slots'} Left`}
          </span>
        </div>

        {isFull && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-red-600 text-white text-[10px] font-extrabold tracking-wider uppercase shadow-sm">
            MATCH / TEAM FULL
          </span>
        )}
      </div>

      {/* Team A vs Team B Layout (1v1, 2v2, 3v3, 4v4) */}
      {teamMode ? (
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-start">
          {/* Team A */}
          <div className="rounded-xl bg-[#0D1219] border border-sky-500/25 p-3 space-y-2.5">
            <div className="flex items-center justify-between border-b border-sky-500/20 pb-2">
              <div className="flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-sky-400" />
                <span className="font-display text-lg font-bold tracking-wide text-sky-300">
                  Team A
                </span>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">
                {Array.from({ length: teamSize }, (_, i) => i + 1).filter((n) => slotMap.has(n)).length}
                /{teamSize}
              </span>
            </div>
            <div className="space-y-2">
              {Array.from({ length: teamSize }, (_, idx) => {
                const slotNum = idx + 1;
                return renderSlotCard(slotNum, `Team A • Slot ${idx + 1}`, 'A');
              })}
            </div>
          </div>

          {/* Center VS Divider */}
          <div className="flex items-center justify-center md:pt-16">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#181C24] border border-white/15 font-display text-sm font-extrabold text-[#FB923C]">
              VS
            </span>
          </div>

          {/* Team B */}
          <div className="rounded-xl bg-[#16100D] border border-orange-500/25 p-3 space-y-2.5">
            <div className="flex items-center justify-between border-b border-orange-500/20 pb-2">
              <div className="flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-[#FB923C]" />
                <span className="font-display text-lg font-bold tracking-wide text-[#FB923C]">
                  Team B
                </span>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">
                {
                  Array.from({ length: teamSize }, (_, i) => teamSize + i + 1).filter((n) =>
                    slotMap.has(n)
                  ).length
                }
                /{teamSize}
              </span>
            </div>
            <div className="space-y-2">
              {Array.from({ length: teamSize }, (_, idx) => {
                const slotNum = teamSize + idx + 1;
                return renderSlotCard(slotNum, `Team B • Slot ${idx + 1}`, 'B');
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Bermuda Full Map / Larger Lobby: Numbered Slots 1..45/48 */
        <div className="rounded-xl bg-[#0D1015] border border-white/[0.08] p-3">
          <div className="flex items-center justify-between mb-2.5 px-0.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              All Match Slots (1 – {totalSlots})
            </p>
            <span className="text-[11px] text-slate-500">
              {onSelectSlot ? 'Click any open slot to choose your number' : 'Live slot grid'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 max-h-[380px] overflow-y-auto pr-1">
            {Array.from({ length: totalSlots }, (_, idx) => {
              const slotNum = idx + 1;
              return renderSlotCard(slotNum, `Slot #${slotNum}`, 'BR');
            })}
          </div>
        </div>
      )}
    </div>
  );
}
