import {normalizeLayouts,shortcutSize} from './gridMetrics';
import type {SiteFolder, SiteTile, TileInstance, Workspace} from './contracts';
import {desktopEntries, isSiteTile, onDesktop, touchRevision} from './tileAccess';

/** A site lives in one workspace. A folder is a local reference, never a second copy. */
export function normalizeSiteFolders(input: unknown, tiles: TileInstance[]): SiteFolder[] {
    const ids = new Set<string>();
    const result: SiteFolder[] = [];
    for (const row of Array.isArray(input) ? input : []) {
        if (typeof row?.id !== 'string' || !row.id.trim() || ids.has(row.id)
            || typeof row.title !== 'string' || !row.title.trim()) continue;
        ids.add(row.id);
        const flowSize = shortcutSize(row.flowSize);
        result.push({id: row.id, title: row.title.trim(),
            ...(Number.isSafeInteger(row.flowIndex) && row.flowIndex >= 0 ? {flowIndex:row.flowIndex} : {}),
            ...(flowSize ? {flowSize} : {}),
            ...(row.layouts?.desktop ? {layouts:normalizeLayouts(row.layouts)} : {}),
            ...(row.preview === '2x2' || row.preview === '3x3' ? {preview: row.preview} : {})});
    }
    for (const tile of tiles) {
        if (isSiteTile(tile) && tile.folderId && !ids.has(tile.folderId)) delete tile.folderId;
    }
    return result;
}

export const sitesIn = (group: Workspace, folderId?: string) =>
    group.tiles.filter((t): t is SiteTile => isSiteTile(t) && t.folderId === folderId);

export function setFolder(site: SiteTile, folderId?: string) {
    if (site.folderId === folderId) return;
    if (folderId) site.folderId = folderId;
    else delete site.folderId;
    touchRevision(site);
}

export function touchWorkspace(group: Workspace) {
    group.revision = {...group.revision, updatedAt: Date.now(), sequence: group.revision.sequence + 1};
}

export function folderPreviewColumns(count: number, grid?: 'auto' | '2x2' | '3x3') {
    return grid === '3x3' || (grid !== '2x2' && count > 4) ? 3 : 2;
}

/** The preview preference limits the number of sites, not the number of
 * reserved cells. Fit only the actual sites to the available content box. */
export function folderPreviewLayout(count: number, grid?: 'auto' | '2x2' | '3x3', width = 1, height = 1) {
    const maxSide = folderPreviewColumns(count, grid);
    const visible = Math.min(count, maxSide ** 2);
    const w = width || 1, h = height || 1;
    let cols = 1, rows = Math.max(1, visible);
    let best = -Infinity;
    for (let c = 1; c <= visible; c++) {
        const r = Math.ceil(visible / c);
        // Prefer large square icons, then fewer unused spaces and a horizontal
        // reading order. A transposed strip still fits the same number of sites.
        const cell = Math.min(w / c, h / r);
        const score = cell * (1 - .04 * (c * r - visible));
        if (score >= best) {
            best = score;
            cols = c;
            rows = r;
        }
    }
    return {cols, rows, visible, remaining: count - visible};
}

// A pending drag can outlive a cross-tab move. Never pull a stale selection
// out of another folder, or merge an item with itself.
export function canMergeSites(group: Workspace, source: string, target: string) {
    if (!source || !target || source === target) return false;
    const root = sitesIn(group);
    return root.some(t => t.id === source) && root.some(t => t.id === target);
}

// Update the order of loose sites without moving hidden members or cards.
export function insertSiteAtEdge(group: Workspace, source: string, anchor: string, side: 'before' | 'after') {
    if (group.sortKey && group.sortKey !== 'custom') return false;
    const root = sitesIn(group);
    const from = root.findIndex(t => t.id === source);
    if (from < 0) return false;
    const [site] = root.splice(from, 1);
    const index = root.findIndex(t => t.id === anchor);
    if (index < 0) return false;
    const to = index + (side === 'after' ? 1 : 0);
    if (from === to) return false;
    root.splice(to, 0, site);
    let position = 0;
    group.tiles = group.tiles.map(t => isSiteTile(t) && !t.folderId ? root[position++] : t);
    touchWorkspace(group);
    return true;
}

