import { STORAGE_CONFIG } from './config.ts';
import {
  migrateBookmarksPayload,
  migrateCustomBooksPayload,
  migrateFiltersPayload,
  migrateLoansPayload,
  migrateOfflineQueuePayload,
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
  OfflineAction,
  StorageConfig,
} from '../types/library.ts';

export interface StorageEventLike {
  key: string | null;
  newValue: string | null;
  oldValue?: string | null;
  storageArea?: unknown;
}

export interface CrossTabSyncEventMeta {
  key: string | null;
  slice: 'filters' | 'bookmarks' | 'loans' | 'customBooks' | 'offlineQueue' | 'all';
  receivedAt: string;
  migratedFrom?: number;
  reset?: boolean;
}

export interface CrossTabSyncCallbacks {
  onFiltersSync?: (filters: FilterState, meta: CrossTabSyncEventMeta) => void;
  onBookmarksSync?: (bookmarks: BookmarkEntry[], meta: CrossTabSyncEventMeta) => void;
  onLoansSync?: (loans: LoanEntry[], meta: CrossTabSyncEventMeta) => void;
  onCustomBooksSync?: (books: Book[], meta: CrossTabSyncEventMeta) => void;
  onOfflineQueueSync?: (queue: OfflineAction[], meta: CrossTabSyncEventMeta) => void;
  onStorageCleared?: (meta: CrossTabSyncEventMeta) => void;
  onSyncWarning?: (message: string) => void;
}

export function generateTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tab-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `tab-${Math.random().toString(36).slice(2, 10)}`;
}

export function processCrossTabStorageEvent(
  event: StorageEventLike,
  callbacks: CrossTabSyncCallbacks,
  config: StorageConfig = STORAGE_CONFIG,
): boolean {
  // Ignore sessionStorage events if browser provides storageArea
  if (
    typeof window !== 'undefined' &&
    event.storageArea !== undefined &&
    event.storageArea !== null &&
    event.storageArea === window.sessionStorage
  ) {
    return false;
  }

  const receivedAt = new Date().toISOString();
  const ls = config.namespaces.localStorage;

  if (event.key === null) {
    callbacks.onStorageCleared?.({ key: null, slice: 'all', receivedAt, reset: true });
    callbacks.onFiltersSync?.({ ...config.defaults.filters }, { key: null, slice: 'filters', receivedAt, reset: true });
    callbacks.onBookmarksSync?.([], { key: null, slice: 'bookmarks', receivedAt, reset: true });
    callbacks.onLoansSync?.([], { key: null, slice: 'loans', receivedAt, reset: true });
    callbacks.onCustomBooksSync?.([], { key: null, slice: 'customBooks', receivedAt, reset: true });
    callbacks.onOfflineQueueSync?.([], { key: null, slice: 'offlineQueue', receivedAt, reset: true });
    return true;
  }

  const parseJsonSafe = (raw: string | null, keyName: string): { ok: boolean; parsed?: unknown } => {
    if (raw === null) return { ok: true, parsed: null };
    try {
      return { ok: true, parsed: JSON.parse(raw) };
    } catch {
      callbacks.onSyncWarning?.(`Ignored corrupt cross-tab payload for "${keyName}".`);
      return { ok: false };
    }
  };

  if (event.key === ls.filters) {
    if (event.newValue === null) {
      callbacks.onFiltersSync?.(
        { ...config.defaults.filters },
        { key: event.key, slice: 'filters', receivedAt, reset: true },
      );
      return true;
    }
    const res = parseJsonSafe(event.newValue, event.key);
    if (!res.ok) return false;
    const migrated = migrateFiltersPayload(res.parsed, config);
    if (migrated.warnings.length > 0) {
      callbacks.onSyncWarning?.(migrated.warnings.join(' '));
    }
    callbacks.onFiltersSync?.(unwrapFilters(migrated.value), {
      key: event.key,
      slice: 'filters',
      receivedAt,
      migratedFrom: migrated.migratedFrom,
    });
    return true;
  }

  if (event.key === ls.bookmarks) {
    if (event.newValue === null) {
      callbacks.onBookmarksSync?.([], { key: event.key, slice: 'bookmarks', receivedAt, reset: true });
      return true;
    }
    const res = parseJsonSafe(event.newValue, event.key);
    if (!res.ok) return false;
    const migrated = migrateBookmarksPayload(res.parsed, config);
    if (migrated.warnings.length > 0) {
      callbacks.onSyncWarning?.(migrated.warnings.join(' '));
    }
    callbacks.onBookmarksSync?.(unwrapBookmarks(migrated.value), {
      key: event.key,
      slice: 'bookmarks',
      receivedAt,
      migratedFrom: migrated.migratedFrom,
    });
    return true;
  }

  if (event.key === ls.loans) {
    if (event.newValue === null) {
      callbacks.onLoansSync?.([], { key: event.key, slice: 'loans', receivedAt, reset: true });
      return true;
    }
    const res = parseJsonSafe(event.newValue, event.key);
    if (!res.ok) return false;
    const migrated = migrateLoansPayload(res.parsed, config);
    if (migrated.warnings.length > 0) {
      callbacks.onSyncWarning?.(migrated.warnings.join(' '));
    }
    callbacks.onLoansSync?.(unwrapLoans(migrated.value), {
      key: event.key,
      slice: 'loans',
      receivedAt,
      migratedFrom: migrated.migratedFrom,
    });
    return true;
  }

  if (event.key === ls.customBooks) {
    if (event.newValue === null) {
      callbacks.onCustomBooksSync?.([], { key: event.key, slice: 'customBooks', receivedAt, reset: true });
      return true;
    }
    const res = parseJsonSafe(event.newValue, event.key);
    if (!res.ok) return false;
    const migrated = migrateCustomBooksPayload(res.parsed, config);
    if (migrated.warnings.length > 0) {
      callbacks.onSyncWarning?.(migrated.warnings.join(' '));
    }
    callbacks.onCustomBooksSync?.(migrated.value.items, {
      key: event.key,
      slice: 'customBooks',
      receivedAt,
      migratedFrom: migrated.migratedFrom,
    });
    return true;
  }

  if (event.key === ls.offlineQueue) {
    if (event.newValue === null) {
      callbacks.onOfflineQueueSync?.([], { key: event.key, slice: 'offlineQueue', receivedAt, reset: true });
      return true;
    }
    const res = parseJsonSafe(event.newValue, event.key);
    if (!res.ok) return false;
    const migrated = migrateOfflineQueuePayload(res.parsed, config);
    if (migrated.warnings.length > 0) {
      callbacks.onSyncWarning?.(migrated.warnings.join(' '));
    }
    callbacks.onOfflineQueueSync?.(unwrapOfflineQueue(migrated.value), {
      key: event.key,
      slice: 'offlineQueue',
      receivedAt,
      migratedFrom: migrated.migratedFrom,
    });
    return true;
  }

  return false;
}

export function subscribeCrossTabSync(
  callbacks: CrossTabSyncCallbacks,
  config: StorageConfig = STORAGE_CONFIG,
): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }

  const listener = (event: StorageEvent) => {
    processCrossTabStorageEvent(
      {
        key: event.key,
        newValue: event.newValue,
        oldValue: event.oldValue,
        storageArea: event.storageArea,
      },
      callbacks,
      config,
    );
  };

  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener('storage', listener);
  };
}
