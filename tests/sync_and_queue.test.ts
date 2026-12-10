import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { INITIAL_BOOKS } from '../src/data/books.ts';
import { filterAndSortBooks } from '../src/lib/catalog.ts';
import { loadStorageConfig } from '../src/lib/config.ts';
import { processCrossTabStorageEvent } from '../src/lib/crossTabSync.ts';
import { enqueueOfflineAction, flushOfflineQueue } from '../src/lib/offlineQueue.ts';
import type { BookmarkEntry, FilterState, OfflineAction } from '../src/types/library.ts';

const config = loadStorageConfig();

describe('Cross-Tab Storage Sync, Offline Queue & Catalog Filtering', () => {
  it('synchronizes valid localStorage storage events across tabs and migrates legacy cross-tab payloads', () => {
    const state: {
      filters: FilterState | null;
      bookmarks: BookmarkEntry[] | null;
      cleared: boolean;
      warnings: string[];
    } = {
      filters: null,
      bookmarks: null,
      cleared: false,
      warnings: [],
    };

    const callbacks = {
      onFiltersSync: (f: FilterState) => {
        state.filters = f;
      },
      onBookmarksSync: (b: BookmarkEntry[]) => {
        state.bookmarks = b;
      },
      onStorageCleared: () => {
        state.cleared = true;
      },
      onSyncWarning: (msg: string) => {
        state.warnings.push(msg);
      },
    };

    const handledFilters = processCrossTabStorageEvent(
      {
        key: config.namespaces.localStorage.filters,
        newValue: JSON.stringify({
          schemaVersion: 3,
          genre: 'Mathematics',
          sort: 'year-desc',
          bookmarkedOnly: true,
          availability: 'available',
        }),
      },
      callbacks,
      config,
    );
    assert.equal(handledFilters, true);
    assert.deepEqual(state.filters, {
      genre: 'Mathematics',
      sort: 'year-desc',
      bookmarkedOnly: true,
      availability: 'available',
    });

    // Legacy v2 bookmarks arriving from another tab
    processCrossTabStorageEvent(
      {
        key: config.namespaces.localStorage.bookmarks,
        newValue: JSON.stringify({ version: 2, bookmarks: ['bk-geb', 'bk-proofs-book'] }),
      },
      callbacks,
      config,
    );
    assert.equal(state.bookmarks?.length, 2);

    // Corrupt cross-tab JSON is safely ignored with a warning
    const corruptHandled = processCrossTabStorageEvent(
      {
        key: config.namespaces.localStorage.filters,
        newValue: '{not-valid-json',
      },
      callbacks,
      config,
    );
    assert.equal(corruptHandled, false);
    assert.equal(state.warnings.length, 1);

    // Full storage clear (key === null) resets state
    processCrossTabStorageEvent({ key: null, newValue: null }, callbacks, config);
    assert.equal(state.cleared, true);
    assert.deepEqual(state.filters, config.defaults.filters);
    assert.deepEqual(state.bookmarks, []);
  });

  it('queues offline actions, enforces capacity limits, and flushes pending items sequentially', async () => {
    let queue: OfflineAction[] = [];

    const first = enqueueOfflineAction(
      queue,
      {
        type: 'BOOKMARK_ADD',
        targetId: 'bk-ddia',
        label: 'Bookmarked: Designing Data-Intensive Applications',
        tabId: 'tab-test',
      },
      config,
    );
    assert.equal(first.ok, true);
    queue = first.queue;

    const second = enqueueOfflineAction(
      queue,
      {
        type: 'LOAN_CHECKOUT',
        targetId: 'bk-sicp',
        label: 'Checked out: SICP',
        tabId: 'tab-test',
      },
      config,
    );
    assert.equal(second.ok, true);
    queue = second.queue;
    assert.equal(queue.length, 2);

    // Reject invalid empty label
    const badAction = enqueueOfflineAction(
      queue,
      {
        type: 'BOOKMARK_ADD',
        label: '   ',
        tabId: 'tab-test',
      },
      config,
    );
    assert.equal(badAction.ok, false);
    assert.equal(badAction.code, 'INVALID_ACTION');

    // Enforce queue capacity limit
    const smallCapConfig = loadStorageConfig({
      ...config,
      limits: { ...config.limits, maxOfflineQueueItems: 2 },
    });
    const overLimit = enqueueOfflineAction(
      queue,
      {
        type: 'FILTERS_RESET',
        label: 'Reset filters',
        tabId: 'tab-test',
      },
      smallCapConfig,
    );
    assert.equal(overLimit.ok, false);
    assert.equal(overLimit.code, 'QUEUE_FULL');

    // Flush queue with partial failure then retry
    let attempts = 0;
    const partialFlush = await flushOfflineQueue(queue, async (action) => {
      attempts += 1;
      return action.targetId === 'bk-ddia';
    });
    assert.equal(attempts, 2);
    assert.equal(partialFlush.flushedCount, 1);
    assert.equal(partialFlush.failedCount, 1);
    assert.equal(partialFlush.queue[0].status, 'synced');
    assert.equal(partialFlush.queue[1].status, 'pending');

    const fullFlush = await flushOfflineQueue(partialFlush.queue, async () => true);
    assert.equal(fullFlush.flushedCount, 1);
    assert.equal(fullFlush.failedCount, 0);
    assert.ok(fullFlush.queue.every((item) => item.status === 'synced'));
  });

  it('filters and sorts catalog books accurately', () => {
    const bookmarked = new Set(['bk-ddia', 'bk-geb']);
    const loaned = new Set(['bk-ddia']);

    const results = filterAndSortBooks(
      INITIAL_BOOKS,
      'kleppmann',
      {
        genre: 'Computer Science',
        sort: 'title-asc',
        bookmarkedOnly: true,
        availability: 'checked-out',
      },
      bookmarked,
      loaned,
    );
    assert.equal(results.length, 1);
    assert.equal(results[0].id, 'bk-ddia');
  });
});
