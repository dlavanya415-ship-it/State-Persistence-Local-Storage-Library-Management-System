# Athenaeum Catalog — Library Management System

A responsive Library Management System built with React, TypeScript, and Vite featuring externalized storage configuration, strict input validation, versioned schema migrations, real-time cross-tab synchronization, and an offline action queue.

## Key Capabilities

- **Dual-Tier Browser Persistence**
  - **`localStorage`**: Persists catalog filters (genre, sort order, availability, bookmarked-only), bookmarked volumes, checked-out loans, custom added volumes, and the offline action queue.
  - **`sessionStorage`**: Persists the active search query per browser tab so reloads restore your lookup without leaking across tabs.
- **Externalized Configuration (`config/storage.config.json`)**
  - Storage key namespaces, legacy migration keys, input length/count/byte limits, allowed genres/sorts, and default states are defined outside application code.
- **Up-Front Validation & Resilient Error Handling**
  - Validates empty inputs, oversized strings/lists, control characters, and wrong-type values before persisting.
  - Gracefully handles disabled browser storage, `SecurityError`, `QuotaExceededError`, serialized byte limits, and corrupt JSON.
- **Versioned Schema Migrations (`v1` → `v2` → `v3`)**
  - Automatically upgrades legacy v1/v2 payloads and legacy storage keys on load or cross-tab sync, with safe fallbacks for unrecognized or corrupt structures.
- **Cross-Tab Synchronization**
  - Listens to browser `storage` events so bookmarking, filtering, checking out books, or clearing storage in one tab updates other open tabs immediately.
- **Offline Action Queue**
  - Detects browser offline status (and includes an interactive **Simulate Offline Mode** toggle) to log mutations into a persisted queue while offline and flush them sequentially when back online.

## Project Structure

```text
├── config/
│   └── storage.config.json       # Externalized namespaces, limits, and defaults
├── src/
│   ├── components/               # BookCard, AddBookModal, OfflineQueuePanel, SyncSchemaPanel
│   ├── data/books.ts             # Curated catalog dataset
│   ├── lib/
│   │   ├── catalog.ts            # Pure filtering & sorting
│   │   ├── config.ts             # Config loader & runtime validator
│   │   ├── crossTabSync.ts       # Cross-tab storage event listener
│   │   ├── migrations.ts         # v1 -> v2 -> v3 schema migration pipeline
│   │   ├── offlineQueue.ts       # Offline action queue & FIFO flush
│   │   ├── storageEngine.ts      # Safe localStorage/sessionStorage wrapper
│   │   └── validation.ts         # Up-front input & payload validators
│   ├── types/library.ts          # TypeScript interfaces
│   └── App.tsx                   # Responsive Library Management UI
├── tests/
│   ├── validation.test.ts        # Empty, very large, and wrong-type edge-case tests
│   ├── migrations_storage.test.ts# Schema migration, corrupt JSON & quota tests
│   └── sync_and_queue.test.ts    # Cross-tab sync, offline queue & catalog tests
├── .github/workflows/tests.yml   # GitHub Actions CI on every push
└── DESIGN_NOTES.md               # Architecture and design rationale
```

## Getting Started

```bash
# Install dependencies
npm install

# Run the development server (port 3000)
npm run dev

# Run TypeScript type checking
npm run lint

# Run unit and edge-case tests
npm test

# Build for production
npm run build
```

## Automated Testing & CI

The test suite uses Node's built-in test runner via `tsx --test` and covers:
1. **Empty inputs** (empty/whitespace search queries, blank book IDs, empty lists, missing required fields).
2. **Very large inputs** (exceeding `maxSearchLength`, `maxItemIdLength`, `maxBookmarks`, `maxOfflineQueueItems`, and `maxSerializedBytes`).
3. **Wrong-type inputs** (primitives, `null`, `undefined`, mismatched objects/arrays, invalid field types).
4. **Storage fault tolerance, schema migrations, cross-tab synchronization, and offline queue replay**.

Every push triggers `.github/workflows/tests.yml` to run `npm run lint`, `npm test`, and `npm run build`.
