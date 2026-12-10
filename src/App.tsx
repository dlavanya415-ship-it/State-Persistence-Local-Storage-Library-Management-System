import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  RotateCcw,
  Search,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { INITIAL_BOOKS } from './data/books.ts';
import { filterAndSortBooks } from './lib/catalog.ts';
import { STORAGE_CONFIG } from './lib/config.ts';
import {
  generateTabId,
  subscribeCrossTabSync,
  type CrossTabSyncEventMeta,
} from './lib/crossTabSync.ts';
import { enqueueOfflineAction, flushOfflineQueue } from './lib/offlineQueue.ts';
import { LibraryStorageService, resolveSafeStorage } from './lib/storageEngine.ts';
import { validateBookId, validateSearchQuery } from './lib/validation.ts';
import { AddBookModal } from './components/AddBookModal.tsx';
import { BookCard } from './components/BookCard.tsx';
import { OfflineQueuePanel } from './components/OfflineQueuePanel.tsx';
import { SyncSchemaPanel } from './components/SyncSchemaPanel.tsx';
import type {
  AvailabilityFilter,
  Book,
  BookmarkEntry,
  FilterState,
  LoanEntry,
  OfflineAction,
  SortOption,
} from './types/library.ts';

type ActiveTab = 'catalog' | 'bookmarks' | 'queue' | 'sync';

interface NoticeState {
  tone: 'error' | 'warning' | 'info';
  message: string;
}

const SORT_LABELS: Record<SortOption, string> = {
  'title-asc': 'Title (A–Z)',
  'title-desc': 'Title (Z–A)',
  'author-asc': 'Author (A–Z)',
  'year-desc': 'Year (Newest)',
  'year-asc': 'Year (Oldest)',
  'call-number-asc': 'Call Number',
};

