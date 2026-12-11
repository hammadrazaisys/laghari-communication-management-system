/**
 * Frontend App Data Persistence & One-Time Clean Migration
 * Laghari Communication Management System
 *
 * Ensures:
 * 1. First launch of CLEAN_APK_V1 clears any obsolete pre-release/demo localStorage state ONCE.
 * 2. Subsequent launches preserve all user-created branches, products, accounts, and transactions.
 * 3. In automated Node test runs (MockStorage), each test process starts isolated and seeds its own fixtures.
 */

export const APP_DATA_VERSION = 'CLEAN_HANDOFF_V1';
export const APP_DATA_VERSION_STORAGE_KEY = 'lc_app_data_version';
const LEGACY_TEST_SEED_MARKER_KEY = 'lc_test_apk_dataset_version';
const QA_TEST_DATA_MARKER_KEY = 'lc_qa_test_data_version';

function isQaSeedEnvEnabled(): boolean {
  try {
    return import.meta.env?.VITE_ENABLE_QA_TEST_DATA_V2 === 'true';
  } catch {
    return false;
  }
}

const LEGACY_KEYS_TO_CLEAR = [
  'lc_auth_session',
  'lc_remember_me',
  'lc_active_branch_id',
  'lc_business_settings',
  'lc_notifications_read_ids',
];

let migrationCheckedForStorageObj: Storage | null = null;

export function resetCleanMigrationCacheForTests(): void {
  migrationCheckedForStorageObj = null;
}

export function ensureCleanAppDataMigration(qaModeActiveOverride?: boolean): void {
  if (typeof globalThis === 'undefined' || typeof globalThis.localStorage === 'undefined') {
    return;
  }

  const storage = globalThis.localStorage;
  if (qaModeActiveOverride === undefined && migrationCheckedForStorageObj === storage) {
    return;
  }
  migrationCheckedForStorageObj = storage;

  try {
    const existingVersion = storage.getItem(APP_DATA_VERSION_STORAGE_KEY);
    const hasLegacyTestSeed = storage.getItem(LEGACY_TEST_SEED_MARKER_KEY) !== null;
    const isQaActive = qaModeActiveOverride ?? isQaSeedEnvEnabled();
    const hasStaleQaSeed = !isQaActive && storage.getItem(QA_TEST_DATA_MARKER_KEY) !== null;
    if (existingVersion !== APP_DATA_VERSION || hasLegacyTestSeed || hasStaleQaSeed) {
      // Remove any obsolete persisted demo state ONCE
      const keysToDelete = new Set<string>(LEGACY_KEYS_TO_CLEAR);
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (key && key.startsWith('lc_')) {
          keysToDelete.add(key);
        }
      }
      keysToDelete.forEach((key) => {
        try {
          storage.removeItem(key);
        } catch {
          // Ignore individual removal failure
        }
      });

      if (typeof globalThis.sessionStorage !== 'undefined') {
        try {
          globalThis.sessionStorage.removeItem('lc_auth_session');
        } catch {
          // Ignore
        }
      }

      storage.setItem(APP_DATA_VERSION_STORAGE_KEY, APP_DATA_VERSION);
    }
  } catch {
    // Storage disabled or unavailable
  }
}

export function loadPersistedData<T>(storageKey: string, fallback: T): T {
  ensureCleanAppDataMigration();
  if (typeof globalThis === 'undefined' || typeof globalThis.localStorage === 'undefined') {
    return fallback;
  }
  try {
    const raw = globalThis.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function savePersistedData<T>(storageKey: string, value: T): void {
  ensureCleanAppDataMigration();
  if (typeof globalThis === 'undefined' || typeof globalThis.localStorage === 'undefined') {
    return;
  }
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {
    // Storage quota exceeded or unavailable
  }
}

// Run migration check immediately when module is loaded before hydrating services
ensureCleanAppDataMigration();
