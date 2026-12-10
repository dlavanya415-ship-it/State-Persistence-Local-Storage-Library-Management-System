import { STORAGE_CONFIG } from './config.ts';
import type {
  AvailabilityFilter,
  Book,
  BookmarkEntry,
  FilterState,
  LoanEntry,
  OfflineAction,
  OfflineActionType,
  SortOption,
  StorageConfig,
  ValidationResult,
} from '../types/library.ts';

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/g;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const SAFE_ISBN_REGEX = /^[0-9Xx-\s]+$/;
const SAFE_CALL_NUMBER_REGEX = /^[a-zA-Z0-9.\-\s/]+$/;

const VALID_ACTION_TYPES: ReadonlySet<OfflineActionType> = new Set([
  'BOOKMARK_ADD',
  'BOOKMARK_REMOVE',
  'BOOKMARKS_CLEAR',
  'LOAN_CHECKOUT',
  'LOAN_RETURN',
  'BOOK_ADD',
  'FILTERS_UPDATE',
  'FILTERS_RESET',
]);

export function validateSearchQuery(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<string> {
  if (typeof input !== 'string') {
    return {
      valid: false,
      value: config.defaults.searchQuery,
      error: 'Search query must be a plain text string.',
      code: 'INVALID_TYPE',
    };
  }

  if (CONTROL_CHARS_REGEX.test(input)) {
    const cleaned = input.replace(CONTROL_CHARS_REGEX, '');
    return {
      valid: false,
      value: cleaned.slice(0, config.limits.maxSearchLength),
      error: 'Search query contained unsupported control characters and was sanitized.',
      code: 'CONTROL_CHARACTERS',
    };
  }

  if (input.length > config.limits.maxSearchLength) {
    return {
      valid: false,
      value: input.slice(0, config.limits.maxSearchLength),
      error: `Search query exceeds the ${config.limits.maxSearchLength}-character limit (${input.length} characters entered).`,
      code: 'SEARCH_TOO_LONG',
    };
  }

  // Empty or whitespace-only search is valid; normalize whitespace-only to empty string
  if (input.length > 0 && input.trim().length === 0) {
    return {
      valid: true,
      value: '',
    };
  }

  return {
    valid: true,
    value: input,
  };
}

export function validateBookId(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<string> {
  if (typeof input !== 'string') {
    return {
      valid: false,
      value: '',
      error: 'Book identifier must be a string.',
      code: 'INVALID_TYPE',
    };
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return {
      valid: false,
      value: '',
      error: 'Book identifier cannot be empty.',
      code: 'EMPTY_INPUT',
    };
  }

  if (trimmed.length > config.limits.maxItemIdLength) {
    return {
      valid: false,
      value: '',
      error: `Book identifier exceeds ${config.limits.maxItemIdLength} characters.`,
      code: 'ID_TOO_LONG',
    };
  }

  if (!SAFE_ID_REGEX.test(trimmed)) {
    return {
      valid: false,
      value: '',
      error: 'Book identifier may only contain letters, numbers, hyphens, and underscores.',
      code: 'INVALID_FORMAT',
    };
  }

  return {
    valid: true,
    value: trimmed,
  };
}

export function validateFilterState(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<FilterState> {
  const defaults = { ...config.defaults.filters };

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      valid: false,
      value: defaults,
      error: 'Filter state must be a plain object.',
      code: 'INVALID_TYPE',
    };
  }

  const record = input as Record<string, unknown>;
  const errors: string[] = [];

  let genre = defaults.genre;
  if ('genre' in record) {
    if (typeof record.genre === 'string' && config.limits.allowedGenres.includes(record.genre)) {
      genre = record.genre;
    } else {
      errors.push('Invalid genre filter value.');
    }
  }

  let sort: SortOption = defaults.sort;
  if ('sort' in record) {
    if (
      typeof record.sort === 'string' &&
      config.limits.allowedSorts.includes(record.sort as SortOption)
    ) {
      sort = record.sort as SortOption;
    } else {
      errors.push('Invalid sort option.');
    }
  }

  let bookmarkedOnly = defaults.bookmarkedOnly;
  if ('bookmarkedOnly' in record) {
    if (typeof record.bookmarkedOnly === 'boolean') {
      bookmarkedOnly = record.bookmarkedOnly;
    } else {
      errors.push('Bookmarked-only flag must be a boolean.');
    }
  }

  let availability: AvailabilityFilter = defaults.availability;
  if ('availability' in record) {
    if (
      typeof record.availability === 'string' &&
      config.limits.allowedAvailabilityFilters.includes(record.availability as AvailabilityFilter)
    ) {
      availability = record.availability as AvailabilityFilter;
    } else {
      errors.push('Invalid availability filter.');
    }
  }

  if (errors.length > 0) {
    return {
      valid: false,
      value: { genre, sort, bookmarkedOnly, availability },
      error: errors.join(' '),
      code: 'INVALID_FILTER_FIELDS',
    };
  }

  return {
    valid: true,
    value: { genre, sort, bookmarkedOnly, availability },
  };
}

export function validateBookmarkEntries(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<BookmarkEntry[]> {
  if (!Array.isArray(input)) {
    return {
      valid: false,
      value: [],
      error: 'Bookmarks list must be an array.',
      code: 'INVALID_TYPE',
    };
  }

  const seen = new Set<string>();
  const validEntries: BookmarkEntry[] = [];
  const warnings: string[] = [];
  let hadInvalidEntry = false;

  for (const item of input) {
    if (typeof item === 'string') {
      const idCheck = validateBookId(item, config);
      if (!idCheck.valid) {
        hadInvalidEntry = true;
        continue;
      }
      if (!seen.has(idCheck.value)) {
        seen.add(idCheck.value);
        validEntries.push({ id: idCheck.value, addedAt: new Date().toISOString() });
      }
      continue;
    }

    if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const idCheck = validateBookId(rec.id, config);
      if (!idCheck.valid) {
        hadInvalidEntry = true;
        continue;
      }
      const addedAt =
        typeof rec.addedAt === 'string' && !Number.isNaN(Date.parse(rec.addedAt))
          ? rec.addedAt
          : new Date().toISOString();
      if (!seen.has(idCheck.value)) {
        seen.add(idCheck.value);
        validEntries.push({ id: idCheck.value, addedAt });
      }
      continue;
    }

    hadInvalidEntry = true;
  }

  if (hadInvalidEntry) {
    warnings.push('One or more invalid bookmark entries were ignored.');
  }

  if (validEntries.length > config.limits.maxBookmarks) {
    return {
      valid: false,
      value: validEntries.slice(0, config.limits.maxBookmarks),
      error: `Bookmark limit of ${config.limits.maxBookmarks} volumes exceeded.`,
      code: 'BOOKMARKS_LIMIT_EXCEEDED',
    };
  }

  if (hadInvalidEntry) {
    return {
      valid: false,
      value: validEntries,
      error: warnings.join(' '),
      code: 'INVALID_BOOKMARK_ENTRIES',
    };
  }

  return {
    valid: true,
    value: validEntries,
  };
}

export function validateLoanEntries(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<LoanEntry[]> {
  if (!Array.isArray(input)) {
    return {
      valid: false,
      value: [],
      error: 'Loans list must be an array.',
      code: 'INVALID_TYPE',
    };
  }

  const seen = new Set<string>();
  const validLoans: LoanEntry[] = [];
  let hadInvalid = false;

  for (const item of input) {
    if (typeof item === 'string') {
      const idCheck = validateBookId(item, config);
      if (!idCheck.valid) {
        hadInvalid = true;
        continue;
      }
      if (!seen.has(idCheck.value)) {
        seen.add(idCheck.value);
        validLoans.push({ id: idCheck.value, borrowedAt: new Date().toISOString() });
      }
      continue;
    }
    if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
      const rec = item as Record<string, unknown>;
      const idCheck = validateBookId(rec.id, config);
      if (!idCheck.valid) {
        hadInvalid = true;
        continue;
      }
      const borrowedAt =
        typeof rec.borrowedAt === 'string' && !Number.isNaN(Date.parse(rec.borrowedAt))
          ? rec.borrowedAt
          : new Date().toISOString();
      if (!seen.has(idCheck.value)) {
        seen.add(idCheck.value);
        validLoans.push({ id: idCheck.value, borrowedAt });
      }
      continue;
    }
    hadInvalid = true;
  }

  if (validLoans.length > config.limits.maxBookmarks + config.limits.maxCustomBooks) {
    const cap = config.limits.maxBookmarks + config.limits.maxCustomBooks;
    return {
      valid: false,
      value: validLoans.slice(0, cap),
      error: `Loans list exceeded limit of ${cap}.`,
      code: 'LOANS_LIMIT_EXCEEDED',
    };
  }

  return hadInvalid
    ? { valid: false, value: validLoans, error: 'Invalid loan entries were removed.', code: 'INVALID_LOAN_ENTRIES' }
    : { valid: true, value: validLoans };
}

export interface NewBookDraft {
  title: unknown;
  author: unknown;
  genre: unknown;
  year: unknown;
  isbn: unknown;
  callNumber: unknown;
  pages?: unknown;
  description?: unknown;
}

export function validateNewBookInput(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<Omit<Book, 'id' | 'isCustom'>> {
  const fallback: Omit<Book, 'id' | 'isCustom'> = {
    title: '',
    author: '',
    genre: 'Computer Science',
    year: new Date().getFullYear(),
    isbn: '',
    callNumber: '',
    pages: 200,
    description: '',
  };

  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      valid: false,
      value: fallback,
      error: 'Book details must be provided as an object.',
      code: 'INVALID_TYPE',
    };
  }

  const draft = input as Record<string, unknown>;

  if (typeof draft.title !== 'string') {
    return { valid: false, value: fallback, error: 'Book title must be a string.', code: 'INVALID_TYPE' };
  }
  const title = draft.title.replace(CONTROL_CHARS_REGEX, '').trim();
  if (title.length === 0) {
    return { valid: false, value: fallback, error: 'Book title is required.', code: 'EMPTY_INPUT' };
  }
  if (title.length > config.limits.maxBookTitleLength) {
    return {
      valid: false,
      value: fallback,
      error: `Book title cannot exceed ${config.limits.maxBookTitleLength} characters.`,
      code: 'TITLE_TOO_LONG',
    };
  }

  if (typeof draft.author !== 'string') {
    return { valid: false, value: fallback, error: 'Author name must be a string.', code: 'INVALID_TYPE' };
  }
  const author = draft.author.replace(CONTROL_CHARS_REGEX, '').trim();
  if (author.length === 0) {
    return { valid: false, value: fallback, error: 'Author name is required.', code: 'EMPTY_INPUT' };
  }
  if (author.length > config.limits.maxAuthorLength) {
    return {
      valid: false,
      value: fallback,
      error: `Author name cannot exceed ${config.limits.maxAuthorLength} characters.`,
      code: 'AUTHOR_TOO_LONG',
    };
  }

  if (
    typeof draft.genre !== 'string' ||
    draft.genre === 'All' ||
    !config.limits.allowedGenres.includes(draft.genre)
  ) {
    return {
      valid: false,
      value: fallback,
      error: 'Please select a valid library genre.',
      code: 'INVALID_GENRE',
    };
  }

  const parsedYear =
    typeof draft.year === 'number'
      ? draft.year
      : typeof draft.year === 'string' && draft.year.trim().length > 0
        ? Number(draft.year.trim())
        : NaN;

  if (
    !Number.isInteger(parsedYear) ||
    parsedYear < config.limits.minPublicationYear ||
    parsedYear > config.limits.maxPublicationYear
  ) {
    return {
      valid: false,
      value: fallback,
      error: `Publication year must be an integer between ${config.limits.minPublicationYear} and ${config.limits.maxPublicationYear}.`,
      code: 'INVALID_YEAR',
    };
  }

  if (typeof draft.isbn !== 'string') {
    return { valid: false, value: fallback, error: 'ISBN must be a string.', code: 'INVALID_TYPE' };
  }
  const isbn = draft.isbn.trim();
  if (isbn.length === 0) {
    return { valid: false, value: fallback, error: 'ISBN is required.', code: 'EMPTY_INPUT' };
  }
  if (isbn.length > config.limits.maxIsbnLength || !SAFE_ISBN_REGEX.test(isbn)) {
    return {
      valid: false,
      value: fallback,
      error: `ISBN must contain digits/hyphens only and be at most ${config.limits.maxIsbnLength} characters.`,
      code: 'INVALID_ISBN',
    };
  }

  if (typeof draft.callNumber !== 'string') {
    return { valid: false, value: fallback, error: 'Call number must be a string.', code: 'INVALID_TYPE' };
  }
  const callNumber = draft.callNumber.trim();
  if (callNumber.length === 0) {
    return { valid: false, value: fallback, error: 'Call number is required.', code: 'EMPTY_INPUT' };
  }
  if (callNumber.length > config.limits.maxCallNumberLength || !SAFE_CALL_NUMBER_REGEX.test(callNumber)) {
    return {
      valid: false,
      value: fallback,
      error: `Call number must be alphanumeric/punctuation and at most ${config.limits.maxCallNumberLength} characters.`,
      code: 'INVALID_CALL_NUMBER',
    };
  }

  const parsedPages =
    draft.pages === undefined || draft.pages === ''
      ? 240
      : typeof draft.pages === 'number'
        ? draft.pages
        : Number(draft.pages);
  if (!Number.isInteger(parsedPages) || parsedPages < 1 || parsedPages > 20000) {
    return {
      valid: false,
      value: fallback,
      error: 'Page count must be a whole number between 1 and 20,000.',
      code: 'INVALID_PAGES',
    };
  }

  const rawDesc = typeof draft.description === 'string' ? draft.description.replace(CONTROL_CHARS_REGEX, '').trim() : '';
  if (rawDesc.length > 500) {
    return {
      valid: false,
      value: fallback,
      error: 'Description cannot exceed 500 characters.',
      code: 'DESCRIPTION_TOO_LONG',
    };
  }

  return {
    valid: true,
    value: {
      title,
      author,
      genre: draft.genre,
      year: parsedYear,
      isbn,
      callNumber,
      pages: parsedPages,
      description: rawDesc || `Added to the ${draft.genre} collection.`,
    },
  };
}