export function suggestFolderName(group: Workspace) {
    const names = new Set(group.folders?.map(f => f.title));
    let title = '新建文件夹';
    for (let i = 2; names.has(title); i++) title = '新建文件夹 ' + i;
    return title;
}

// A folder's flowIndex includes loose tiles. When sites leave or rejoin the
// desktop, keep each folder after its surviving neighbours instead of letting
// a later tile slide past it. No tile IDs or member ordering change here.
function trackFolderSlots(group: Workspace) {
    if (!group.folders?.some(folder => folder.flowIndex !== undefined)) return;
    const order = desktopEntries(group);
    return () => {
        const positions = new Map<string, number>();
        for (const tile of group.tiles) if (onDesktop(tile)) positions.set(tile.id, positions.size + 1);
        const retained = new Set(group.folders);
        let loose = 0, folders = 0;
        for (const entry of order) {
            if (entry.tileType !== 'folder') loose = positions.get(entry.id) ?? loose;
            else if (retained.has(entry.folder)) entry.folder.flowIndex = loose + folders++;
        }
    };
}

/** Apply only the membership changes selected in the dialog. Keep concurrent additions. */
export function saveFolder(group: Workspace, folder: SiteFolder, selected: string[], previouslySelected: string[], create: boolean) {
    const current = group.folders?.find(f => f.id === folder.id);
    const name = folder.title.trim();
    if (!name || !folder.id || !!current === create) return false;
    if (group.folders?.some(f => f.id !== folder.id && f.title === name)) return false;
    const updateSlots = !create && (selected.length || previouslySelected.length) ? trackFolderSlots(group) : undefined;
    if (current) current.title = name;
    else (group.folders ??= []).push({...folder, title: name});
    const previous = new Set(previouslySelected);
    const wanted = new Set(selected);
    for (const tile of group.tiles) {
        if (!isSiteTile(tile)) continue;
        if (wanted.has(tile.id) && !previous.has(tile.id)) setFolder(tile, folder.id);
        else if (previous.has(tile.id) && !wanted.has(tile.id) && tile.folderId === folder.id) setFolder(tile);
    }
    updateSlots?.();
    touchWorkspace(group);
    return true;
}

export function dissolveFolder(group: Workspace, id: string) {
    if (!group.folders?.some(f => f.id === id)) return false;
    const updateSlots = trackFolderSlots(group);
    for (const site of sitesIn(group, id)) setFolder(site);
    group.folders = group.folders.filter(f => f.id !== id);
    updateSlots?.();
    touchWorkspace(group);
    return true;
}

/** Reorder a subset in place. Site IDs and all unrelated slots remain intact. */
export function reorderFolderSites(group: Workspace, folderId: string, order: string[]) {
    const sites = sitesIn(group, folderId);
    const map = new Map(sites.map(t => [t.id, t]));
    if (sites.length !== order.length || new Set(order).size !== sites.length || order.some(id => !map.has(id))) return false;
    let n = 0;
    group.tiles = group.tiles.map(tile => map.has(tile.id) ? map.get(order[n++])! : tile);
    touchWorkspace(group);
    return true;
}

export function moveIntoGroup(from: Workspace, to: Workspace, siteId: string, folderId?: string, insertAt?: number) {
    if (folderId && !to.folders?.some(f => f.id === folderId)) return false;
    const site = from.tiles.find(t => t.id === siteId);
    if (!site || (folderId && !isSiteTile(site))) return false;
    if (from.id !== to.id && to.tiles.some(t => t.id === siteId)) return false;
    const updateSource = trackFolderSlots(from);
    const updateTarget = from.id !== to.id && insertAt !== undefined ? trackFolderSlots(to) : undefined;
    if (from.id !== to.id) {
        from.tiles.splice(from.tiles.indexOf(site), 1);
        to.tiles.splice(insertAt ?? to.tiles.length, 0, site);
        // A cross-workspace move changes ownership even if both positions are at the root.
        if (!isSiteTile(site) || site.folderId === folderId) touchRevision(site);
        touchWorkspace(from);
    }
    if (isSiteTile(site)) setFolder(site, folderId);
    updateSource?.();
    updateTarget?.();
    touchWorkspace(to);
    return true;
}
