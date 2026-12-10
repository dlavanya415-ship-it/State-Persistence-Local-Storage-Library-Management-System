import { STORAGE_CONFIG } from './config.ts';
import {
  validateBookmarkEntries,
  validateFilterState,
  validateLoanEntries,
  validateNewBookInput,
  validateOfflineQueueList,
  validateSearchQuery,
} from './validation.ts';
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
  SortOption,
  StorageConfig,
} from '../types/library.ts';

const LEGACY_SORT_MAP: Record<string, SortOption> = {
  title: 'title-asc',
  'title-asc': 'title-asc',
  'title-desc': 'title-desc',
  author: 'author-asc',
  'author-asc': 'author-asc',
  newest: 'year-desc',
  'year-desc': 'year-desc',
  oldest: 'year-asc',
  'year-asc': 'year-asc',
  callNumber: 'call-number-asc',
  'call-number-asc': 'call-number-asc',
};

function detectVersion(raw: unknown): number | 'invalid' {
  if (typeof raw === 'string' || Array.isArray(raw)) {
    return 1;
  }
  if (typeof raw !== 'object' || raw === null) {
    return 'invalid';
  }
  const obj = raw as Record<string, unknown>;
  if ('schemaVersion' in obj) {
    return typeof obj.schemaVersion === 'number' && Number.isInteger(obj.schemaVersion)
      ? obj.schemaVersion
      : 'invalid';
  }
  if ('version' in obj) {
    return typeof obj.version === 'number' && Number.isInteger(obj.version) ? obj.version : 'invalid';
  }
  return 1;
}

export function migrateFiltersPayload(
  raw: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): MigrationResult<PersistedFiltersEnvelopeV3> {
  const now = new Date().toISOString();
  const makeDefault = (migratedFrom: number, warning: string): MigrationResult<PersistedFiltersEnvelopeV3> => ({
    value: {
      schemaVersion: 3,
      ...config.defaults.filters,
      updatedAt: now,
    },
    migratedFrom,
    migratedTo: config.schemaVersion,
    wasMigrated: false,
    usedFallback: true,
    warnings: [warning],
  });

  const version = detectVersion(raw);
  if (version === 'invalid' || typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return makeDefault(0, 'Unrecognized filter payload structure; restored default filters.');
  }

  if (version < 1 || version > config.schemaVersion) {
    return makeDefault(version, `Unsupported filter schema version v${version}; restored default filters.`);
  }

  const obj = raw as Record<string, unknown>;
  const warnings: string[] = [];

  if (version === 1) {
    // v1 used { category, sortBy, onlySaved }
    const mappedGenre =
      typeof obj.category === 'string'
        ? obj.category
        : typeof obj.genre === 'string'
          ? obj.genre
          : config.defaults.filters.genre;
    const rawSort = typeof obj.sortBy === 'string' ? obj.sortBy : typeof obj.sort === 'string' ? obj.sort : '';
    const mappedSort = LEGACY_SORT_MAP[rawSort] ?? config.defaults.filters.sort;
    const mappedBookmarkedOnly =
      typeof obj.onlySaved === 'boolean'
        ? obj.onlySaved
        : typeof obj.bookmarkedOnly === 'boolean'
          ? obj.bookmarkedOnly
          : false;

    const validated = validateFilterState(
      {
        genre: mappedGenre,
        sort: mappedSort,
        bookmarkedOnly: mappedBookmarkedOnly,
        availability: 'all',
      },
      config,
    );
    if (!validated.valid && validated.error) {
      warnings.push(validated.error);
    }

    return {
      value: {
        schemaVersion: 3,
        ...validated.value,
        updatedAt: now,
      },
      migratedFrom: 1,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: false,
      warnings,
    };
  }

  if (version === 2) {
    // v2 used { version: 2, genre, sort, bookmarkedOnly } without availability
    const validated = validateFilterState(
      {
        genre: obj.genre,
        sort: obj.sort,
        bookmarkedOnly: obj.bookmarkedOnly,
        availability: 'availability' in obj ? obj.availability : 'all',
      },
      config,
    );
    if (!validated.valid && validated.error) {
      warnings.push(validated.error);
    }
    return {
      value: {
        schemaVersion: 3,
        ...validated.value,
        updatedAt: now,
      },
      migratedFrom: 2,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: false,
      warnings,
    };
  }

  // v3
  const validated = validateFilterState(obj, config);
  if (!validated.valid && validated.error) {
    warnings.push(validated.error);
  }
  return {
    value: {
      schemaVersion: 3,
      ...validated.value,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
    },
    migratedFrom: 3,
    migratedTo: 3,
    wasMigrated: false,
    usedFallback: !validated.valid,
    warnings,
  };
}

