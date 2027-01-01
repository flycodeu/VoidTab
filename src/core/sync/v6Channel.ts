import type {ConfigV6} from '../config/types.ts';
import {preflightConfigForReader} from '../config/preflight.ts';
import {normalizeConfigV6, validateConfigForSaveV6} from '../config/v6.ts';
import {stripSensitiveConfigForSync} from '../config/sensitive.ts';
import {isV6SyncWriteAuthorized} from '../config/syncSchemaUpgrade.ts';
import type {TileInstallIntent, TileInstallRecord} from '../tiles/contracts.ts';
import {createRestoredTileInstallsFromIntents, createTileInstallIntents} from '../tiles/packageStore.ts';
import type {SyncFileOptions, SyncOpResult, SyncProfile} from './types.ts';
import {createSyncRecoveryRecords} from './recovery.ts';
import {compareRevisionStamp, mergeTilesByRevision, reconcileSiteMoves} from './revisionMerge.ts';

export const V6_CONFIG_VERSION = 6 as const;
export const V6_MIN_READER_VERSION = 6 as const;

export type ConfigV6SyncExport = Omit<ConfigV6, 'runtime' | 'tileInstalls'> & {
    minReaderVersion: typeof V6_MIN_READER_VERSION;
    tileInstallIntents?: Record<string, TileInstallIntent>;
    /**
     * Full locally authored custom tile package records (declarative / sandbox
     * code). Only present when the sending device opted in via
     * `sync.syncCustomTiles`. Receivers merge them into their local registry.
     */
    customTileInstalls?: Record<string, TileInstallRecord>;
};

/** Only external (user/official package) installs carry code worth syncing. */
function collectCustomTileInstalls(
    installs: Record<string, TileInstallRecord>,
): Record<string, TileInstallRecord> {
    const out: Record<string, TileInstallRecord> = {};
    for (const [id, install] of Object.entries(installs)) {
        if (typeof install?.tileType === 'string' && install.tileType.startsWith('external:')) {
            out[id] = install;
        }
    }
    return out;
}

function omitDeviceLocalSyncMetadata(profile: SyncProfile): SyncProfile {
    const copy: any = {...profile};
    delete copy.lastSyncedHash;
    delete copy.conflictState;
    delete copy.conflictSnapshot;
    delete copy.syncSchemaUpgradePending;
    delete copy.syncSchemaChannel;
    delete copy.syncCustomTiles;
    delete copy.recoveryRecords;
    return copy as SyncProfile;
}

/** `backup.json` -> `backup.v6.json`; a v6 filename is idempotent. */
export function getV6SiblingFilename(filename: string): string {
    const input = filename.trim();
    const fallback = 'voidtab-backup.json';
    const source = input || fallback;
    if (/\.v6\.json$/i.test(source)) return source;
    if (/\.json$/i.test(source)) return source.replace(/\.json$/i, '.v6.json');
    return `${source}.v6.json`;
}

export function getV6SiblingFileOptions(profile: SyncProfile): SyncFileOptions | undefined {
    if (profile.provider !== 'webdav') return undefined;
    return {filename: getV6SiblingFilename(profile.filename)};
}

/**
 * Packages, grants and runtime caches are intentionally local. The receiving
 * device recreates its install registry and decides permissions itself.
 */
export function createConfigV6SyncExport(config: ConfigV6): ConfigV6SyncExport {
    const sanitized = stripSensitiveConfigForSync(config);
    const {runtime: _runtime, tileInstalls: _tileInstalls, ...portable} = sanitized;
    const tileInstallIntents = createTileInstallIntents(config.tileInstalls);
    const customTileInstalls = config.sync.syncCustomTiles === true
        ? collectCustomTileInstalls(config.tileInstalls)
        : {};
    return {
        ...portable,
        version: V6_CONFIG_VERSION,
        minReaderVersion: V6_MIN_READER_VERSION,
        ...(Object.keys(tileInstallIntents).length ? {tileInstallIntents} : {}),
        ...(Object.keys(customTileInstalls).length ? {customTileInstalls} : {}),
        sync: omitDeviceLocalSyncMetadata(portable.sync),
    };
}

export function buildConfigV6SyncPayload(config: ConfigV6): string {
    return JSON.stringify(createConfigV6SyncExport(config));
}

/**
 * Rebuilds a local-only install registry while refusing malformed or future
 * exports before v6 normalization can touch them.
 */
export function restoreConfigV6FromSyncExport(
    raw: unknown,
    options: {
        existingInstalls?: Record<string, TileInstallRecord>;
        now?: number;
    } = {},
): ConfigV6 {
    const preflight = preflightConfigForReader(raw, V6_CONFIG_VERSION);
    if (preflight.version !== V6_CONFIG_VERSION) {
        throw new TypeError(`v6 同步文件版本无效：${preflight.version}`);
    }
    // Incoming custom code (if the sender opted in) seeds the base registry; local
    // installs win on conflict so a device never loses its own package code. The
    // records are sanitized by normalizeConfigV6 -> normalizeTileInstalls below.
    const incomingCustom = (raw as Record<string, unknown>).customTileInstalls;
    const baseInstalls = {
        ...(incomingCustom && typeof incomingCustom === 'object' ? incomingCustom as Record<string, TileInstallRecord> : {}),
        ...(options.existingInstalls || {}),
    };
    const restoredInstalls = createRestoredTileInstallsFromIntents(
        (raw as Record<string, unknown>).tileInstallIntents,
        baseInstalls,
        options.now,
    );

    const normalized = normalizeConfigV6({
        ...(raw as Record<string, unknown>),
        version: V6_CONFIG_VERSION,
        tileInstalls: restoredInstalls,
    });
    const validation = validateConfigForSaveV6(normalized);
    if (!validation.ok) throw new TypeError(validation.errors[0] || 'v6 同步文件结构无效');
    return normalized;
}