export function validateOfflineAction(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<OfflineAction | null> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {
      valid: false,
      value: null,
      error: 'Offline action must be a plain object.',
      code: 'INVALID_TYPE',
    };
  }

  const rec = input as Record<string, unknown>;
  if (typeof rec.id !== 'string' || rec.id.trim().length === 0 || rec.id.length > config.limits.maxItemIdLength) {
    return { valid: false, value: null, error: 'Action id is invalid.', code: 'INVALID_ID' };
  }

  if (typeof rec.type !== 'string' || !VALID_ACTION_TYPES.has(rec.type as OfflineActionType)) {
    return { valid: false, value: null, error: 'Unsupported offline action type.', code: 'INVALID_ACTION_TYPE' };
  }

  if (typeof rec.label !== 'string' || rec.label.trim().length === 0 || rec.label.length > 200) {
    return { valid: false, value: null, error: 'Action label is invalid.', code: 'INVALID_LABEL' };
  }

  if (typeof rec.createdAt !== 'string' || Number.isNaN(Date.parse(rec.createdAt))) {
    return { valid: false, value: null, error: 'Action timestamp is invalid.', code: 'INVALID_TIMESTAMP' };
  }

  const tabId = typeof rec.tabId === 'string' && rec.tabId.trim().length > 0 ? rec.tabId.slice(0, 64) : 'unknown-tab';
  const status = rec.status === 'synced' ? 'synced' : 'pending';
  const payload =
    typeof rec.payload === 'object' && rec.payload !== null && !Array.isArray(rec.payload)
      ? (rec.payload as Record<string, unknown>)
      : {};
  const targetId = typeof rec.targetId === 'string' && rec.targetId.trim().length > 0 ? rec.targetId : undefined;

  return {
    valid: true,
    value: {
      id: rec.id.trim(),
      type: rec.type as OfflineActionType,
      targetId,
      label: rec.label.replace(CONTROL_CHARS_REGEX, '').trim(),
      payload,
      createdAt: rec.createdAt,
      tabId,
      status,
    },
  };
}

export function validateOfflineQueueList(
  input: unknown,
  config: StorageConfig = STORAGE_CONFIG,
): ValidationResult<OfflineAction[]> {
  if (!Array.isArray(input)) {
    return {
      valid: false,
      value: [],
      error: 'Offline queue must be an array.',
      code: 'INVALID_TYPE',
    };
  }

  const actions: OfflineAction[] = [];
  let hadInvalid = false;

  for (const item of input) {
    const check = validateOfflineAction(item, config);
    if (check.valid && check.value) {
      actions.push(check.value);
    } else {
      hadInvalid = true;
    }
  }

  if (actions.length > config.limits.maxOfflineQueueItems) {
    return {
      valid: false,
      value: actions.slice(-config.limits.maxOfflineQueueItems),
      error: `Offline queue exceeded ${config.limits.maxOfflineQueueItems} entries; oldest entries were trimmed.`,
      code: 'QUEUE_LIMIT_EXCEEDED',
    };
  }

  if (hadInvalid) {
    return {
      valid: false,
      value: actions,
      error: 'Malformed offline queue entries were discarded.',
      code: 'INVALID_QUEUE_ENTRIES',
    };
  }

  return { valid: true, value: actions };
}
