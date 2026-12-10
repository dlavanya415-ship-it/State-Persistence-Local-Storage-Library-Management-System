import rawConfig from '../../config/storage.config.json';
import type { StorageConfig } from '../types/library.ts';

function assertPositiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback;
}

function assertString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function assertStringArray(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback;
  const filtered = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  return filtered.length > 0 ? filtered : fallback;
}

export function loadStorageConfig(override?: Partial<StorageConfig>): StorageConfig {
  const src = (override ?? rawConfig) as Record<string, unknown>;
  const rawNamespaces = (src.namespaces ?? rawConfig.namespaces) as Record<string, Record<string, unknown>>;
  const rawLimits = (src.limits ?? rawConfig.limits) as Record<string, unknown>;
  const rawDefaults = (src.defaults ?? rawConfig.defaults) as Record<string, unknown>;
  const rawDefaultFilters = (rawDefaults.filters ?? rawConfig.defaults.filters) as Record<string, unknown>;

  const allowedGenres = assertStringArray(rawLimits.allowedGenres, rawConfig.limits.allowedGenres);
  const allowedSorts = assertStringArray(
    rawLimits.allowedSorts,
    rawConfig.limits.allowedSorts,
  ) as StorageConfig['limits']['allowedSorts'];
  const allowedAvailabilityFilters = assertStringArray(
    rawLimits.allowedAvailabilityFilters,
    rawConfig.limits.allowedAvailabilityFilters,
  ) as StorageConfig['limits']['allowedAvailabilityFilters'];

  const defaultGenre =
    typeof rawDefaultFilters.genre === 'string' && allowedGenres.includes(rawDefaultFilters.genre)
      ? rawDefaultFilters.genre
      : 'All';
  const defaultSort =
    typeof rawDefaultFilters.sort === 'string' && allowedSorts.includes(rawDefaultFilters.sort as StorageConfig['limits']['allowedSorts'][number])
      ? (rawDefaultFilters.sort as StorageConfig['limits']['allowedSorts'][number])
      : 'title-asc';
  const defaultAvailability =
    typeof rawDefaultFilters.availability === 'string' &&
    allowedAvailabilityFilters.includes(rawDefaultFilters.availability as StorageConfig['limits']['allowedAvailabilityFilters'][number])
      ? (rawDefaultFilters.availability as StorageConfig['limits']['allowedAvailabilityFilters'][number])
      : 'all';

  return {
    schemaVersion: assertPositiveInt(src.schemaVersion, rawConfig.schemaVersion),
    supportedLegacyVersions: Array.isArray(src.supportedLegacyVersions)
      ? src.supportedLegacyVersions.filter((v): v is number => typeof v === 'number' && Number.isInteger(v))
      : rawConfig.supportedLegacyVersions,
    namespaces: {
      localStorage: {
        filters: assertString(rawNamespaces?.localStorage?.filters, rawConfig.namespaces.localStorage.filters),
        bookmarks: assertString(rawNamespaces?.localStorage?.bookmarks, rawConfig.namespaces.localStorage.bookmarks),
        loans: assertString(rawNamespaces?.localStorage?.loans, rawConfig.namespaces.localStorage.loans),
        customBooks: assertString(rawNamespaces?.localStorage?.customBooks, rawConfig.namespaces.localStorage.customBooks),
        offlineQueue: assertString(rawNamespaces?.localStorage?.offlineQueue, rawConfig.namespaces.localStorage.offlineQueue),
        legacyFilterKeys: assertStringArray(
          rawNamespaces?.localStorage?.legacyFilterKeys,
          rawConfig.namespaces.localStorage.legacyFilterKeys,
        ),
        legacyBookmarkKeys: assertStringArray(
          rawNamespaces?.localStorage?.legacyBookmarkKeys,
          rawConfig.namespaces.localStorage.legacyBookmarkKeys,
        ),
      },
      sessionStorage: {
        searchQuery: assertString(rawNamespaces?.sessionStorage?.searchQuery, rawConfig.namespaces.sessionStorage.searchQuery),
        legacySearchKeys: assertStringArray(
          rawNamespaces?.sessionStorage?.legacySearchKeys,
          rawConfig.namespaces.sessionStorage.legacySearchKeys,
        ),
      },
    },
    limits: {
      maxSearchLength: assertPositiveInt(rawLimits.maxSearchLength, rawConfig.limits.maxSearchLength),
      maxBookTitleLength: assertPositiveInt(rawLimits.maxBookTitleLength, rawConfig.limits.maxBookTitleLength),
      maxAuthorLength: assertPositiveInt(rawLimits.maxAuthorLength, rawConfig.limits.maxAuthorLength),
      maxIsbnLength: assertPositiveInt(rawLimits.maxIsbnLength, rawConfig.limits.maxIsbnLength),
      maxCallNumberLength: assertPositiveInt(rawLimits.maxCallNumberLength, rawConfig.limits.maxCallNumberLength),
      maxItemIdLength: assertPositiveInt(rawLimits.maxItemIdLength, rawConfig.limits.maxItemIdLength),
      maxBookmarks: assertPositiveInt(rawLimits.maxBookmarks, rawConfig.limits.maxBookmarks),
      maxCustomBooks: assertPositiveInt(rawLimits.maxCustomBooks, rawConfig.limits.maxCustomBooks),
      maxOfflineQueueItems: assertPositiveInt(rawLimits.maxOfflineQueueItems, rawConfig.limits.maxOfflineQueueItems),
      maxSerializedBytes: assertPositiveInt(rawLimits.maxSerializedBytes, rawConfig.limits.maxSerializedBytes),
      minPublicationYear: assertPositiveInt(rawLimits.minPublicationYear, rawConfig.limits.minPublicationYear),
      maxPublicationYear: assertPositiveInt(rawLimits.maxPublicationYear, rawConfig.limits.maxPublicationYear),
      allowedGenres,
      allowedSorts,
      allowedAvailabilityFilters,
    },
    defaults: {
      filters: {
        genre: defaultGenre,
        sort: defaultSort,
        bookmarkedOnly: typeof rawDefaultFilters.bookmarkedOnly === 'boolean' ? rawDefaultFilters.bookmarkedOnly : false,
        availability: defaultAvailability,
      },
      searchQuery: typeof rawDefaults.searchQuery === 'string' ? rawDefaults.searchQuery : '',
      bookmarks: [],
      loans: [],
      customBooks: [],
      offlineQueue: [],
    },
  };
}

export const STORAGE_CONFIG: StorageConfig = loadStorageConfig();
