import type {Ref} from 'vue';
import type {ConfigV6} from '../../core/config/types';
import {createWorkspace, createSiteTile, isSiteTile} from '../../core/tiles/tileAccess';
import type {BookmarkGroup} from '../../core/bookmarks/tree';
import {parseBookmarkContent, prepareBookmarkGroups} from '../../shared/utils/bookmarkImporter';
import {dedupeImportedBookmarkGroups, type ImportedBookmarkGroup} from '../../shared/utils/bookmarkImportDedup';

export function createBookmarkActions(config: Ref<ConfigV6>, saveConfig: () => Promise<void>) {
    const createBookmarkWorkspace = (group: ImportedBookmarkGroup) => createWorkspace({
        id: group.id,
        title: group.title,
        icon: group.icon,
        folders: group.folders,
        tiles: group.items.map(item => createSiteTile({
            id: item.id,
            title: item.title,
            url: item.url,
            folderId: item.folderId,
            remark: item.remark,
            tags: [],
        })),
    });

    const importBookmarks = (htmlContent: string) => {
        const result = parseBookmarkContent(htmlContent);
        if (!result.success) return {success: false, message: result.message || '导入失败'};

        const {groups, importedCount, duplicateStats} = dedupeImportedBookmarkGroups(result.groups, config.value.layout);
        if (importedCount > 0) {
            config.value.layout.push(...groups.map(createBookmarkWorkspace));
            void saveConfig();
        }

        const {skippedExisting, skippedWithinFile, skippedInvalid, examples} = duplicateStats;
        const duplicateCount = skippedExisting + skippedWithinFile;
        const skippedCount = duplicateCount + skippedInvalid;
        return {
            success: true,
            groupCount: groups.length,
            count: importedCount,
            duplicateCount,
            skippedExisting,
            skippedWithinFile,
            skippedInvalid,
            duplicateExamples: examples,
            message: importedCount ? undefined : skippedCount
                ? `未新增书签，已跳过 ${skippedCount} 个重复或无效 URL`
                : '未新增书签',
        };
    };

    // Merge live browser-bookmark groups into the layout: same-title groups are
    // merged (dedup by URL), missing groups are appended. Never overwrites.
    const mergeBrowserBookmarkGroups = (groups: BookmarkGroup[]) => {
        const deduped = dedupeImportedBookmarkGroups(prepareBookmarkGroups(groups), config.value.layout);
        const {skippedExisting, skippedWithinFile} = deduped.duplicateStats;
        let mergedGroups = 0;
        let newGroups = 0;

        for (const incoming of deduped.groups) {
            const workspace = createBookmarkWorkspace(incoming);
            const existing = config.value.layout.find(group =>
                group.title.trim().toLowerCase() === incoming.title.toLowerCase());
            if (!existing) {
                config.value.layout.push(workspace);
                newGroups += 1;
                continue;
            }

            // Browser IDs are temporary. Reuse the destination folder's ID when
            // a same-name directory already exists in this workspace.
            const folderIds = new Map<string, string>();
            for (const folder of workspace.folders || []) {
                const folders = existing.folders ??= [];
                const match = folders.find(row => row.title === folder.title);
                if (!match) folders.push(folder);
                folderIds.set(folder.id, match?.id || folder.id);
            }
            for (const tile of workspace.tiles) {
                if (isSiteTile(tile) && tile.folderId) tile.folderId = folderIds.get(tile.folderId);
                existing.tiles.push(tile);
            }
            existing.revision = {...existing.revision, sequence: existing.revision.sequence + 1, updatedAt: Date.now()};
            mergedGroups += 1;
        }

        if (deduped.importedCount > 0) void saveConfig();
        return {added: deduped.importedCount, mergedGroups, newGroups, skipped: skippedExisting + skippedWithinFile};
    };

    const collectBookmarkGroupsForBrowser = (): BookmarkGroup[] =>
        config.value.layout
            .map(group => ({
                title: group.title,
                ...(group.folders?.length ? {folders: group.folders.map(folder => ({...folder}))} : {}),
                items: group.tiles
                    .filter(isSiteTile)
                    .map(tile => ({
                        title: tile.title || tile.url,
                        url: tile.url,
                        ...(tile.folderId ? {folderId: tile.folderId} : {}),
                    }))
                    .filter(item => !!item.url),
            }))
            .filter(group => group.items.length > 0);

    return {importBookmarks, mergeBrowserBookmarkGroups, collectBookmarkGroupsForBrowser};
}
