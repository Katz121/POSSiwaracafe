import { describe, it, expect } from 'vitest';
import { computeModifierPrice } from '../config/constants.js';
import { supportsSweetnessChoice } from './promotions.js';
import { buildPublicMenuBundle } from './publicMenu.js';
import {
  CAMP_CATEGORIES,
  CAMP_MENU_SPECS,
  isCampModeActive,
  buildCampMenuDocs,
  buildPreCampBackup,
  planEnterCampMode,
  planRestoreNormalMode,
} from './campMode.js';

const SAMPLE_CATEGORIES = [
  { id: 'cat-matcha', name: 'มัทฉะ', nameEn: 'Matcha', order: 0 },
  { id: 'cat-coffee', name: 'Coffee', nameEn: 'Coffee', order: 1 },
  { id: 'cat-cake', name: 'Cake', nameEn: undefined, order: 5 },
];

const SAMPLE_BEANS = [
  { id: 'FmlN6KzCSfdZbcn27W8j', name: 'คั่วเข้ม', group: 'เมล็ดกาแฟ', price: 50, isDefault: true, available: true },
  { id: 'NStqYM6mBYWmtTHYW7bK', name: 'คั่วกลาง แม่บู่หย่า', group: 'เมล็ดกาแฟ', price: 70, available: true },
  { id: 'aQ6Rq8wq2nwFyq5RHbj2', name: 'Ethiopia คั่วอ่อน', group: 'เมล็ดกาแฟ', price: 90, available: true },
  { id: 'matcha-classic', name: 'Classic', group: 'ผงมัทฉะ', price: 60, available: true },
];

const SAMPLE_MENU = [
  {
    id: '9txiVQ86FFtcL4J0MLkc',
    name: 'อเมริกาโน่',
    category: 'Coffee',
    price: 50,
    available: true,
    image: 'https://r2.example/americano.jpg',
    beanExtra: 0,
    stockLinks: [{ stockId: 'UbNG0wXo5VOEtH9Hl8Ys', usage: 1 }],
  },
  {
    id: 'jsn5xysplrrJym9oyne1',
    name: 'มอคค่าเย็น',
    category: 'Coffee',
    price: 65,
    available: true,
    image: 'https://r2.example/mocha.jpg',
    beanExtra: 15,
    stockLinks: [
      { stockId: 'KKcArumJNKDZGSi9cYoN', usage: 7.5 },
      { stockId: 'UbNG0wXo5VOEtH9Hl8Ys', usage: 1 },
      { stockId: 'lqJsk8KlGeoBtaK1xoG1', usage: 1 },
    ],
  },
  {
    id: 'u72jxId7NyuLEX6BUULJ',
    name: 'เพิ่มช็อตกาแฟ(คั่วเข้ม)',
    category: 'Coffee',
    price: 20,
    available: true,
    image: 'https://r2.example/shot.jpg',
    stockLinks: [{ stockId: 'RPE01nY9acwwWi8R75sR', usage: 18 }],
  },
  {
    id: 'cake-1',
    name: 'ชีสเค้กหน้าไหม้',
    category: 'Cake',
    price: 95,
    available: true,
  },
  {
    id: 'cake-hidden',
    name: 'เค้กที่ปิดอยู่แล้ว',
    category: 'Cake',
    price: 89,
    available: false,
  },
];

