/**
 * publicMenu — single-document menu snapshot for the customer QR ordering page.
 *
 * Why: the customer page used to open realtime `onSnapshot` listeners on the
 * `menu`, `categories`, `beanModifiers` collections + the `settings` doc. Every
 * customer that scanned the QR therefore read the whole menu (N document reads)
 * and kept listening for live changes — burning Firestore reads fast.
 *
 * Instead the POS (admin) side publishes everything the customer needs into ONE
 * document (`config/publicMenu`). Customers read that single doc once = 1 read.
 *
 * Bonus: this strips admin-only secrets (adminPin, geminiApiKey) that the old
 * full-settings read was leaking to every customer device.
 */
// The full Firestore SDK is imported lazily: the customer QR page imports this
// module (cache helpers + fetchPublicMenu with a firestore/lite reader) and must
// not download the full SDK (~95 KB gzip) before first paint. Staff pages have
// it loaded already, so the dynamic import resolves instantly there.
const loadFirestore = () => import('firebase/firestore');

// Fields in config/settings that must NEVER be exposed to customers.
// (The customer page only needs display + promo config — never the admin PIN,
//  API key, cash float, or internal camp-mode backup snapshot.)
export const SENSITIVE_SETTINGS_KEYS = ['adminPin', 'geminiApiKey', 'startingCash', 'campModeBackup'];

export async function publicMenuDocRef(db, appId) {
  const { doc } = await loadFirestore();
  return doc(db, 'artifacts', appId, 'public', 'data', 'config', 'publicMenu');
}

function stripSensitive(settings = {}) {
  const clean = { ...settings };
  for (const key of SENSITIVE_SETTINGS_KEYS) delete clean[key];
  return clean;
}

/**
 * Build the serializable bundle (without updatedAt) — used both to write the
 * doc and to diff against the previously-written bundle so we skip no-op writes.
 */
export function buildPublicMenuBundle({ menu = [], categories = [], beanModifiers = [], settings = {} }) {
  return {
    menu,
    categories,
    beanModifiers,
    settings: stripSensitive(settings),
  };
}

// Stay under Firestore's 1 MiB per-document hard limit (with headroom for field
// names + overhead). Menu images are stored inline as base64, so a big menu can
// realistically approach this.
export const PUBLIC_MENU_SAFE_BYTES = 1_000_000;

/**
 * Admin side: publish the bundle if it changed.
 * @param prevSerialized JSON string of the last bundle this device processed.
 * @returns the serialized bundle to remember as last-processed (whether it was
 *          written OR skipped for being oversize — so we don't re-warn every
 *          snapshot), or null if the content was unchanged.
 */
export async function publishPublicMenu(db, appId, input, prevSerialized) {
  const bundle = buildPublicMenuBundle(input);
  const serialized = JSON.stringify(bundle);
  if (serialized === prevSerialized) return null; // unchanged → no write

  // Measure real UTF-8 bytes: serialized.length counts UTF-16 code units, but
  // Thai text is 3 bytes/char in UTF-8, so a length check can pass while the
  // actual document exceeds Firestore's 1 MiB limit.
  const byteSize = new TextEncoder().encode(serialized).length;
  if (byteSize > PUBLIC_MENU_SAFE_BYTES) {
    // Almost certainly base64 menu images pushing the doc over 1 MiB. Writing
    // would throw, so skip and make the cause obvious. Customers keep working
    // via the per-collection fallback. Fix: shrink menu images or move them to
    // Firebase Storage / a CDN and store URLs instead of base64.
    console.warn(
      `[publicMenu] bundle is ${(byteSize / 1024).toFixed(0)} KB — exceeds the ` +
      `single-document budget; skipping publish (customers fall back to per-collection reads).`,
    );
    // Remove any previously-published (now-stale) bundle, otherwise customers
    // would keep reading the old smaller doc forever and never see updates —
    // deleting it forces them onto the live per-collection fallback instead.
    try {
      const { deleteDoc } = await loadFirestore();
      await deleteDoc(await publicMenuDocRef(db, appId));
    } catch { /* already gone / no perms */ }
    return serialized; // remember it so we don't warn + delete again until the menu changes
  }

  const { setDoc, serverTimestamp } = await loadFirestore();
  await setDoc(await publicMenuDocRef(db, appId), { ...bundle, updatedAt: serverTimestamp() });
  return serialized;
}

/**
 * Customer side: read the bundle once.
 * @returns the bundle data ({ menu, categories, beanModifiers, settings, updatedAt })
 *          or null if it has not been published yet (caller should fall back).
 */
export async function fetchPublicMenu(db, appId, reader) {
  if (!reader) {
    const { doc, getDoc } = await loadFirestore();
    reader = { doc, getDoc };
  }
  // The QR page supplies Lite; member-card reads and admin writes stay full SDK.
  const snap = await reader.getDoc(reader.doc(db, 'artifacts', appId, 'public', 'data', 'config', 'publicMenu'));
  if (!snap.exists()) return null;
  return snap.data();
}

// ---------------------------------------------------------------------------
// localStorage cache (per device) — lets a returning customer paint the menu
// instantly with ZERO Firestore reads, and skip the network entirely while the
// cache is still fresh. A coffee-shop menu barely changes intra-day, so a few
// minutes of staleness is a fine trade for cutting reads on refreshes/re-scans.
// ---------------------------------------------------------------------------
// Short TTL so shop setting changes (Happy Hour on/off, spend threshold, prices)
// reach customers within ~a minute. The bundle is tiny (image URLs, not base64),
// so a fresh read is cheap; the cache mainly de-dupes rapid reloads/re-scans.
export const PUBLIC_MENU_CACHE_TTL_MS = 60 * 1000; // 60 seconds

const cacheKey = (appId) => `publicMenu:${appId}`;

/**
 * @returns { bundle, fresh } where `fresh` means the cache is within TTL and the
 *          caller may skip the network read, or null if there is no usable cache.
 */
export function readCachedPublicMenu(appId) {
  try {
    const raw = localStorage.getItem(cacheKey(appId));
    if (!raw) return null;
    const { bundle, cachedAt } = JSON.parse(raw);
    if (!bundle) return null;
    const age = Date.now() - (cachedAt || 0);
    return { bundle, fresh: age >= 0 && age < PUBLIC_MENU_CACHE_TTL_MS };
  } catch {
    return null; // corrupt entry / disabled storage → behave as no cache
  }
}

export function writeCachedPublicMenu(appId, bundle) {
  try {
    localStorage.setItem(cacheKey(appId), JSON.stringify({ bundle, cachedAt: Date.now() }));
  } catch {
    // quota exceeded / private mode — caching is best-effort, ignore.
  }
}
