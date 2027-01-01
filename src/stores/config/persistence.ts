import {watch, type Ref} from 'vue';
import type {ConfigV6} from '../../core/config/types';
import {configRepository} from '../../core/config/repository';
import {watchConfigChanges} from '../../core/config/watch';
import {mergeConfigV6ThreeWay} from '../../core/config/localMerge';
import {measurePerformanceAsync} from '../../shared/utils/performance';

type ConfigPersistenceDeps = {
    config: Ref<ConfigV6>;
    isLoaded: Ref<boolean>;
    applyingExternal: Ref<boolean>;
    localRevision: Ref<number>;
    onSaveError?: (error: unknown) => void;
};

export const createConfigPersistence = ({
    config,
    isLoaded,
    applyingExternal,
    localRevision,
    onSaveError,
}: ConfigPersistenceDeps) => {
    let saveTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
    let saveQueue: Promise<void> = Promise.resolve();
    let committedSnapshot: ConfigV6 | null = null;
    let suppressNextWatch = 0;
    let externalChangeRun = 0;

    const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

    const valuesEqual = (left: unknown, right: unknown): boolean => {
        if (Object.is(left, right)) return true;
        if (Array.isArray(left) || Array.isArray(right)) {
            if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
            return left.every((item, index) => valuesEqual(item, right[index]));
        }
        if (left && right && typeof left === 'object' && typeof right === 'object') {
            const a = left as Record<string, unknown>;
            const b = right as Record<string, unknown>;
            const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
            return [...keys].every((key) => valuesEqual(a[key], b[key]));
        }
        return false;
    };

    const clearPendingSave = () => {
        if (!saveTimer) return;
        globalThis.clearTimeout(saveTimer);
        saveTimer = null;
    };

    const persistNow = (): Promise<boolean> => {
        if (!isLoaded.value) return Promise.resolve(false);
        clearPendingSave();

        const task = saveQueue.then(async () => {
            const revisionAtStart = localRevision.value;
            const candidate = cloneJson(config.value);
            const base = committedSnapshot ? cloneJson(committedSnapshot) : undefined;

            try {
                const saved = await measurePerformanceAsync('config.save', async () =>
                    await configRepository.save(candidate, {base})
                ) as ConfigV6;

                // A user may have edited the tab while storage I/O was in
                // flight. Rebase those edits on the exact snapshot that was
                // written instead of silently replacing them.
                const current = cloneJson(config.value);
                const unchangedDuringSave = revisionAtStart === localRevision.value
                    && valuesEqual(current, candidate);
                const rebased = unchangedDuringSave
                    ? saved
                    : mergeConfigV6ThreeWay(candidate, current, saved);

                committedSnapshot = cloneJson(saved);
                if (!valuesEqual(current, rebased)) {
                    suppressNextWatch += 1;
                    config.value = rebased;
                }
                if (!unchangedDuringSave && !valuesEqual(rebased, saved)) saveConfigDebounced();
                return true;
            } catch (e) {
                onSaveError?.(e);
                return false;
            }
        });

        // Keep the queue alive after a handled failure while returning the
        // actual result to callers that need to gate a backup operation.
        saveQueue = task.then(() => undefined, () => undefined);
        return task;
    };

    // An explicit restore must not union the imported layout with stale groups.
    // Commit first, then swap the UI and its baseline together on the same queue.
    const replaceFromBackup = (incoming: ConfigV6, portable = true): Promise<boolean> => {
        if (!isLoaded.value) return Promise.resolve(false);
        const next = cloneJson(incoming);
        clearPendingSave();
        externalChangeRun++;
        const task = saveQueue.then(async () => {
            try {
                const local = cloneJson(config.value.runtime);
                if (portable) next.runtime = local;
                // Runtime privileges are local, and must never follow an ID reused for another package.
                next.runtime.sandbox = local.sandbox;
                next.runtime.tileGrants = local.tileGrants;
                const types = new Map<string, string>();
                for (const group of next.layout) for (const tile of group.tiles) {
                    types.set(tile.id, types.has(tile.id) ? '' : tile.tileType);
                }
                for (const grants of [local.tileGrants?.grants,local.sandbox.grants]) {
                    if (!grants) continue;
                    for (const [key, grant] of Object.entries(grants)) {
                        if (types.get(grant.tileId) !== grant.tileType) delete grants[key];
                    }
                }
                const saved = await configRepository.save(next, {replace: true}) as ConfigV6;
                committedSnapshot = cloneJson(saved);
                localRevision.value++;
                suppressNextWatch++;
                config.value = saved;
                return true;
            } catch (error) {
                onSaveError?.(error);
                return false;
            }
        });
        saveQueue = task.then(() => undefined, () => undefined);
        return task;
    };

    const saveConfig = async () => {
        await persistNow();
    };

    const flushConfig = async () => await persistNow();

    const saveConfigDebounced = () => {
        clearPendingSave();
        saveTimer = globalThis.setTimeout(() => {
            void persistNow();
            saveTimer = null;
        }, 200);
    };

    // A tab can be suspended before the trailing settings change reaches the timer.
    const flushPending = () => {
        if (saveTimer !== null) void persistNow();
    };
    const onVisibility = () => {
        if (globalThis.document?.hidden) flushPending();
    };
    globalThis.document?.addEventListener?.('visibilitychange', onVisibility);
    globalThis.window?.addEventListener?.('pagehide', flushPending);

    const stopWatching = watch(
        config,
        () => {
            if (!isLoaded.value) return;
            if (suppressNextWatch > 0) {
                suppressNextWatch -= 1;
                return;
            }
            if (applyingExternal.value) return;

            localRevision.value += 1;
            saveConfigDebounced();
        },
        {deep: true}
    );

    const markCommittedConfig = (next: ConfigV6) => {
        committedSnapshot = cloneJson(next);
    };

    const reconcileFromStorage = async (): Promise<boolean> => {
        if (!isLoaded.value) return false;
        const runId = ++externalChangeRun;

        // Serialize reads with writes too. Merely awaiting the current queue
        // lets a later save overtake this read and turn its stale result into
        // an apparent remote edit that rolls back the newly committed data.
        const task = saveQueue.then(async () => {
            if (runId !== externalChangeRun || !isLoaded.value) return false;
            try {
                const remote = await configRepository.load();
                if (runId !== externalChangeRun || !isLoaded.value) return false;
                const current = cloneJson(config.value);
                const base = committedSnapshot;
                const isClean = !base || valuesEqual(current, base);
                const nextConfig = isClean
                    ? remote
                    : mergeConfigV6ThreeWay(base, current, remote);

                committedSnapshot = cloneJson(remote);
                if (valuesEqual(current, nextConfig)) return true;

                suppressNextWatch += 1;
                config.value = nextConfig;
                if (!isClean) saveConfigDebounced();
                return true;
            } catch (error) {
                if (import.meta.env.DEV) console.error('[VoidTab] external config sync failed', error);
                return false;
            }
        });
        saveQueue = task.then(() => undefined, () => undefined);
        return task;
    };

    const stopWatchingExternal = watchConfigChanges(async () => {
        await reconcileFromStorage();
    });

    const refreshConfig = async () => await reconcileFromStorage();

    const destroy = () => {
        globalThis.document?.removeEventListener?.('visibilitychange', onVisibility);
        globalThis.window?.removeEventListener?.('pagehide', flushPending);
        flushPending();
        stopWatching();
        stopWatchingExternal();
    };

    return {
        saveConfig,
        flushConfig,
        replaceFromBackup,
        refreshConfig,
        saveConfigDebounced,
        markCommittedConfig,
        destroy,
    };
};