describe('campMode', () => {
  it('defines all 19 camp items across 3 PDF categories with exact prices', () => {
    expect(CAMP_CATEGORIES.map((c) => c.name)).toEqual(['BLACK COFFEE', 'MILK COFFEE', 'CAMP SIGNATURE']);
    expect(CAMP_MENU_SPECS).toHaveLength(19);

    const priceById = Object.fromEntries(CAMP_MENU_SPECS.map((s) => [s.id, s.price]));
    expect(priceById).toMatchObject({
      camp_espresso_hot: 60,
      camp_espresso_iced: 70,
      camp_americano_hot: 60,
      camp_americano_iced: 65,
      camp_americano_orange: 85,
      camp_americano_coconut: 95,
      camp_americano_honeylemon: 95,
      camp_extra_shot: 20,
      camp_latte_hot: 70,
      camp_latte_iced: 70,
      camp_cappuccino_hot: 70,
      camp_cappuccino_iced: 70,
      camp_mocha_hot: 80,
      camp_mocha_iced: 80,
      camp_caramel_macchiato: 85,
      camp_oliang: 60,
      camp_oliang_yoklor: 65,
      camp_thai_tea_hot: 55,
      camp_thai_tea_iced: 55,
    });
  });

  it('copies photo/stockLinks, strips iced packaging on hot clones, and sets 1-tap extra shot', () => {
    const docs = buildCampMenuDocs(SAMPLE_MENU, SAMPLE_BEANS);
    const byId = new Map(docs.map((d) => [d.id, d.data]));

    const icedMocha = byId.get('camp_mocha_iced');
    const hotMocha = byId.get('camp_mocha_hot');
    expect(icedMocha.image).toBe('https://r2.example/mocha.jpg');
    expect(icedMocha.stockLinks).toHaveLength(3);
    expect(hotMocha.image).toBe('https://r2.example/mocha.jpg');
    expect(hotMocha.stockLinks).toEqual([{ stockId: 'KKcArumJNKDZGSi9cYoN', usage: 7.5 }]);

    const extraShot = byId.get('camp_extra_shot');
    expect(extraShot.allowBeanModifier).toBe(false);
    expect(supportsSweetnessChoice(extraShot, {})).toBe(false);
    expect(extraShot.stockLinks).toEqual([{ stockId: 'RPE01nY9acwwWi8R75sR', usage: 18 }]);

    // Dark & medium roast stay at exact PDF price; specialty light roast upcharges.
    const icedAmericano = byId.get('camp_americano_iced');
    expect(computeModifierPrice(icedAmericano, [SAMPLE_BEANS[0]])).toBe(65);
    expect(computeModifierPrice(icedAmericano, [SAMPLE_BEANS[1]])).toBe(65);
    expect(computeModifierPrice(icedAmericano, [SAMPLE_BEANS[2]])).toBe(90);
    expect(supportsSweetnessChoice(icedAmericano, {})).toBe(true);
  });

  it('strips undefined values from backup and excludes campModeBackup from customer publicMenu', () => {
    const backup = buildPreCampBackup({
      categories: SAMPLE_CATEGORIES,
      menu: SAMPLE_MENU,
      beanModifiers: SAMPLE_BEANS,
      createdAt: '2026-12-04T10:00:00.000Z',
    });
    const cakeCat = backup.categories.find((c) => c.id === 'cat-cake');
    expect(Object.prototype.hasOwnProperty.call(cakeCat.data, 'nameEn')).toBe(false);

    const bundle = buildPublicMenuBundle({
      menu: [],
      categories: [],
      beanModifiers: [],
      settings: { shopName: 'Siwara', campModeBackup: backup },
    });
    expect(bundle.settings.shopName).toBe('Siwara');
    expect(bundle.settings.campModeBackup).toBeUndefined();
  });

  it('round-trips Normal → Enter Camp → Restore back to exact original shop state', () => {
    expect(isCampModeActive({ categories: SAMPLE_CATEGORIES, menu: SAMPLE_MENU })).toBe(false);

    const backup = buildPreCampBackup({
      categories: SAMPLE_CATEGORIES,
      menu: SAMPLE_MENU,
      beanModifiers: SAMPLE_BEANS,
      createdAt: '2026-12-04T10:00:00.000Z',
    });

    const enterPlan = planEnterCampMode({
      categories: SAMPLE_CATEGORIES,
      menu: SAMPLE_MENU,
      beanModifiers: SAMPLE_BEANS,
    });

    expect(enterPlan.categoriesToDelete).toEqual(['cat-matcha', 'cat-coffee', 'cat-cake']);
    expect(enterPlan.categoriesToSet.map((c) => c.id)).toEqual(['camp_cat_black', 'camp_cat_milk', 'camp_cat_sig']);
    expect(enterPlan.menuToHide).toEqual([
      '9txiVQ86FFtcL4J0MLkc',
      'jsn5xysplrrJym9oyne1',
      'u72jxId7NyuLEX6BUULJ',
      'cake-1',
    ]);

    const campCategories = enterPlan.categoriesToSet.map((c) => ({ id: c.id, ...c.data }));
    const campMenu = [
      ...SAMPLE_MENU.map((m) => (enterPlan.menuToHide.includes(m.id) ? { ...m, available: false } : { ...m })),
      ...enterPlan.campMenuToSet.map((m) => ({ id: m.id, ...m.data })),
    ];
    const campBeans = SAMPLE_BEANS.map((b) => (b.id === 'aQ6Rq8wq2nwFyq5RHbj2' ? { ...b, available: false } : { ...b }));

    expect(isCampModeActive({ categories: campCategories, menu: campMenu })).toBe(true);

    const restorePlan = planRestoreNormalMode({
      backup,
      currentCategories: campCategories,
      currentMenu: campMenu,
      currentBeans: campBeans,
    });

    expect(restorePlan.categoriesToDelete).toEqual(['camp_cat_black', 'camp_cat_milk', 'camp_cat_sig']);
    expect(restorePlan.categoriesToRestore.map((c) => ({ id: c.id, name: c.data.name, order: c.data.order }))).toEqual([
      { id: 'cat-matcha', name: 'มัทฉะ', order: 0 },
      { id: 'cat-coffee', name: 'Coffee', order: 1 },
      { id: 'cat-cake', name: 'Cake', order: 5 },
    ]);
    expect(restorePlan.menuAvailabilityToRestore).toEqual([
      { id: '9txiVQ86FFtcL4J0MLkc', available: true },
      { id: 'jsn5xysplrrJym9oyne1', available: true },
      { id: 'u72jxId7NyuLEX6BUULJ', available: true },
      { id: 'cake-1', available: true },
    ]);
    expect(restorePlan.menuAvailabilityToRestore.find((m) => m.id === 'cake-hidden')).toBeUndefined();
    expect(restorePlan.campMenuToHide).toHaveLength(19);
    expect(restorePlan.beanAvailabilityToRestore).toEqual([{ id: 'aQ6Rq8wq2nwFyq5RHbj2', available: true }]);
  });
});
