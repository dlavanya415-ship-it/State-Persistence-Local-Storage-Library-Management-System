import { Database, RefreshCcw, ShieldAlert } from 'lucide-react';
import { STORAGE_CONFIG } from '../lib/config.ts';
import type { CrossTabSyncEventMeta } from '../lib/crossTabSync.ts';

interface SyncSchemaPanelProps {
  tabId: string;
  localBytes: number;
  sessionBytes: number;
  syncLog: CrossTabSyncEventMeta[];
  onSimulateLegacyMigration: (version: 1 | 2) => void;
  onSimulateCorruptRecovery: () => void;
  onResetAllStorage: () => void;
}

export function SyncSchemaPanel({
  tabId,
  localBytes,
  sessionBytes,
  syncLog,
  onSimulateLegacyMigration,
  onSimulateCorruptRecovery,
  onResetAllStorage,
}: SyncSchemaPanelProps) {
  const maxBytes = STORAGE_CONFIG.limits.maxSerializedBytes;

  return (
    <section aria-labelledby="sync-schema-heading" className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 id="sync-schema-heading" className="text-lg font-semibold text-slate-900">
              Cross-Tab Synchronization & Schema Migrations
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Storage namespaces, payload limits, and versioned migration rules are loaded from{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                config/storage.config.json
              </code>
              . Open this catalog in a second browser tab and toggle a bookmark or filter to watch live cross-tab synchronization.
            </p>
          </div>

          <div className="text-xs font-mono text-slate-600 whitespace-nowrap shrink-0">
            Active Tab: <span className="text-slate-900 font-medium">{tabId}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 py-5 border-b border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Current Schema Version</div>
            <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              v{STORAGE_CONFIG.schemaVersion}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Migrates legacy v{STORAGE_CONFIG.supportedLegacyVersions.join(', v')}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">localStorage Usage</div>
            <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {localBytes} B
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
              Per-key limit: {maxBytes} B
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">sessionStorage Usage</div>
            <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {sessionBytes} B
            </div>
            <div className="text-xs text-slate-500 font-mono tabular-nums mt-1">
              Search max: {STORAGE_CONFIG.limits.maxSearchLength} chars
            </div>
          </div>
        </div>

        <div className="pt-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Configured Storage Namespaces</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
              <div className="font-medium text-slate-700">localStorage (Long-Lived)</div>
              <div className="font-mono text-slate-600">
                filters: {STORAGE_CONFIG.namespaces.localStorage.filters}
              </div>
              <div className="font-mono text-slate-600">
                bookmarks: {STORAGE_CONFIG.namespaces.localStorage.bookmarks}
              </div>
              <div className="font-mono text-slate-600">
                loans: {STORAGE_CONFIG.namespaces.localStorage.loans}
              </div>
              <div className="font-mono text-slate-600">
                offlineQueue: {STORAGE_CONFIG.namespaces.localStorage.offlineQueue}
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1.5">
              <div className="font-medium text-slate-700">sessionStorage (Transient Session)</div>
              <div className="font-mono text-slate-600">
                searchQuery: {STORAGE_CONFIG.namespaces.sessionStorage.searchQuery}
              </div>
              <div className="text-slate-500 pt-1">
                Legacy keys automatically upgraded:{' '}
                <span className="font-mono">
                  {STORAGE_CONFIG.namespaces.localStorage.legacyFilterKeys[0]},{' '}
                  {STORAGE_CONFIG.namespaces.localStorage.legacyBookmarkKeys[0]}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="flex items-center gap-2 mb-2">
            <Database className="w-4 h-4 text-slate-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">Schema Migration & Recovery Verification</h3>
          </div>
          <p className="text-sm text-slate-600 mb-4">
            Seed legacy v1/v2 formats or corrupt JSON into storage and run the live migration pipeline to verify non-destructive upgrades and safe fallbacks.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onSimulateLegacyMigration(1)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Test v1 → v3 Migration</span>
            </button>

            <button
              type="button"
              onClick={() => onSimulateLegacyMigration(2)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Test v2 → v3 Migration</span>
            </button>

            <button
              type="button"
              onClick={onSimulateCorruptRecovery}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Test Corrupt JSON Recovery</span>
            </button>

            <button
              type="button"
              onClick={onResetAllStorage}
              className="min-h-[40px] px-4 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap"
            >
              Reset All Persisted State
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Cross-Tab Storage Events Received</h3>
          <p className="text-xs text-slate-500 mb-4">
            Events appear here automatically when another open tab updates filters, bookmarks, loans, or the offline queue.
          </p>

          {syncLog.length === 0 ? (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-500">
              No cross-tab storage events received in this tab yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
              {syncLog.slice(0, 8).map((entry, index) => (
                <li
                  key={`${entry.receivedAt}-${index}`}
                  className="flex items-center justify-between gap-4 px-3 py-2.5 text-xs"
                >
                  <div className="text-slate-700">
                    <span className="font-medium">{entry.slice}</span>
                    {entry.reset ? ' cleared in sibling tab' : ' updated from sibling tab'}
                    {entry.migratedFrom && entry.migratedFrom < 3
                      ? ` (migrated v${entry.migratedFrom} → v3)`
                      : ''}
                  </div>
                  <span className="font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {new Date(entry.receivedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
