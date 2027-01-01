import {computed, ref} from 'vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useToast} from '../../../shared/composables/useToast';
import {cloneConfigSnapshot} from '../../../shared/utils/configSnapshot';
import {findTile, findWorkspace, getLegacyWidgetType, isSiteTile} from '../../../core/tiles/tileAccess';
import {touchWorkspace} from '../../../core/tiles/siteFolders';
import {restoreMissingPackageRecords, takeMissingPackageRecords} from '../../../core/sync/recovery';
import type {SyncRecoveryRecord} from '../../../core/sync/types';
import {getWidgetLabel} from '../../../core/registry/widgets';
import type {TileInstance, Workspace} from '../../../core/tiles/contracts';
import {
    cleanupDeletedMusicEmbedTile,
    restoreMusicEmbedWidgetState,
    type MusicEmbedCleanupSnapshot,
} from '../../widgets/builtins/music-embed/cleanup';

export type DeleteTarget =
    | {kind: 'site' | 'widget'; groupId: string; siteId: string; title?: string}
    | {kind: 'group'; groupId: string; title?: string};

type Snapshot = {
    index: number;
    name: string;
    music: (MusicEmbedCleanupSnapshot | null)[];
    recovery: SyncRecoveryRecord[];
} & ({group: Workspace} | {groupId: string; tile: TileInstance});

const target = ref<DeleteTarget | null>(null);

function displayName(item: TileInstance) {
    return item.title?.trim() || (isSiteTile(item) ? item.url || '未命名网站' : getWidgetLabel(getLegacyWidgetType(item)));
}

export function useDeleteConfirm() {
    const store = useConfigStore();
    const toast = useToast();
    const show = computed(() => !!target.value);
    const group = computed(() => target.value && findWorkspace(store.config, target.value.groupId));
    const tile = computed(() => {
        const current = target.value;
        return current && current.kind !== 'group' && group.value ? findTile(group.value, current.siteId) : undefined;
    });
    const valid = computed(() => !!group.value && (target.value?.kind === 'group' || !!tile.value));
    const label = computed(() => target.value?.kind === 'group' ? '分组' : tile.value && !isSiteTile(tile.value) ? '卡片' : '网站');
    const name = computed(() => tile.value ? displayName(tile.value) : group.value?.title || '未命名分组');
    const title = computed(() => `删除${label.value}？`);
    const message = computed(() => {
        if (!valid.value || !group.value) return ['这个项目已被移动或删除。'];
        const items = tile.value ? [tile.value] : group.value.tiles;
        const text = [`「${name.value}」`];
        if (tile.value) {
            text[0] += `将从「${group.value.title}」中删除。`;
        } else {
            const sites = items.filter(isSiteTile).length;
            const folders = group.value.folders?.length || 0;
            const counts = [folders && `${folders} 个文件夹`, sites && `${sites} 个网站`,
                items.length - sites && `${items.length - sites} 张卡片`].filter(Boolean);
            text[0] += counts.length ? `及其中的 ${counts.join('、')}将一并删除。` : '是空分组。';
        }
        text.push(items.some(item => store.config.tileInstalls[item.tileType]?.runtime === 'sandbox')
            ? '撤销可恢复卡片，沙箱本地数据和授权会被清除。'
            : '删除后可在通知中撤销。');
        return text;
    });

    function close() {
        target.value = null;
    }

    function open(next: DeleteTarget) {
        target.value = next;
        if (!valid.value) {
            close();
            toast.info('这个项目已被移动或删除。');
        }
    }

    function restore(snapshot: Snapshot) {
        if ('group' in snapshot) {
            if (findWorkspace(store.config, snapshot.group.id)) {
                toast.info('分组已存在，已保留当前内容。');
                return;
            }
            store.config.layout.splice(snapshot.index, 0, snapshot.group);
        } else {
            const parent = findWorkspace(store.config, snapshot.groupId);
            if (!parent) {
                toast.error('原分组不存在，无法恢复。');
                return;
            }
            if (findTile(parent, snapshot.tile.id)) {
                toast.info('该项目已存在，已保留当前内容。');
                return;
            }
            const item = snapshot.tile;
            if (isSiteTile(item) && item.folderId && !parent.folders?.some(folder => folder.id === item.folderId)) {
                delete item.folderId;
            }
            parent.tiles.splice(snapshot.index, 0, item);
            touchWorkspace(parent);
        }
        for (const state of snapshot.music) restoreMusicEmbedWidgetState(store.config, state);
        restoreMissingPackageRecords(store.config, snapshot.recovery);
        void store.saveConfig();
        toast.success(`已恢复「${snapshot.name}」`);
    }

    function confirm() {
        const parent = group.value;
        const item = tile.value;
        if (!parent || !valid.value) return close();
        // Snapshot at confirmation so that changes from other tabs are included.
        const nameBeforeDelete = name.value;
        const recovery = takeMissingPackageRecords(store.config, parent.id, item?.id);
        let snapshot: Snapshot;
        if (item) {
            snapshot = {
                groupId: parent.id,
                index: parent.tiles.indexOf(item),
                tile: cloneConfigSnapshot(item),
                recovery,
                name: nameBeforeDelete,
                music: [cleanupDeletedMusicEmbedTile(store.config, item)],
            };
            touchWorkspace(parent);
            store.removeSite(parent.id, item.id);
        } else {
            snapshot = {
                index: store.config.layout.indexOf(parent),
                group: cloneConfigSnapshot(parent),
                recovery,
                name: nameBeforeDelete,
                music: parent.tiles.map(entry => cleanupDeletedMusicEmbedTile(store.config, entry)),
            };
            store.removeGroup(parent.id);
        }
        close();
        toast.info(`已删除「${snapshot.name}」`, {
            duration: 8000,
            action: {label: '撤销', handler: () => restore(snapshot)},
        });
    }

    return {show, target, title, message, valid, open, close, confirm};
}
