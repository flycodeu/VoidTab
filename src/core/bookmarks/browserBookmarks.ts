// core/bookmarks/browserBookmarks.ts
//
// Read/write the live browser bookmark tree (Chrome / Edge; falls back to the
// `browser.*` namespace where present). Used by the two-way bookmark sync:
// - read folders -> normalized groups so the store can MERGE them into the
//   layout (never overwrite),
// - write VoidTab groups back into the browser, merging by folder title and
//   skipping bookmarks whose URL already exists (no delete, no overwrite).
//
// The `bookmarks` permission is optional and requested at runtime; the web
// build has no bookmarks API and every entry point degrades to "unsupported".
import {browserAPI} from '../../shared/utils/browser.ts';

import {createBookmarkUrlKey} from '../../shared/utils/bookmarkImportDedup';
import {partitionBookmarks, readBookmarkTree, type BookmarkGroup, type BookmarkItem, type BookmarkNode} from './tree';

export type BrowserBookmarkItem = BookmarkItem;
export type BrowserBookmarkGroup = BookmarkGroup;

interface BookmarkTreeNode {
    id: string;
    title?: string;
    url?: string;
    children?: BookmarkTreeNode[];
}

const api = () => browserAPI as {
    bookmarks?: {
        getTree: (cb: (nodes: BookmarkTreeNode[]) => void) => void;
        getChildren: (id: string, cb: (nodes: BookmarkTreeNode[]) => void) => void;
        create: (details: {parentId?: string; title?: string; url?: string}, cb: (node: BookmarkTreeNode) => void) => void;
    };
    permissions?: {
        contains: (p: {permissions: string[]}, cb: (granted: boolean) => void) => void;
        request: (p: {permissions: string[]}, cb: (granted: boolean) => void) => void;
        remove: (p: {permissions: string[]}, cb: (removed: boolean) => void) => void;
    };
    runtime?: {lastError?: {message?: string} | null};
};

/** True only inside an extension whose runtime actually exposes the bookmarks/permissions APIs. */
export function isBrowserBookmarksSupported(): boolean {
    const a = api();
    return !!(a && a.permissions && typeof a.permissions.request === 'function' && a.runtime);
}

const lastError = () => api().runtime?.lastError || null;

export async function hasBookmarksPermission(): Promise<boolean> {
    const a = api();
    if (!a.permissions) return false;
    return new Promise((resolve) => {
        try {
            a.permissions!.contains({permissions: ['bookmarks']}, (granted) => resolve(!!granted && !lastError()));
        } catch {
            resolve(false);
        }
    });
}

/** Must be called from a user gesture (button click) or browsers reject the request. */
export async function requestBookmarksPermission(): Promise<boolean> {
    const a = api();
    if (!a.permissions) return false;
    return new Promise((resolve) => {
        try {
            a.permissions!.request({permissions: ['bookmarks']}, (granted) => resolve(!!granted && !lastError()));
        } catch {
            resolve(false);
        }
    });
}

const getTree = (): Promise<BookmarkTreeNode[]> => new Promise((resolve, reject) => {
    const a = api();
    if (!a.bookmarks) return reject(new Error('当前环境不支持书签 API'));
    a.bookmarks.getTree((nodes) => {
        const err = lastError();
        if (err) reject(new Error(err.message || '读取浏览器书签失败'));
        else resolve(nodes || []);
    });
});

const getChildren = (id: string): Promise<BookmarkTreeNode[]> => new Promise((resolve, reject) => {
    const a = api();
    if (!a.bookmarks) return reject(new Error('当前环境不支持书签 API'));
    a.bookmarks.getChildren(id, (nodes) => {
        const err = lastError();
        if (err) reject(new Error(err.message || '读取书签夹失败'));
        else resolve(nodes || []);
    });
});

