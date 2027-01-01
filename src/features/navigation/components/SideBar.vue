<script setup lang="ts">
import {computed, onBeforeUnmount, ref, watch} from 'vue';
import {useResizeObserver, useWindowSize} from '@vueuse/core';
import {VueDraggable} from 'vue-draggable-plus';
import {PhGear, PhPlus} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useUiStore} from '../../../stores/ui/useUiStore';
import type {RuntimeWorkspace} from '../../../core/tiles/tileAccess';
import GroupPicker from './GroupPicker.vue';
import {railLayout} from './sidebar/railLayout';
import SidebarGroupButton from './sidebar/SidebarGroupButton.vue';
import {useSidebarDragHandlers} from '../composables/useSidebarDragHandlers';
import BrandLogo from '../../../app/shell/BrandLogo.vue';

const ui = useUiStore();
const store = useConfigStore();
const props = defineProps<{ activeGroupId: string; isFocusMode: boolean; editing: boolean }>();
const emit = defineEmits<{
  (e: 'update:activeGroupId', id: string): void;
  (e: 'openSettings'): void;
  (e: 'openGroupDialog'): void;
}>();

const handleGroupContextMenu = (e: MouseEvent, group: RuntimeWorkspace) => {
  ui.openContextMenu(e, group, 'group', group.id);
};
const {handleDragEnter, handleDragLeave, handleDrop} = useSidebarDragHandlers({
  dragState: ui.dragState,
  getActiveGroupId: () => props.activeGroupId,
  setActiveGroupId: (id) => emit('update:activeGroupId', id),
  hoverDelay: 600,
});

const theme = computed(() => store.config.theme);
const sidebarPos = computed(() => theme.value.sidebarPos || 'left');
const isHorizontal = computed(() => sidebarPos.value === 'top' || sidebarPos.value === 'bottom');
const shouldRenderSidebar = computed(() => !props.isFocusMode && theme.value.showSidebar !== false);
const logoUrl = computed(() => theme.value.customLogoUrl);
const title = computed(() => !theme.value.sidebarIconsOnly && theme.value.showSidebarTitle
    ? theme.value.customLogoText?.trim() || 'VoidTab' : '');
const modern = computed(() => theme.value.homeStyle === 'modern');
const showBrand = computed(() => !modern.value && !isHorizontal.value && !!(logoUrl.value || title.value));
const {height} = useWindowSize();
const rail = computed(() => railLayout(height.value, store.config.layout.length, modern.value, showBrand.value, props.editing, theme.value.sidebarIconsOnly));
const railStyle = computed(() => ({
  '--rail-alpha': (theme.value.sidebarOpacity ?? 40) / 100,
  '--rail-top': rail.value.top + 'px',
  '--rail-bottom': rail.value.inset + 'px',
  '--rail-action': rail.value.action + 'px',
  '--rail-gap': rail.value.gap + 'px',
  '--rail-picker': rail.value.picker + 'px',
  '--group-size': rail.value.row + 'px',
  '--rail-height': rail.value.slots * rail.value.row + 'px',
  '--sidebar-breath-duration': Math.min(12, Math.max(1, Number(theme.value.breathingDuration) || 3)) + 's',
}));

const listRef = ref<HTMLElement | null>(null);
let activeScrollRaf: number | null = null;

// Keep the selected button visible without shifting buttons that already fit.
function scrollActiveGroupIntoView(id: string, animate = true) {
  if (activeScrollRaf != null) cancelAnimationFrame(activeScrollRaf);
  activeScrollRaf = requestAnimationFrame(() => {
    activeScrollRaf = null;
    const host = listRef.value;
    if (!host || !host.clientWidth || !host.clientHeight || ui.isGroupSorting) return;
    const el = Array.from(host.querySelectorAll<HTMLElement>('[data-group-id]'))
        .find(button => button.dataset.groupId === id);
    if (!el) return;

    const frame = host.getBoundingClientRect();
    const item = el.getBoundingClientRect();
    const behavior = animate && (isHorizontal.value || Math.abs(item.top - frame.top) < frame.height * 1.5) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto';
    if (isHorizontal.value) {
      if (item.left >= frame.left && item.right <= frame.right) return;
      const targetLeft = host.scrollLeft + (item.left < frame.left ? item.left - frame.left : item.right - frame.right);
      host.scrollTo({left: targetLeft, behavior});
    } else {
      if (item.top >= frame.top - 1 && item.bottom <= frame.bottom + 1) return;
      const targetTop = host.scrollTop + (item.top < frame.top ? item.top - frame.top : item.bottom - frame.bottom);
      host.scrollTo({top: targetTop, behavior});
    }
  });
}
watch(() => props.activeGroupId, id => scrollActiveGroupIntoView(id), {flush: 'post'});
watch([sidebarPos, () => store.config.layout.map(group => group.id)], () => {
  scrollActiveGroupIntoView(props.activeGroupId, false);
}, {flush: 'post'});
useResizeObserver(listRef, () => scrollActiveGroupIntoView(props.activeGroupId, false));

