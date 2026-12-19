import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Hammer, Sparkles, Egg, FlaskConical } from 'lucide-react';
import { HOUSING_TIERS } from '../game/items';
import { getPetDef, PetIncubatorSlot } from '../game/pets';

export interface ActiveCraftTimer {
  id: string;
  label: string;
  profession: 'mining' | 'woodcutting' | 'enchanting' | 'smithing' | 'fishing' | 'alchemy';
  startedAtMs: number;
  completesAtMs: number;
  /** Keep showing "Ready!" for a few seconds after completion */
  expiresAtMs: number;
}

interface ActiveTimersHudProps {
  nowMs: number;
  housingUpgradeTargetTier: number;
  housingUpgradeCompletesAtMs: number;
  petIncubators: (PetIncubatorSlot | null)[];
  craftTimers: ActiveCraftTimer[];
  onClickHousingTimer?: () => void;
  onClickEggTimer?: (slotIndex: number) => void;
  onDismissCraftTimer?: (id: string) => void;
}

const QUESTIE_TEXT_SHADOW =
  '[text-shadow:0_1px_2px_rgba(0,0,0,0.98),0_0_5px_rgba(0,0,0,0.92),1px_0_1px_rgba(0,0,0,0.85),-1px_0_1px_rgba(0,0,0,0.85)]';

function formatCompactCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }
  if (m > 0) {
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  return `${s}s`;
}

function getCraftTagColor(prof: ActiveCraftTimer['profession']): string {
  switch (prof) {
    case 'mining':
      return 'text-sky-300';
    case 'woodcutting':
      return 'text-emerald-300';
    case 'enchanting':
      return 'text-fuchsia-300';
    case 'smithing':
      return 'text-orange-300';
    case 'fishing':
      return 'text-cyan-300';
    case 'alchemy':
      return 'text-lime-300';
  }
}

interface TimerRowModel {
  key: string;
  tag: string;
  tagColor: string;
  title: string;
  remainingMs: number;
  progress: number; // 0..1
  ready: boolean;
  readyText: string;
  closeSoon: boolean;
  barColor: string;
  icon: 'house' | 'egg' | 'craft';
  onClick?: () => void;
}

