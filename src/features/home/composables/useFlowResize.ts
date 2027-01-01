import {onBeforeUnmount, shallowRef} from 'vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {touchWorkspace} from '../../../core/tiles/siteFolders';
import {touchRevision} from '../../../core/tiles/tileAccess';
import {shortcutLimit, type GridMetrics} from '../../../core/tiles/gridMetrics';
import type {DesktopEntry} from '../../../core/tiles/mixedGrid';
import type {TileSize,TileSizeRules,Workspace} from '../../../core/tiles/contracts';

export function useFlowResize(rulesFor: (entry: DesktopEntry) => TileSizeRules | undefined) {
    const store = useConfigStore();
    const flowResize = shallowRef<TileSize & {id:string}>();
    let cancel = () => {};
    const cancelFlowResize = () => cancel();
    onBeforeUnmount(cancelFlowResize);

    function startFlowResize(event: PointerEvent, group: Workspace, item: DesktopEntry,
                             initial: TileSize, metrics: GridMetrics, minHeight: number) {
        if (event.button !== 0 || !event.isPrimary) return;
        cancel();
        const rules = rulesFor(item);
        const cap = Math.max(1, store.config.theme.maxTileSpan || 6);
        const min = rules?.min || {w:1,h:1};
        const max = item.tileType === 'site' ? shortcutLimit : rules?.max || {w:cap,h:cap};
        const maxW = Math.min(metrics.cols, Math.max(min.w,Math.min(cap,max.w)));
        const maxH = Math.max(min.h,Math.min(cap,max.h));
        const allowed = rules?.allowed?.filter(s => s.w <= maxW && s.h <= maxH);
        if (rules?.allowed?.length && !allowed?.length) return;
        // Keep pointerup and the following click on the handle when the
        // whole group recenters while its number of occupied tracks changes.
        if (event.currentTarget instanceof Element) event.currentTarget.setPointerCapture(event.pointerId);
        const stepX = metrics.unit + metrics.gap;
        const stepY = Math.max(metrics.unit, minHeight) + (metrics.rowGap ?? metrics.gap);

        function move(e: PointerEvent) {
            if (e.pointerId !== event.pointerId) return;
            const w = Math.min(maxW,Math.max(min.w,initial.w + Math.round((e.clientX-event.clientX)/stepX)));
            const h = Math.min(maxH,Math.max(min.h,initial.h + Math.round((e.clientY-event.clientY)/stepY)));
            const distance = (s: TileSize) => (w-s.w)**2 + (h-s.h)**2;
            const size = allowed?.length ? allowed.reduce((a,b) => distance(a)<=distance(b)?a:b) : {w,h};
            if (flowResize.value?.w !== size.w || flowResize.value.h !== size.h)
                flowResize.value = {id:item.id,w:size.w,h:size.h};
        }
        function finish(e: PointerEvent) {
            if (e.pointerId !== event.pointerId) return;
            move(e);
            const size = flowResize.value;
            cancel();
            if (!size || size.w === initial.w && size.h === initial.h) return;
            const {w,h} = size;
            if (item.tileType === 'folder') {
                item.folder.flowSize = {w,h};
                touchWorkspace(group);
            } else if (item.tileType === 'site') {
                item.flowSize = {w,h};
                touchRevision(item);
            } else {
                store.updateItemSize(group.id,item.id,w,h);
                return;
            }
            void store.saveConfig();
        }
        function escape(e: KeyboardEvent) {
            if (e.key === 'Escape') {
                e.stopPropagation();
                cancel();
            }
        }
        cancel = () => {
            window.removeEventListener('pointermove',move);
            window.removeEventListener('pointerup',finish);
            window.removeEventListener('pointercancel',cancelFlowResize);
            window.removeEventListener('blur',cancelFlowResize);
            window.removeEventListener('resize',cancelFlowResize);
            window.removeEventListener('keydown',escape,true);
            flowResize.value = undefined;
            cancel = () => {};
        };
        flowResize.value = {id:item.id,w:initial.w,h:initial.h};
        window.addEventListener('pointermove',move);
        window.addEventListener('pointerup',finish);
        window.addEventListener('pointercancel',cancelFlowResize);
        window.addEventListener('blur',cancelFlowResize);
        window.addEventListener('resize',cancelFlowResize);
        window.addEventListener('keydown',escape,true);
    }
    return {flowResize,startFlowResize,cancelFlowResize};
}
