# Design Notes — Athenaeum Library Management System

## 1. Storage Split Rationale (`localStorage` vs. `sessionStorage`)
- **Long-lived user state (`localStorage`)**: Genre/sort/availability/bookmark filters, bookmarked volumes, checked-out loan states, user-registered volumes, and the offline action queue persist across browser restarts and are shared across open tabs under the same origin.
- **Transient session state (`sessionStorage`)**: The active catalog search query is scoped to `sessionStorage` so refreshing a tab preserves the user's current lookup without polluting new tabs opened for separate tasks.

## 2. Externalized Configuration (`config/storage.config.json`)
All storage namespaces, legacy migration keys, input/payload limits (`maxSearchLength`, `maxBookmarks`, `maxOfflineQueueItems`, `maxSerializedBytes`), allowed enum values (`allowedGenres`, `allowedSorts`), and safe defaults live in `config/storage.config.json`. `src/lib/config.ts` validates and loads this configuration at startup, preventing magic constants inside UI or storage modules.

## 3. Up-Front Input Validation & Defensive Storage Handling
- **Input validation (`src/lib/validation.ts`)**: Every user and cross-tab input is validated before state mutation or persistence. Wrong-type values, ASCII control characters, empty identifiers, and oversized strings or arrays produce structured validation errors and safe fallbacks.
- **Byte-budget guard (`src/lib/storageEngine.ts`)**: `writeEnvelope` checks UTF-8 byte length against `limits.maxSerializedBytes` before calling `setItem`, preventing runaway storage writes and catching `QuotaExceededError` or `SecurityError` cleanly.
- **Corrupt JSON & unavailable storage**: Storage reads wrap `getItem` and `JSON.parse` in `try/catch`. When storage is disabled (private browsing/SSR) or contains corrupt JSON, the app restores defaults and surfaces a clear inline notice.

## 4. Versioned Schema Migrations (v1 → v2 → v3)
`src/lib/migrations.ts` upgrades legacy persisted payloads deterministically without losing user data:
- **v1**: Legacy unversioned shapes (`library_filters` with `{ category, sortBy, onlySaved }`, bare `string[]` bookmarks, plain string `library_search`).
- **v2**: Early versioned envelopes (`{ version: 2, ... }`) before availability filters and per-bookmark timestamps were introduced.
- **v3 (current)**: Explicit `{ schemaVersion: 3, ..., updatedAt }` envelopes.
Unsupported future versions (`schemaVersion > 3`) or non-integer versions trigger a safe fallback to defaults with diagnostic warnings. Once migrated from a legacy key, the upgraded v3 payload is written to the current namespace and the legacy key is removed.

## 5. Cross-Tab Synchronization (`src/lib/crossTabSync.ts`)
The app subscribes to `window`'s `storage` event for `localStorage` keys:
- Incoming payloads from sibling tabs are parsed safely, run through the same v1–v3 migration and validation pipeline, and applied to React state.
- `sessionStorage` events are ignored, `newValue === null` resets the affected slice, and `key === null` (`localStorage.clear()`) resets all persisted state.
- Corrupt cross-tab payloads emit a warning without overwriting valid local state.

## 6. Offline Action Queue (`src/lib/offlineQueue.ts`)
When `navigator.onLine` is `false` or **Simulate Offline Mode** is enabled:
- Mutations (bookmark toggles, loan checkouts/returns, new volumes, filter resets) update local state immediately and append a validated `OfflineAction` entry (`status: "pending"`) to `athenaeum:v3:offlineQueue` in `localStorage`.
- Queue size is strictly bounded by `limits.maxOfflineQueueItems` (100). When capacity is reached, synced audit entries are trimmed first, and if full of pending actions, new enqueues return a clear error.
- When connectivity returns (or the user clicks **Flush Pending**), pending actions are replayed sequentially in FIFO order and transitioned to `synced`.
