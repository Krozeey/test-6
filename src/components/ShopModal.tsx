import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  X,
  Crown,
  Sparkles,
  Archive,
  KeyRound,
  Home,
  Lock,
  ShieldCheck,
  ExternalLink,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import {
  TebexCheckoutResult,
  TebexPackage,
  createTebexCheckout,
  fetchTebexPackages,
  getConfiguredTebexPackageIds,
  getTebexPublicToken,
  launchTebexOverlay,
} from '../game/tebex';

type ShopCategory = 'all' | 'vip' | 'cosmetics' | 'storage' | 'boosts';

interface ShopItem {
  id: string;
  name: string;
  category: Exclude<ShopCategory, 'all'>;
  priceLabel: string;
  description: string;
  badge?: string;
  icon: React.ReactNode;
  accentBorder: string;
  accentText: string;
}

const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'vip_status_monthly',
    name: 'VIP Status (30 Days)',
    category: 'vip',
    priceLabel: '£4.99',
    badge: 'POPULAR',
    description:
      'Gold VIP chat badge, priority world list spot, bonus crafting speed, and exclusive lounge perks.',
    icon: <Crown className="h-5 w-5 text-amber-300" />,
    accentBorder: 'border-amber-400/60',
    accentText: 'text-amber-300',
  },
  {
    id: 'vip_lifetime',
    name: 'Abyssal VIP (Lifetime)',
    category: 'vip',
    priceLabel: '£19.99',
    badge: 'BEST VALUE',
    description:
      'Permanent VIP rank across all characters, lifetime perks, and unique Abyssal chat flair.',
    icon: <Crown className="h-5 w-5 text-yellow-200" />,
    accentBorder: 'border-yellow-400/70',
    accentText: 'text-yellow-200',
  },
  {
    id: 'cosmetic_abyssal_aura',
    name: 'Abyssal Aura Cosmetic',
    category: 'cosmetics',
    priceLabel: '£2.99',
    description:
      'Swirling deep-violet void aura surrounding your character in Abyssal Haven and the Realm.',
    icon: <Sparkles className="h-5 w-5 text-purple-300" />,
    accentBorder: 'border-purple-400/60',
    accentText: 'text-purple-300',
  },
  {
    id: 'cosmetic_starlight_wings',
    name: 'Starlight Cape & Glow',
    category: 'cosmetics',
    priceLabel: '£3.99',
    description:
      'Pure cosmetic trail and glowing nameplate effect that never affects combat stats.',
    icon: <Sparkles className="h-5 w-5 text-cyan-300" />,
    accentBorder: 'border-cyan-400/60',
    accentText: 'text-cyan-300',
  },
  {
    id: 'storage_bank_space_20',
    name: '+20 Bank / Vault Space',
    category: 'storage',
    priceLabel: '£3.49',
    description:
      'Permanently expands your account Vault capacity by 20 extra slots for rare gear and loot.',
    icon: <Archive className="h-5 w-5 text-emerald-300" />,
    accentBorder: 'border-emerald-400/60',
    accentText: 'text-emerald-300',
  },
  {
    id: 'storage_key_space_15',
    name: '+15 Key Pouch Space',
    category: 'storage',
    priceLabel: '£2.49',
    description:
      'Adds 15 dedicated slots to your Key Pouch so dungeon and crate keys never clutter your bag.',
    icon: <KeyRound className="h-5 w-5 text-sky-300" />,
    accentBorder: 'border-sky-400/60',
    accentText: 'text-sky-300',
  },
  {
    id: 'homestead_builder_pack',
    name: 'Homestead Builder Pack',
    category: 'boosts',
    priceLabel: '£5.99',
    description:
      'Includes cosmetic furniture themes and a starter bundle of housing upgrade blueprints.',
    icon: <Home className="h-5 w-5 text-rose-300" />,
    accentBorder: 'border-rose-400/60',
    accentText: 'text-rose-300',
  },
];

const CATEGORIES: Array<{ id: ShopCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'vip', label: 'VIP' },
  { id: 'cosmetics', label: 'Cosmetics' },
  { id: 'storage', label: 'Storage' },
  { id: 'boosts', label: 'Packs' },
];

interface ShopModalProps {
  open: boolean;
  onClose: () => void;
  uid?: string | null;
  username?: string;
}

function normalizeLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function formatTebexPrice(pkg: TebexPackage): string {
  const code = (pkg.currency || 'GBP').toUpperCase();
  const sym = code === 'GBP' ? '£' : code === 'USD' ? '$' : code === 'EUR' ? '€' : `${code} `;
  return `${sym}${Number(pkg.total_price).toFixed(2)}`;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  open,
  onClose,
  uid = null,
  username = 'Adventurer',
}) => {
  const [category, setCategory] = useState<ShopCategory>('all');
  const [tebexPackages, setTebexPackages] = useState<TebexPackage[]>([]);
  const [loadingStore, setLoadingStore] = useState(false);
  const [storeNotice, setStoreNotice] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [checkoutInfo, setCheckoutInfo] = useState<{
    item: ShopItem;
    session: TebexCheckoutResult | null;
    completed?: boolean;
    message?: string;
  } | null>(null);

  const publicToken = getTebexPublicToken();
  const configuredPkgIds = useMemo(() => getConfiguredTebexPackageIds(), []);

  useEffect(() => {
    if (!open || !publicToken) return;
    let cancelled = false;
    setLoadingStore(true);
    setStoreNotice(null);
    fetchTebexPackages(publicToken)
      .then((pkgs) => {
        if (!cancelled) setTebexPackages(pkgs);
      })
      .catch((err) => {
        if (!cancelled) {
          setStoreNotice(
            err instanceof Error ? err.message : 'Unable to reach Tebex Headless Store API.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStore(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, publicToken]);

  const resolvedPackages = useMemo(() => {
    const byId = new Map<string, TebexPackage>();
    for (const item of SHOP_ITEMS) {
      const explicitId = configuredPkgIds[item.id];
      let matched: TebexPackage | undefined;
      if (explicitId) {
        matched = tebexPackages.find((p) => String(p.id) === explicitId);
        if (!matched) {
          matched = {
            id: Number(explicitId) || 0,
            name: item.name,
            total_price: Number(item.priceLabel.replace(/[^0-9.]/g, '')) || 0,
            currency: 'GBP',
          };
        }
      } else if (tebexPackages.length > 0) {
        const targetNorm = normalizeLabel(item.name);
        matched = tebexPackages.find(
          (p) =>
            normalizeLabel(p.name) === targetNorm ||
            normalizeLabel(p.name).includes(normalizeLabel(item.id.replace(/_/g, '')))
        );
      }
      if (matched) byId.set(item.id, matched);
    }
    return byId;
  }, [configuredPkgIds, tebexPackages]);

  if (!open) return null;

  const visibleItems =
    category === 'all'
      ? SHOP_ITEMS
      : SHOP_ITEMS.filter((item) => item.category === category);

  const handleCheckout = async (item: ShopItem) => {
    if (!publicToken) {
      setCheckoutInfo({
        item,
        session: null,
        message:
          'Add VITE_TEBEX_PUBLIC_TOKEN in your environment secrets (plus package IDs or matching package names in your Tebex Creator Panel) to activate live checkout.',
      });
      return;
    }

    const explicitId = configuredPkgIds[item.id];
    const matchedPkg = resolvedPackages.get(item.id);
    const pkgId = explicitId || (matchedPkg?.id ? String(matchedPkg.id) : '');

    if (!pkgId) {
      setCheckoutInfo({
        item,
        session: null,
        message: `Package "${item.name}" is not linked to a Tebex package ID yet. Create a package named "${item.name}" in Tebex or set its package ID env var.`,
      });
      return;
    }

    setBusyItemId(item.id);
    setCheckoutInfo(null);
    try {
      const session = await createTebexCheckout({
        publicToken,
        packageId: pkgId,
        shopItemId: item.id,
        uid,
        username,
      });

      const overlayOpened = await launchTebexOverlay(session.basketIdent, () => {
        setCheckoutInfo({
          item,
          session,
          completed: true,
          message:
            'Payment complete! Thank you for supporting Realm Of The Abyss — your rewards will arrive once the Tebex webhook confirms fulfillment.',
        });
      });

      setCheckoutInfo({
        item,
        session,
        message: overlayOpened
          ? 'Tebex checkout opened. If your itch.io frame blocks overlays, use the secure button on the right.'
          : 'Checkout basket ready! Click "Pay with Tebex" to complete your purchase securely.',
      });
    } catch (err) {
      setCheckoutInfo({
        item,
        session: null,
        message: err instanceof Error ? err.message : 'Unable to start Tebex checkout.',
      });
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-xl border-2 border-amber-400/60 bg-[#0d101c] shadow-[0_0_36px_rgba(251,191,36,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-500/30 bg-[#14182a] px-4 py-3 rounded-t-xl">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-amber-300" />
            <div>
              <h2 className="font-mono text-sm font-bold tracking-wider text-amber-100 uppercase">
                Realm Of The Abyss · Shop
              </h2>
              <p className="font-mono text-[10px] text-slate-400">
                VIP status, cosmetics, extra Vault &amp; Key Pouch space ·{' '}
                {publicToken ? 'Tebex Live Storefront' : 'Tebex Setup Preview'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-amber-400 hover:text-white transition"
            aria-label="Close Shop"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#101424] px-4 py-2.5">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wide transition ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 rounded border border-emerald-500/35 bg-emerald-950/30 px-2 py-1 font-mono text-[10px] text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {loadingStore
                ? 'Syncing Tebex Store...'
                : publicToken
                ? 'Powered by Tebex & Firestore'
                : 'Tebex Ready (Connect Token)'}
            </span>
          </div>
        </div>

        {storeNotice && (
          <div className="mx-4 mt-3 rounded border border-rose-500/40 bg-rose-950/30 px-3 py-1.5 font-mono text-[10px] text-rose-200">
            {storeNotice}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 max-h-[58vh] overflow-y-auto">
          {visibleItems.map((item) => {
            const matchedPkg = resolvedPackages.get(item.id);
            const displayPrice =
              matchedPkg && matchedPkg.total_price > 0
                ? formatTebexPrice(matchedPkg)
                : item.priceLabel;
            const isBusy = busyItemId === item.id;

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between rounded-lg border bg-[#121626] p-3 ${item.accentBorder}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="rounded-lg border border-slate-700/80 bg-slate-900/80 p-2">
                      {item.icon}
                    </div>
                    {item.badge && (
                      <span className="rounded bg-amber-500/20 border border-amber-400/50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <h3 className={`mt-2.5 font-mono text-xs font-bold ${item.accentText}`}>
                    {item.name}
                  </h3>
                  <p className="mt-1 font-mono text-[10px] leading-snug text-slate-300">
                    {item.description}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
                  <span className="font-mono text-sm font-bold text-white">{displayPrice}</span>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleCheckout(item)}
                    className="flex items-center gap-1 rounded-md border border-amber-400/60 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 transition"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Lock className="h-3 w-3" />
                    )}
                    <span>{isBusy ? 'Starting...' : 'Buy'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-800 bg-[#101424] px-4 py-3 rounded-b-xl">
          {checkoutInfo ? (
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                checkoutInfo.completed
                  ? 'border-emerald-500/50 bg-emerald-950/30'
                  : 'border-amber-500/40 bg-amber-950/25'
              }`}
            >
              <div className="font-mono text-[10px] text-amber-100 flex items-start gap-2">
                {checkoutInfo.completed && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
                )}
                <div>
                  <strong className="text-amber-300">
                    {checkoutInfo.item.name} ({checkoutInfo.item.priceLabel}):
                  </strong>{' '}
                  {checkoutInfo.message}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {checkoutInfo.session && (
                  <a
                    href={checkoutInfo.session.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-emerald-400/70 bg-emerald-600/25 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-200 hover:bg-emerald-600/40"
                  >
                    <span>Pay with Tebex</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setCheckoutInfo(null)}
                  className="rounded border border-amber-400/50 bg-slate-900 px-2.5 py-1 font-mono text-[10px] text-amber-200 hover:bg-slate-800"
                >
                  Dismiss
                </button>
              </div>
            </div>
          ) : (
            <p className="font-mono text-[10px] text-slate-400">
              {publicToken
                ? `Purchasing for ${username}. Global VAT & UK bank payouts are handled securely via Tebex.`
                : 'Configure VITE_TEBEX_PUBLIC_TOKEN in your environment to enable live Tebex checkout links from itch.io and web.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
