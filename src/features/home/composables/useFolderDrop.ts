import {onBeforeUnmount, ref} from 'vue';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useConfigStore} from '../../../stores/useConfigStore';
import {insertDesktopEntry} from '../../../core/tiles/mixedGrid';
import {canMergeSites} from '../../../core/tiles/siteFolders';
import type {FlowDropPlan, FlowEdge} from '../../../core/tiles/flowDrop';

type Drop = {groupId: string; folderId?: string; mergeWithId?: string; edge?: FlowEdge};
type Indicator = {groupId:string; left:number; top:number; width:number; height:number};
type Hit = {drop:Drop; mergeId?:string; indicator?:Indicator};

export function useFolderDrop(getPlan: () => FlowDropPlan) {
    const ui = useUiStore();
    const store = useConfigStore();
    const preview = ref('');
    const indicator = ref<Indicator>();
    let target: Drop | undefined;
    let cancelled = false;

    // Use the exact same resolver for the pointer preview, native drop and touch release.
    function resolve(element: Element | null, x: number, y: number): Hit | undefined {
        const drag = ui.dragState;
        if (cancelled || !element || !drag.item) return;
        const groupId = drag.fromGroupId;
        const lane = element.closest<HTMLElement>('.tile-lane');
        if (!lane || lane.closest<HTMLElement>('[data-group-section-id]')?.dataset.groupSectionId !== groupId) return;
        const plan = getPlan();
        if (!plan) return;
        const cell = element.closest<HTMLElement>('[data-grid-id]');
        if (cell?.dataset.gridId === drag.item.id) return;
        const laneWidth = lane.clientWidth;
        let position;
        if (cell) {
            const face = cell.querySelector('.bookmark-icon .site-icon-container, .face') ?? cell;
            const rect = face.getBoundingClientRect();
            const dx = (x - rect.left) / rect.width - .5;
            // Only loose sites can merge, and only when aimed at the icon.
            if (drag.item.tileType === 'site' && (cell.dataset.siteId || cell.dataset.folderId) &&
                Math.abs(dx) <= .36 && Math.abs(y - rect.top - rect.height / 2) <= rect.height * .39) {
                const drop = cell.dataset.folderId
                    ? {groupId, folderId:cell.dataset.folderId}
                    : {groupId, mergeWithId:cell.dataset.gridId};
                return {drop, mergeId:cell.dataset.gridId};
            }
            position = plan.onItem(cell.dataset.gridId!,dx,laneWidth);
        } else {
            const rect = lane.getBoundingClientRect();
            position = plan.inSpace(x - rect.left - lane.clientLeft, y - rect.top - lane.clientTop, laneWidth);
        }
        if (!position) return;
        return {drop:{groupId, edge:position.edge}, indicator:{groupId, ...position.bounds}};
    }

    function hover(element: Element | null, x: number, y: number) {
        const hit = resolve(element,x,y);
        preview.value = hit?.mergeId ?? '';
        const box = hit?.indicator;
        const previous = indicator.value;
        if (!box || !previous || previous.left !== box.left || previous.top !== box.top ||
            previous.width !== box.width || previous.height !== box.height) {
            indicator.value = box;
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
        target = resolve(element,x,y)?.drop;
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
        indicator.value = undefined;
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
        indicator.value = undefined;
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
    return {preview, indicator, start, finish};
}
