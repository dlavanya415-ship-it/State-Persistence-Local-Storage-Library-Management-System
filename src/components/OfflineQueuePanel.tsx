import { CheckCircle2, Clock, RefreshCw, Trash2, WifiOff } from 'lucide-react';
import type { OfflineAction } from '../types/library.ts';

interface OfflineQueuePanelProps {
  queue: OfflineAction[];
  isOnline: boolean;
  maxItems: number;
  onFlushQueue: () => void;
  onClearSynced: () => void;
  onClearAll: () => void;
  onToggleSimulatedOffline: () => void;
  simulatedOffline: boolean;
}

export function OfflineQueuePanel({
  queue,
  isOnline,
  maxItems,
  onFlushQueue,
  onClearSynced,
  onClearAll,
  onToggleSimulatedOffline,
  simulatedOffline,
}: OfflineQueuePanelProps) {
  const pendingCount = queue.filter((item) => item.status === 'pending').length;
  const syncedCount = queue.length - pendingCount;

  return (
    <section aria-labelledby="offline-queue-heading" className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 id="offline-queue-heading" className="text-lg font-semibold text-slate-900">
              Offline Action Queue
            </h2>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Mutations performed while offline are validated, persisted in localStorage, and queued for deterministic replay once connectivity returns.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onToggleSimulatedOffline}
              className={`inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                simulatedOffline
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{simulatedOffline ? 'Exit Offline Simulation' : 'Simulate Offline Mode'}</span>
            </button>

            <button
              type="button"
              onClick={onFlushQueue}
              disabled={!isOnline || pendingCount === 0}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Flush Pending ({pendingCount})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-b border-slate-100 text-sm">
          <div>
            <div className="text-xs text-slate-500">Pending Actions</div>
            <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {pendingCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Synced History</div>
            <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {syncedCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Queue Capacity</div>
            <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {queue.length} / {maxItems}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-4">
          <p className="text-xs text-slate-500">
            {!isOnline
              ? 'Connection is offline. Toggle bookmarks, loans, or add volumes in the catalog to append actions here.'
              : pendingCount > 0
                ? 'Connection is online. Click Flush Pending to replay queued actions.'
                : 'All queued actions are synchronized.'}
          </p>

          <div className="flex items-center gap-2 shrink-0">
            {syncedCount > 0 && (
              <button
                type="button"
                onClick={onClearSynced}
                className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                Clear Synced
              </button>
            )}
            {queue.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear Log</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-900">No offline actions logged</p>
          <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
            Enable Simulate Offline Mode and toggle a bookmark or check out a volume in the Catalog to observe persistent offline action logging.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Details</th>
                  <th className="py-3 px-4">Origin Tab</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {[...queue].reverse().map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                      {item.type}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{item.label}</td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {item.tabId}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center justify-end gap-1.5 text-xs font-medium ${
                          item.status === 'synced' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'synced' ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Synced</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Pending</span>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
