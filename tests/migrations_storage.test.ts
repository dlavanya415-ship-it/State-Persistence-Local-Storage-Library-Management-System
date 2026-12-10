import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadStorageConfig } from '../src/lib/config.ts';
import {
  migrateBookmarksPayload,
  migrateFiltersPayload,
  migrateSearchPayload,
} from '../src/lib/migrations.ts';
import { LibraryStorageService } from '../src/lib/storageEngine.ts';
import type { StorageLike } from '../src/types/library.ts';

class MemoryStorage implements StorageLike {
  public map = new Map<string, string>();
  public throwOnGet = false;
  public throwQuotaOnSet = false;

  getItem(key: string): string | null {
    if (this.throwOnGet) throw new DOMException('Blocked', 'SecurityError');
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.throwQuotaOnSet) throw new DOMException('Quota exceeded', 'QuotaExceededError');
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const config = loadStorageConfig();

describe('Schema Migrations & Fault-Tolerant Storage Engine', () => {
  it('migrates v1 legacy filters and bookmarks keys into v3 and cleans up legacy keys', () => {
    const local = new MemoryStorage();
    const session = new MemoryStorage();

    local.setItem(
      'library_filters',
      JSON.stringify({ category: 'Architecture', sortBy: 'newest', onlySaved: true }),
    );
    local.setItem('library_bookmarks', JSON.stringify(['bk-ddia', 'bk-sicp']));
    session.setItem('library_search', 'Kleppmann');

    const service = new LibraryStorageService(local, session, config);

    const filtersRes = service.loadFilters();
    assert.equal(filtersRes.source, 'legacy-migrated');
    assert.equal(filtersRes.migratedFrom, 1);
    assert.deepEqual(filtersRes.data, {
      genre: 'Architecture',
      sort: 'year-desc',
      bookmarkedOnly: true,
      availability: 'all',
    });
    assert.equal(local.getItem('library_filters'), null);
    assert.ok(local.getItem(config.namespaces.localStorage.filters));

    const bookmarksRes = service.loadBookmarks();
    assert.equal(bookmarksRes.source, 'legacy-migrated');
    assert.deepEqual(
      bookmarksRes.data.map((b) => b.id),
      ['bk-ddia', 'bk-sicp'],
    );
    assert.equal(local.getItem('library_bookmarks'), null);

    const searchRes = service.loadSearchQuery();
    assert.equal(searchRes.source, 'legacy-migrated');
    assert.equal(searchRes.data, 'Kleppmann');
    assert.equal(session.getItem('library_search'), null);
  });

  it('migrates v2 payloads to v3 cleanly', () => {
    const filtersMig = migrateFiltersPayload(
      { version: 2, genre: 'Physics', sort: 'author-asc', bookmarkedOnly: true },
      config,
    );
    assert.equal(filtersMig.wasMigrated, true);
    assert.equal(filtersMig.migratedFrom, 2);
    assert.equal(filtersMig.value.schemaVersion, 3);
    assert.equal(filtersMig.value.genre, 'Physics');
    assert.equal(filtersMig.value.availability, 'all');

    const bookmarksMig = migrateBookmarksPayload(
      { version: 2, bookmarks: ['bk-feynman-1', 'bk-qft-nutshell'] },
      config,
    );
    assert.equal(bookmarksMig.wasMigrated, true);
    assert.equal(bookmarksMig.value.items.length, 2);

    const searchMig = migrateSearchPayload({ version: 2, query: 'Feynman' }, config);
    assert.equal(searchMig.wasMigrated, true);
    assert.equal(searchMig.value.query, 'Feynman');
  });

  it('falls back safely on unsupported future schema versions or corrupt JSON', () => {
    const futureRes = migrateFiltersPayload({ schemaVersion: 99, genre: 'Physics' }, config);
    assert.equal(futureRes.usedFallback, true);
    assert.equal(futureRes.value.genre, config.defaults.filters.genre);

    const local = new MemoryStorage();
    const session = new MemoryStorage();
    local.setItem(config.namespaces.localStorage.filters, '{bad-json!!!');
    session.setItem(config.namespaces.sessionStorage.searchQuery, '{{{corrupt');

    const service = new LibraryStorageService(local, session, config);
    const loadedFilters = service.loadFilters();
    assert.equal(loadedFilters.source, 'default-fallback');
    assert.deepEqual(loadedFilters.data, config.defaults.filters);
    assert.match(loadedFilters.error ?? '', /Corrupt JSON/);

    const loadedSearch = service.loadSearchQuery();
    assert.equal(loadedSearch.source, 'default-fallback');
    assert.equal(loadedSearch.data, '');
  });

  it('handles unavailable storage, SecurityError on read, QuotaExceededError on write, and oversized payloads', () => {
    const unavailableService = new LibraryStorageService(null, null, config);
    assert.deepEqual(unavailableService.loadFilters().data, config.defaults.filters);
    const writeUnavailable = unavailableService.saveFilters(config.defaults.filters);
    assert.equal(writeUnavailable.ok, false);
    assert.equal(writeUnavailable.code, 'STORAGE_UNAVAILABLE');

    const lockedLocal = new MemoryStorage();
    lockedLocal.throwOnGet = true;
    lockedLocal.throwQuotaOnSet = true;
    const lockedService = new LibraryStorageService(lockedLocal, null, config);

    const readErr = lockedService.loadBookmarks();
    assert.equal(readErr.source, 'default-fallback');
    assert.match(readErr.error ?? '', /Unable to read from storage/);

    const quotaErr = lockedService.saveBookmarks([{ id: 'bk-ddia', addedAt: new Date().toISOString() }]);
    assert.equal(quotaErr.ok, false);
    assert.equal(quotaErr.code, 'QUOTA_EXCEEDED');

    const normalLocal = new MemoryStorage();
    const tinyLimitConfig = loadStorageConfig({
      ...config,
      limits: { ...config.limits, maxSerializedBytes: 64 },
    });
    const tinyService = new LibraryStorageService(normalLocal, null, tinyLimitConfig);
    const tooLargeWrite = tinyService.saveFilters({
      genre: 'Computer Science',
      sort: 'call-number-asc',
      bookmarkedOnly: true,
      availability: 'available',
    });
    assert.equal(tooLargeWrite.ok, false);
    assert.equal(tooLargeWrite.code, 'PAYLOAD_TOO_LARGE');
  });
});