export default function App() {
  const storageRef = useRef<LibraryStorageService | null>(null);
  if (!storageRef.current) {
    storageRef.current = new LibraryStorageService();
  }
  const storage = storageRef.current;

  const [tabId] = useState<string>(() => generateTabId());
  const [activeTab, setActiveTab] = useState<ActiveTab>('catalog');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Persisted & migrated initial state
  const [initialBoot] = useState(() => {
    const filtersRes = storage.loadFilters();
    const bookmarksRes = storage.loadBookmarks();
    const loansRes = storage.loadLoans();
    const customBooksRes = storage.loadCustomBooks();
    const searchRes = storage.loadSearchQuery();
    const queueRes = storage.loadOfflineQueue();

    const bootWarnings: string[] = [];
    for (const res of [filtersRes, bookmarksRes, loansRes, customBooksRes, searchRes, queueRes]) {
      if (res.source === 'legacy-migrated' && res.migratedFrom) {
        bootWarnings.push(`Migrated persisted state from schema v${res.migratedFrom} to v${STORAGE_CONFIG.schemaVersion}.`);
      }
      if (res.error) bootWarnings.push(res.error);
      if (res.warnings.length > 0) bootWarnings.push(...res.warnings);
    }

    return {
      filters: filtersRes.data,
      bookmarks: bookmarksRes.data,
      loans: loansRes.data,
      customBooks: customBooksRes.data,
      searchQuery: searchRes.data,
      offlineQueue: queueRes.data,
      bootNotice: bootWarnings.length > 0 ? bootWarnings[0] : null,
    };
  });

  const [filters, setFilters] = useState<FilterState>(initialBoot.filters);
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(initialBoot.bookmarks);
  const [loans, setLoans] = useState<LoanEntry[]>(initialBoot.loans);
  const [customBooks, setCustomBooks] = useState<Book[]>(initialBoot.customBooks);
  const [searchInput, setSearchInput] = useState<string>(initialBoot.searchQuery);
  const [persistedSearch, setPersistedSearch] = useState<string>(initialBoot.searchQuery);
  const [offlineQueue, setOfflineQueue] = useState<OfflineAction[]>(initialBoot.offlineQueue);

  const [searchValidationError, setSearchValidationError] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeState | null>(
    initialBoot.bootNotice ? { tone: 'info', message: initialBoot.bootNotice } : null,
  );
  const [confirmClearBookmarks, setConfirmClearBookmarks] = useState(false);

  // Connectivity & Cross-tab sync state
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const isOnline = browserOnline && !simulatedOffline;

  const [syncLog, setSyncLog] = useState<CrossTabSyncEventMeta[]>([]);
  const [storageBytes, setStorageBytes] = useState(() => storage.getStorageByteUsage());

  const refreshByteUsage = useCallback(() => {
    setStorageBytes(storage.getStorageByteUsage());
  }, [storage]);

  // Listen to browser online/offline events
  useEffect(() => {
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Subscribe to cross-tab localStorage synchronization
  useEffect(() => {
    const appendLog = (meta: CrossTabSyncEventMeta) => {
      setSyncLog((prev) => [meta, ...prev].slice(0, 20));
      refreshByteUsage();
    };

    const unsubscribe = subscribeCrossTabSync({
      onFiltersSync: (nextFilters, meta) => {
        setFilters(nextFilters);
        appendLog(meta);
      },
      onBookmarksSync: (nextBookmarks, meta) => {
        setBookmarks(nextBookmarks);
        appendLog(meta);
      },
      onLoansSync: (nextLoans, meta) => {
        setLoans(nextLoans);
        appendLog(meta);
      },
      onCustomBooksSync: (nextCustomBooks, meta) => {
        setCustomBooks(nextCustomBooks);
        appendLog(meta);
      },
      onOfflineQueueSync: (nextQueue, meta) => {
        setOfflineQueue(nextQueue);
        appendLog(meta);
      },
      onStorageCleared: (meta) => {
        appendLog(meta);
        setNotice({
          tone: 'info',
          message: 'Persisted library state was cleared in another browser tab.',
        });
      },
      onSyncWarning: (message) => {
        setNotice({ tone: 'warning', message });
      },
    });

    return unsubscribe;
  }, [refreshByteUsage]);

  const queueMutationIfOffline = useCallback(
    (
      type: OfflineAction['type'],
      label: string,
      targetId?: string,
      payload: Record<string, unknown> = {},
    ) => {
      if (isOnline) return;
      setOfflineQueue((prevQueue) => {
        const outcome = enqueueOfflineAction(prevQueue, {
          type,
          targetId,
          label,
          payload,
          tabId,
        });
        if (!outcome.ok) {
          setNotice({ tone: 'error', message: outcome.error ?? 'Offline queue limit reached.' });
          return prevQueue;
        }
        const writeRes = storage.saveOfflineQueue(outcome.queue);
        if (!writeRes.ok && writeRes.error) {
          setNotice({ tone: 'error', message: writeRes.error });
        }
        refreshByteUsage();
        return outcome.queue;
      });
    },
    [isOnline, refreshByteUsage, storage, tabId],
  );

  const handleFlushQueue = useCallback(async () => {
    if (!isOnline) {
      setNotice({
        tone: 'warning',
        message: 'Cannot flush offline queue while offline. Reconnect or exit offline simulation first.',
      });
      return;
    }

    const pendingCount = offlineQueue.filter((a) => a.status === 'pending').length;
    if (pendingCount === 0) return;

    const outcome = await flushOfflineQueue(offlineQueue, async () => true);
    setOfflineQueue(outcome.queue);
    const writeRes = storage.saveOfflineQueue(outcome.queue);
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    } else {
      setNotice({
        tone: 'info',
        message: `Synchronized ${outcome.flushedCount} queued offline ${
          outcome.flushedCount === 1 ? 'action' : 'actions'
        }.`,
      });
    }
    refreshByteUsage();
  }, [isOnline, offlineQueue, refreshByteUsage, storage]);

  // Auto-flush queued actions when transitioning back online
  const prevOnlineRef = useRef(isOnline);
  useEffect(() => {
    const wasOnline = prevOnlineRef.current;
    prevOnlineRef.current = isOnline;
    if (!wasOnline && isOnline) {
      const pending = offlineQueue.some((a) => a.status === 'pending');
      if (pending) {
        void handleFlushQueue();
      }
    }
  }, [isOnline, offlineQueue, handleFlushQueue]);

  // Derived collections
  const allBooks = useMemo(() => [...customBooks, ...INITIAL_BOOKS], [customBooks]);
  const bookmarkedIds = useMemo(() => new Set(bookmarks.map((b) => b.id)), [bookmarks]);
  const loanedIds = useMemo(() => new Set(loans.map((l) => l.id)), [loans]);

  const filteredBooks = useMemo(
    () => filterAndSortBooks(allBooks, persistedSearch, filters, bookmarkedIds, loanedIds),
    [allBooks, persistedSearch, filters, bookmarkedIds, loanedIds],
  );

  const bookmarkedBooks = useMemo(
    () =>
      filterAndSortBooks(
        allBooks,
        persistedSearch,
        { ...filters, bookmarkedOnly: true },
        bookmarkedIds,
        loanedIds,
      ),
    [allBooks, persistedSearch, filters, bookmarkedIds, loanedIds],
  );

  const pendingQueueCount = useMemo(
    () => offlineQueue.filter((a) => a.status === 'pending').length,
    [offlineQueue],
  );

  // Handlers
  const handleSearchChange = (rawValue: string) => {
    setSearchInput(rawValue);
    const check = validateSearchQuery(rawValue);
    if (!check.valid) {
      setSearchValidationError(check.error ?? 'Invalid search input.');
      // Still persist the safely truncated/sanitized query so reload restores valid state
      setPersistedSearch(check.value);
      const writeRes = storage.saveSearchQuery(check.value);
      if (!writeRes.ok && writeRes.error) {
        setNotice({ tone: 'error', message: writeRes.error });
      }
      refreshByteUsage();
      return;
    }

    setSearchValidationError(null);
    setPersistedSearch(check.value);
    const writeRes = storage.saveSearchQuery(check.value);
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    }
    refreshByteUsage();
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setPersistedSearch('');
    setSearchValidationError(null);
    const writeRes = storage.saveSearchQuery('');
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    }
    refreshByteUsage();
  };

  const updateFilters = (patch: Partial<FilterState>) => {
    const next: FilterState = { ...filters, ...patch };
    setFilters(next);
    const writeRes = storage.saveFilters(next);
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    }
    refreshByteUsage();
  };

  const handleResetFilters = () => {
    const defaults = { ...STORAGE_CONFIG.defaults.filters };
    setFilters(defaults);
    const writeRes = storage.saveFilters(defaults);
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    }
    queueMutationIfOffline('FILTERS_RESET', 'Reset catalog filters to defaults', undefined, defaults);
    refreshByteUsage();
  };

  const handleToggleBookmark = (book: Book) => {
    const idCheck = validateBookId(book.id);
    if (!idCheck.valid) {
      setNotice({ tone: 'error', message: idCheck.error ?? 'Invalid book identifier.' });
      return;
    }

    const exists = bookmarks.some((b) => b.id === book.id);
    if (exists) {
      const next = bookmarks.filter((b) => b.id !== book.id);
      setBookmarks(next);
      const writeRes = storage.saveBookmarks(next);
      if (!writeRes.ok && writeRes.error) {
        setNotice({ tone: 'error', message: writeRes.error });
      }
      queueMutationIfOffline('BOOKMARK_REMOVE', `Removed bookmark: ${book.title}`, book.id);
      refreshByteUsage();
      return;
    }

    if (bookmarks.length >= STORAGE_CONFIG.limits.maxBookmarks) {
      setNotice({
        tone: 'error',
        message: `Bookmark limit of ${STORAGE_CONFIG.limits.maxBookmarks} volumes reached. Remove a bookmark before adding another.`,
      });
      return;
    }

    const next = [...bookmarks, { id: book.id, addedAt: new Date().toISOString() }];
    setBookmarks(next);
    const writeRes = storage.saveBookmarks(next);
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    }
    queueMutationIfOffline('BOOKMARK_ADD', `Bookmarked: ${book.title}`, book.id);
    refreshByteUsage();
  };

  const handleClearBookmarks = () => {
    setBookmarks([]);
    setConfirmClearBookmarks(false);
    const writeRes = storage.saveBookmarks([]);
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    }
    queueMutationIfOffline('BOOKMARKS_CLEAR', 'Cleared all bookmarked volumes');
    refreshByteUsage();
  };

  const handleToggleLoan = (book: Book) => {
    const isCheckedOut = loans.some((l) => l.id === book.id);
    const next = isCheckedOut
      ? loans.filter((l) => l.id !== book.id)
      : [...loans, { id: book.id, borrowedAt: new Date().toISOString() }];

    setLoans(next);
    const writeRes = storage.saveLoans(next);
    if (!writeRes.ok && writeRes.error) {
      setNotice({ tone: 'error', message: writeRes.error });
    }

    queueMutationIfOffline(
      isCheckedOut ? 'LOAN_RETURN' : 'LOAN_CHECKOUT',
      `${isCheckedOut ? 'Returned' : 'Checked out'}: ${book.title}`,
      book.id,
    );
    refreshByteUsage();
  };

  const handleAddBook = (draft: Omit<Book, 'id' | 'isCustom'>): { ok: boolean; error?: string } => {
    if (customBooks.length >= STORAGE_CONFIG.limits.maxCustomBooks) {
      return {
        ok: false,
        error: `Custom catalog limit of ${STORAGE_CONFIG.limits.maxCustomBooks} volumes reached.`,
      };
    }

    const id = `bk-custom-${Date.now().toString(36)}`;
    const newBook: Book = { id, ...draft, isCustom: true };
    const next = [newBook, ...customBooks];
    const writeRes = storage.saveCustomBooks(next);
    if (!writeRes.ok) {
      return { ok: false, error: writeRes.error ?? 'Failed to save new volume to localStorage.' };
    }

    setCustomBooks(next);
    queueMutationIfOffline('BOOK_ADD', `Added volume: ${newBook.title}`, newBook.id, {
      title: newBook.title,
      isbn: newBook.isbn,
    });
    setNotice({ tone: 'info', message: `Added "${newBook.title}" to the library catalog.` });
    refreshByteUsage();
    return { ok: true };
  };

  const handleSimulateLegacyMigration = (version: 1 | 2) => {
    const local = resolveSafeStorage('localStorage');
    const session = resolveSafeStorage('sessionStorage');
    if (!local || !session) {
      setNotice({ tone: 'error', message: 'Browser storage is unavailable in this environment.' });
      return;
    }

    if (version === 1) {
      // Remove v3 keys and write legacy v1 keys
      local.removeItem(STORAGE_CONFIG.namespaces.localStorage.filters);
      local.removeItem(STORAGE_CONFIG.namespaces.localStorage.bookmarks);
      session.removeItem(STORAGE_CONFIG.namespaces.sessionStorage.searchQuery);

      local.setItem(
        'library_filters',
        JSON.stringify({ category: 'Computer Science', sortBy: 'newest', onlySaved: false }),
      );
      local.setItem('library_bookmarks', JSON.stringify(['bk-ddia', 'bk-sicp']));
      session.setItem('library_search', 'Kleppmann');
    } else {
      local.setItem(
        STORAGE_CONFIG.namespaces.localStorage.filters,
        JSON.stringify({
          version: 2,
          genre: 'Architecture',
          sort: 'year-asc',
          bookmarkedOnly: false,
        }),
      );
      local.setItem(
        STORAGE_CONFIG.namespaces.localStorage.bookmarks,
        JSON.stringify({ version: 2, bookmarks: ['bk-pattern-lang', 'bk-delirious-ny'] }),
      );
      session.setItem(
        STORAGE_CONFIG.namespaces.sessionStorage.searchQuery,
        JSON.stringify({ version: 2, query: 'Alexander' }),
      );
    }

    const migratedFilters = storage.loadFilters();
    const migratedBookmarks = storage.loadBookmarks();
    const migratedSearch = storage.loadSearchQuery();

    setFilters(migratedFilters.data);
    setBookmarks(migratedBookmarks.data);
    setSearchInput(migratedSearch.data);
    setPersistedSearch(migratedSearch.data);
    refreshByteUsage();

    setNotice({
      tone: 'info',
      message: `Executed live schema v${version} → v${STORAGE_CONFIG.schemaVersion} migration across filters, bookmarks, and session search.`,
    });
  };

  const handleSimulateCorruptRecovery = () => {
    const local = resolveSafeStorage('localStorage');
    const session = resolveSafeStorage('sessionStorage');
    if (!local || !session) {
      setNotice({ tone: 'error', message: 'Browser storage is unavailable.' });
      return;
    }

    local.setItem(STORAGE_CONFIG.namespaces.localStorage.filters, '{corrupt_json:::');
    session.setItem(STORAGE_CONFIG.namespaces.sessionStorage.searchQuery, '{{{bad');

    const recoveredFilters = storage.loadFilters();
    const recoveredSearch = storage.loadSearchQuery();

    setFilters(recoveredFilters.data);
    setSearchInput(recoveredSearch.data);
    setPersistedSearch(recoveredSearch.data);
    refreshByteUsage();

    setNotice({
      tone: 'warning',
      message:
        recoveredFilters.error ??
        'Corrupt JSON detected and safely recovered to configuration defaults without crashing.',
    });
  };

  const handleResetAllStorage = () => {
    const defaults = { ...STORAGE_CONFIG.defaults.filters };
    setFilters(defaults);
    setBookmarks([]);
    setLoans([]);
    setCustomBooks([]);
    setOfflineQueue([]);
    setSearchInput('');
    setPersistedSearch('');
    setSearchValidationError(null);

    storage.saveFilters(defaults);
    storage.saveBookmarks([]);
    storage.saveLoans([]);
    storage.saveCustomBooks([]);
    storage.saveOfflineQueue([]);
    storage.saveSearchQuery('');
    refreshByteUsage();

    setNotice({ tone: 'info', message: 'All localStorage and sessionStorage state reset to defaults.' });
  };

  const hasActiveFilters =
    filters.genre !== STORAGE_CONFIG.defaults.filters.genre ||
    filters.sort !== STORAGE_CONFIG.defaults.filters.sort ||
    filters.bookmarkedOnly !== STORAGE_CONFIG.defaults.filters.bookmarkedOnly ||
    filters.availability !== STORAGE_CONFIG.defaults.filters.availability;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-sm"
          >
            Athenaeum
          </button>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                activeTab === 'catalog'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookmarks')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                activeTab === 'bookmarks'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Bookmarks ({bookmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('queue')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                activeTab === 'queue'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Offline Queue ({pendingQueueCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sync')}
              className={`py-5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 ${
                activeTab === 'sync'
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Sync & Schema
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            >
              Add Volume
            </button>
          </div>
        </div>

        {/* Mobile Secondary Nav */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-100 px-6 flex items-center gap-5 overflow-x-auto"
        >
          {(
            [
              ['catalog', 'Catalog'],
              ['bookmarks', `Bookmarks (${bookmarks.length})`],
              ['queue', `Queue (${pendingQueueCount})`],
              ['sync', 'Sync & Schema'],
            ] as Array<[ActiveTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`py-3 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                activeTab === key
                  ? 'border-blue-700 text-slate-900'
                  : 'border-transparent text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-8 space-y-6">
        {/* Workspace Title & Summary Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {activeTab === 'catalog' && 'Collection Catalog'}
              {activeTab === 'bookmarks' && 'Bookmarked Volumes'}
              {activeTab === 'queue' && 'Offline Action Queue'}
              {activeTab === 'sync' && 'Storage, Sync & Migrations'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Persistent reading catalog backed by localStorage, sessionStorage search state, cross-tab sync, and offline action replay.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm shrink-0">
            <div>
              <span className="text-xs text-slate-500 block">Catalog</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {allBooks.length} titles
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Bookmarked</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {bookmarks.length} / {STORAGE_CONFIG.limits.maxBookmarks}
              </span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Pending Queue</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {pendingQueueCount}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSimulatedOffline((prev) => !prev)}
              aria-pressed={!isOnline}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                isOnline
                  ? 'bg-white border-slate-200 text-emerald-700 hover:bg-slate-50'
                  : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Online · Simulate Offline</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{browserOnline ? 'Simulated Offline · Go Online' : 'Browser Offline'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Dismissible System / Storage / Migration Notice */}
        {notice && (
          <div
            role="status"
            className={`flex items-start justify-between gap-4 p-4 rounded-lg border text-sm ${
              notice.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : notice.tone === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {notice.tone === 'info' ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              )}
              <span>{notice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded hover:bg-black/5 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {(activeTab === 'catalog' || activeTab === 'bookmarks') && (
          <>
            {/* Search & Filter Toolbar */}
            <section
              aria-label="Catalog search and filters"
              className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
            >
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                {/* Search Input (sessionStorage) */}
                <div className="lg:col-span-5">
                  <label htmlFor="catalog-search" className="block text-xs font-medium text-slate-700 mb-1">
                    Search Catalog (sessionStorage)
                  </label>
                  <div className="relative flex items-center">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="catalog-search"
                      type="text"
                      value={searchInput}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      placeholder="Title, author, ISBN, or call number..."
                      aria-invalid={Boolean(searchValidationError)}
                      aria-describedby={searchValidationError ? 'search-validation-error' : undefined}
                      className={`w-full min-h-[40px] pl-9 pr-24 py-2 text-sm bg-white border rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                        searchValidationError
                          ? 'border-red-400 focus:ring-red-600'
                          : 'border-slate-200 focus:ring-blue-700'
                      }`}
                    />
                    <div className="absolute right-2 flex items-center gap-1.5">
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          searchInput.length > STORAGE_CONFIG.limits.maxSearchLength
                            ? 'text-red-700 font-semibold'
                            : 'text-slate-400'
                        }`}
                      >
                        {searchInput.length}/{STORAGE_CONFIG.limits.maxSearchLength}
                      </span>
                      {searchInput.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearSearch}
                          aria-label="Clear search query"
                          className="p-1 text-slate-500 hover:text-slate-900 rounded"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Genre Filter (localStorage) */}
                <div className="lg:col-span-3">
                  <label htmlFor="genre-filter" className="block text-xs font-medium text-slate-700 mb-1">
                    Genre (localStorage)
                  </label>
                  <select
                    id="genre-filter"
                    value={filters.genre}
                    onChange={(e) => updateFilters({ genre: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  >
                    {STORAGE_CONFIG.limits.allowedGenres.map((genre) => (
                      <option key={genre} value={genre}>
                        {genre === 'All' ? 'All Genres' : genre}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Sort Order (localStorage) */}
                <div className="lg:col-span-2">
                  <label htmlFor="sort-order" className="block text-xs font-medium text-slate-700 mb-1">
                    Sort By
                  </label>
                  <select
                    id="sort-order"
                    value={filters.sort}
                    onChange={(e) => updateFilters({ sort: e.target.value as SortOption })}
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  >
                    {STORAGE_CONFIG.limits.allowedSorts.map((sort) => (
                      <option key={sort} value={sort}>
                        {SORT_LABELS[sort]}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Availability Filter */}
                <div className="lg:col-span-2">
                  <label htmlFor="availability-filter" className="block text-xs font-medium text-slate-700 mb-1">
                    Availability
                  </label>
                  <select
                    id="availability-filter"
                    value={filters.availability}
                    onChange={(e) =>
                      updateFilters({ availability: e.target.value as AvailabilityFilter })
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700"
                  >
                    <option value="all">All Statuses</option>
                    <option value="available">Available Only</option>
                    <option value="checked-out">Checked Out</option>
                  </select>
                </div>
              </div>

              {searchValidationError && (
                <div
                  id="search-validation-error"
                  role="alert"
                  className="flex items-center gap-2 text-xs font-medium text-red-700"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{searchValidationError}</span>
                </div>
              )}

              {/* Bottom filter actions row */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  {activeTab === 'catalog' && (
                    <button
                      type="button"
                      onClick={() => updateFilters({ bookmarkedOnly: !filters.bookmarkedOnly })}
                      aria-pressed={filters.bookmarkedOnly}
                      className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                        filters.bookmarkedOnly
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Bookmark
                        className="w-3.5 h-3.5"
                        fill={filters.bookmarkedOnly ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                      <span>Bookmarked Only ({bookmarks.length})</span>
                    </button>
                  )}

                  <span className="text-xs text-slate-500 font-mono tabular-nums px-1">
                    Showing {activeTab === 'bookmarks' ? bookmarkedBooks.length : filteredBooks.length} of{' '}
                    {allBooks.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {searchInput.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className="min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                    >
                      Clear Search
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetFilters}
                    disabled={!hasActiveFilters}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reset Filters</span>
                  </button>

                  {activeTab === 'bookmarks' && bookmarks.length > 0 && (
                    confirmClearBookmarks ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleClearBookmarks}
                          className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-red-700 rounded-md hover:bg-red-800 whitespace-nowrap"
                        >
                          Confirm Clear All
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearBookmarks(false)}
                          className="min-h-[40px] px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearBookmarks(true)}
                        className="min-h-[40px] px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap"
                      >
                        Clear All Bookmarks
                      </button>
                    )
                  )}
                </div>
              </div>
            </section>

            {/* Catalog / Bookmarks Grid */}
            {(() => {
              const displayedBooks = activeTab === 'bookmarks' ? bookmarkedBooks : filteredBooks;

              if (displayedBooks.length === 0) {
                return (
                  <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
                    <h2 className="text-base font-semibold text-slate-900">
                      {activeTab === 'bookmarks' && bookmarks.length === 0
                        ? 'No bookmarked volumes yet'
                        : 'No matching volumes found'}
                    </h2>
                    <p className="text-sm text-slate-600 mt-1 max-w-md mx-auto">
                      {activeTab === 'bookmarks' && bookmarks.length === 0
                        ? 'Bookmark any title in the Catalog to keep a persistent reading list across reloads and browser tabs.'
                        : 'Adjust your search query or reset active genre, availability, and bookmark filters.'}
                    </p>
                    <div className="flex items-center justify-center gap-3 mt-5">
                      {activeTab === 'bookmarks' && bookmarks.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('catalog')}
                          className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
                        >
                          Browse Catalog
                        </button>
                      ) : (
                        <>
                          {searchInput.length > 0 && (
                            <button
                              type="button"
                              onClick={handleClearSearch}
                              className="min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
                            >
                              Clear Search
                            </button>
                          )}
                          {hasActiveFilters && (
                            <button
                              type="button"
                              onClick={handleResetFilters}
                              className="min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 whitespace-nowrap"
                            >
                              Reset Filters
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <section
                  aria-label={activeTab === 'bookmarks' ? 'Bookmarked volumes' : 'Library catalog'}
                  className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5"
                >
                  {displayedBooks.map((book) => (
                    <BookCard
                      key={book.id}
                      book={book}
                      isBookmarked={bookmarkedIds.has(book.id)}
                      isCheckedOut={loanedIds.has(book.id)}
                      onToggleBookmark={handleToggleBookmark}
                      onToggleLoan={handleToggleLoan}
                    />
                  ))}
                </section>
              );
            })()}
          </>
        )}

        {activeTab === 'queue' && (
          <OfflineQueuePanel
            queue={offlineQueue}
            isOnline={isOnline}
            maxItems={STORAGE_CONFIG.limits.maxOfflineQueueItems}
            onFlushQueue={() => void handleFlushQueue()}
            onClearSynced={() => {
              const next = offlineQueue.filter((a) => a.status === 'pending');
              setOfflineQueue(next);
              storage.saveOfflineQueue(next);
              refreshByteUsage();
            }}
            onClearAll={() => {
              setOfflineQueue([]);
              storage.saveOfflineQueue([]);
              refreshByteUsage();
            }}
            onToggleSimulatedOffline={() => setSimulatedOffline((prev) => !prev)}
            simulatedOffline={simulatedOffline}
          />
        )}

        {activeTab === 'sync' && (
          <SyncSchemaPanel
            tabId={tabId}
            localBytes={storageBytes.localBytes}
            sessionBytes={storageBytes.sessionBytes}
            syncLog={syncLog}
            onSimulateLegacyMigration={handleSimulateLegacyMigration}
            onSimulateCorruptRecovery={handleSimulateCorruptRecovery}
            onResetAllStorage={handleResetAllStorage}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>Athenaeum Library Management System · Schema v{STORAGE_CONFIG.schemaVersion}</span>
          <span>
            Filters & Bookmarks in localStorage · Active Search in sessionStorage
          </span>
        </div>
      </footer>

      <AddBookModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAddBook={handleAddBook}
      />
    </div>
  );
}
