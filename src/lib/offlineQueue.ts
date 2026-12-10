import { STORAGE_CONFIG } from './config.ts';
import { validateOfflineAction } from './validation.ts';
import type { OfflineAction, OfflineActionType, StorageConfig } from '../types/library.ts';

export interface CreateActionInput {
  type: OfflineActionType;
  targetId?: string;
  label: string;
  payload?: Record<string, unknown>;
  tabId: string;
}

export interface EnqueueOutcome {
  ok: boolean;
  queue: OfflineAction[];
  action?: OfflineAction;
  error?: string;
  code?: 'INVALID_ACTION' | 'QUEUE_FULL';
}

export interface FlushOutcome {
  flushedCount: number;
  failedCount: number;
  queue: OfflineAction[];
  errors: string[];
}

function makeActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `act-${crypto.randomUUID().slice(0, 12)}`;
  }
  return `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function buildOfflineAction(
  input: CreateActionInput,
  config: StorageConfig = STORAGE_CONFIG,
): OfflineAction | null {
  const candidate: OfflineAction = {
    id: makeActionId(),
    type: input.type,
    targetId: input.targetId,
    label: input.label,
    payload: input.payload ?? {},
    createdAt: new Date().toISOString(),
    tabId: input.tabId,
    status: 'pending',
  };
  const check = validateOfflineAction(candidate, config);
  return check.valid ? check.value : null;
}

export function enqueueOfflineAction(
  currentQueue: OfflineAction[],
  input: CreateActionInput,
  config: StorageConfig = STORAGE_CONFIG,
): EnqueueOutcome {
  const action = buildOfflineAction(input, config);
  if (!action) {
    return {
      ok: false,
      queue: currentQueue,
      error: 'Unable to queue action: action metadata failed validation.',
      code: 'INVALID_ACTION',
    };
  }

  const pendingCount = currentQueue.filter((item) => item.status === 'pending').length;
  if (pendingCount >= config.limits.maxOfflineQueueItems) {
    return {
      ok: false,
      queue: currentQueue,
      error: `Offline queue is full (${config.limits.maxOfflineQueueItems} pending actions). Reconnect and flush the queue before adding more.`,
      code: 'QUEUE_FULL',
    };
  }

  // Keep total stored entries (pending + synced audit history) bounded by maxOfflineQueueItems
  let nextQueue = [...currentQueue, action];
  if (nextQueue.length > config.limits.maxOfflineQueueItems) {
    // Drop oldest synced items first so pending actions are preserved
    const firstSyncedIdx = nextQueue.findIndex((item) => item.status === 'synced');
    if (firstSyncedIdx !== -1) {
      nextQueue.splice(firstSyncedIdx, 1);
    } else {
      nextQueue = nextQueue.slice(-config.limits.maxOfflineQueueItems);
    }
  }

  return {
    ok: true,
    queue: nextQueue,
    action,
  };
}

export async function flushOfflineQueue(
  currentQueue: OfflineAction[],
  executor: (action: OfflineAction) => Promise<boolean> | boolean,
): Promise<FlushOutcome> {
  let flushedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];
  const nextQueue: OfflineAction[] = [];

  for (const item of currentQueue) {
    if (item.status === 'synced') {
      nextQueue.push(item);
      continue;
    }

    try {
      const ok = await executor(item);
      if (ok) {
        flushedCount += 1;
        nextQueue.push({ ...item, status: 'synced' });
      } else {
        failedCount += 1;
        errors.push(`Action "${item.label}" could not be synchronized.`);
        nextQueue.push(item);
      }
    } catch (err) {
      failedCount += 1;
      errors.push(
        `Action "${item.label}" failed: ${err instanceof Error ? err.message : 'Unexpected sync error'}`,
      );
      nextQueue.push(item);
    }
  }

  return {
    flushedCount,
    failedCount,
    queue: nextQueue,
    errors,
  };
}
