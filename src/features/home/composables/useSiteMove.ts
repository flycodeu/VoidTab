import {useConfigStore} from '../../../stores/useConfigStore';
import {useToast} from '../../../shared/composables/useToast';
import {moveIntoGroup} from '../../../core/tiles/siteFolders';
import {isSiteTile} from '../../../core/tiles/tileAccess';

export function useSiteMove() {
    const store = useConfigStore();
    const toast = useToast();
    const lookup = (id: string) => store.config.layout.find(group => group.id === id);
    return (fromId: string, toId: string, tileId: string, folderId?: string) => {
        const from = lookup(fromId);
        const to = lookup(toId);
        if (!from || !to) return false;
        const index = from.tiles.findIndex(tile => tile.id === tileId);
        const tile = from.tiles[index];
        if (!tile) return false;
        const previous = isSiteTile(tile) ? tile.folderId : undefined;
        if (fromId === toId && previous === folderId) return false;
        if (!moveIntoGroup(from, to, tileId, folderId)) return false;
        void store.saveConfig();
        const targetName = to.folders?.find(f => f.id === folderId)?.title || to.title;
        toast.success(`已移至「${targetName}」`, {
            action: {label: '撤销', handler: () => {
                const origin = lookup(fromId);
                const dest = lookup(toId);
                const item = dest?.tiles.find(t => t.id === tileId);
                if (!origin || !dest || !item || (isSiteTile(item) && item.folderId !== folderId)
                    || !moveIntoGroup(dest, origin, tileId, previous, index)) {
                    toast.info('原位置已变更，保留当前位置。');
                    return;
                }
                void store.saveConfig();
            }},
        });
        return true;
    };
}
