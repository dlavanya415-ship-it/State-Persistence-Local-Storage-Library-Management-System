export type SortOption =
  | 'title-asc'
  | 'title-desc'
  | 'author-asc'
  | 'year-desc'
  | 'year-asc'
  | 'call-number-asc';

export type AvailabilityFilter = 'all' | 'available' | 'checked-out';

export interface Book {
  id: string;
  title: string;
  author: string;
  genre: string;
  year: number;
  isbn: string;
  callNumber: string;
  pages: number;
  description: string;
  isCustom?: boolean;
}

export interface FilterState {
  genre: string;
  sort: SortOption;
  bookmarkedOnly: boolean;
  availability: AvailabilityFilter;
}

export interface BookmarkEntry {
  id: string;
  addedAt: string;
}

export interface LoanEntry {
  id: string;
  borrowedAt: string;
}

export type OfflineActionType =
  | 'BOOKMARK_ADD'
  | 'BOOKMARK_REMOVE'
  | 'BOOKMARKS_CLEAR'
  | 'LOAN_CHECKOUT'
  | 'LOAN_RETURN'
  | 'BOOK_ADD'
  | 'FILTERS_UPDATE'
  | 'FILTERS_RESET';

export interface OfflineAction {
  id: string;
  type: OfflineActionType;
  targetId?: string;
  label: string;
  payload: Record<string, unknown>;
  createdAt: string;
  tabId: string;
  status: 'pending' | 'synced';
}

export interface StorageConfig {
  schemaVersion: number;
  supportedLegacyVersions: number[];
  namespaces: {
    localStorage: {
      filters: string;
      bookmarks: string;
      loans: string;
      customBooks: string;
      offlineQueue: string;
      legacyFilterKeys: string[];
      legacyBookmarkKeys: string[];
    };
    sessionStorage: {
      searchQuery: string;
      legacySearchKeys: string[];
    };
  };
  limits: {
    maxSearchLength: number;
    maxBookTitleLength: number;
    maxAuthorLength: number;
    maxIsbnLength: number;
    maxCallNumberLength: number;
    maxItemIdLength: number;
    maxBookmarks: number;
    maxCustomBooks: number;
    maxOfflineQueueItems: number;
    maxSerializedBytes: number;
    minPublicationYear: number;
    maxPublicationYear: number;
    allowedGenres: string[];
    allowedSorts: SortOption[];
    allowedAvailabilityFilters: AvailabilityFilter[];
  };
  defaults: {
    filters: FilterState;
    searchQuery: string;
    bookmarks: BookmarkEntry[];
    loans: LoanEntry[];
    customBooks: Book[];
    offlineQueue: OfflineAction[];
  };
}

export interface ValidationResult<T> {
  valid: boolean;
  value: T;
  error?: string;
  code?: string;
}

export interface PersistedFiltersEnvelopeV3 {
  schemaVersion: 3;
  genre: string;
  sort: SortOption;
  bookmarkedOnly: boolean;
  availability: AvailabilityFilter;
  updatedAt: string;
}

export interface PersistedBookmarksEnvelopeV3 {
  schemaVersion: 3;
  items: BookmarkEntry[];
  updatedAt: string;
}

export interface PersistedLoansEnvelopeV3 {
  schemaVersion: 3;
  items: LoanEntry[];
  updatedAt: string;
}

export interface PersistedCustomBooksEnvelopeV3 {
  schemaVersion: 3;
  items: Book[];
  updatedAt: string;
}

export interface PersistedSearchEnvelopeV3 {
  schemaVersion: 3;
  query: string;
  updatedAt: string;
}

export interface PersistedOfflineQueueEnvelopeV3 {
  schemaVersion: 3;
  queue: OfflineAction[];
  updatedAt: string;
}

export interface MigrationResult<T> {
  value: T;
  migratedFrom: number;
  migratedTo: number;
  wasMigrated: boolean;
  usedFallback: boolean;
  warnings: string[];
}

export interface StorageReadOutcome<T> {
  data: T;
  source: 'current' | 'legacy-migrated' | 'default-fallback';
  migratedFrom?: number;
  error?: string;
  warnings: string[];
}

export interface StorageWriteOutcome {
  ok: boolean;
  bytesWritten: number;
  error?: string;
  code?: 'STORAGE_UNAVAILABLE' | 'PAYLOAD_TOO_LARGE' | 'QUOTA_EXCEEDED' | 'WRITE_FAILED';
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  clear?(): void;
}
