<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue';
import {useConfigStore} from '../../../stores/useConfigStore.ts';
import {useUiStore} from '../../../stores/ui/useUiStore.ts';
import type {SidebarPosition} from '../../../core/config/types.ts';

import GroupMenu from '../../navigation/components/GroupMenu.vue';
import TimeWidget from '../../widgets/builtins/clock/TimeWidget.vue';
import SearchBar from '../../widgets/builtins/search/SearchBar.vue';
import MainGrid from './MainGrid.vue';

const props = defineProps<{
  isFocusMode: boolean;
  activeGroupId: string;
  isEditMode: boolean;
  sidebarPos: SidebarPosition;
  showSidebar: boolean;

  mobileNarrow?: boolean;
  mobileWidth?: number;
}>();

const emit = defineEmits<{
  (e: 'openSettings'): void;
  (e: 'selectGroup', id:string): void;
  (e: 'toggleFocus'): void;
  (e: 'openGroupDialog'): void;
  (e: 'openWidgets', groupId?: string): void;
  (e: 'update:isEditMode', val: boolean): void;
  (e: 'update:activeGroupId', id: string): void;
}>();

const store = useConfigStore();
const ui = useUiStore();

const modern = computed(() => store.config.theme.homeStyle === 'modern');
const navPosition = computed(() => store.config.theme.centerNav ? 'center' : store.config.theme.sidebarPos);
const showMenu = computed(() => modern.value && props.showSidebar && !props.isFocusMode && store.config.layout.length &&
    (props.isEditMode || navPosition.value !== 'center' || store.config.layout.length > 1));
const userCardW = computed(() => {
  const w = Number((store.config.theme as any)?.siteCard?.w ?? 2);
  return Number.isFinite(w) ? Math.max(1, Math.min(16, Math.round(w))) : 2;
});

const effectiveCardW = computed(() => {
  const force2 = !!props.mobileNarrow;
  return force2 ? Math.min(userCardW.value, 2) : userCardW.value;
});

const userCardH = computed(() => {
  const h = Number((store.config.theme as any)?.siteCard?.h ?? 1);
  return Number.isFinite(h) ? Math.max(1, Math.min(16, Math.round(h))) : 1;
});

const classicNav = computed(() => props.showSidebar && !props.isFocusMode ? props.sidebarPos : undefined);
const handleGlobalContextMenu = (e: MouseEvent) => {
  e.preventDefault();
  if (props.isFocusMode) return;
  const section = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-group-section-id]') : null;
  ui.openContextMenu(e, null, 'blank', section?.dataset.groupSectionId || props.activeGroupId);
};

const handleBackgroundClick = (e: MouseEvent) => {
  if ((e.target as HTMLElement).closest('button,a,input,select,textarea,nav,.site-tile,[role=dialog]')) return;
  if (props.isEditMode) emit('update:isEditMode', false);
};

const mainRef = ref<HTMLElement | null>(null);
let groupSyncRaf: number | null = null;
let keepActiveOnResize = false;

const getGroupSections = () => {
  const host = mainRef.value;
  if (!host) return [];
  return Array.from(host.querySelectorAll<HTMLElement>('[data-group-section="1"]'));
};

const resolveActiveGroupFromScroll = () => {
  const host = mainRef.value;
  const sections = getGroupSections();
  if (!host || !sections.length) return '';

  if (host.scrollTop <= 1) return sections[0]?.dataset.groupSectionId || '';
  if (host.scrollTop + host.clientHeight >= host.scrollHeight - 2) {
    return sections[sections.length - 1]?.dataset.groupSectionId || '';
  }

  const hostRect = host.getBoundingClientRect();
  const anchorY = hostRect.top + Math.min(hostRect.height * 0.36, 280);
  let active = sections[0];

  for (const section of sections) {
    const rect = section.getBoundingClientRect();
    if (rect.top <= anchorY) {
      active = section;
    } else {
      break;
    }
  }

  return active?.dataset.groupSectionId || '';
};

const syncActiveGroupFromScroll = () => {
  groupSyncRaf = null;
  const resizing = keepActiveOnResize;
  keepActiveOnResize = false;
  if (props.isFocusMode) return;

  // Changing the column count can move a section by several screens. Keep the
  // selection visible before resuming scroll-based navigation.
  const host = mainRef.value;
  if (resizing && host && host.scrollTop > 1 && !props.isEditMode && store.config.theme.showAllGroupsInMain) {
    const section = getGroupSections().find(el => el.dataset.groupSectionId === props.activeGroupId);
    if (section) {
      const frame = host.getBoundingClientRect();
      const rect = section.getBoundingClientRect();
      if (rect.bottom <= frame.top || rect.top >= frame.bottom ||
          (rect.height <= frame.height && rect.bottom > frame.bottom)) {
        host.scrollTop += rect.top - frame.top - Math.min(frame.height * .18, 96);
      }
      return;
    }
  }

  const id = resolveActiveGroupFromScroll();
  if (id && id !== props.activeGroupId) {
    emit('update:activeGroupId', id);
  }
};

const requestGroupScrollSync = () => {
  if (groupSyncRaf != null) return;
  groupSyncRaf = requestAnimationFrame(syncActiveGroupFromScroll);
};

