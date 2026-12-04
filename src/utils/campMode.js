/**
 * Pure planning helpers for switching Siwara POS between Normal Shop Mode and
 * Siwara Coffee Camp Mode (shared by POS UI and scripts/camp-mode.mjs).
 *
 * Design principles:
 *  - Original shop menu items NEVER have their price, name, category, or stockLinks modified.
 *    During camp mode, only their `available` flag is set to `false`.
 *  - Camp items live under deterministic doc IDs (`camp_*`) and camp categories under
 *    `camp_cat_*`, so entering is idempotent and restoring cleanly hides `camp_*`
 *    (preserving sales history / category summary) and restores the original categories
 *    and original `available` flags verbatim from the saved backup.
 */

export const CAMP_CAT_PREFIX = 'camp_cat_';
export const CAMP_ITEM_PREFIX = 'camp_';

export const isCampCategoryId = (id) => String(id || '').startsWith(CAMP_CAT_PREFIX);
export const isCampMenuId = (id) => String(id || '').startsWith(CAMP_ITEM_PREFIX);

// Iced cup + straw/lid stock IDs in Siwara POS (excluded when cloning an iced
// recipe onto a brand-new hot drink like Hot Mocha or Hot Thai Tea).
const ICED_PACKAGING_STOCK_IDS = new Set([
  'UbNG0wXo5VOEtH9Hl8Ys',
  'lqJsk8KlGeoBtaK1xoG1',
]);

// Base dark/medium roast bean modifier IDs that stay at the PDF base price.
export const CAMP_BASE_BEAN_IDS = [
  'FmlN6KzCSfdZbcn27W8j', // คั่วเข้ม (default)
  'NStqYM6mBYWmtTHYW7bK', // คั่วกลาง แม่บู่หย่า
  'FezUw1oCl4e5rHqyEHsO', // คั่วกลาง ลาว
  'cQ0UuaFNUjVjxVJYQGgx', // คั่วกลาง แม่จันใต้
];

export const CAMP_CATEGORIES = [
  { id: 'camp_cat_black', name: 'BLACK COFFEE', nameEn: 'Black Coffee', order: 0 },
  { id: 'camp_cat_milk', name: 'MILK COFFEE', nameEn: 'Milk Coffee', order: 1 },
  { id: 'camp_cat_sig', name: 'CAMP SIGNATURE', nameEn: 'Camp Signature', order: 2 },
];

/**
 * Canonical menu from `siwara_camp_menu_full.pdf` (18 drinks + 1 extra shot).
 * `sourceId` points to the matching regular shop menu doc to inherit its R2 photo,
 * `stockLinks`, and `beanExtra` so camp bills keep accurate visuals & stock deduction.
 */
