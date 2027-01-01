import {v4 as uuid} from 'uuid';
import type {SiteFolder} from '../tiles/contracts';

export interface BookmarkNode {
    title?: string;
    url?: string;
    remark?: string;
    children?: BookmarkNode[];
    toolbar?: boolean;
}

export interface BookmarkItem {
    title: string;
    url: string;
    folderId?: string;
    remark?: string;
}

export interface BookmarkGroup {
    title: string;
    items: BookmarkItem[];
    folders?: SiteFolder[];
}

/** Partition once so every site is written exactly once, including orphaned references. */
export function partitionBookmarks<T extends {folderId?: string}>(items: T[], folders: SiteFolder[] = []) {
    const direct: T[] = [];
    const nested = folders.map(folder => ({folder, items: [] as T[]}));
    const byId = new Map(nested.map(entry => [entry.folder.id, entry.items]));
    for (const item of items) {
        const bucket = item.folderId ? byId.get(item.folderId) : undefined;
        (bucket || direct).push(item);
    }
    return {direct, nested};
}

const name = (node: BookmarkNode) => node.title?.trim() || '未命名文件夹';

function readGroup(nodes: BookmarkNode[], title: string): BookmarkGroup {
    const folders = new Map<string, SiteFolder>();
    const items: BookmarkItem[] = [];
    // VoidTab supports one folder level. Keep deeper paths distinct and readable.
    function visit(children: BookmarkNode[], path: string) {
        if (path && !folders.has(path) && (!children.length || children.some(item => item.url !== undefined))) {
            folders.set(path, {id: uuid(), title: path});
        }
        for (const child of children) {
            if (child.url !== undefined) {
                items.push({
                    title: child.title?.trim() || child.url || '未命名',
                    url: child.url,
                    ...(path ? {folderId: folders.get(path)!.id} : {}),
                    ...(child.remark ? {remark: child.remark} : {}),
                });
            } else {
                visit(child.children || [], path ? path + ' / ' + name(child) : name(child));
            }
        }
    }
    visit(nodes, '');
    return {title, items, ...(folders.size ? {folders: [...folders.values()]} : {})};
}

/** The browser toolbar and VoidTab's export directory are containers, not workspaces. */
export function readBookmarkTree(
    nodes: BookmarkNode[], title = '导入的书签', insideBrowser = false,
): BookmarkGroup[] {
    const groups: BookmarkGroup[] = [];
    const direct = nodes.filter(node => node.url !== undefined);
    if (direct.length) groups.push(readGroup(direct, title));

    for (const node of nodes) {
        if (node.url !== undefined) continue;
        const children = node.children || [];
        if (node.toolbar || (insideBrowser && name(node).toLowerCase() === 'voidtab')) {
            groups.push(...readBookmarkTree(children, name(node), !!node.toolbar));
        } else {
            const group = readGroup(children, name(node));
            if (group.items.length) groups.push(group);
        }
    }
    return groups;
}