// The global wheel handler changes groups. While reordering, scroll just this strip.
function onWheelWhileSorting(e: WheelEvent) {
  const host = listRef.value;
  if (!host || e.ctrlKey || e.metaKey) return;
  if (e.cancelable) e.preventDefault();
  e.stopPropagation();
  const delta = isHorizontal.value && Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  const scale = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 32 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 240 : 1;
  const step = Math.max(-240, Math.min(240, delta * scale));
  if (isHorizontal.value) host.scrollLeft += step;
  else host.scrollTop += step;
}

function onGroupSortStart() {
  ui.setGroupSorting(true);
  window.addEventListener('wheel', onWheelWhileSorting, {capture: true, passive: false});
}
function resetSorting() {
  ui.setGroupSorting(false);
  window.removeEventListener('wheel', onWheelWhileSorting, true);
}
function onGroupSortEnd() {
  resetSorting();
  scrollActiveGroupIntoView(props.activeGroupId, false);
  void store.saveConfig();
}
onBeforeUnmount(() => {
  if (activeScrollRaf != null) cancelAnimationFrame(activeScrollRaf);
  resetSorting();
});
</script>

<template>
  <div v-if="shouldRenderSidebar" class="rail-anchor" :class="[sidebarPos, {retract: !isHorizontal && theme.sidebarAutoHide && !editing && !ui.dragState.isDragging && !ui.isGroupSorting, symbols: !isHorizontal && theme.sidebarIconsOnly}]">
    <aside class="sidebar-rail" :class="{modern, sorting: ui.isGroupSorting, horizontal: isHorizontal, breathing: theme.breathingLight, neon: theme.neonGlow}"
           :data-side="sidebarPos" :style="railStyle" role="navigation" aria-label="分组导航"
           data-group-strip data-wheel-boundary-switch="true" :data-wheel-lock="editing || undefined">
      <div v-if="showBrand" class="brand" :title="title">
        <BrandLogo v-if="logoUrl" aria-hidden="true"/>
        <span v-if="title">{{ title }}</span>
      </div>

      <div ref="listRef" class="group-list" aria-label="分组列表">
        <VueDraggable v-model="store.config.layout" :animation="180" class="groups"
                      handle=".group-sort-handle" ghost-class="group-ghost" drag-class="group-drag"
                      :delay-on-touch-only="true" :delay="220" :disabled="ui.dragState.isDragging || (modern && !editing)"
                      @start="onGroupSortStart" @end="onGroupSortEnd">
          <SidebarGroupButton
              v-for="group in store.config.layout" :key="group.id" :group="group"
              class="group-sort-handle sidebar-group-btn"
              :active="activeGroupId === group.id"
              :showDropHint="ui.dragState.isDragging && activeGroupId !== group.id"
              :horizontal="isHorizontal"
              :onSelect="id => emit('update:activeGroupId', id)"
              :onContextMenu="handleGroupContextMenu"
              :onDragEnter="handleDragEnter" :onDragLeave="handleDragLeave" :onDrop="handleDrop"/>
        </VueDraggable>
      </div>

      <GroupPicker v-if="!isHorizontal" :active="activeGroupId" :position="sidebarPos"
                   :overflow="rail.overflow" @select="emit('update:activeGroupId', $event)"/>
      <button v-if="rail.add" class="rail-tool add-group"
              type="button" @click="emit('openGroupDialog')" aria-label="新建分组" title="新建分组">
        <PhPlus :size="21" aria-hidden="true"/>
      </button>
      <button v-if="!modern" class="rail-tool settings"
              type="button" @click="emit('openSettings')" aria-label="打开设置" title="系统设置">
        <PhGear :size="21" aria-hidden="true"/>
      </button>
    </aside>
  </div>
</template>

<style scoped>
.rail-anchor {
  position: fixed;
  pointer-events: none;
  align-items: center;
  justify-content: center;
}
.left, .right {inset-block: 0}
.left {left: 0}
.right {right: 0}
.top, .bottom {inset-inline: 24px}
.top {top: 12px}
.bottom {bottom: 12px}