export const CAMP_MENU_SPECS = [
  // ── BLACK COFFEE ──────────────────────────────────────────────────────────
  {
    id: 'camp_espresso_hot',
    name: 'เอสเพรสโซ่ ร้อน',
    nameEn: 'Hot Espresso',
    category: 'BLACK COFFEE',
    price: 60,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม หอมกรุ่น เต็มบอดี้',
    descriptionEn: 'Dark roast espresso, bold & full-bodied',
    recommended: true,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'yTZbRPZREiJz9af3dDZv',
  },
  {
    id: 'camp_espresso_iced',
    name: 'เอสเพรสโซ่ เย็น',
    nameEn: 'Iced Espresso',
    category: 'BLACK COFFEE',
    price: 70,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม หอมกรุ่น เต็มบอดี้',
    descriptionEn: 'Iced dark roast espresso, bold & full-bodied',
    recommended: true,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: '1WJghlSQup10n35FbTxm',
  },
  {
    id: 'camp_americano_hot',
    name: 'อเมริกาโน่ ร้อน',
    nameEn: 'Hot Americano',
    category: 'BLACK COFFEE',
    price: 60,
    description: 'กาแฟอเมริกาโน่ คั่วกลาง/คั่วเข้ม (คั่วอ่อนสอบถามบาริสต้าได้)',
    descriptionEn: 'Hot Americano, medium or dark roast',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'u26tBZiOUUnZF7KAvmE4',
  },
  {
    id: 'camp_americano_iced',
    name: 'อเมริกาโน่ เย็น',
    nameEn: 'Iced Americano',
    category: 'BLACK COFFEE',
    price: 65,
    description: 'กาแฟอเมริกาโน่ คั่วกลาง/คั่วเข้ม (คั่วอ่อนสอบถามบาริสต้าได้)',
    descriptionEn: 'Iced Americano, medium or dark roast',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: '9txiVQ86FFtcL4J0MLkc',
  },
  {
    id: 'camp_americano_orange',
    name: 'อเมริกาโน่ ส้ม',
    nameEn: 'Orange Americano',
    category: 'BLACK COFFEE',
    price: 85,
    description: 'อเมริกาโน่ส้มสดชื่น',
    descriptionEn: 'Iced Americano with orange juice',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: '87QSUzpqc9OPk8HTuHho',
  },
  {
    id: 'camp_americano_coconut',
    name: 'อเมริกาโน่ น้ำช่อดอกมะพร้าว',
    nameEn: 'Coconut Nectar Americano',
    category: 'BLACK COFFEE',
    price: 95,
    description: 'อเมริกาโน่น้ำช่อดอกมะพร้าวหอมละมุน',
    descriptionEn: 'Iced Americano with coconut flower nectar',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'jDBBVwpe52QuLOMJIfLU',
  },
  {
    id: 'camp_americano_honeylemon',
    name: 'อเมริกาโน่ น้ำผึ้งมะนาว',
    nameEn: 'Honey Lemon Americano',
    category: 'BLACK COFFEE',
    price: 95,
    description: 'อเมริกาโน่น้ำผึ้งมะนาวสดชื่น',
    descriptionEn: 'Iced Americano with honey & lime',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'tRlFU7poOmtaIzAheOq2',
  },
  {
    id: 'camp_extra_shot',
    name: 'เพิ่มช็อต (+20.-)',
    nameEn: 'Extra Espresso Shot',
    category: 'BLACK COFFEE',
    price: 20,
    description: 'เพิ่มช็อตเอสเพรสโซ่ +20.-',
    descriptionEn: 'Add an extra shot of espresso',
    recommended: false,
    allowBeanModifier: false,
    sweetnessChoice: false,
    sourceId: 'u72jxId7NyuLEX6BUULJ',
  },

  // ── MILK COFFEE ───────────────────────────────────────────────────────────
  {
    id: 'camp_latte_hot',
    name: 'ลาเต้ ร้อน',
    nameEn: 'Hot Latte',
    category: 'MILK COFFEE',
    price: 70,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม/คั่วกลาง ใส่นมสดรสกลมกล่อม',
    descriptionEn: 'Hot latte with smooth fresh milk',
    recommended: true,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'q2Xv7xpTMOW7pctbHb6g',
  },
  {
    id: 'camp_latte_iced',
    name: 'ลาเต้ เย็น',
    nameEn: 'Iced Latte',
    category: 'MILK COFFEE',
    price: 70,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม/คั่วกลาง ใส่นมสดรสกลมกล่อม',
    descriptionEn: 'Iced latte with smooth fresh milk',
    recommended: true,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'pxLsR37makrkBLwfJ1ZS',
  },
  {
    id: 'camp_cappuccino_hot',
    name: 'คาปูชิโน่ ร้อน',
    nameEn: 'Hot Cappuccino',
    category: 'MILK COFFEE',
    price: 70,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม/คั่วกลาง ใส่นมสูตรพิเศษและครีม',
    descriptionEn: 'Hot cappuccino with signature milk & foam',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'Lt45PLOJOAVm7Xll43e8',
  },
  {
    id: 'camp_cappuccino_iced',
    name: 'คาปูชิโน่ เย็น',
    nameEn: 'Iced Cappuccino',
    category: 'MILK COFFEE',
    price: 70,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม/คั่วกลาง ใส่นมสูตรพิเศษและครีม',
    descriptionEn: 'Iced cappuccino with signature milk & cream',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'IftI6feoNEmeIEMNksgh',
  },
  {
    id: 'camp_mocha_hot',
    name: 'มอคค่า ร้อน',
    nameEn: 'Hot Mocha',
    category: 'MILK COFFEE',
    price: 80,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม/คั่วกลาง ใส่นม ผสมโกโก้เข้มข้น',
    descriptionEn: 'Hot mocha with rich cocoa',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'jsn5xysplrrJym9oyne1',
    stripIcedPackaging: true,
  },
  {
    id: 'camp_mocha_iced',
    name: 'มอคค่า เย็น',
    nameEn: 'Iced Mocha',
    category: 'MILK COFFEE',
    price: 80,
    description: 'กาแฟเอสเพรสโซ่ คั่วเข้ม/คั่วกลาง ใส่นม ผสมโกโก้เข้มข้น',
    descriptionEn: 'Iced mocha with rich cocoa',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'jsn5xysplrrJym9oyne1',
  },
  {
    id: 'camp_caramel_macchiato',
    name: 'คาราเมล มัคคิอาโต้',
    nameEn: 'Caramel Macchiato',
    category: 'MILK COFFEE',
    price: 85,
    description: 'กาแฟเอสเพรสโซ่ ใส่ซอสคาราเมลหอมหวาน และนมสูตรพิเศษ',
    descriptionEn: 'Espresso with sweet caramel sauce & signature milk',
    recommended: false,
    allowBeanModifier: true,
    modifierGroups: ['เมล็ดกาแฟ'],
    sourceId: 'fFeg4K7xGvUXRrj0yls5',
  },

  // ── CAMP SIGNATURE ────────────────────────────────────────────────────────
  {
    id: 'camp_oliang',
    name: 'โอเลี้ยง',
    nameEn: 'Oliang (Thai Traditional Iced Coffee)',
    category: 'CAMP SIGNATURE',
    price: 60,
    description: 'กาแฟโบราณสูตรจากสงขลา',
    descriptionEn: 'Songkhla-style traditional iced black coffee',
    recommended: false,
    allowBeanModifier: false,
    sourceId: 'aM5Fw830F6vOXBI9OUxB',
  },
  {
    id: 'camp_oliang_yoklor',
    name: 'โอเลี้ยงยกล้อ',
    nameEn: 'Oliang Yok Lor',
    category: 'CAMP SIGNATURE',
    price: 65,
    description: 'กาแฟโบราณสูตรจากสงขลา ยกล้อนมสด',
    descriptionEn: 'Songkhla-style traditional iced coffee topped with fresh milk',
    recommended: false,
    allowBeanModifier: false,
    sourceId: 'yQp0aaLtd1yseHwDuyTu',
  },
  {
    id: 'camp_thai_tea_hot',
    name: 'ชาไทย ร้อน',
    nameEn: 'Hot Thai Tea',
    category: 'CAMP SIGNATURE',
    price: 55,
    description: 'ชาไทยสูตรเข้มข้น หอมใบชาแท้ ผสมนมสดหวานมัน',
    descriptionEn: 'Rich authentic hot Thai milk tea',
    recommended: false,
    allowBeanModifier: false,
    sourceId: 'rC4MwgbE56ZaTGBsuIrE',
    stripIcedPackaging: true,
  },
  {
    id: 'camp_thai_tea_iced',
    name: 'ชาไทย เย็น',
    nameEn: 'Iced Thai Tea',
    category: 'CAMP SIGNATURE',
    price: 55,
    description: 'ชาไทยสูตรเข้มข้น หอมใบชาแท้ ผสมนมสดหวานมัน',
    descriptionEn: 'Rich authentic iced Thai milk tea',
    recommended: false,
    allowBeanModifier: false,
    sourceId: 'rC4MwgbE56ZaTGBsuIrE',
  },
];

