import {onBeforeUnmount, ref} from 'vue';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useConfigStore} from '../../../stores/useConfigStore';
import {insertDesktopEntry} from '../../../core/tiles/mixedGrid';
import {canMergeSites} from '../../../core/tiles/siteFolders';

type Side = 'before' | 'after';
type Drop = {groupId: string; folderId?: string; mergeWithId?: string; edge?: {id: string; side: Side}};

// Only the face of the shortcut triggers a merge. Its caption, edges and
// the gap between two shortcuts are insertion targets.
function hitTest(element: Element, x: number, y: number, source: string, groupId: string, canMerge:boolean) {
    if (element.closest<HTMLElement>('[data-group-section-id]')?.dataset.groupSectionId !== groupId) return;
    let cell = element.closest<HTMLElement>('[data-grid-id]');
    if (!cell && element.matches('.tile-lane')) {
        // Match both row and column gutters, including custom large gaps.
        const style = getComputedStyle(element);
        const column = Math.max(12, parseFloat(style.columnGap) || 0);
        const row = Math.max(12, parseFloat(style.rowGap) || 0);
        let distance = Infinity;
        let last: HTMLElement | undefined;
        let bottom = 0;
        for (const entry of element.querySelectorAll<HTMLElement>('[data-grid-id]')) {
            const box = entry.getBoundingClientRect();
            bottom = Math.max(bottom,box.bottom);
            if (entry.dataset.gridId === source) continue;
            last = entry;
            const dx = Math.max(0, box.left-x, x-box.right);
            const dy = Math.max(0, box.top-y, y-box.bottom);
            if (dx <= column && dy <= row && dx+dy < distance) {
                distance = dx + dy;
                cell = entry;
            }
        }
        if (!cell && last && y >= bottom - (parseFloat(style.gridAutoRows) || 0)) {
            return {id:last.dataset.gridId!,inside:false,side:'after' as Side,folderId:undefined};
        }
    }
    if (!cell || cell.dataset.gridId === source) return;
    const face = cell.querySelector('.bookmark-icon .site-icon-container, .face') ?? cell;
    const rect = face.getBoundingClientRect();
    const dx = x - rect.x - rect.width / 2;
    const inside = canMerge && !!(cell.dataset.siteId || cell.dataset.folderId) && Math.abs(dx) <= rect.width * .36 && Math.abs(y - rect.y - rect.height / 2) <= rect.height * .39;
    let before = dx < 0;
    if (!inside && Math.abs(dx) < rect.width * .18) {
        const from = cell.parentElement?.querySelector('.sortable-ghost');
        if (from) before = !!(cell.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING);
    }
    return {id:cell.dataset.gridId!, inside, folderId:cell.dataset.folderId, side:(before ? 'before' : 'after') as Side};
}

export function useFolderDrop() {
    const ui = useUiStore();
    const store = useConfigStore();
    const preview = ref('');
    let target: Drop | undefined;
    const insertion = ref<{id:string;side:Side}>();
    let cancelled = false;

    function hover(element: Element | null, x: number, y: number) {
        const drag = ui.dragState;
        const hit = !cancelled && element && drag.item
            ? hitTest(element, x, y, drag.item.id, drag.fromGroupId, drag.item.tileType === 'site') : undefined;
        preview.value = hit?.inside ? hit.id : '';
        if (!hit || hit.inside) insertion.value = undefined;
        else if (insertion.value?.id!==hit.id || insertion.value.side!==hit.side) {
            insertion.value = {id: hit.id,side: hit.side};
        }
        return !!hit;
    }
    function over(event: DragEvent) {
        if (!(event.target instanceof Element) || !hover(event.target,event.clientX,event.clientY)) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    }
    function touch(event: TouchEvent) {
        const point = event.touches[0];
        if (point) hover(document.elementFromPoint(point.clientX,point.clientY),point.clientX,point.clientY);
    }
    function capture(element: Element | null, x: number, y: number) {
        if (!element || cancelled) return;
        const drag = ui.dragState;
        if (!drag.item) return;
        const groupId = element.closest<HTMLElement>('[data-group-id]')?.dataset.groupId;
        if (groupId && !element.closest('[data-grid-id]')) {
            if (drag.item.tileType !== 'folder') target = {groupId};
            return;
        }
        const hit = hitTest(element,x,y,drag.item.id,drag.fromGroupId,drag.item.tileType === 'site');
        if (!hit) return;
        target = {groupId:drag.fromGroupId};
        if (!hit.inside) target.edge = {id:hit.id,side:hit.side};
        else if (hit.folderId) target.folderId = hit.folderId;
        else target.mergeWithId = hit.id;
    }
    function drop(event: DragEvent) {
        if (event.target instanceof Element) capture(event.target,event.clientX,event.clientY);
        if (target) event.preventDefault();
    }
    function touchEnd(event: TouchEvent) {
        const point = event.changedTouches[0];
        if (point) capture(document.elementFromPoint(point.clientX,point.clientY),point.clientX,point.clientY);
    }
    function escape(event: KeyboardEvent) {
        if (event.key !== 'Escape') return;
        cancelled = true;
        insertion.value = undefined;
        preview.value = '';
        target = undefined;
    }
    function stop() {
        window.removeEventListener('dragenter', over, true);
        window.removeEventListener('dragover', over, true);
        window.removeEventListener('drop', drop, true);
        window.removeEventListener('touchmove', touch, true);
        window.removeEventListener('touchend', touchEnd, true);
        window.removeEventListener('keydown', escape, true);
        preview.value = '';
        insertion.value = undefined;
        target = undefined;
    }
    function start() {
        stop();
        cancelled = false;
        window.addEventListener('dragenter', over, true);
        window.addEventListener('dragover', over, true);
        window.addEventListener('drop', drop, true);
        window.addEventListener('touchmove', touch, {capture:true,passive:true});
        window.addEventListener('touchend', touchEnd, true);
        window.addEventListener('keydown', escape, true);
    }
    function finish() {
        const destination = target;
        stop();
        const drag = ui.dragState;
        if (!destination || !drag.item) return;
        const group = store.config.layout.find(g => g.id === destination.groupId);
        if (!group) return;
        if (destination.edge) {
            if (insertDesktopEntry(group,drag.item.id,destination.edge.id,destination.edge.side)) void store.saveConfig();
            return;
        }
        if (!destination.mergeWithId) return destination;
        if (canMergeSites(group,drag.item.id,destination.mergeWithId)) {
            ui.folderDialog = {mode:'create',groupId:group.id,siteId:drag.item.id,mergeWithId:destination.mergeWithId};
        }
        return undefined;
    }

    onBeforeUnmount(stop);
    return {preview, insertion, start, finish};
}