const onMainResize = () => {
  keepActiveOnResize = true;
  requestGroupScrollSync();
};

onMounted(() => {
  void nextTick(requestGroupScrollSync);
  window.addEventListener('resize', onMainResize, {passive: true});
});

onBeforeUnmount(() => {
  if (groupSyncRaf != null) cancelAnimationFrame(groupSyncRaf);
  groupSyncRaf = null;
  window.removeEventListener('resize', onMainResize);
});

watch(
    () => [props.isFocusMode, props.isEditMode, store.config.layout.length],
    () => void nextTick(requestGroupScrollSync),
    {flush: 'post'}
);
</script>

<template>
  <main
      ref="mainRef"
      id="main-content"
      tabindex="-1"
      aria-label="主内容"
      data-main-scroll="1"
      :data-wheel-boundary-switch="!isEditMode ? 'true' : null"
      :data-wheel-lock="isEditMode ? 'true' : null"
      class="flex-1 relative overflow-x-hidden overflow-y-auto no-scrollbar"
      :class="[modern ? 'desktop-main' : 'classic-main', {focused: isFocusMode, arranging: isEditMode,
               'no-clock': !store.config.theme.showTime}]"
      :data-classic-nav="!modern ? classicNav : undefined"
      @scroll.passive="requestGroupScrollSync"
      @contextmenu="handleGlobalContextMenu"
      @click="handleBackgroundClick"
  >
    <transition name="fade-slide">
      <div
          v-if="store.config.theme.showTime"
          :class="modern ? 'desktop-mast' : 'classic-mast'"
      >
        <TimeWidget @toggle-focus="emit('toggleFocus')"/>
      </div>
    </transition>

    <div :class="modern ? 'desktop-search' : 'classic-search'">
      <div class="w-full flex justify-center pointer-events-auto max-w-[680px]">
        <SearchBar :active-group-id="activeGroupId"/>
      </div>
    </div>

    <GroupMenu v-if="showMenu && navPosition !== 'left' && navPosition !== 'right'" :active="activeGroupId" :editing="isEditMode" :position="navPosition"
               @select="emit('selectGroup',$event)" @add="emit('openGroupDialog')"/>
    <div
        v-show="!isFocusMode"
        :class="modern ? ['desktop-content', {'without-tabs': !showMenu || navPosition!=='center'}] :
            'classic-content'"
        @contextmenu.stop="handleGlobalContextMenu"
    >
      <MainGrid
          v-show="!isFocusMode"
          :activeGroupId="activeGroupId"
          :isEditMode="isEditMode"
          :siteCardW="effectiveCardW"
          :siteCardH="userCardH"
          @openSettings="emit('openSettings')"
          @openGroupDialog="emit('openGroupDialog')"
          @openWidgets="emit('openWidgets', $event)"
      />
    </div>
  </main>
</template>

<style scoped>
.classic-main {
  --top-space: clamp(62px, calc(8svh + 4px), 110px);
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  padding: var(--top-space) clamp(16px, 3vw, 56px) 0;
}
.classic-main > * {flex-shrink: 0}
.classic-main:is([data-classic-nav="left"], [data-classic-nav="right"]) {padding-inline: max(90px, calc(var(--rail-width) + 24px))}
.classic-main[data-classic-nav="top"] {padding-top: max(92px, var(--top-space))}
.classic-main.no-clock {--top-space: clamp(96px, 19svh, 240px)}
.classic-main.no-clock[data-classic-nav="top"] {padding-top: max(148px, var(--top-space))}
.classic-main.focused {padding-top: 22svh}
.classic-mast {margin-bottom: clamp(19px, 2.8svh, 34px)}
.classic-mast :deep(.clock-wrap) {margin: 0}
.classic-search {position: relative; z-index: 30; width: min(100%, 680px)}
.classic-content {
  width: 100%;
  padding: clamp(8px, 1.3svh, 20px) 0 calc(24px + env(safe-area-inset-bottom));
}
.classic-main[data-classic-nav="bottom"] {max-height: calc(100% - 76px - env(safe-area-inset-bottom))}
@media (min-width: 1024px) {
  /* Keep the search action clear of the fixed toolbar when scrolling. */
  .classic-main:not(.focused) .classic-search {max-width: calc(100vw - 528px)}
  .classic-main[data-classic-nav="top"] :deep(.group-section) {scroll-margin-top: 144px}
}
@media (max-width: 1023px) {
  .classic-main {--top-space: clamp(80px, 10svh, 120px)}
}
@media (max-height: 800px) {
  .classic-mast :deep(.clock-time) {font-size: clamp(38px, 6svh, 48px)}
  .classic-content {padding-top: 4px}
}

.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: all 0.5s cubic-bezier(0.16, 1, 0.3, 1);
  max-height: 200px;
  opacity: 1;
}

.fade-slide-enter-from,
.fade-slide-leave-to {
  opacity: 0;
  max-height: 0;
  margin-bottom: 0;
  transform: scale(0.9);
}

.no-scrollbar {
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.no-scrollbar::-webkit-scrollbar {
  width: 0;
  height: 0;
  display: none;
}
</style>