export const ActiveTimersHud: React.FC<ActiveTimersHudProps> = ({
  nowMs,
  housingUpgradeTargetTier,
  housingUpgradeCompletesAtMs,
  petIncubators,
  craftTimers,
  onClickHousingTimer,
  onClickEggTimer,
}) => {
  const [minimized, setMinimized] = useState(false);

  const rows: TimerRowModel[] = [];

  // 1. Homestead tier upgrade timer
  if (housingUpgradeTargetTier >= 2 && housingUpgradeCompletesAtMs > 0) {
    const tierDef = HOUSING_TIERS[housingUpgradeTargetTier - 1];
    const totalMs = Math.max(1000, tierDef?.durationMs ?? 60_000);
    const remainingMs = Math.max(0, housingUpgradeCompletesAtMs - nowMs);
    const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
    const ready = remainingMs <= 0;
    const closeSoon = !ready && remainingMs <= 60_000;
    rows.push({
      key: `house_${housingUpgradeTargetTier}`,
      tag: '[house]',
      tagColor: 'text-emerald-300',
      title: `Tier ${housingUpgradeTargetTier} ${tierDef?.name ?? 'Upgrade'}`,
      remainingMs,
      progress,
      ready,
      readyText: 'Ready to upgrade!',
      closeSoon,
      barColor: ready ? 'bg-emerald-400' : closeSoon ? 'bg-amber-300' : 'bg-emerald-500/85',
      icon: 'house',
      onClick: onClickHousingTimer,
    });
  }

  // 2. Pet egg incubator timers (up to 4 slots stacked)
  petIncubators.forEach((slot, idx) => {
    if (!slot) return;
    const pet = getPetDef(slot.petId);
    const totalMs = Math.max(1000, slot.completesAtMs - slot.startedAtMs);
    const remainingMs = Math.max(0, slot.completesAtMs - nowMs);
    const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
    const ready = remainingMs <= 0;
    const closeSoon = !ready && remainingMs <= 60_000;
    rows.push({
      key: `egg_${idx}_${slot.startedAtMs}`,
      tag: `[egg #${idx + 1}]`,
      tagColor: 'text-pink-300',
      title: pet ? pet.name : 'Pet Egg',
      remainingMs,
      progress,
      ready,
      readyText: 'Ready to hatch!',
      closeSoon,
      barColor: ready ? 'bg-pink-400' : closeSoon ? 'bg-amber-300' : 'bg-pink-500/85',
      icon: 'egg',
      onClick: onClickEggTimer ? () => onClickEggTimer(idx) : undefined,
    });
  });

  // 3. Active profession crafting / alchemy timers
  craftTimers.forEach((job) => {
    if (nowMs >= job.expiresAtMs) return;
    const totalMs = Math.max(500, job.completesAtMs - job.startedAtMs);
    const remainingMs = Math.max(0, job.completesAtMs - nowMs);
    const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
    const ready = remainingMs <= 0;
    rows.push({
      key: job.id,
      tag: `[${job.profession}]`,
      tagColor: getCraftTagColor(job.profession),
      title: job.label,
      remainingMs,
      progress,
      ready,
      readyText: 'Ready!',
      closeSoon: !ready && remainingMs <= 2000,
      barColor: ready ? 'bg-emerald-400' : 'bg-sky-400/90',
      icon: 'craft',
    });
  });

  if (rows.length === 0) return null;

  const readyCount = rows.filter((r) => r.ready).length;

  return (
    <div className="flex flex-col items-end select-none pointer-events-none max-w-[240px]">
      {/* Header Row — styled identically to QuestLog */}
      <div className="flex items-center gap-1.5">
        <span
          className={`font-mono text-[11.5px] font-bold tracking-wide whitespace-nowrap tabular-nums ${
            readyCount > 0 ? 'text-emerald-300 animate-ready-glow' : 'text-amber-300'
          } ${QUESTIE_TEXT_SHADOW}`}
        >
          Timers ({rows.length}){readyCount > 0 ? ` · ${readyCount} Ready` : ''}
        </span>
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setMinimized((m) => !m);
          }}
          title={minimized ? 'Expand Timers' : 'Minimise Timers'}
          aria-label={minimized ? 'Expand Timers' : 'Minimise Timers'}
          className="pointer-events-auto flex items-center justify-center w-5 h-5 text-amber-300 hover:text-amber-100 bg-black/35 hover:bg-black/60 border border-amber-400/50 transition-colors duration-150 cursor-pointer"
        >
          {minimized ? (
            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          )}
        </button>
      </div>

      {/* Clean Quest-Log-style Stacked Timers */}
      {!minimized && (
        <div className="mt-1 w-full space-y-2 text-right">
          {rows.map((row) => {
            const IconComp =
              row.icon === 'house' ? Hammer : row.icon === 'egg' ? Egg : FlaskConical;
            const Wrapper: React.ElementType = row.onClick && row.ready ? 'button' : 'div';
            return (
              <Wrapper
                key={row.key}
                type={Wrapper === 'button' ? 'button' : undefined}
                onClick={Wrapper === 'button' ? row.onClick : undefined}
                className={`block w-full text-right space-y-0.5 ${
                  Wrapper === 'button'
                    ? 'pointer-events-auto cursor-pointer group'
                    : ''
                }`}
              >
                <div
                  className={`flex items-center justify-end gap-1 font-mono text-[11px] font-bold leading-tight ${QUESTIE_TEXT_SHADOW} ${
                    row.ready ? 'text-emerald-300' : 'text-amber-200'
                  }`}
                >
                  <span className={`text-[9.5px] uppercase shrink-0 ${row.tagColor}`}>
                    {row.tag}
                  </span>
                  <span className="truncate max-w-[155px] group-hover:underline">
                    {row.title}
                  </span>
                  <IconComp
                    className={`w-3 h-3 shrink-0 ${
                      row.ready
                        ? 'text-emerald-300'
                        : row.icon === 'egg'
                        ? 'text-pink-300'
                        : row.icon === 'house'
                        ? 'text-amber-300'
                        : 'text-sky-300'
                    }`}
                  />
                </div>

                <div
                  className={`flex items-center justify-end gap-1 font-mono text-[10.5px] leading-snug tabular-nums ${QUESTIE_TEXT_SHADOW} ${
                    row.ready
                      ? 'text-emerald-300 font-bold animate-ready-glow'
                      : row.closeSoon
                      ? 'text-amber-300 font-bold'
                      : 'text-slate-100'
                  }`}
                >
                  {row.ready ? (
                    <>
                      <Sparkles className="w-2.5 h-2.5 text-emerald-300 shrink-0" />
                      <span>{row.readyText}</span>
                    </>
                  ) : (
                    <span>
                      {row.closeSoon ? 'Almost done · ' : ''}
                      {formatCompactCountdown(row.remainingMs)}
                    </span>
                  )}
                </div>

                {/* Hairline translucent progress bar */}
                <div className="ml-auto w-[148px] h-[2px] bg-black/60 border border-white/10 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${row.barColor}`}
                    style={{ width: `${Math.round(row.progress * 100)}%` }}
                  />
                </div>
              </Wrapper>
            );
          })}
        </div>
      )}
    </div>
  );
};
