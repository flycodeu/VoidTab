import type {SiteFolder, TileInstance, TileSize, Workspace} from './contracts';
import {touchWorkspace} from './siteFolders';

export type FolderEntry = {tileType: 'folder'; id: string; folder: SiteFolder};
export type DesktopEntry = TileInstance | FolderEntry;
export const onDesktop = (tile: TileInstance) => tile.tileType !== 'site' || !tile.folderId;

// Folder entries are a view over workspace metadata. They never become tiles,
// so search, sync and the widget host keep seeing exactly one copy of each site.
export function desktopEntries(group: Workspace): DesktopEntry[] {
    const loose = group.tiles.filter(onDesktop);
    if (!group.folders?.length) return loose;
    const ids = new Set(group.tiles.map(tile => tile.id));
    const folders = group.folders.map((folder, i) => {
        let id = 'folder:' + folder.id;
        while (ids.has(id)) id = ':' + id;
        ids.add(id);
        return {index:folder.flowIndex ?? i, entry:{id, folder, tileType:'folder' as const}};
    }).sort((a,b) => a.index - b.index);
    let i = 0, j = 0;
    const result: DesktopEntry[] = [];
    while (i < loose.length || j < folders.length) {
        if (j < folders.length && (i === loose.length || folders[j].index <= result.length)) {
            result.push(folders[j++].entry);
        } else result.push(loose[i++]);
    }
    return result;
}

// Preserve the authored order across additions, including trailing folders and
// canvas profiles whose last occupied row differs from desktop.
export function appendDesktopTile(group: Workspace, tile: TileInstance) {
    const entries = desktopEntries(group);
    if (group.workspaceLayout.mode === 'canvas') {
        for (const profile of ['desktop','tablet','mobile'] as const) {
            let bottom = 0;
            let explicit = !!tile.layouts[profile];
            for (const entry of entries) {
                const layouts = entry.tileType === 'folder' ? entry.folder.layouts : entry.layouts;
                if (layouts?.[profile]) explicit = true;
                const placement = layouts?.[profile] ?? layouts?.desktop;
                if (placement) bottom = Math.max(bottom, placement.y + placement.h);
            }
            if (explicit) tile.layouts[profile] = {...(tile.layouts[profile] ?? tile.layouts.desktop), x:0, y:bottom};
        }
        group.tiles.push(tile);
        touchWorkspace(group);
        return;
    }
    group.tiles.push(tile);
    writeDesktopOrder(group, [...entries, tile]);
}

export function insertDesktopEntry(group: Workspace, id: string, anchor: string, side:'before'|'after') {
    if (id === anchor || group.workspaceLayout?.mode === 'canvas' || (group.sortKey && group.sortKey !== 'custom')) return false;
    const entries = desktopEntries(group);
    const from = entries.findIndex(e => e.id === id);
    if (from < 0) return false;
    const [item] = entries.splice(from,1);
    const index = entries.findIndex(e => e.id === anchor);
    if (index < 0) return false;
    const to = index + Number(side === 'after');
    if (to === from) return false;
    entries.splice(to,0,item);
    writeDesktopOrder(group,entries);
    return true;
}

function writeDesktopOrder(group: Workspace, entries: DesktopEntry[]) {
    const loose: TileInstance[] = [];
    const folders: SiteFolder[] = [];
    entries.forEach((entry, flowIndex) => {
        if (entry.tileType === 'folder') {
            entry.folder.flowIndex = flowIndex;
            folders.push(entry.folder);
        } else loose.push(entry);
    });
    let n = 0;
    group.tiles = group.tiles.map(tile => onDesktop(tile) ? loose[n++] : tile);
    if (folders.length) group.folders = folders;
    group.workspaceLayout.manualOrder = true;
    touchWorkspace(group);
}

// Preserve the target's place even when the source was to its left. Existing
// folder thumbnails may also need to move one cell back.
export function positionMergedFolder(group: Workspace, order: DesktopEntry[], source: string, target: string, id:string) {
    const current = desktopEntries(group);
    const folder = current.find(entry => entry.tileType === 'folder' && entry.folder.id === id);
    if (!folder) return;
    const entries = order.filter(e => e.id !== source).map(e => e.id === target ? folder : e);
    if (entries.length === current.length && entries.includes(folder)) writeDesktopOrder(group,entries);
}

export function fitSize(size:TileSize, cols:number):TileSize {
    const w = Math.min(Math.max(1,cols),size.w);
    return {w,h:size.w === size.h ? w : size.h};
}

// Short groups with tall cards should fill the space alongside them, even on a
// very wide display. Keep enough tracks for all multi-row items to sit abreast.
export function mixedColumns(sizes: TileSize[], capacity:number) {
    let width=0, lastTallEnd=0, tallest=1, widest=1, area=0;
    for (const {w,h} of sizes) {
        width+=w;
        widest=Math.max(widest,w);
        area+=w*h;
        tallest=Math.max(tallest,h);
        if (h>1) lastTallEnd=width;
    }
    if (width > capacity || !width) return capacity;
    return Math.min(width,Math.max(widest,lastTallEnd,Math.ceil(area/tallest)));
}
