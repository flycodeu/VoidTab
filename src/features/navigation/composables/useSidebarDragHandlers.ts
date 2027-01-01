import {onUnmounted} from 'vue';

type DragState = {
    isDragging: boolean;
    fromGroupId?: string;
    item?: { id: string } | null;
};

export function useSidebarDragHandlers(options: {
    dragState: DragState;
    getActiveGroupId: () => string;
    setActiveGroupId: (id: string) => void;
    hoverDelay?: number; // 默认 600
}) {
    let hoverTimer: ReturnType<typeof setTimeout> | null = null;

    // 清除定时器
    const clearTimer = () => {
        if (hoverTimer) clearTimeout(hoverTimer);
        hoverTimer = null;
    };

    // 拖拽进入事件
    const handleDragEnter = (groupId: string) => {
        // 判断是否正在拖拽，并且不是当前活动的 group
        if (!options.dragState?.isDragging) return;
        if (groupId === options.getActiveGroupId()) return;

        // 清除旧定时器
        clearTimer();

        // 设置延迟，改变活动的 group
        hoverTimer = setTimeout(() => {
            options.setActiveGroupId(groupId);
            hoverTimer = null;
        }, options.hoverDelay ?? 600);
    };

    // 拖拽离开事件
    const handleDragLeave = () => {
        clearTimer();
    };

    // MainGrid commits the move in Sortable's end callback for all navigation positions.
    const handleDrop = (targetGroupId: string) => {
        clearTimer();
        if (options.dragState.isDragging) options.setActiveGroupId(targetGroupId);
    };

    // 组件卸载时清除定时器
    onUnmounted(() => {
        clearTimer();
    });

    return {
        handleDragEnter,
        handleDragLeave,
        handleDrop
    };
}
