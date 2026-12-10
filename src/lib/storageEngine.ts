import { STORAGE_CONFIG } from './config.ts';
import {
  migrateBookmarksPayload,
  migrateCustomBooksPayload,
  migrateFiltersPayload,
  migrateLoansPayload,
  migrateOfflineQueuePayload,
  migrateSearchPayload,
  unwrapBookmarks,
  unwrapFilters,
  unwrapLoans,
  unwrapOfflineQueue,
} from './migrations.ts';
import type {
  Book,
  BookmarkEntry,
  FilterState,
  LoanEntry,
  MigrationResult,
  OfflineAction,
  PersistedBookmarksEnvelopeV3,
  PersistedCustomBooksEnvelopeV3,
  PersistedFiltersEnvelopeV3,
  PersistedLoansEnvelopeV3,
  PersistedOfflineQueueEnvelopeV3,
  PersistedSearchEnvelopeV3,
  StorageConfig,
  StorageLike,
  StorageReadOutcome,
  StorageWriteOutcome,
} from '../types/library.ts';

function getByteSize(serialized: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(serialized).length;
  }
  return serialized.length * 2;
}

export function resolveSafeStorage(kind: 'localStorage' | 'sessionStorage'): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    const storage = window[kind];
    if (!storage) return null;
    const probeKey = '__athenaeum_storage_probe__';
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
    return storage;
  } catch {
    return null;
  }
}

export function readAndMigrate<TEnvelope, TResult>(
  storage: StorageLike | null,
  primaryKey: string,
  legacyKeys: string[],
  migrator: (raw: unknown, config: StorageConfig) => MigrationResult<TEnvelope>,
  unwrap: (envelope: TEnvelope) => TResult,
  fallbackValue: TResult,
  config: StorageConfig = STORAGE_CONFIG,
): StorageReadOutcome<TResult> {
  if (!storage) {
    return {
      data: fallbackValue,
      source: 'default-fallback',
      error: 'Browser storage is unavailable; operating with in-memory defaults.',
      warnings: [],
    };
  }

  let rawText: string | null = null;
  let foundKey = primaryKey;
  let isLegacyKey = false;

  try {
    rawText = storage.getItem(primaryKey);
    if (rawText === null) {
      for (const legacyKey of legacyKeys) {
        const candidate = storage.getItem(legacyKey);
        if (candidate !== null) {
          rawText = candidate;
          foundKey = legacyKey;
          isLegacyKey = true;
          break;
        }
      }
    }
  } catch (err) {
    return {
      data: fallbackValue,
      source: 'default-fallback',
      error: `Unable to read from storage (${err instanceof Error ? err.message : 'SecurityError'}).`,
      warnings: [],
    };
  }

  if (rawText === null) {
    return {
      data: fallbackValue,
      source: 'default-fallback',
      warnings: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // Allow legacy v1 plain string search query if stored unquoted
    if (isLegacyKey && rawText.length > 0 && !rawText.startsWith('{') && !rawText.startsWith('[')) {
      parsed = rawText;
    } else {
      return {
        data: fallbackValue,
        source: 'default-fallback',
        error: `Corrupt JSON found in storage key "${foundKey}"; restored safe defaults.`,
        warnings: [],
      };
    }
  }

  const migrated = migrator(parsed, config);
  const data = unwrap(migrated.value);

  if (migrated.wasMigrated || isLegacyKey) {
    // Persist upgraded v3 payload back to primaryKey and clean up legacy key
    const writeRes = writeEnvelope(storage, primaryKey, migrated.value, config);
    if (writeRes.ok && isLegacyKey) {
      try {
        storage.removeItem(foundKey);
      } catch {
        // Ignore cleanup failure
      }
    }
    return {
      data,
      source: 'legacy-migrated',
      migratedFrom: migrated.migratedFrom,
      warnings: migrated.warnings,
    };
  }

  return {
    data,
    source: migrated.usedFallback ? 'default-fallback' : 'current',
    migratedFrom: migrated.migratedFrom,
    warnings: migrated.warnings,
  };
}

export function writeEnvelope<TEnvelope>(
  storage: StorageLike | null,
  key: string,
  envelope: TEnvelope,
  config: StorageConfig = STORAGE_CONFIG,
): StorageWriteOutcome {
  if (!storage) {
    return {
      ok: false,
      bytesWritten: 0,
      error: 'Browser storage is unavailable.',
      code: 'STORAGE_UNAVAILABLE',
    };
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(envelope);
  } catch (err) {
    return {
      ok: false,
      bytesWritten: 0,
      error: `Failed to serialize state: ${err instanceof Error ? err.message : 'Unknown error'}`,
      code: 'WRITE_FAILED',
    };
  }

  const bytesWritten = getByteSize(serialized);
  if (bytesWritten > config.limits.maxSerializedBytes) {
    return {
      ok: false,
      bytesWritten,
      error: `Serialized payload (${bytesWritten} bytes) exceeds limit of ${config.limits.maxSerializedBytes} bytes.`,
      code: 'PAYLOAD_TOO_LARGE',
    };
  }

  try {
    storage.setItem(key, serialized);
    return { ok: true, bytesWritten };
  } catch (err) {
    const isQuota =
      err instanceof Error &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota/i.test(err.message));
    return {
      ok: false,
      bytesWritten,
      error: isQuota
        ? 'Browser storage quota exceeded. Consider clearing old bookmarks or offline history.'
        : `Failed to write to storage: ${err instanceof Error ? err.message : 'Unknown error'}`,
      code: isQuota ? 'QUOTA_EXCEEDED' : 'WRITE_FAILED',
    };
  }
}

