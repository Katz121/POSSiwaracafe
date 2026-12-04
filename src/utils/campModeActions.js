import { doc, setDoc, writeBatch } from 'firebase/firestore';
import {
  isCampModeActive,
  buildPreCampBackup,
  planEnterCampMode,
  planRestoreNormalMode,
} from './campMode.js';

const BATCH_CHUNK_SIZE = 400;

async function commitOps(db, ops) {
  for (let i = 0; i < ops.length; i += BATCH_CHUNK_SIZE) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + BATCH_CHUNK_SIZE);
    for (const op of slice) {
      if (op.type === 'set') batch.set(op.ref, op.data);
      else if (op.type === 'update') batch.update(op.ref, op.data);
      else if (op.type === 'delete') batch.delete(op.ref);
    }
    await batch.commit();
  }
}

/**
 * Switch the live store into Coffee Camp Mode from the POS UI (or CLI).
 * Persists the pre-camp backup into `config/settings.campModeBackup` FIRST
 * (only when transitioning out of Normal Shop Mode, never overwriting an
 * existing pre-camp snapshot).
 */
export async function enterCampMode(db, appId, { categories = [], menu = [], beanModifiers = [], existingBackup = null }) {
  const base = ['artifacts', appId, 'public', 'data'];
  const docRef = (...p) => doc(db, ...base, ...p);
  const alreadyCamp = isCampModeActive({ categories, menu });

  let backup = existingBackup;
  if (!alreadyCamp) {
    backup = buildPreCampBackup({ categories, menu, beanModifiers });
    // Save backup BEFORE mutating categories/menu so restore always works even on flaky booth internet.
    await setDoc(docRef('config', 'settings'), { campModeBackup: backup }, { merge: true });
  } else if (!existingBackup) {
    throw new Error('กำลังอยู่ในโหมดงานกาแฟอยู่แล้ว แต่ไม่พบข้อมูลสำรองร้านเดิม');
  }

  const plan = planEnterCampMode({ categories, menu, beanModifiers });
  const ops = [
    ...plan.categoriesToDelete.map((id) => ({ type: 'delete', ref: docRef('categories', id) })),
    ...plan.categoriesToSet.map((c) => ({ type: 'set', ref: docRef('categories', c.id), data: c.data })),
    ...plan.menuToHide.map((id) => ({ type: 'update', ref: docRef('menu', id), data: { available: false } })),
    ...plan.campMenuToSet.map((m) => ({ type: 'set', ref: docRef('menu', m.id), data: m.data })),
  ];
  await commitOps(db, ops);
  return { backup, plan, opsCount: ops.length };
}

/**
 * Restore Normal Shop Mode from `config/settings.campModeBackup`.
 * Hides `camp_*` menu items (preserving order history) and restores exact
 * pre-camp categories, menu `available` flags, and bean modifier `available` flags.
 */
export async function restoreNormalMode(db, appId, { backup, categories = [], menu = [], beanModifiers = [] }) {
  if (!backup) {
    throw new Error('ไม่พบข้อมูลสำรองร้านเดิมในระบบ');
  }
  const base = ['artifacts', appId, 'public', 'data'];
  const docRef = (...p) => doc(db, ...base, ...p);

  const plan = planRestoreNormalMode({
    backup,
    currentCategories: categories,
    currentMenu: menu,
    currentBeans: beanModifiers,
  });

  const ops = [
    ...plan.categoriesToDelete.map((id) => ({ type: 'delete', ref: docRef('categories', id) })),
    ...plan.categoriesToRestore.map((c) => ({ type: 'set', ref: docRef('categories', c.id), data: c.data })),
    ...plan.menuAvailabilityToRestore.map((m) => ({ type: 'update', ref: docRef('menu', m.id), data: { available: m.available } })),
    ...plan.campMenuToHide.map((id) => ({ type: 'update', ref: docRef('menu', id), data: { available: false, isFeatured: false } })),
    ...plan.beanAvailabilityToRestore.map((b) => ({ type: 'update', ref: docRef('beanModifiers', b.id), data: { available: b.available } })),
  ];
  await commitOps(db, ops);
  return { plan, opsCount: ops.length };
}
