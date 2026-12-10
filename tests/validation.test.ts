import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { loadStorageConfig } from '../src/lib/config.ts';
import {
  validateBookId,
  validateBookmarkEntries,
  validateFilterState,
  validateNewBookInput,
  validateOfflineAction,
  validateOfflineQueueList,
  validateSearchQuery,
} from '../src/lib/validation.ts';

const config = loadStorageConfig();

describe('Input Validation — Empty, Very Large, and Wrong-Type Edge Cases', () => {
  describe('1. Empty inputs', () => {
    it('accepts empty and whitespace-only search queries and normalizes whitespace-only to empty string', () => {
      const emptyRes = validateSearchQuery('', config);
      assert.equal(emptyRes.valid, true);
      assert.equal(emptyRes.value, '');

      const spaceRes = validateSearchQuery('     \t  ', config);
      // Note: \t is a control char, so test pure spaces separately
      assert.equal(spaceRes.valid, false);
      assert.equal(spaceRes.code, 'CONTROL_CHARACTERS');

      const spacesOnly = validateSearchQuery('     ', config);
      assert.equal(spacesOnly.valid, true);
      assert.equal(spacesOnly.value, '');
    });

    it('rejects empty or whitespace-only book IDs', () => {
      const emptyId = validateBookId('', config);
      assert.equal(emptyId.valid, false);
      assert.equal(emptyId.code, 'EMPTY_INPUT');

      const blankId = validateBookId('   ', config);
      assert.equal(blankId.valid, false);
      assert.equal(blankId.code, 'EMPTY_INPUT');
    });

    it('accepts empty bookmark and offline queue arrays cleanly', () => {
      const bm = validateBookmarkEntries([], config);
      assert.equal(bm.valid, true);
      assert.deepEqual(bm.value, []);

      const oq = validateOfflineQueueList([], config);
      assert.equal(oq.valid, true);
      assert.deepEqual(oq.value, []);
    });

    it('rejects empty required fields in new book submission', () => {
      const res = validateNewBookInput(
        {
          title: '   ',
          author: 'Author',
          genre: 'Computer Science',
          year: 2024,
          isbn: '978-0-00-000000-0',
          callNumber: 'QA76',
        },
        config,
      );
      assert.equal(res.valid, false);
      assert.equal(res.code, 'EMPTY_INPUT');
    });
  });

  describe('2. Very large inputs', () => {
    it('rejects search queries exceeding maxSearchLength and returns truncated safe string', () => {
      const oversized = 'A'.repeat(config.limits.maxSearchLength + 50);
      const res = validateSearchQuery(oversized, config);
      assert.equal(res.valid, false);
      assert.equal(res.code, 'SEARCH_TOO_LONG');
      assert.equal(res.value.length, config.limits.maxSearchLength);
      assert.match(res.error ?? '', /120-character limit/);
    });

    it('rejects extremely large book IDs (> maxItemIdLength)', () => {
      const oversizedId = 'bk-' + 'x'.repeat(config.limits.maxItemIdLength + 20);
      const res = validateBookId(oversizedId, config);
      assert.equal(res.valid, false);
      assert.equal(res.code, 'ID_TOO_LONG');
    });

    it('caps bookmarks list exceeding maxBookmarks and reports validation error', () => {
      const tooMany = Array.from({ length: config.limits.maxBookmarks + 15 }, (_, idx) => `bk-${idx}`);
      const res = validateBookmarkEntries(tooMany, config);
      assert.equal(res.valid, false);
      assert.equal(res.code, 'BOOKMARKS_LIMIT_EXCEEDED');
      assert.equal(res.value.length, config.limits.maxBookmarks);
    });

    it('caps offline queue list exceeding maxOfflineQueueItems', () => {
      const tooManyActions = Array.from({ length: config.limits.maxOfflineQueueItems + 10 }, (_, i) => ({
        id: `act-${i}`,
        type: 'BOOKMARK_ADD',
        targetId: `bk-${i}`,
        label: `Bookmark #${i}`,
        payload: {},
        createdAt: new Date().toISOString(),
        tabId: 'tab-1',
        status: 'pending',
      }));
      const res = validateOfflineQueueList(tooManyActions, config);
      assert.equal(res.valid, false);
      assert.equal(res.code, 'QUEUE_LIMIT_EXCEEDED');
      assert.equal(res.value.length, config.limits.maxOfflineQueueItems);
    });

    it('rejects overly long book titles and out-of-range publication years', () => {
      const longTitleRes = validateNewBookInput(
        {
          title: 'T'.repeat(config.limits.maxBookTitleLength + 10),
          author: 'Jane Doe',
          genre: 'Literature',
          year: 2020,
          isbn: '978-0-15-645380-6',
          callNumber: 'PQ100',
        },
        config,
      );
      assert.equal(longTitleRes.valid, false);
      assert.equal(longTitleRes.code, 'TITLE_TOO_LONG');

      const futureYearRes = validateNewBookInput(
        {
          title: 'Valid Title',
          author: 'Jane Doe',
          genre: 'Literature',
          year: 99999,
          isbn: '978-0-15-645380-6',
          callNumber: 'PQ100',
        },
        config,
      );
      assert.equal(futureYearRes.valid, false);
      assert.equal(futureYearRes.code, 'INVALID_YEAR');
    });
  });

  describe('3. Wrong-type inputs', () => {
    it('rejects non-string search queries (number, null, undefined, object, array)', () => {
      for (const badInput of [42, true, null, undefined, { q: 'test' }, ['test']]) {
        const res = validateSearchQuery(badInput, config);
        assert.equal(res.valid, false);
        assert.equal(res.code, 'INVALID_TYPE');
        assert.equal(res.value, config.defaults.searchQuery);
      }
    });

    it('rejects non-string book IDs', () => {
      for (const badId of [123, false, null, undefined, {}, ['bk-1']]) {
        const res = validateBookId(badId, config);
        assert.equal(res.valid, false);
        assert.equal(res.code, 'INVALID_TYPE');
      }
    });

    it('rejects non-object filter states and sanitizes wrong-type filter fields to defaults', () => {
      for (const badFilter of ['all', 999, null, undefined, ['Computer Science']]) {
        const res = validateFilterState(badFilter, config);
        assert.equal(res.valid, false);
        assert.equal(res.code, 'INVALID_TYPE');
        assert.deepEqual(res.value, config.defaults.filters);
      }

      const mixedFieldTypes = validateFilterState(
        {
          genre: 123,
          sort: ['title-asc'],
          bookmarkedOnly: 'true',
          availability: false,
        },
        config,
      );
      assert.equal(mixedFieldTypes.valid, false);
      assert.equal(mixedFieldTypes.code, 'INVALID_FILTER_FIELDS');
      assert.deepEqual(mixedFieldTypes.value, config.defaults.filters);
    });

    it('rejects non-array bookmark inputs and filters out wrong-type elements inside arrays', () => {
      const nonArray = validateBookmarkEntries({ id: 'bk-1' }, config);
      assert.equal(nonArray.valid, false);
      assert.equal(nonArray.code, 'INVALID_TYPE');
      assert.deepEqual(nonArray.value, []);

      const mixed = validateBookmarkEntries([123, null, { id: 'bk-ddia' }, false, 'bk-sicp', ''], config);
      assert.equal(mixed.valid, false);
      assert.equal(mixed.code, 'INVALID_BOOKMARK_ENTRIES');
      assert.deepEqual(
        mixed.value.map((b) => b.id),
        ['bk-ddia', 'bk-sicp'],
      );
    });

    it('rejects wrong-type offline action inputs cleanly', () => {
      const res = validateOfflineAction('not-an-object', config);
      assert.equal(res.valid, false);
      assert.equal(res.code, 'INVALID_TYPE');

      const badType = validateOfflineAction(
        {
          id: 'act-1',
          type: 'DROP_DATABASE',
          label: 'Malicious',
          createdAt: new Date().toISOString(),
        },
        config,
      );
      assert.equal(badType.valid, false);
      assert.equal(badType.code, 'INVALID_ACTION_TYPE');
    });
  });
});