/** Remove undefined values recursively so Firestore `setDoc` never rejects a backup doc. */
function cleanFirestoreValue(value) {
  if (Array.isArray(value)) return value.map(cleanFirestoreValue);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = cleanFirestoreValue(v);
    }
    return out;
  }
  return value;
}

/** Detect whether the live store is currently in Camp Mode. */
export function isCampModeActive({ categories = [], menu = [] } = {}) {
  const hasCampCat = categories.some((c) => isCampCategoryId(c.id));
  const hasActiveCampItem = menu.some((m) => isCampMenuId(m.id) && m.available !== false);
  return hasCampCat || hasActiveCampItem;
}

/** Build the 19 Camp menu documents, inheriting photo + stockLinks from regular shop docs. */
export function buildCampMenuDocs(existingMenu = [], existingBeans = []) {
  const byId = new Map(existingMenu.map((m) => [m.id, m]));
  const existingBeanIds = new Set(existingBeans.map((b) => b.id));
  const baseBeanIds = CAMP_BASE_BEAN_IDS.filter((id) => existingBeanIds.has(id));

  return CAMP_MENU_SPECS.map((spec, index) => {
    const src = spec.sourceId ? byId.get(spec.sourceId) : null;
    const rawLinks = Array.isArray(src?.stockLinks) ? src.stockLinks : [];
    const stockLinks = spec.stripIcedPackaging
      ? rawLinks.filter((l) => !ICED_PACKAGING_STOCK_IDS.has(l.stockId))
      : rawLinks.map((l) => ({ ...l }));

    const doc = {
      name: spec.name,
      nameEn: spec.nameEn,
      category: spec.category,
      price: spec.price,
      description: spec.description,
      descriptionEn: spec.descriptionEn,
      image: src?.image || '',
      available: true,
      recommended: Boolean(spec.recommended),
      // All 19 camp items appear on the default "แนะนำ" tab in PDF order so staff
      // can sell the entire booth menu from one screen without switching tabs.
      isFeatured: true,
      featuredOrder: index + 1,
      allowBeanModifier: Boolean(spec.allowBeanModifier),
      modifierGroups: spec.allowBeanModifier ? (spec.modifierGroups || ['เมล็ดกาแฟ']) : [],
      baseBeanIds: spec.allowBeanModifier ? [...baseBeanIds] : [],
      beanExtra: spec.allowBeanModifier ? (Number(src?.beanExtra) || 0) : 0,
      stockLinks,
      campMode: true,
      campSourceId: spec.sourceId || null,
    };

    if (typeof spec.sweetnessChoice === 'boolean') {
      doc.sweetnessChoice = spec.sweetnessChoice;
    }

    return { id: spec.id, data: doc };
  });
}

