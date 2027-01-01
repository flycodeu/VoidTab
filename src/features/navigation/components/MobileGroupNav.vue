<script setup lang="ts">
import {ref, watch} from 'vue';
import {useResizeObserver} from '@vueuse/core';
import {PhGear} from '@phosphor-icons/vue';
import {getWorkspaceTileCount, type RuntimeWorkspace} from '../../../core/tiles/tileAccess';
import {resolvePhosphorIcon} from '../../../shared/icons/phosphorIconMap';

const props = defineProps<{
  show: boolean;
  groups: RuntimeWorkspace[];
  activeGroupId: string;
}>();
const emit = defineEmits<{
  (e: 'update:activeGroupId', id: string): void;
  (e: 'openSettings'): void;
  (e: 'viewport', v: {width: number; isNarrow: boolean}): void;
}>();

const barRef = ref<HTMLElement>();
const scrollerRef = ref<HTMLElement>();

function revealSelection() {
  const list = scrollerRef.value;
  const selected = list?.querySelector<HTMLElement>('[aria-current="page"]');
  if (!list?.clientWidth || !selected) return;
  const item = selected.getBoundingClientRect();
  const host = list.getBoundingClientRect();
  if (item.left < host.left) list.scrollLeft += item.left - host.left;
  else if (item.right > host.right) list.scrollLeft += item.right - host.right;
}

useResizeObserver(barRef, ([entry]) => {
  const width = entry.contentRect.width;
  emit('viewport', {width, isNarrow: width > 0 && width <= 520});
  revealSelection();
});
watch([() => props.activeGroupId, () => props.groups.map(group => group.id)], revealSelection, {flush: 'post'});
</script>

<template>
  <nav v-if="show" ref="barRef" class="mobile-nav fixed inset-x-0 bottom-0 flex lg:hidden"
       data-group-strip data-wheel-boundary-switch="true" aria-label="移动分组导航">
    <div ref="scrollerRef" class="groups" aria-label="移动分组列表">
      <button v-for="group in groups" :key="group.id" type="button"
              @click="emit('update:activeGroupId', group.id)"
              :title="group.title" :style="{'--group-color': group.iconColor || undefined}"
              :aria-label="`切换到分组：${group.title}，${getWorkspaceTileCount(group, 'desktop')} 个项目`"
              :aria-current="activeGroupId === group.id ? 'page' : undefined">
        <component :is="resolvePhosphorIcon(group.icon, 'SquaresFour')" :size="21"
                   :weight="activeGroupId === group.id ? 'fill' : 'duotone'" aria-hidden="true"/>
        <span>{{ group.title }}</span>
      </button>
    </div>
    <button type="button" class="settings" @click="emit('openSettings')" aria-label="打开设置" title="打开设置">
      <PhGear :size="21" weight="duotone" aria-hidden="true"/>
    </button>
  </nav>
</template>

<style scoped>
.mobile-nav {
  align-items: center;
  gap: 10px;
  padding: 8px max(10px, env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left));
  border-top: 1px solid var(--sidebar-border);
  background: rgba(var(--sidebar-surface-rgb), .9);
  color: var(--sidebar-text);
  backdrop-filter: blur(20px);
}
.groups {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 4px;
  overflow: auto hidden;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}
.groups::-webkit-scrollbar {display: none}
button {
  flex: 1 0 54px;
  height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 4px;
  border-radius: 12px;
  user-select: none;
}
button:focus-visible {outline: 2px solid currentColor; outline-offset: -2px}
button:hover {background: color-mix(in srgb, currentColor 6%, transparent)}
.groups svg {color: var(--group-color, currentColor)}
.groups span {max-width: 100%; font-size: 12px; line-height: 16px; letter-spacing: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap}
.groups button {min-width: 0}
.groups button[aria-current] {
  background: color-mix(in srgb, var(--group-color, var(--accent-color)) 16%, transparent);
  font-weight: 650;
}
.groups button[aria-current] svg {color: color-mix(in srgb, var(--group-color, var(--accent-color)) 80%, currentColor)}
.settings {flex: 0 0 44px; height: 44px}
@media (min-width: 480px) {
  .groups button {flex-basis: 72px}
}
</style>