const createNode = (details: {parentId?: string; title?: string; url?: string}): Promise<BookmarkTreeNode> => new Promise((resolve, reject) => {
    const a = api();
    if (!a.bookmarks) return reject(new Error('当前环境不支持书签 API'));
    a.bookmarks.create(details, (node) => {
        const err = lastError();
        if (err) reject(new Error(err.message || '写入书签失败'));
        else resolve(node);
    });
});

const cleanTitle = (value: unknown) => String(value || '').trim().slice(0, 120);

function toBookmarks(children: BookmarkTreeNode[] = []): BookmarkNode[] {
    const result: BookmarkNode[] = [];
    for (const node of children) {
        const title = cleanTitle(node.title);
        if (node.url) {
            if (/^(https?|ftp):/i.test(node.url)) result.push({title: title || node.url, url: node.url});
        } else if (node.children) {
            result.push({title, children: toBookmarks(node.children)});
        }
    }
    return result;
}

export async function readBrowserBookmarkGroups(): Promise<BrowserBookmarkGroup[]> {
    const tree = await getTree();
    const groups: BrowserBookmarkGroup[] = [];
    for (const root of tree) {
        for (const container of root.children || []) {
            if (container.url) continue;
            const nodes = toBookmarks(container.children);
            groups.push(...readBookmarkTree(nodes, cleanTitle(container.title) || '书签栏', true));
        }
    }
    return groups;
}

const norm = (value: string) => value.trim().toLowerCase();

export interface BrowserBookmarkWriteResult {
    addedBookmarks: number;
    createdFolders: number;
    skipped: number;
}

/**
 * Write VoidTab groups into the browser, under a single "VoidTab" parent folder
 * in the bookmarks bar. Folders are matched/merged by title; bookmarks already
 * present (by normalized URL) are skipped. Nothing is deleted or overwritten.
 */
export async function writeGroupsToBrowser(
    groups: BrowserBookmarkGroup[],
    parentTitle = 'VoidTab',
): Promise<BrowserBookmarkWriteResult> {
    const result: BrowserBookmarkWriteResult = {addedBookmarks: 0, createdFolders: 0, skipped: 0};
    const tree = await getTree();
    // Bookmarks bar is conventionally id "1"; fall back to the first container.
    const bar = tree[0]?.children?.find((node) => node.id === '1') || tree[0]?.children?.[0];
    const barId = bar?.id || '1';

    async function ensureFolder(parentId: string, siblings: BookmarkTreeNode[], title: string) {
        const existing = siblings.find(node => !node.url && norm(cleanTitle(node.title)) === norm(title));
        if (existing) return existing;
        const created = await createNode({parentId, title});
        siblings.push(created);
        result.createdFolders += 1;
        return created;
    }

    async function writeLinks(parentId: string, siblings: BookmarkTreeNode[], items: BookmarkItem[]) {
        const have = new Set(siblings.filter(node => node.url).map(node => createBookmarkUrlKey(node.url)));
        for (const item of items) {
            const key = createBookmarkUrlKey(item.url);
            if (have.has(key)) {
                result.skipped += 1;
                continue;
            }
            have.add(key);
            await createNode({parentId, title: cleanTitle(item.title) || item.url, url: item.url});
            result.addedBookmarks += 1;
        }
    }

    const parent = await ensureFolder(barId, await getChildren(barId), parentTitle);
    const parentChildren = await getChildren(parent.id);
    for (const group of groups) {
        const validItems = group.items.filter(item => createBookmarkUrlKey(item.url));
        if (!validItems.length) continue;
        const title = cleanTitle(group.title) || '未命名分组';
        const workspace = await ensureFolder(parent.id, parentChildren, title);
        const children = await getChildren(workspace.id);
        const {direct, nested} = partitionBookmarks(validItems, group.folders);
        await writeLinks(workspace.id, children, direct);

        for (const {folder, items} of nested) {
            const child = await ensureFolder(workspace.id, children, cleanTitle(folder.title) || '未命名文件夹');
            if (items.length) await writeLinks(child.id, await getChildren(child.id), items);
        }
    }
    return result;
}
