import React, { useMemo } from 'react';
import {
  BookOpen,
  Crown,
  Fish,
  Hammer,
  Pickaxe,
  Sparkles,
  Trees,
  Users,
} from 'lucide-react';
import { defaultRegionForZone, sortWorldPlayers } from '../firebase';
import { CLASSES } from '../game/classes';
import { ClassId, PlayerRole, ProfessionId, RoomPlayerEntry } from '../game/types';

interface TabPlayerListOverlayProps {
  isOpen: boolean;
  myUid: string;
  myEntry: RoomPlayerEntry | null;
  players: RoomPlayerEntry[];
  clockMs: number;
  useLocalTime: boolean;
  isViewerAdmin?: boolean;
}

const PROF_BADGE_META: Record<
  ProfessionId,
  { label: string; colorCls: string; icon: React.ReactNode }
> = {
  mining: {
    label: 'Mining',
    colorCls: 'text-sky-300',
    icon: <Pickaxe className="w-3 h-3 shrink-0" />,
  },
  woodcutting: {
    label: 'Woodcutting',
    colorCls: 'text-amber-300',
    icon: <Trees className="w-3 h-3 shrink-0" />,
  },
  enchanting: {
    label: 'Enchanting',
    colorCls: 'text-purple-300',
    icon: <BookOpen className="w-3 h-3 shrink-0" />,
  },
  smithing: {
    label: 'Smithing',
    colorCls: 'text-orange-300',
    icon: <Hammer className="w-3 h-3 shrink-0" />,
  },
  fishing: {
    label: 'Fishing',
    colorCls: 'text-cyan-300',
    icon: <Fish className="w-3 h-3 shrink-0" />,
  },
};