export function migrateBookmarksPayload(
  raw: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): MigrationResult<PersistedBookmarksEnvelopeV3> {
  const now = new Date().toISOString();
  const makeDefault = (migratedFrom: number, warning: string): MigrationResult<PersistedBookmarksEnvelopeV3> => ({
    value: {
      schemaVersion: 3,
      items: [],
      updatedAt: now,
    },
    migratedFrom,
    migratedTo: config.schemaVersion,
    wasMigrated: false,
    usedFallback: true,
    warnings: [warning],
  });

  const version = detectVersion(raw);
  if (version === 'invalid') {
    return makeDefault(0, 'Bookmarks payload has an invalid type; restored empty bookmarks.');
  }
  if (version < 1 || version > config.schemaVersion) {
    return makeDefault(version, `Unsupported bookmarks schema version v${version}; restored empty bookmarks.`);
  }

  const warnings: string[] = [];

  if (version === 1) {
    // v1: bare string[] OR { version: 1, items: string[] }
    const candidate = Array.isArray(raw)
      ? raw
      : typeof raw === 'object' && raw !== null && 'items' in raw
        ? (raw as Record<string, unknown>).items
        : null;
    if (!Array.isArray(candidate)) {
      return makeDefault(1, 'Malformed v1 bookmarks payload; restored empty bookmarks.');
    }
    const validated = validateBookmarkEntries(candidate, config);
    if (!validated.valid && validated.error) warnings.push(validated.error);
    return {
      value: {
        schemaVersion: 3,
        items: validated.value,
        updatedAt: now,
      },
      migratedFrom: 1,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: false,
      warnings,
    };
  }

  if (version === 2) {
    // v2: { version: 2, bookmarks: string[] }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return makeDefault(2, 'Malformed v2 bookmarks payload; restored empty bookmarks.');
    }
    const rec = raw as Record<string, unknown>;
    const candidate = Array.isArray(rec.bookmarks) ? rec.bookmarks : rec.items;
    if (!Array.isArray(candidate)) {
      return makeDefault(2, 'Missing bookmarks array in v2 payload.');
    }
    const validated = validateBookmarkEntries(candidate, config);
    if (!validated.valid && validated.error) warnings.push(validated.error);
    return {
      value: {
        schemaVersion: 3,
        items: validated.value,
        updatedAt: now,
      },
      migratedFrom: 2,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: false,
      warnings,
    };
  }

  // v3
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return makeDefault(3, 'Corrupt v3 bookmarks envelope; restored empty bookmarks.');
  }
  const rec = raw as Record<string, unknown>;
  const validated = validateBookmarkEntries(rec.items, config);
  if (!validated.valid && validated.error) warnings.push(validated.error);
  return {
    value: {
      schemaVersion: 3,
      items: validated.value,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : now,
    },
    migratedFrom: 3,
    migratedTo: 3,
    wasMigrated: false,
    usedFallback: !Array.isArray(rec.items),
    warnings,
  };
}

