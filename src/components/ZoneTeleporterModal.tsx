import React from 'react';
import { Compass, X, Sparkles } from 'lucide-react';
export type RealmTeleportZone =
  | 'BEACH'
  | 'LOWLANDS'
  | 'HIGHLANDS'
  | 'FROSTWASTE'
  | 'SUNKEN_MARSH'
  | 'SHATTERED_DESERT'
  | 'VOID_RIFT'
  | 'GODLANDS'
  | 'CELESTIAL_CITADEL';

interface ZoneOption {
  zone: RealmTeleportZone;
  name: string;
  levelRange: string;
  description: string;
  accent: string;
  border: string;
}

const TELEPORT_ZONES: ZoneOption[] = [
  {
    zone: 'BEACH',
    name: 'Beach Spawn',
    levelRange: 'Lv 1–3',
    description: 'Safe shoreline landing near the Abyssal Haven portal.',
    accent: 'text-amber-300',
    border: 'border-amber-400/50 hover:border-amber-300',
  },
  {
    zone: 'LOWLANDS',
    name: 'Lowlands',
    levelRange: 'Lv 3–6',
    description: 'Grassy plains with goblins, elves, and early dungeon gates.',
    accent: 'text-emerald-300',
    border: 'border-emerald-400/50 hover:border-emerald-300',
  },
  {
    zone: 'HIGHLANDS',
    name: 'Highlands',
    levelRange: 'Lv 6–10',
    description: 'Rocky cliffs patrolled by tougher bandits and knights.',
    accent: 'text-sky-300',
    border: 'border-sky-400/50 hover:border-sky-300',
  },
  {
    zone: 'FROSTWASTE',
    name: 'Frostwaste',
    levelRange: 'Lv 10–13',
    description: 'Frozen tundra guarded by glacial elementals and prowlers.',
    accent: 'text-cyan-200',
    border: 'border-cyan-400/50 hover:border-cyan-300',
  },
  {
    zone: 'SUNKEN_MARSH',
    name: 'Sunken Marsh',
    levelRange: 'Lv 12–15',
    description: 'Venomous swamplands hiding undead crypts and spiders.',
    accent: 'text-lime-300',
    border: 'border-lime-400/50 hover:border-lime-300',
  },
  {
    zone: 'SHATTERED_DESERT',
    name: 'Shattered Desert',
    levelRange: 'Lv 14–17',
    description: 'Scorched ruins home to iron titans and ancient relics.',
    accent: 'text-orange-300',
    border: 'border-orange-400/50 hover:border-orange-300',
  },
  {
    zone: 'VOID_RIFT',
    name: 'Void Rift',
    levelRange: 'Lv 16–19',
    description: 'Corrupted expanse teeming with rift walkers and void mages.',
    accent: 'text-fuchsia-300',
    border: 'border-fuchsia-400/50 hover:border-fuchsia-300',
  },
  {
    zone: 'GODLANDS',
    name: 'Godlands Core',
    levelRange: 'Lv 18–20',
    description: 'Volcanic heartland of gods, medusas, and end-game drops.',
    accent: 'text-rose-300',
    border: 'border-rose-400/50 hover:border-rose-300',
  },
  {
    zone: 'CELESTIAL_CITADEL',
    name: 'Celestial Citadel',
    levelRange: 'Lv 20+',
    description: 'Radiant summit reserved for max-level heroes and raids.',
    accent: 'text-yellow-200',
    border: 'border-yellow-400/50 hover:border-yellow-300',
  },
];

interface ZoneTeleporterModalProps {
  open: boolean;
  onClose: () => void;
  onTeleport: (zone: RealmTeleportZone) => void;
}

export const ZoneTeleporterModal: React.FC<ZoneTeleporterModalProps> = ({
  open,
  onClose,
  onTeleport,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border-2 border-purple-400/70 bg-[#0d101c] shadow-[0_0_32px_rgba(168,85,247,0.28)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-purple-500/30 bg-[#14182a] px-4 py-3 rounded-t-xl">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-purple-300" />
            <div>
              <h2 className="font-mono text-sm font-bold tracking-wider text-purple-100 uppercase">
                Safe Zone Teleporter
              </h2>
              <p className="font-mono text-[10px] text-slate-400">
                Choose a Realm destination to warp instantly. Mobs cannot attack you on this platform.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-purple-400 hover:text-white transition"
            aria-label="Close Zone Teleporter"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-4 max-h-[70vh] overflow-y-auto">
          {TELEPORT_ZONES.map((z) => (
            <button
              key={z.zone}
              type="button"
              onClick={() => {
                onTeleport(z.zone);
                onClose();
              }}
              className={`group flex flex-col justify-between rounded-lg border bg-[#121626] p-3 text-left transition hover:bg-[#191f36] ${z.border}`}
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className={`font-mono text-xs font-bold ${z.accent}`}>
                    {z.name}
                  </span>
                  <span className="font-mono text-[9px] text-slate-400 bg-slate-900/80 border border-slate-700/70 rounded px-1.5 py-0.5">
                    {z.levelRange}
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-[10px] leading-snug text-slate-300">
                  {z.description}
                </p>
              </div>
              <div className="mt-2.5 flex items-center gap-1 font-mono text-[10px] font-bold text-purple-300 group-hover:text-purple-200">
                <Sparkles className="h-3 w-3" />
                <span>WARP NOW</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