function parseProfsSummary(profsStr?: string): { id: ProfessionId; level: number }[] {
  if (!profsStr || profsStr === 'None') return [];
  const out: { id: ProfessionId; level: number }[] = [];
  const tokens = profsStr.split('·').map((t) => t.trim());
  for (const tok of tokens) {
    const m = tok.match(/^([A-Za-z]+)\s+(\d+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const lvl = Number(m[2]);
    if (!Number.isFinite(lvl) || lvl <= 0) continue;
    if (key.startsWith('mine') || key.startsWith('min')) out.push({ id: 'mining', level: lvl });
    else if (key.startsWith('wood')) out.push({ id: 'woodcutting', level: lvl });
    else if (key.startsWith('ench')) out.push({ id: 'enchanting', level: lvl });
    else if (key.startsWith('smith')) out.push({ id: 'smithing', level: lvl });
    else if (key.startsWith('fish')) out.push({ id: 'fishing', level: lvl });
  }
  return out;
}

function formatOverlayClock(ms: number, useLocalTime: boolean): string {
  try {
    const str = new Intl.DateTimeFormat('en-GB', {
      timeZone: useLocalTime ? undefined : 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(ms);
    return useLocalTime ? `LOCAL ${str}` : `UK ${str}`;
  } catch {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }
}

function rankBadge(role: PlayerRole): {
  label: string;
  cls: string;
  nameCls: string;
  icon: React.ReactNode;
} {
  if (role === 'admin') {
    return {
      label: 'ADMIN',
      cls: 'bg-amber-950/80 border-amber-400/70 text-amber-300',
      nameCls: 'text-amber-200 font-bold',
      icon: <Crown className="w-3 h-3 text-amber-400" />,
    };
  }
  if (role === 'mod') {
    return {
      label: 'MOD',
      cls: 'bg-emerald-950/80 border-emerald-400/70 text-emerald-300',
      nameCls: 'text-emerald-300 font-bold',
      icon: null,
    };
  }
  if (role === 'vip') {
    return {
      label: 'VIP',
      cls: 'bg-purple-950/80 border-purple-400/70 text-purple-300',
      nameCls: 'text-purple-200 font-semibold',
      icon: <Sparkles className="w-3 h-3 text-purple-300" />,
    };
  }
  return {
    label: 'Player',
    cls: 'bg-[#171b28] border-slate-400/60 text-white',
    nameCls: 'text-white',
    icon: null,
  };
}

export const TabPlayerListOverlay: React.FC<TabPlayerListOverlayProps> = ({
  isOpen,
  myUid,
  myEntry,
  players,
  clockMs,
  useLocalTime,
  isViewerAdmin = false,
}) => {
  const rows = useMemo(() => {
    const merged = new Map<string, RoomPlayerEntry>();
    for (const p of sortWorldPlayers(players)) {
      if (p.invisible && !isViewerAdmin && p.uid !== myUid) continue;
      merged.set(p.uid, p);
    }
    if (myEntry) {
      merged.set(myEntry.uid, myEntry);
    }
    const list = Array.from(merged.values());
    list.sort((a, b) => {
      if (a.uid === myUid && b.uid !== myUid) return -1;
      if (b.uid === myUid && a.uid !== myUid) return 1;
      return 0;
    });
    const local = list.filter((p) => p.uid === myUid);
    const others = sortWorldPlayers(list.filter((p) => p.uid !== myUid));
    return [...local, ...others];
  }, [players, myEntry, myUid, isViewerAdmin]);

  if (!isOpen) return null;

  return (
    <div className="fixed left-0 top-0 bottom-0 right-[300px] z-30 pointer-events-none flex items-center justify-center p-4 bg-black/35">
      <div className="w-[700px] max-w-full bg-[#0d1018]/94 border border-[#36405c] shadow-2xl overflow-hidden">
        {/* Top Banner */}
        <div className="px-3 py-2.5 bg-[#090b11] border-b border-[#262d42] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-sky-400" />
            <span className="text-sm font-bold tracking-wide text-white">
              Realm Of The Abyss
            </span>
            <span className="text-xs font-mono text-emerald-300 tabular-nums">
              · {rows.length} Online
            </span>
          </div>
          <div className="text-[11px] font-mono text-sky-300 tabular-nums">
            {formatOverlayClock(clockMs, useLocalTime)}
          </div>
        </div>

        {/* Column Header */}
        <div className="grid grid-cols-[64px_minmax(88px,0.9fr)_minmax(86px,0.85fr)_minmax(168px,1.45fr)_62px_minmax(84px,0.85fr)] gap-2 px-3 py-1.5 bg-[#121622] border-b border-[#23293c] text-[10px] font-mono uppercase tracking-wider text-slate-400">
          <span>Rank</span>
          <span>Player</span>
          <span>Hero</span>
          <span>Professions</span>
          <span className="text-right">Gold</span>
          <span className="text-right">Region</span>
        </div>

        {/* Player Rows */}
        <div className="max-h-[58vh] overflow-hidden divide-y divide-[#1b2030]">
          {rows.slice(0, 18).map((p) => {
            const isMe = p.uid === myUid;
            const rank = rankBadge(p.role);
            const clsName =
              p.classId && CLASSES[p.classId as ClassId] ? CLASSES[p.classId as ClassId].name : '—';
            const heroLabel = p.level
              ? `Lv ${p.level} ${clsName}`
              : clsName !== '—'
              ? clsName
              : 'Active';
            const regionLabel = p.region || defaultRegionForZone(p.zone);
            const parsedProfs = parseProfsSummary(p.profs);

            return (
              <div
                key={p.uid}
                className={`grid grid-cols-[64px_minmax(88px,0.9fr)_minmax(86px,0.85fr)_minmax(168px,1.45fr)_62px_minmax(84px,0.85fr)] gap-2 px-3 py-1.5 items-center text-xs ${
                  isMe ? 'bg-sky-950/35' : ''
                }`}
              >
                <div>
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[9px] font-mono border ${rank.cls}`}
                  >
                    {rank.icon}
                    {rank.label}
                  </span>
                </div>

                <div className={`truncate font-mono ${rank.nameCls}`}>
                  {p.username}
                  {p.invisible && (isViewerAdmin || isMe) && (
                    <span className="ml-1 text-[9px] text-slate-400 font-normal">(Hidden)</span>
                  )}
                  {isMe && (
                    <span className="ml-1 text-[10px] text-sky-400 font-normal">(You)</span>
                  )}
                </div>

                <div className="text-[11px] font-mono text-slate-200 truncate tabular-nums">
                  {heroLabel}
                </div>

                <div className="flex items-center gap-1.5 flex-nowrap overflow-hidden">
                  {parsedProfs.length > 0 ? (
                    parsedProfs.map((entry) => {
                      const meta = PROF_BADGE_META[entry.id];
                      return (
                        <span
                          key={entry.id}
                          title={`${meta.label} Lv ${entry.level}`}
                          className={`inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums shrink-0 ${meta.colorCls}`}
                        >
                          {meta.icon}
                          <span>{entry.level}</span>
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-[10px] font-mono text-slate-500">None</span>
                  )}
                </div>

                <div className="text-[11px] font-mono text-amber-300 text-right tabular-nums">
                  {typeof p.gold === 'number' ? `${p.gold.toLocaleString()}g` : '—'}
                </div>

                <div className="text-[11px] font-mono text-emerald-300 text-right truncate">
                  {regionLabel}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-4 py-1.5 bg-[#090b11] border-t border-[#262d42] flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>Sorted: You · Admin · Mod · VIP · Player</span>
          <span>Release [TAB] to close</span>
        </div>
      </div>
    </div>
  );
};
