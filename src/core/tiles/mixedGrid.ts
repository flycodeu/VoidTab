import type {SiteFolder, TileInstance, TileSize, Workspace} from './contracts';
import {normalizeLayouts} from './gridMetrics';
import {saveFolder, touchWorkspace} from './siteFolders';
import {desktopEntries, onDesktop, type DesktopEntry} from './tileAccess';
export {desktopEntries, onDesktop, type DesktopEntry, type FolderEntry} from './tileAccess';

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

// An empty folder goes last. A selection replaces the first loose member,
// or the drop target when merging. Moving a member out of another folder
// keeps that folder in place, even when it becomes empty.
export function createDesktopFolder(group: Workspace, folder: SiteFolder, selected: string[], anchorId?: string) {
    const order = desktopEntries(group);
    const wanted = new Set(selected);
    const members = order.filter(entry => entry.tileType === 'site' && wanted.has(entry.id));
    const anchor = members.find(entry => entry.id === anchorId) ?? members[0];
    if (!saveFolder(group, folder, selected, [], true)) return false;

    const created = group.folders!.find(f => f.id === folder.id)!;
    let index = 0;
    for (const entry of order) {
        if (entry === anchor) created.flowIndex = index++;
        else if (entry.tileType === 'folder') entry.folder.flowIndex = index++;
        else if (onDesktop(entry)) index++;
    }
    if (!anchor) created.flowIndex = index;
    if (anchor?.tileType === 'site' && group.workspaceLayout.mode === 'canvas') {
        created.layouts = normalizeLayouts(anchor.layouts);
    }
    group.workspaceLayout.manualOrder = true;
    return true;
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
