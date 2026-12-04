#!/usr/bin/env node
/**
 * camp-mode.mjs — Safe 1-command switcher between Normal Shop Mode and Siwara Coffee Camp Mode
 * on the existing Siwara POS (`siwara-pos-v1`), interoperable with the POS Settings UI button.
 *
 * USAGE (from D:\code pos\my-pos-app):
 *   node scripts/camp-mode.mjs --status              # read-only status check
 *   node scripts/camp-mode.mjs --enter               # dry-run preview of Camp Mode
 *   node scripts/camp-mode.mjs --enter --apply       # backup + switch LIVE POS to Camp Mode
 *   node scripts/camp-mode.mjs --restore             # dry-run preview of restoring Normal Shop
 *   node scripts/camp-mode.mjs --restore --apply     # restore LIVE POS back to Normal Shop
 *
 * Optional flags:
 *   --backup <path>   use a specific backup JSON file for --restore (defaults to Firestore / latest local)
 *   --emulator        connect to local Firebase emulators (127.0.0.1:8181 / 9099)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp } from 'firebase/app';
import {
  getAuth, connectAuthEmulator, signInAnonymously, signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs,
} from 'firebase/firestore';
import { staffIdToEmail } from '../src/utils/staffIdentity.js';
import { publishPublicMenu } from '../src/utils/publicMenu.js';
import {
  isCampModeActive,
  isCampCategoryId,
  isCampMenuId,
  planEnterCampMode,
  planRestoreNormalMode,
} from '../src/utils/campMode.js';
import { enterCampMode, restoreNormalMode } from '../src/utils/campModeActions.js';

const APP_ID = 'siwara-pos-v1';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BACKUP_DIR = path.join(REPO, '.claude', 'backup');
const LATEST_BACKUP_PATH = path.join(BACKUP_DIR, 'camp-mode-latest.json');

const args = process.argv.slice(2);
const hasFlag = (f) => args.includes(f);
const flagValue = (f) => {
  const i = args.indexOf(f);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
};

const MODE = hasFlag('--enter') ? 'enter'
  : hasFlag('--restore') ? 'restore'
  : hasFlag('--status') ? 'status'
  : null;
const APPLY = hasFlag('--apply');
const EMULATOR = hasFlag('--emulator');
const CUSTOM_BACKUP = flagValue('--backup');

if (!MODE) {
  console.log(`
Siwara POS — Camp Mode Switcher

Usage:
  node scripts/camp-mode.mjs --status              Check current POS mode & backup
  node scripts/camp-mode.mjs --enter               Dry-run switching to Coffee Camp Mode
  node scripts/camp-mode.mjs --enter --apply       Backup & switch LIVE POS to Camp Mode
  node scripts/camp-mode.mjs --restore             Dry-run restoring Normal Shop Mode
  node scripts/camp-mode.mjs --restore --apply     Restore LIVE POS to Normal Shop Mode
`);
  process.exit(1);
}

function readEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith('#')) {
      out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return out;
}

const appEnv = {
  ...readEnvFile(path.join(REPO, '.env')),
  ...readEnvFile(path.join(REPO, '.env.production')),
};
const bridgeEnv = readEnvFile(path.join(REPO, 'scripts', '.muse-bridge.env'));

const app = initializeApp({
  apiKey: appEnv.VITE_FIREBASE_API_KEY,
  authDomain: appEnv.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: appEnv.VITE_FIREBASE_PROJECT_ID || 'siwarapos',
  storageBucket: appEnv.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: appEnv.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: appEnv.VITE_FIREBASE_APP_ID,
});
const auth = getAuth(app);
const db = getFirestore(app);

if (EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8181);
}

const base = ['artifacts', APP_ID, 'public', 'data'];
const colRef = (name) => collection(db, ...base, name);
const docRef = (...p) => doc(db, ...base, ...p);

async function signIn() {
  if (!APPLY) {
    await signInAnonymously(auth);
    return;
  }
  const staffId = process.env.STAFF_ID || bridgeEnv.STAFF_ID || 'siwara';
  const staffPassword = process.env.STAFF_PASSWORD || bridgeEnv.STAFF_PASSWORD || '';
  if (!staffPassword) {
    throw new Error('Missing STAFF_PASSWORD (set in scripts/.muse-bridge.env or env var STAFF_PASSWORD)');
  }
  await signInWithEmailAndPassword(auth, staffIdToEmail(staffId), staffPassword);
}

async function loadState() {
  const [catSnap, menuSnap, beanSnap] = await Promise.all([
    getDocs(colRef('categories')),
    getDocs(colRef('menu')),
    getDocs(colRef('beanModifiers')),
  ]);
  const categories = catSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const menu = menuSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const beanModifiers = beanSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  let settings = {};
  if (APPLY) {
    const settingsSnap = await getDoc(docRef('config', 'settings'));
    settings = settingsSnap.exists() ? settingsSnap.data() : {};
  }
  return { categories, menu, beanModifiers, settings };
}

await signIn();
const state = await loadState();
const active = isCampModeActive(state);
const hasLatestLocalBackup = fs.existsSync(LATEST_BACKUP_PATH);

if (MODE === 'status') {
  const activeMenu = state.menu.filter((m) => m.available !== false);
  const campMenuActive = activeMenu.filter((m) => isCampMenuId(m.id));
  const shopMenuActive = activeMenu.filter((m) => !isCampMenuId(m.id));
  const activeBeans = state.beanModifiers.filter((b) => b.available !== false && (b.group || 'เมล็ดกาแฟ') === 'เมล็ดกาแฟ');
  console.log(`\n== Siwara POS Status (${EMULATOR ? 'EMULATOR' : 'LIVE'}) ==`);
  console.log(`Current mode       : ${active ? 'CAMP MODE' : 'NORMAL SHOP MODE'}`);
  console.log(`Categories (${state.categories.length})      : ${state.categories.sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map((c) => c.name).join(', ')}`);
  console.log(`Active shop items  : ${shopMenuActive.length} / ${state.menu.filter((m) => !isCampMenuId(m.id)).length}`);
  console.log(`Active camp items  : ${campMenuActive.length} / ${state.menu.filter((m) => isCampMenuId(m.id)).length}`);
  console.log(`Active coffee beans: ${activeBeans.length} (${activeBeans.map((b) => `${b.name} ${b.price}`).join(' · ')})`);
  if (hasLatestLocalBackup) {
    const bk = JSON.parse(fs.readFileSync(LATEST_BACKUP_PATH, 'utf8'));
    console.log(`Local backup       : ${LATEST_BACKUP_PATH} (${bk.createdAt})`);
  } else {
    console.log('Local backup       : (none yet)');
  }
  console.log('');
  process.exit(0);
}

if (MODE === 'enter') {
  const plan = planEnterCampMode(state);
  console.log(`\n== Enter Coffee Camp Mode (${APPLY ? 'APPLY' : 'DRY-RUN'}${EMULATOR ? ' · EMULATOR' : ''}) ==`);
  console.log(`Already in Camp Mode: ${active ? 'YES (existing pre-camp backup will be preserved)' : 'NO'}`);
  console.log(`Categories to pause (${plan.categoriesToDelete.length}): ${state.categories.filter((c) => !isCampCategoryId(c.id)).map((c) => c.name).join(', ')}`);
  console.log(`Camp categories (${plan.categoriesToSet.length})     : ${plan.categoriesToSet.map((c) => c.data.name).join(', ')}`);
  console.log(`Regular items to hide: ${plan.menuToHide.length}`);
  console.log(`\nCamp menu items (${plan.campMenuToSet.length}):`);
  for (const item of plan.campMenuToSet) {
    const d = item.data;
    const flags = [
      d.allowBeanModifier ? `เมล็ด(${d.baseBeanIds.length} base, +extra ${d.beanExtra})` : 'ไม่เลือกเมล็ด',
      d.sweetnessChoice === false ? '1-tap' : 'หวาน 0-100%',
      `stock:${d.stockLinks.length}`,
      d.image ? 'img:ok' : 'img:none',
    ].join(' · ');
    console.log(`  ${String(d.featuredOrder).padStart(2, ' ')}. [${d.category}] ${d.name} — ${d.price}.-  (${flags})`);
  }

  if (!APPLY) {
    console.log('\nDry-run only. No Firestore writes performed.');
    console.log('Run with `--enter --apply` (or use the POS Settings button) when ready.\n');
    process.exit(0);
  }

  const existingBackup = state.settings?.campModeBackup
    || (hasLatestLocalBackup ? JSON.parse(fs.readFileSync(LATEST_BACKUP_PATH, 'utf8')) : null);

  const { backup, opsCount } = await enterCampMode(db, APP_ID, {
    categories: state.categories,
    menu: state.menu,
    beanModifiers: state.beanModifiers,
    existingBackup,
  });

  // Also save a local JSON copy for extra safety.
  if (!active && backup) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const stampedPath = path.join(BACKUP_DIR, `camp-mode-backup-${stamp}.json`);
    fs.writeFileSync(stampedPath, JSON.stringify(backup, null, 2), 'utf8');
    fs.writeFileSync(LATEST_BACKUP_PATH, JSON.stringify(backup, null, 2), 'utf8');
    console.log(`\nSaved pre-camp backup (Firestore + local):\n  ${stampedPath}`);
  }

  const after = await loadState();
  const written = await publishPublicMenu(db, APP_ID, {
    menu: after.menu,
    categories: after.categories.sort((a, b) => (a.order ?? 99) - (b.order ?? 99)),
    beanModifiers: after.beanModifiers,
    settings: after.settings,
  }, null);
  console.log(`\nCommitted ${opsCount} operations. ${written ? 'Republished config/publicMenu.' : 'publicMenu unchanged.'}`);
  console.log('Camp Mode is now ACTIVE.\n');
  process.exit(0);
}

if (MODE === 'restore') {
  let backup = null;
  let backupSource = '';
  if (CUSTOM_BACKUP) {
    const p = path.resolve(REPO, CUSTOM_BACKUP);
    if (!fs.existsSync(p)) throw new Error(`Backup file not found: ${p}`);
    backup = JSON.parse(fs.readFileSync(p, 'utf8'));
    backupSource = p;
  } else if (state.settings?.campModeBackup) {
    backup = state.settings.campModeBackup;
    backupSource = 'Firestore config/settings.campModeBackup';
  } else if (hasLatestLocalBackup) {
    backup = JSON.parse(fs.readFileSync(LATEST_BACKUP_PATH, 'utf8'));
    backupSource = LATEST_BACKUP_PATH;
  } else {
    throw new Error('No camp-mode backup found (neither in Firestore nor in .claude/backup/).');
  }

  const plan = planRestoreNormalMode({
    backup,
    currentCategories: state.categories,
    currentMenu: state.menu,
    currentBeans: state.beanModifiers,
  });

  console.log(`\n== Restore Normal Shop Mode (${APPLY ? 'APPLY' : 'DRY-RUN'}${EMULATOR ? ' · EMULATOR' : ''}) ==`);
  console.log(`Backup source         : ${backupSource} (${backup.createdAt})`);
  console.log(`Camp categories delete: ${plan.categoriesToDelete.length}`);
  console.log(`Shop categories back  : ${plan.categoriesToRestore.length} (${plan.categoriesToRestore.sort((a, b) => (a.data.order ?? 99) - (b.data.order ?? 99)).map((c) => c.data.name).join(', ')})`);
  console.log(`Shop items restore    : ${plan.menuAvailabilityToRestore.length}`);
  console.log(`Camp items to hide    : ${plan.campMenuToHide.length}`);
  console.log(`Bean modifiers restore: ${plan.beanAvailabilityToRestore.length}`);

  if (!APPLY) {
    console.log('\nDry-run only. No Firestore writes performed.');
    console.log('Run with `--restore --apply` (or use the POS Settings button) after the event.\n');
    process.exit(0);
  }

  const { opsCount } = await restoreNormalMode(db, APP_ID, {
    backup,
    categories: state.categories,
    menu: state.menu,
    beanModifiers: state.beanModifiers,
  });

  const after = await loadState();
  const written = await publishPublicMenu(db, APP_ID, {
    menu: after.menu,
    categories: after.categories.sort((a, b) => (a.order ?? 99) - (b.order ?? 99)),
    beanModifiers: after.beanModifiers,
    settings: after.settings,
  }, null);
  console.log(`\nCommitted ${opsCount} operations. ${written ? 'Republished config/publicMenu.' : 'publicMenu unchanged.'}`);
  console.log('Normal Shop Mode has been RESTORED.\n');
  process.exit(0);
}