export function restoreConfigV6FromSyncExportWithReport(
    raw: unknown,
    options: {
        existingInstalls?: Record<string, TileInstallRecord>;
        now?: number;
    } = {},
) {
    const config = restoreConfigV6FromSyncExport(raw, options);
    const recoveryRecords = createSyncRecoveryRecords(config, {now: options.now});
    config.sync.recoveryRecords = recoveryRecords;
    return {config, recoveryRecords};
}

const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function mergeConfigV6SyncExportWithLocal(
    local: ConfigV6,
    rawRemote: unknown,
    options: {
        existingInstalls?: Record<string, TileInstallRecord>;
        now?: number;
    } = {},
) {
    const now = options.now ?? Date.now();
    const restored = restoreConfigV6FromSyncExportWithReport(rawRemote, {
        existingInstalls: options.existingInstalls || local.tileInstalls,
        now,
    });
    const remote = restored.config;
    const next = cloneJson(remote);
    const {localWorkspaces, remoteWorkspaces} = reconcileSiteMoves(local.layout, remote.layout);
    const records = [...restored.recoveryRecords];
    const mergedLayout = [];

    for (const remoteWorkspace of remoteWorkspaces.values()) {
        const localWorkspace = localWorkspaces.get(remoteWorkspace.id);
        if (!localWorkspace) {
            mergedLayout.push(cloneJson(remoteWorkspace));
            continue;
        }

        const workspaceOrder = compareRevisionStamp(localWorkspace.revision, remoteWorkspace.revision);
        const merge = mergeTilesByRevision(localWorkspace.tiles, remoteWorkspace.tiles, {
            workspaceId: remoteWorkspace.id,
            preferRemoteOrder: workspaceOrder < 0,
            canvas: (workspaceOrder > 0 ? localWorkspace : remoteWorkspace).workspaceLayout.mode === 'canvas',
            now,
        });
        records.push(...merge.records);
        const localNewerWorkspace = workspaceOrder > 0;
        const workspace = cloneJson(localNewerWorkspace ? localWorkspace : remoteWorkspace);
        const other = localNewerWorkspace ? remoteWorkspace : localWorkspace;
        workspace.tiles = merge.tiles;
        // Individual sites can win their revision comparison on a different
        // device than the workspace. Preserve the folders those sites still use.
        if (other.folders?.length) {
            const needed = new Set<string>();
            for (const tile of workspace.tiles) {
                if (tile.tileType === 'site' && tile.folderId) needed.add(tile.folderId);
            }
            for (const folder of workspace.folders || []) needed.delete(folder.id);
            for (const folder of other.folders) {
                if (needed.has(folder.id)) (workspace.folders ??= []).push({...folder});
            }
        }
        mergedLayout.push(workspace);
    }

    for (const localWorkspace of localWorkspaces.values()) {
        if (!remoteWorkspaces.has(localWorkspace.id)) mergedLayout.push(cloneJson(localWorkspace));
    }

    next.layout = mergedLayout;
    const mergeIncomingCustom = (rawRemote as Record<string, unknown>).customTileInstalls;
    next.tileInstalls = createRestoredTileInstallsFromIntents(
        (rawRemote as Record<string, unknown>).tileInstallIntents,
        {
            ...(mergeIncomingCustom && typeof mergeIncomingCustom === 'object' ? mergeIncomingCustom as Record<string, TileInstallRecord> : {}),
            ...(options.existingInstalls || local.tileInstalls),
        },
        now,
    );
    next.sync.recoveryRecords = [...records, ...createSyncRecoveryRecords(next, {now})]
        .filter((record, index, all) => all.findIndex((entry) => entry.id === record.id) === index);
    const normalized = normalizeConfigV6(next);
    const validation = validateConfigForSaveV6(normalized);
    if (!validation.ok) throw new TypeError(validation.errors[0] || 'v6 同步合并结果无效');
    return {config: normalized, recoveryRecords: normalized.sync.recoveryRecords || []};
}

export interface V6SyncUploader {
    upload(profile: SyncProfile, payload: string, options?: SyncFileOptions): Promise<SyncOpResult>;
}

/** Writes only after confirmation, and only to the v6 sibling filename. */
export async function uploadConfigV6ToSibling(
    service: V6SyncUploader,
    profile: SyncProfile,
    config: ConfigV6,
): Promise<SyncOpResult> {
    if (!isV6SyncWriteAuthorized(profile)) {
        return {ok: false, message: 'v6 同步尚未确认；旧 WebDAV 文件保持只读恢复源'};
    }

    const options = getV6SiblingFileOptions(profile);
    if (!options) return {ok: false, message: '当前同步提供方不支持 v6 sibling 文件'};
    return service.upload(profile, buildConfigV6SyncPayload(config), options);
}