export class LibraryStorageService {
  private readonly local: StorageLike | null;
  private readonly session: StorageLike | null;
  private readonly config: StorageConfig;

  constructor(
    local: StorageLike | null = resolveSafeStorage('localStorage'),
    session: StorageLike | null = resolveSafeStorage('sessionStorage'),
    config: StorageConfig = STORAGE_CONFIG,
  ) {
    this.local = local;
    this.session = session;
    this.config = config;
  }

  loadFilters(): StorageReadOutcome<FilterState> {
    return readAndMigrate<PersistedFiltersEnvelopeV3, FilterState>(
      this.local,
      this.config.namespaces.localStorage.filters,
      this.config.namespaces.localStorage.legacyFilterKeys,
      migrateFiltersPayload,
      unwrapFilters,
      { ...this.config.defaults.filters },
      this.config,
    );
  }

  saveFilters(filters: FilterState): StorageWriteOutcome {
    const envelope: PersistedFiltersEnvelopeV3 = {
      schemaVersion: 3,
      ...filters,
      updatedAt: new Date().toISOString(),
    };
    return writeEnvelope(this.local, this.config.namespaces.localStorage.filters, envelope, this.config);
  }

  loadBookmarks(): StorageReadOutcome<BookmarkEntry[]> {
    return readAndMigrate<PersistedBookmarksEnvelopeV3, BookmarkEntry[]>(
      this.local,
      this.config.namespaces.localStorage.bookmarks,
      this.config.namespaces.localStorage.legacyBookmarkKeys,
      migrateBookmarksPayload,
      unwrapBookmarks,
      [],
      this.config,
    );
  }

  saveBookmarks(items: BookmarkEntry[]): StorageWriteOutcome {
    const envelope: PersistedBookmarksEnvelopeV3 = {
      schemaVersion: 3,
      items,
      updatedAt: new Date().toISOString(),
    };
    return writeEnvelope(this.local, this.config.namespaces.localStorage.bookmarks, envelope, this.config);
  }

  loadLoans(): StorageReadOutcome<LoanEntry[]> {
    return readAndMigrate<PersistedLoansEnvelopeV3, LoanEntry[]>(
      this.local,
      this.config.namespaces.localStorage.loans,
      [],
      migrateLoansPayload,
      unwrapLoans,
      [],
      this.config,
    );
  }

  saveLoans(items: LoanEntry[]): StorageWriteOutcome {
    const envelope: PersistedLoansEnvelopeV3 = {
      schemaVersion: 3,
      items,
      updatedAt: new Date().toISOString(),
    };
    return writeEnvelope(this.local, this.config.namespaces.localStorage.loans, envelope, this.config);
  }

  loadCustomBooks(): StorageReadOutcome<Book[]> {
    return readAndMigrate<PersistedCustomBooksEnvelopeV3, Book[]>(
      this.local,
      this.config.namespaces.localStorage.customBooks,
      [],
      migrateCustomBooksPayload,
      (env) => env.items,
      [],
      this.config,
    );
  }

  saveCustomBooks(items: Book[]): StorageWriteOutcome {
    const envelope: PersistedCustomBooksEnvelopeV3 = {
      schemaVersion: 3,
      items,
      updatedAt: new Date().toISOString(),
    };
    return writeEnvelope(this.local, this.config.namespaces.localStorage.customBooks, envelope, this.config);
  }

  loadSearchQuery(): StorageReadOutcome<string> {
    return readAndMigrate<PersistedSearchEnvelopeV3, string>(
      this.session,
      this.config.namespaces.sessionStorage.searchQuery,
      this.config.namespaces.sessionStorage.legacySearchKeys,
      migrateSearchPayload,
      (env) => env.query,
      this.config.defaults.searchQuery,
      this.config,
    );
  }

  saveSearchQuery(query: string): StorageWriteOutcome {
    const envelope: PersistedSearchEnvelopeV3 = {
      schemaVersion: 3,
      query,
      updatedAt: new Date().toISOString(),
    };
    return writeEnvelope(this.session, this.config.namespaces.sessionStorage.searchQuery, envelope, this.config);
  }

  loadOfflineQueue(): StorageReadOutcome<OfflineAction[]> {
    return readAndMigrate<PersistedOfflineQueueEnvelopeV3, OfflineAction[]>(
      this.local,
      this.config.namespaces.localStorage.offlineQueue,
      [],
      migrateOfflineQueuePayload,
      unwrapOfflineQueue,
      [],
      this.config,
    );
  }

  saveOfflineQueue(queue: OfflineAction[]): StorageWriteOutcome {
    const envelope: PersistedOfflineQueueEnvelopeV3 = {
      schemaVersion: 3,
      queue,
      updatedAt: new Date().toISOString(),
    };
    return writeEnvelope(this.local, this.config.namespaces.localStorage.offlineQueue, envelope, this.config);
  }

  getStorageByteUsage(): { localBytes: number; sessionBytes: number } {
    const measure = (store: StorageLike | null, keys: string[]): number => {
      if (!store) return 0;
      let total = 0;
      for (const k of keys) {
        try {
          const val = store.getItem(k);
          if (val !== null) total += getByteSize(val);
        } catch {
          // ignore
        }
      }
      return total;
    };

    const ls = this.config.namespaces.localStorage;
    const ss = this.config.namespaces.sessionStorage;

    return {
      localBytes: measure(this.local, [ls.filters, ls.bookmarks, ls.loans, ls.customBooks, ls.offlineQueue]),
      sessionBytes: measure(this.session, [ss.searchQuery]),
    };
  }
}