export function migrateLoansPayload(
  raw: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): MigrationResult<PersistedLoansEnvelopeV3> {
  const now = new Date().toISOString();
  const makeDefault = (migratedFrom: number, warning: string): MigrationResult<PersistedLoansEnvelopeV3> => ({
    value: { schemaVersion: 3, items: [], updatedAt: now },
    migratedFrom,
    migratedTo: config.schemaVersion,
    wasMigrated: false,
    usedFallback: true,
    warnings: [warning],
  });

  const version = detectVersion(raw);
  if (version === 'invalid' || version < 1 || version > config.schemaVersion) {
    return makeDefault(typeof version === 'number' ? version : 0, 'Invalid loans payload; restored empty loans.');
  }

  const warnings: string[] = [];
  if (version === 1 || version === 2) {
    const candidate = Array.isArray(raw)
      ? raw
      : typeof raw === 'object' && raw !== null
        ? ((raw as Record<string, unknown>).loans ?? (raw as Record<string, unknown>).items)
        : null;
    const validated = validateLoanEntries(candidate, config);
    if (!validated.valid && validated.error) warnings.push(validated.error);
    return {
      value: { schemaVersion: 3, items: validated.value, updatedAt: now },
      migratedFrom: version,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: !Array.isArray(candidate),
      warnings,
    };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return makeDefault(3, 'Corrupt v3 loans envelope.');
  }
  const rec = raw as Record<string, unknown>;
  const validated = validateLoanEntries(rec.items, config);
  if (!validated.valid && validated.error) warnings.push(validated.error);
  return {
    value: {
      schemaVersion: 3,
      items: validated.value,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : now,
    },
    migratedFrom: 3,
    migratedTo: 3,
    wasMigrated: false,
    usedFallback: !Array.isArray(rec.items),
    warnings,
  };
}

export function migrateSearchPayload(
  raw: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): MigrationResult<PersistedSearchEnvelopeV3> {
  const now = new Date().toISOString();
  const makeDefault = (migratedFrom: number, warning: string): MigrationResult<PersistedSearchEnvelopeV3> => ({
    value: { schemaVersion: 3, query: config.defaults.searchQuery, updatedAt: now },
    migratedFrom,
    migratedTo: config.schemaVersion,
    wasMigrated: false,
    usedFallback: true,
    warnings: [warning],
  });

  const version = detectVersion(raw);
  if (version === 'invalid' || version < 1 || version > config.schemaVersion) {
    return makeDefault(typeof version === 'number' ? version : 0, 'Invalid session search state; cleared search.');
  }

  const warnings: string[] = [];
  if (version === 1) {
    const candidate =
      typeof raw === 'string'
        ? raw
        : typeof raw === 'object' && raw !== null && !Array.isArray(raw)
          ? ((raw as Record<string, unknown>).q ?? (raw as Record<string, unknown>).query)
          : null;
    const validated = validateSearchQuery(candidate, config);
    if (!validated.valid && validated.error) warnings.push(validated.error);
    return {
      value: { schemaVersion: 3, query: validated.value, updatedAt: now },
      migratedFrom: 1,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: typeof candidate !== 'string',
      warnings,
    };
  }

  if (version === 2) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return makeDefault(2, 'Malformed v2 session search state.');
    }
    const rec = raw as Record<string, unknown>;
    const validated = validateSearchQuery(rec.query, config);
    if (!validated.valid && validated.error) warnings.push(validated.error);
    return {
      value: { schemaVersion: 3, query: validated.value, updatedAt: now },
      migratedFrom: 2,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: typeof rec.query !== 'string',
      warnings,
    };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return makeDefault(3, 'Corrupt v3 session search envelope.');
  }
  const rec = raw as Record<string, unknown>;
  const validated = validateSearchQuery(rec.query, config);
  if (!validated.valid && validated.error) warnings.push(validated.error);
  return {
    value: {
      schemaVersion: 3,
      query: validated.value,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : now,
    },
    migratedFrom: 3,
    migratedTo: 3,
    wasMigrated: false,
    usedFallback: typeof rec.query !== 'string',
    warnings,
  };
}

