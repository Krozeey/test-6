export interface TebexPackage {
  id: number;
  name: string;
  description?: string;
  total_price: number;
  currency: string;
  image?: string | null;
}

export interface TebexCheckoutResult {
  basketIdent: string;
  checkoutUrl: string;
}

const TEBEX_HEADLESS_BASE = 'https://headless.tebex.io/api';
const TEBEX_JS_URL = 'https://checkout.tebex.io/public/tebex.js';

declare global {
  interface Window {
    Tebex?: {
      checkout?: {
        init: (options: {
          ident: string;
          theme?: 'default' | 'light' | 'dark' | 'auto';
          closeOnPaymentComplete?: boolean;
          closeOnClickOutside?: boolean;
        }) => void;
        launch: () => void;
        on?: (event: string, cb: () => void) => void;
      };
    };
  }
}

export function getTebexPublicToken(): string {
  const token = import.meta.env.VITE_TEBEX_PUBLIC_TOKEN;
  return typeof token === 'string' ? token.trim() : '';
}

export function getConfiguredTebexPackageIds(): Record<string, string> {
  const env = import.meta.env as Record<string, unknown>;
  const pick = (key: string): string => {
    const val = env[key];
    return typeof val === 'string' ? val.trim() : '';
  };
  return {
    vip_status_monthly: pick('VITE_TEBEX_PKG_VIP_MONTHLY'),
    vip_lifetime: pick('VITE_TEBEX_PKG_VIP_LIFETIME'),
    cosmetic_abyssal_aura: pick('VITE_TEBEX_PKG_ABYSSAL_AURA'),
    cosmetic_starlight_wings: pick('VITE_TEBEX_PKG_STARLIGHT_GLOW'),
    storage_bank_space_20: pick('VITE_TEBEX_PKG_BANK_SPACE_20'),
    storage_key_space_15: pick('VITE_TEBEX_PKG_KEY_SPACE_15'),
    homestead_builder_pack: pick('VITE_TEBEX_PKG_BUILDER_PACK'),
  };
}

export function isSafeTebexUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'tebex.io' || host.endsWith('.tebex.io');
  } catch {
    return false;
  }
}

export async function fetchTebexPackages(publicToken: string): Promise<TebexPackage[]> {
  if (!publicToken) return [];
  const res = await fetch(
    `${TEBEX_HEADLESS_BASE}/accounts/${encodeURIComponent(publicToken)}/packages`,
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }
  );
  if (!res.ok) {
    throw new Error(`Unable to load Tebex store packages (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as { data?: TebexPackage[] };
  return Array.isArray(json.data) ? json.data : [];
}

export async function createTebexCheckout(params: {
  publicToken: string;
  packageId: string | number;
  shopItemId: string;
  uid: string | null;
  username: string;
}): Promise<TebexCheckoutResult> {
  const { publicToken, packageId, shopItemId, uid, username } = params;
  if (!publicToken) {
    throw new Error('Tebex public store token is not configured yet.');
  }

  const returnHref =
    typeof window !== 'undefined' && window.location.protocol.startsWith('http')
      ? window.location.href
      : 'https://realm-of-the-abyss.itch.io';

  const cleanUsername = username.trim() || 'Adventurer';

  const basketRes = await fetch(
    `${TEBEX_HEADLESS_BASE}/accounts/${encodeURIComponent(publicToken)}/baskets`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        complete_url: returnHref,
        cancel_url: returnHref,
        username: cleanUsername,
        custom: {
          firebaseUid: uid ?? '',
          username: cleanUsername,
          shopItemId,
        },
      }),
    }
  );

  if (!basketRes.ok) {
    const errText = await basketRes.text().catch(() => '');
    throw new Error(
      `Tebex basket creation failed (HTTP ${basketRes.status})${errText ? `: ${errText.slice(0, 140)}` : ''}`
    );
  }

  const basketJson = (await basketRes.json()) as {
    data?: { ident?: string; links?: { checkout?: string } };
  };
  const basketIdent = basketJson.data?.ident;
  if (!basketIdent) {
    throw new Error('Tebex did not return a basket identifier.');
  }

  const addPkgRes = await fetch(
    `${TEBEX_HEADLESS_BASE}/baskets/${encodeURIComponent(basketIdent)}/packages`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        package_id: String(packageId),
        quantity: 1,
        variable_data: {
          uid: uid ?? '',
          username: cleanUsername,
          shopItemId,
        },
        custom: {
          firebaseUid: uid ?? '',
          shopItemId,
        },
      }),
    }
  );

  if (!addPkgRes.ok) {
    const errText = await addPkgRes.text().catch(() => '');
    throw new Error(
      `Could not add package to Tebex basket (HTTP ${addPkgRes.status})${errText ? `: ${errText.slice(0, 140)}` : ''}`
    );
  }

  const pkgJson = (await addPkgRes.json()) as {
    data?: { ident?: string; links?: { checkout?: string } };
  };
  const checkoutUrl = pkgJson.data?.links?.checkout ?? basketJson.data?.links?.checkout ?? '';
  if (!isSafeTebexUrl(checkoutUrl)) {
    throw new Error('Tebex returned an invalid or missing checkout URL.');
  }

  return {
    basketIdent,
    checkoutUrl,
  };
}

let tebexScriptPromise: Promise<boolean> | null = null;

export function loadTebexJs(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Tebex?.checkout) return Promise.resolve(true);
  if (tebexScriptPromise) return tebexScriptPromise;

  tebexScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${TEBEX_JS_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Tebex?.checkout)), {
        once: true,
      });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = TEBEX_JS_URL;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Tebex?.checkout));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return tebexScriptPromise;
}

export async function launchTebexOverlay(
  basketIdent: string,
  onCompleted?: () => void
): Promise<boolean> {
  const loaded = await loadTebexJs();
  if (!loaded || !window.Tebex?.checkout) return false;
  try {
    window.Tebex.checkout.init({
      ident: basketIdent,
      theme: 'dark',
      closeOnPaymentComplete: true,
      closeOnClickOutside: false,
    });
    if (onCompleted && typeof window.Tebex.checkout.on === 'function') {
      window.Tebex.checkout.on('payment:complete', onCompleted);
    }
    window.Tebex.checkout.launch();
    return true;
  } catch {
    return false;
  }
}