.sidebar-rail[data-side] {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: var(--rail-width);
  max-height: 100%;
  padding: var(--rail-top) 4px var(--rail-bottom);
  overflow: hidden;
  height: 100%;
  --ink: var(--home-ink, var(--sidebar-text));
  --surface: var(--home-panel, rgba(var(--sidebar-surface-rgb), 1));
  color: color-mix(in srgb, var(--ink) 84%, transparent);
  background: color-mix(in srgb, var(--surface) calc(100% * var(--rail-alpha)), transparent);
  border: 0;
  backdrop-filter: blur(var(--sidebar-blur)) saturate(var(--sidebar-saturate));
  -webkit-backdrop-filter: blur(var(--sidebar-blur)) saturate(var(--sidebar-saturate));
  transition: background-color .16s, border-color .16s, box-shadow .16s;
}
.sidebar-rail.horizontal {
  background: rgba(var(--sidebar-surface-rgb), var(--sidebar-control-alpha));
  border: 1px solid var(--sidebar-border);
  box-shadow: 0 6px 30px rgb(14 25 44 / 9%), 0 1px 4px rgb(14 25 44 / 4%);
  width: max-content;
  max-width: min(1180px, 100%);
  height: 56px;
  padding: 5px 6px;
  flex-direction: row;
  border-radius: 18px;
}
.brand {
  position: absolute;
  inset: 10px 4px auto;
  height: 58px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 3px;
}
.brand :deep(.brand-logo) {width: 30px; height: 30px; border-radius: 9px}
.brand span {
  max-width: 100%;
  overflow: hidden;
  line-height: 14px;
  text-align: center;
  text-wrap: balance;
  overflow-wrap: anywhere;
  font-size: 12px;
  font-weight: 600;
}
.group-list {
  flex: 0 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  overflow: hidden auto;
  scrollbar-width: none;
  overscroll-behavior: contain;
}
.group-list::-webkit-scrollbar {display: none}
.groups {
  display: flex;
  flex-direction: column;
  gap: 0;
}
.sidebar-rail:not(.horizontal) .group-list {max-height: var(--rail-height)}
.sidebar-rail:not(.horizontal,.sorting) .group-list {scroll-snap-type: y mandatory}
.sidebar-rail:not(.horizontal) .sidebar-group-btn {scroll-snap-align: start}
.horizontal .group-list {width: auto; overflow: auto hidden}
.horizontal .groups {flex-direction: row; gap: 4px; width: max-content}
.rail-tool {
  flex: none;
  display: grid;
  place-items: center;
  width: min(100%, 40px);
  height: var(--rail-action);
  border-radius: 12px;
  color: inherit;
  transition: color .16s, background-color .16s;
}
.rail-tool:hover {background: var(--home-hover,var(--sidebar-active)); color:var(--ink)}
.rail-tool:focus-visible {outline: 2px solid currentColor; outline-offset: -2px}
.add-group {margin-block: var(--rail-gap) 0}
.settings {margin-top: auto}
.horizontal .rail-tool {margin: 0 0 0 2px; height: 40px; width: 38px}
.horizontal .add-group {margin-left: 8px; position: relative}
.horizontal .add-group::before {
  content: '';
  position: absolute;
  left: -5px;
  width: 1px;
  height: 22px;
  background: var(--sidebar-divider);
}
.group-ghost {opacity: .32}
.group-drag {cursor: grabbing}

.sidebar-rail.neon {border-color: var(--accent-color); box-shadow: 0 0 12px rgba(var(--accent-color-rgb), .5)}
@media (prefers-reduced-motion: no-preference) {
  .sidebar-rail.breathing {animation: rail-glow var(--sidebar-breath-duration, 3s) ease-in-out infinite}
}
@keyframes rail-glow {
  50% {border-color: rgba(var(--accent-color-rgb), .75); box-shadow: 0 0 14px rgba(var(--accent-color-rgb), .2)}
}
.symbols :deep(.group-button .title), .symbols :deep(.all span) {display:none}
.symbols :deep(.count) {
  right: -6px;
  top: -7px;
  font-size: 8px;
  padding-inline: 2px;
  line-height: 13px;
  min-width: 13px;
}
@media (hover:hover) and (pointer:fine) {
  .retract {pointer-events:auto; width:10px; justify-content:flex-start}
  .retract.right {justify-content:flex-end}
  .retract .sidebar-rail {flex:none; transition:transform .18s, opacity .18s}
  .retract:not(:hover,:focus-within,:has(dialog[open])) .sidebar-rail {
    transform:translateX(calc(-100% + 4px)); opacity:.28;
  }
  .retract.right:not(:hover,:focus-within,:has(dialog[open])) .sidebar-rail {transform:translateX(calc(100% - 4px))}
}
@media (prefers-reduced-motion:reduce) {.retract .sidebar-rail {transition:none}}
@media (max-height: 319px) {
  .brand {display: none}
}
</style>