export function migrateOfflineQueuePayload(
  raw: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): MigrationResult<PersistedOfflineQueueEnvelopeV3> {
  const now = new Date().toISOString();
  const makeDefault = (migratedFrom: number, warning: string): MigrationResult<PersistedOfflineQueueEnvelopeV3> => ({
    value: { schemaVersion: 3, queue: [], updatedAt: now },
    migratedFrom,
    migratedTo: config.schemaVersion,
    wasMigrated: false,
    usedFallback: true,
    warnings: [warning],
  });

  const version = detectVersion(raw);
  if (version === 'invalid' || version < 1 || version > config.schemaVersion) {
    return makeDefault(typeof version === 'number' ? version : 0, 'Invalid offline queue state; restored empty queue.');
  }

  const warnings: string[] = [];
  if (version === 1 || version === 2) {
    const candidate = Array.isArray(raw)
      ? raw
      : typeof raw === 'object' && raw !== null
        ? ((raw as Record<string, unknown>).queue ?? (raw as Record<string, unknown>).actions)
        : null;
    const validated = validateOfflineQueueList(candidate, config);
    if (!validated.valid && validated.error) warnings.push(validated.error);
    return {
      value: { schemaVersion: 3, queue: validated.value, updatedAt: now },
      migratedFrom: version,
      migratedTo: 3,
      wasMigrated: true,
      usedFallback: !Array.isArray(candidate),
      warnings,
    };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return makeDefault(3, 'Corrupt v3 offline queue envelope.');
  }
  const rec = raw as Record<string, unknown>;
  const validated = validateOfflineQueueList(rec.queue, config);
  if (!validated.valid && validated.error) warnings.push(validated.error);
  return {
    value: {
      schemaVersion: 3,
      queue: validated.value,
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : now,
    },
    migratedFrom: 3,
    migratedTo: 3,
    wasMigrated: false,
    usedFallback: !Array.isArray(rec.queue),
    warnings,
  };
}

export function migrateCustomBooksPayload(
  raw: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): MigrationResult<PersistedCustomBooksEnvelopeV3> {
  const now = new Date().toISOString();
  const makeDefault = (migratedFrom: number, warning: string): MigrationResult<PersistedCustomBooksEnvelopeV3> => ({
    value: { schemaVersion: 3, items: [], updatedAt: now },
    migratedFrom,
    migratedTo: config.schemaVersion,
    wasMigrated: false,
    usedFallback: true,
    warnings: [warning],
  });

  const version = detectVersion(raw);
  if (version === 'invalid' || version < 1 || version > config.schemaVersion) {
    return makeDefault(typeof version === 'number' ? version : 0, 'Invalid custom books payload.');
  }

  const candidate = Array.isArray(raw)
    ? raw
    : typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>).items
      : null;
  if (!Array.isArray(candidate)) {
    return makeDefault(version, 'Custom books payload missing items array.');
  }

  const validBooks: Book[] = [];
  const warnings: string[] = [];
  for (const item of candidate) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      warnings.push('Ignored invalid custom book entry.');
      continue;
    }
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim() : '';
    const check = validateNewBookInput(rec, config);
    if (id && check.valid) {
      validBooks.push({ id, ...check.value, isCustom: true });
    } else {
      warnings.push('Ignored malformed custom book entry.');
    }
  }

  const capped = validBooks.slice(0, config.limits.maxCustomBooks);
  return {
    value: { schemaVersion: 3, items: capped, updatedAt: now },
    migratedFrom: version,
    migratedTo: 3,
    wasMigrated: version < 3,
    usedFallback: false,
    warnings,
  };
}

export function unwrapFilters(env: PersistedFiltersEnvelopeV3): FilterState {
  return {
    genre: env.genre,
    sort: env.sort,
    bookmarkedOnly: env.bookmarkedOnly,
    availability: env.availability,
  };
}

export function unwrapBookmarks(env: PersistedBookmarksEnvelopeV3): BookmarkEntry[] {
  return env.items;
}

export function unwrapLoans(env: PersistedLoansEnvelopeV3): LoanEntry[] {
  return env.items;
}

export function unwrapOfflineQueue(env: PersistedOfflineQueueEnvelopeV3): OfflineAction[] {
  return env.queue;
}