/**
 * Create a compact, Firestore-safe pre-camp snapshot from the current normal shop state.
 * Only non-camp categories & non-camp menu docs are stored as shop baseline.
 */
export function buildPreCampBackup({ categories = [], menu = [], beanModifiers = [], createdAt = new Date().toISOString() } = {}) {
  return {
    version: 1,
    createdAt,
    categories: categories
      .filter((c) => !isCampCategoryId(c.id))
      .map(({ id, ...data }) => ({ id, data: cleanFirestoreValue(data) })),
    menuAvailability: menu
      .filter((m) => !isCampMenuId(m.id))
      .map((m) => ({
        id: m.id,
        available: m.available !== false,
      })),
    beanAvailability: beanModifiers.map((b) => ({
      id: b.id,
      available: b.available !== false,
    })),
  };
}

/** Plan all Firestore mutations required to enter Camp Mode. */
export function planEnterCampMode({ categories = [], menu = [], beanModifiers = [] } = {}) {
  const categoriesToDelete = categories
    .filter((c) => !isCampCategoryId(c.id))
    .map((c) => c.id);

  const categoriesToSet = CAMP_CATEGORIES.map(({ id, ...data }) => ({ id, data }));

  const menuToHide = menu
    .filter((m) => !isCampMenuId(m.id) && m.available !== false)
    .map((m) => m.id);

  const campMenuToSet = buildCampMenuDocs(menu, beanModifiers);

  return {
    categoriesToDelete,
    categoriesToSet,
    menuToHide,
    campMenuToSet,
  };
}

/** Plan all Firestore mutations required to restore Normal Shop Mode from a saved backup. */
export function planRestoreNormalMode({ backup, currentCategories = [], currentMenu = [], currentBeans = [] } = {}) {
  if (!backup || !Array.isArray(backup.categories) || !Array.isArray(backup.menuAvailability)) {
    throw new Error('invalid-backup');
  }

  const currentMenuIds = new Set(currentMenu.map((m) => m.id));
  const currentMenuById = new Map(currentMenu.map((m) => [m.id, m]));
  const currentBeansById = new Map(currentBeans.map((b) => [b.id, b]));

  const categoriesToDelete = currentCategories
    .filter((c) => isCampCategoryId(c.id))
    .map((c) => c.id);

  const categoriesToRestore = backup.categories.map((c) => ({ id: c.id, data: { ...c.data } }));

  const menuAvailabilityToRestore = backup.menuAvailability
    .filter((entry) => currentMenuIds.has(entry.id))
    .filter((entry) => (currentMenuById.get(entry.id)?.available !== false) !== entry.available)
    .map((entry) => ({ id: entry.id, available: entry.available }));

  const campMenuToHide = currentMenu
    .filter((m) => isCampMenuId(m.id) && (m.available !== false || m.isFeatured === true))
    .map((m) => m.id);

  const beanAvailabilityToRestore = (backup.beanAvailability || [])
    .filter((entry) => currentBeansById.has(entry.id))
    .filter((entry) => (currentBeansById.get(entry.id)?.available !== false) !== entry.available)
    .map((entry) => ({ id: entry.id, available: entry.available }));

  return {
    categoriesToDelete,
    categoriesToRestore,
    menuAvailabilityToRestore,
    campMenuToHide,
    beanAvailabilityToRestore,
  };
}
