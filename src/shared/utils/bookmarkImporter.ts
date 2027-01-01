import {v4 as uuid} from 'uuid';
import {readBookmarkTree, type BookmarkGroup, type BookmarkNode} from '../../core/bookmarks/tree';
import type {ImportedBookmarkGroup} from './bookmarkImportDedup';

export interface ImportResult {
    success: boolean;
    groups: ImportedBookmarkGroup[];
    totalCount: number;
    message?: string;
}

// Each DL belongs to its preceding H3, even when a browser inserts a DD
// description between them. Traverse links once instead of querying descendants
// of each enclosing directory (which counted nested links multiple times).
function readList(root: Element): BookmarkNode[] {
    const nodes: BookmarkNode[] = [];
    let folder: BookmarkNode | undefined;
    let link: BookmarkNode | undefined;

    function visit(element: Element) {
        switch (element.tagName) {
            case 'H3':
                folder = {
                    title: element.textContent || '',
                    toolbar: element.hasAttribute('PERSONAL_TOOLBAR_FOLDER'),
                    children: [],
                };
                nodes.push(folder);
                link = undefined;
                return;
            case 'DL': {
                const children = readList(element);
                if (folder) folder.children = children;
                else for (const child of children) nodes.push(child);
                folder = undefined;
                link = undefined;
                return;
            }
            case 'A':
                link = {title: element.textContent || '', url: element.getAttribute('href') || ''};
                nodes.push(link);
                folder = undefined;
                return;
            case 'DD':
                if (link) {
                    link.remark = element.textContent?.trim();
                    link = undefined;
                    return;
                }
                break;
        }
        for (const child of Array.from(element.children)) visit(child);
    }

    for (const child of Array.from(root.children)) visit(child);
    return nodes;
}

export function prepareBookmarkGroups(groups: BookmarkGroup[]): ImportedBookmarkGroup[] {
    return groups.map(group => ({
        ...group,
        title: group.title.trim() || '未命名分组',
        id: uuid(),
        icon: 'Folder',
        items: group.items.map(item => ({...item, id: uuid(), iconType: 'auto' as const})),
    }));
}

export function parseBookmarkContent(htmlContent: string): ImportResult {
    try {
        const doc = new DOMParser().parseFromString(htmlContent, 'text/html');
        const groups = prepareBookmarkGroups(readBookmarkTree(readList(doc.body)));
        const totalCount = groups.reduce((sum, group) => sum + group.items.length, 0);
        if (!totalCount) {
            return {success: false, groups: [], totalCount: 0, message: '未找到有效的书签数据'};
        }
        return {success: true, groups, totalCount};
    } catch {
        return {success: false, groups: [], totalCount: 0, message: '文件解析发生错误'};
    }
}
