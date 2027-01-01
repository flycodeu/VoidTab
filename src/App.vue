<script setup lang="ts">
import {configureCardKey} from './core/tiles/context';
import {computed, defineAsyncComponent, provide, onMounted, onUnmounted, ref, watch} from 'vue';
import {PhSpinner, PhWarning} from '@phosphor-icons/vue';
import {useTheme} from './shared/composables/theme/useTheme.ts';
import {useThemeRuntimeSync} from './shared/composables/theme/useThemeRuntimeSync.ts';
import {useConfigStore} from './stores/useConfigStore';
import {useUiStore} from './stores/ui/useUiStore.ts';
import {useDialogs} from './shared/composables/dialog/useDialogs.ts';
import {useAppDragAutoScroll} from './app/composables/useAppDragAutoScroll';
import {useAppGroupNavigation} from './app/composables/useAppGroupNavigation';
import {useBackgroundIconRefresh} from './app/composables/useBackgroundIconRefresh';
import {useDesktopViewport} from './app/composables/useDesktopViewport';
import {shouldExitHomeMode} from './app/shell/homeModeEscape';
import type {SidebarPosition} from './core/config/types.ts';


import ContextMenu from './features/context-menu/components/ContextMenu.vue';
import WallpaperLayer from './app/shell/WallpaperLayer.vue';
import type {WallpaperTone} from './core/wallpaper/appearance';
import {railWidth} from './features/navigation/components/sidebar/railLayout';
import DesktopActions from './features/navigation/components/DesktopActions.vue';
import './features/home/modern.css';

import HomeMain from './features/home/components/HomeMain.vue';

import DeleteConfirmHost from './features/confirm-delete/components/DeleteConfirmHost.vue';
import ConfirmDialog from './shared/ui/dialogs/ConfirmDialog.vue';
import Toast from './shared/ui/Toast.vue';
import ErrorBoundary from './shared/ui/ErrorBoundary.vue';
import AmbientController from './app/shell/AmbientController.vue';
import MusicMiniPlayer from './app/shell/MusicMiniPlayer.vue';

const SideBar = defineAsyncComponent(() => import('./features/navigation/components/SideBar.vue'));
const TopActions = defineAsyncComponent(() => import('./features/navigation/components/TopActions.vue'));
const MobileGroupNav = defineAsyncComponent(() => import('./features/navigation/components/MobileGroupNav.vue'));
const FolderDialog = defineAsyncComponent(() => import('./features/home/components/FolderDialog.vue'));
const SettingsModal = defineAsyncComponent(() => import('./features/settings/components/SettingsModal.vue'));
const WidgetPanel = defineAsyncComponent(() => import('./features/widgets/components/WidgetPanel.vue'));
const SiteDialog = defineAsyncComponent(() => import('./shared/ui/dialogs/SiteDialog.vue'));
const GroupDialog = defineAsyncComponent(() => import('./shared/ui/dialogs/GroupDialog.vue'));
const AiChatPanel = defineAsyncComponent(() => import('./features/ai/components/AiChatPanel.vue'));
const TerminalPanel = defineAsyncComponent(() => import('./features/terminal/components/TerminalPanel.vue'));
const PrivacyVaultModal = defineAsyncComponent(() => import('./features/privacy/components/PrivacyVaultModal.vue'));
const DesignerModal = defineAsyncComponent(() => import('./features/designer/components/DesignerModal.vue'));

const store = useConfigStore();
const ui = useUiStore();
useTheme();
useThemeRuntimeSync(store);

const showAiPanel = ref(false);
const aiQuery = ref('');
const initialTab = ref('');
const advancedWidgets = ref(false);
const modern = computed(() => store.config.theme.homeStyle === 'modern');
const wallpaperTone = ref<WallpaperTone>('dark');
const homeBackground = computed(() => store.config.theme.wallpaper ? 'custom' : store.config.theme.homeBackground || 'lake');
const navPosition = computed(() => !store.config.theme.showSidebar ? 'none' :
    store.config.theme.centerNav ? 'center' : store.config.theme.sidebarPos);
const showSettings = ref(false);
const showWidgetModal = ref(false);
const showPrivacyVault = ref(false);
const showDesigner = ref(false);
const widgetPanelGroupId = ref('');
const isGlobalEditMode = ref(false);
const showDevtoolsTip = ref(false);
const mobileViewport = ref<{ width: number; isNarrow: boolean }>({
  width: 0,
  isNarrow: false,
});

const sidebarPositionCycle: SidebarPosition[] = ['left', 'right', 'top', 'bottom'];
const {isDesktopViewport, mount: mountDesktopViewport, unmount: unmountDesktopViewport} = useDesktopViewport();
const dialogLogic = useDialogs(store, ui);

const isTerminalOpen = computed(() => store.config.runtime?.terminal?.isOpen || false);
const showSidebarNav = computed(() => store.config.theme.showSidebar !== false);
const workspaceLayout = computed(() => store.config.layout);
const effectiveSidebarPos = computed<SidebarPosition>(() => {
  return isDesktopViewport.value ? store.config.theme.sidebarPos : 'bottom';
});

const isFocusMode = computed({
  get: () => store.config.focusMode,
  set: (val: boolean) => {
    store.config.focusMode = val;
    store.saveConfig();
  },
});

function canWheelSwitchGroup() {
  if (!store.isLoaded || store.config.theme.wheelSwitch === false) return false;
  if (isFocusMode.value) return false;
  if (isGlobalEditMode.value) return false;
  if (showSettings.value || showWidgetModal.value || showAiPanel.value || ui.folderDialog ||
      showDesigner.value || showPrivacyVault.value || dialogLogic.siteDialog.show || dialogLogic.groupDialog.show ||
      document.querySelector('dialog[open], [aria-modal="true"]')) return false;
  if (isTerminalOpen.value) return false;
  if (ui.contextMenu.show || ui.dragState?.isDragging) return false;
  if (ui.isGroupSorting) return false;
  return true;
}

const groupNavigation = useAppGroupNavigation({
  getGroups: () => workspaceLayout.value,
  getGroupTitle: (id) => workspaceLayout.value.find((group) => group.id === id)?.title || '',
  shouldUseContinuousScroll: () => !isGlobalEditMode.value && store.config.theme.showAllGroupsInMain,
  isWheelDisabled: () => !canWheelSwitchGroup(),
  announce: (message) => ui.announce(message),
});

const {
  activeGroupId,
  setActiveGroupId,
  selectGroupId,
  syncActiveGroupIdFromScroll,
} = groupNavigation;

const canRunDragAutoScroll = () => {
  if (!store.isLoaded) return false;
  if (isFocusMode.value) return false;
  if (!isGlobalEditMode.value) return false;
  if (showSettings.value || showWidgetModal.value || showAiPanel.value) return false;
  if (isTerminalOpen.value) return false;
  return true;
};

const dragAutoScroll = useAppDragAutoScroll({
  isEnabled: canRunDragAutoScroll,
  isDragging: () => !!ui.dragState?.isDragging || ui.isGroupSorting,
});

const backgroundIconRefresh = useBackgroundIconRefresh((options) => store.refreshAutoSiteIconsBatch(options));

const toggleSidebarPos = () => {
  if (!isDesktopViewport.value) return;

  const current = store.config.theme.sidebarPos;
  const index = sidebarPositionCycle.indexOf(current);
  store.config.theme.sidebarPos = sidebarPositionCycle[(index + 1) % sidebarPositionCycle.length] || 'left';
  store.saveConfig();
};

const handleToggleTerminal = () => {
  if (!store.config.runtime.terminal) {
    store.config.runtime.terminal = {history: [], theme: 'dark', isOpen: false};
  }
  store.config.runtime.terminal.isOpen = !store.config.runtime.terminal.isOpen;
  store.saveConfig();
};

const closeTerminal = () => {
  if (!store.config.runtime.terminal) return;
  store.config.runtime.terminal.isOpen = false;
  store.saveConfig();
};

const handleToggleEdit = (groupId?: string) => {
  const entering = !isGlobalEditMode.value;
  const current = activeGroupId.value;
  isGlobalEditMode.value = entering;
  if (entering && groupId && groupId !== current) selectGroupId(groupId);
  else if (!entering && store.config.theme.showAllGroupsInMain) selectGroupId(current);
};

const editingWidgetId = ref('');
const handleEditWidgetSettings = (item: any) => {
  const external = String(item?.tileType || '').startsWith('external:');
  openWidgetPanel(ui.contextMenu.groupId, external, external ? '' : item.id);
};

const openWidgetPanel = (groupId?: string, advanced = false, editId = '') => {
  editingWidgetId.value = editId;
  advancedWidgets.value = advanced;
  widgetPanelGroupId.value = groupId || activeGroupId.value;
  showWidgetModal.value = true;
};

provide(configureCardKey, id => {
  const group = store.config.layout.find(g => g.tiles.some(t => t.id === id));
  if (group) openWidgetPanel(group.id, false, id);
});

const openSettings = (tab = '') => {
  initialTab.value = tab;
  showSettings.value = true;
};
const settingsRequest = (e: Event) => openSettings((e as CustomEvent).detail?.tab);
const manageWidgets = () => {
  showSettings.value = false;
  openWidgetPanel(activeGroupId.value, true);
};
const openAi = (e?: Event) => {
  aiQuery.value = (e as CustomEvent | undefined)?.detail?.query || '';
  showAiPanel.value = true;
};
const openTerminal = () => { if (!isTerminalOpen.value) handleToggleTerminal(); };
const submitGroup = (data: unknown) => {
  const adding = !dialogLogic.groupDialog.isEdit;
  dialogLogic.onGroupSubmit(data);
  if (adding) selectGroupId(store.config.layout[store.config.layout.length - 1].id);
};
const toggleFocus = () => {
  isGlobalEditMode.value = false;
  isFocusMode.value = !isFocusMode.value;
};
const closeMode = (event: KeyboardEvent) => {
  if (!shouldExitHomeMode(event) || ui.contextMenu.show || showSettings.value ||
      showAiPanel.value || showWidgetModal.value || showPrivacyVault.value || isTerminalOpen.value ||
      document.querySelector('dialog[open], [aria-modal="true"]')) return;
  if (isFocusMode.value) isFocusMode.value = false;
  else if (isGlobalEditMode.value) isGlobalEditMode.value = false;
};
const desktopListeners: Record<string, EventListener> = {
  'voidtab:open-settings': settingsRequest,
  'voidtab:manage-widgets': manageWidgets,
  'voidtab:open-ai': openAi,
  'voidtab:open-terminal': openTerminal,
};
const handleMobileViewport = (v: { width: number; isNarrow: boolean }) => {
  mobileViewport.value = v;
};

const closeDevToolsTip = () => {
  showDevtoolsTip.value = false;
};

const tryOpenDevTools = () => {
  try {
    const evt = new KeyboardEvent('keydown', {
      key: 'F12',
      code: 'F12',
      keyCode: 123,
      which: 123,
      bubbles: true,
      cancelable: true,
    } as any);
    window.dispatchEvent(evt);
  } catch {
  }
  showDevtoolsTip.value = true;
};

const handlePrivacyShortcut = (event: KeyboardEvent) => {
  const isPrivacyShortcut = event.ctrlKey && event.shiftKey && (event.code === 'Period' || event.key === '.' || event.key === '>');
  if (!isPrivacyShortcut) return;
  event.preventDefault();
  showPrivacyVault.value = true;
};

const openPrivacyVault = () => {
  showPrivacyVault.value = true;
};

const openDesigner = () => {
  showDesigner.value = true;
};

const openPrivacyVaultFromSettings = () => {
  showSettings.value = false;
  showPrivacyVault.value = true;
};

// The last selection belongs to this browser, not to synced workspace data.
const lastGroupKey = 'voidtab.lastGroup';
let ready = false;
function rememberSelection() {
  if (!ready) return;
  try {
    if (store.config.theme.rememberGroup && activeGroupId.value) localStorage.setItem(lastGroupKey, activeGroupId.value);
    else localStorage.removeItem(lastGroupKey);
  } catch { /* Storage may be disabled by the host browser. */ }
}
watch([activeGroupId, () => store.config.theme.rememberGroup], rememberSelection);
onMounted(async () => {
  if (!store.isLoaded) await store.loadConfig();
  let last = '';
  try { if (store.config.theme.rememberGroup) last = localStorage.getItem(lastGroupKey) || ''; } catch {}
  const initial = store.config.layout.find(group => group.id === last) || store.config.layout[0];
  if (initial) {
    if (initial.id === last && store.config.theme.showAllGroupsInMain) selectGroupId(last);
    else setActiveGroupId(initial.id);
  }
  ready = true;
  rememberSelection();

  backgroundIconRefresh.schedule();
  mountDesktopViewport();

  for (const [name, fn] of Object.entries(desktopListeners)) window.addEventListener(name, fn);
  window.addEventListener('keydown', closeMode);

  groupNavigation.mount();
  dragAutoScroll.mount();
  window.addEventListener('keydown', handlePrivacyShortcut);
  window.addEventListener('voidtab:open-privacy-vault', openPrivacyVault);
  window.addEventListener('voidtab:open-designer', openDesigner);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handlePrivacyShortcut);
  window.removeEventListener('voidtab:open-privacy-vault', openPrivacyVault);
  window.removeEventListener('voidtab:open-designer', openDesigner);
  for (const [name, fn] of Object.entries(desktopListeners)) window.removeEventListener(name, fn);
  window.removeEventListener('keydown', closeMode);
  groupNavigation.unmount();
  dragAutoScroll.unmount();
  unmountDesktopViewport();
  backgroundIconRefresh.cancel();
});
</script>

<template>
  <ErrorBoundary>
  <a href="#main-content" class="skip-link">跳到主内容</a>
  <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ ui.announcement }}</div>

  <div v-if="!store.isLoaded" class="fixed inset-0 flex items-center justify-center bg-[#121212] text-white z-[9999]">
    <div class="flex flex-col items-center gap-4">
      <PhSpinner size="40" class="animate-spin text-[var(--accent-color)]"/>
      <span class="font-mono tracking-widest text-xs opacity-70 animate-pulse">正在初始化...</span>
    </div>
  </div>

  <div
      v-else
      class="h-screen w-full relative overflow-hidden font-sans isolate"
      :data-background="modern ? homeBackground : undefined"
      :data-wallpaper-tone="homeBackground === 'custom' ? wallpaperTone : undefined"
      :data-nav="modern ? navPosition : undefined"
      :style="{'--rail-width': railWidth(store.config.theme)+'px'}"
      :class="[
      { 'modern-home':modern, 'theme-tech-font': store.config.theme.techFont },
      { 'theme-breathing': store.config.theme.breathingLight },
      { 'theme-neon': store.config.theme.neonGlow }
    ]"
      @click="ui.closeContextMenu()"
      @contextmenu="ui.closeContextMenu()"
      style="color: var(--text-primary);"
  >
    <Transition name="fade">
      <TerminalPanel v-if="isTerminalOpen" class="z-[9999]" @close="closeTerminal"/>
    </Transition>

    <div v-show="!isTerminalOpen" class="w-full h-full relative">
      <WallpaperLayer @tone="wallpaperTone = $event"/>

      <div
          class="relative z-10 w-full h-full flex flex-col transition-all duration-500"
          :class="effectiveSidebarPos === 'right' ? 'flex-row-reverse' : 'flex-row'"
      >
        <header class="absolute top-0 left-0 right-0 z-50 pointer-events-none" aria-label="全局操作">
          <DesktopActions v-if="modern" :group-id="activeGroupId" :focus="isFocusMode" :editing="isGlobalEditMode"
                          @edit="handleToggleEdit" @focus="toggleFocus" @settings="openSettings"
                          @widgets="openWidgetPanel()" @group="dialogLogic.openAddGroupDialog"/>
          <TopActions v-else
              class="pointer-events-auto"
              :sidebarPos="effectiveSidebarPos"
              :showSidebar="showSidebarNav"
              :isFocusMode="isFocusMode"
              :isEditMode="isGlobalEditMode"
              @toggleSidebarPos="toggleSidebarPos"
              @openSettings="openSettings()"
              @toggleEdit="isGlobalEditMode = !isGlobalEditMode"
              @openWidgets="openWidgetPanel()"
              @toggleFocus="toggleFocus"
              @toggleAi="openAi()"
              @toggleTerminal="handleToggleTerminal"
          />
        </header>

        <SideBar
            v-if="showSidebarNav && (!modern || navPosition === 'left' || navPosition === 'right')"
            class="z-40" :class="modern ? 'flex' : 'hidden lg:flex'"
            :editing="isGlobalEditMode"
            :activeGroupId="activeGroupId"
            :isFocusMode="isFocusMode"
            @update:activeGroupId="selectGroupId"
            @openSettings="openSettings()"
            @openGroupDialog="dialogLogic.openAddGroupDialog"
        />

        <HomeMain
            class="flex-1 z-30"
            :isFocusMode="isFocusMode"
            :activeGroupId="activeGroupId"
            :isEditMode="isGlobalEditMode"
            @update:isEditMode="isGlobalEditMode = $event"
            :sidebarPos="effectiveSidebarPos"
            :showSidebar="showSidebarNav"
            @openSettings="openSettings()"
            @openGroupDialog="dialogLogic.openAddGroupDialog"
            @openWidgets="openWidgetPanel"
            :mobileNarrow="mobileViewport.isNarrow"
            :mobileWidth="mobileViewport.width"
            @select-group="selectGroupId"
            @toggle-focus="toggleFocus"
            @update:activeGroupId="syncActiveGroupIdFromScroll"
        />

        <ContextMenu :editing="isGlobalEditMode"
            @toggleEdit="handleToggleEdit"
            @editWidgetSettings="handleEditWidgetSettings"
            @openWidgets="openWidgetPanel"
            @edit="dialogLogic.handleContextMenuEdit"
            @openSettings="openSettings"
            @openDevTools="tryOpenDevTools"
        />
      </div>

      <MobileGroupNav v-if="!modern"
          class="z-[70]"
          :show="!isFocusMode && showSidebarNav"
          :groups="store.config.layout"
          :activeGroupId="activeGroupId"
          @update:activeGroupId="selectGroupId"
          @openSettings="openSettings()"
          @viewport="handleMobileViewport"
      />

      <Transition name="slide-fade">
        <AiChatPanel v-if="showAiPanel" :initial-query="aiQuery" class="z-[80]" :isOpen="showAiPanel" @close="showAiPanel = false"/>
      </Transition>

      <div class="relative z-[100]">
        <FolderDialog v-if="ui.folderDialog"/>
        <SettingsModal :initial-tab="initialTab"
            v-if="showSettings"
            :show="showSettings"
            @close="showSettings = false"
            @openPrivacyVault="openPrivacyVaultFromSettings"
        />
        <WidgetPanel
            v-if="showWidgetModal"
            :isOpen="showWidgetModal"
            :advanced="advancedWidgets"
            :edit-id="editingWidgetId"
            :activeGroupId="widgetPanelGroupId || activeGroupId"
            @close="showWidgetModal = false"
        />
        <PrivacyVaultModal v-if="showPrivacyVault" :show="showPrivacyVault" @close="showPrivacyVault = false"/>
        <DesignerModal v-if="showDesigner" :show="showDesigner" @close="showDesigner = false"/>

        <SiteDialog
            v-if="dialogLogic.siteDialog.show"
            :show="dialogLogic.siteDialog.show"
            :isEdit="dialogLogic.siteDialog.isEdit"
            :initialData="dialogLogic.siteDialog.initialData"
            :group-id="dialogLogic.siteDialog.groupId"
            :folder-id="dialogLogic.siteDialog.folderId"
            @close="dialogLogic.siteDialog.show = false"
            @submit="dialogLogic.onSiteSubmit"
        />

        <GroupDialog
            v-if="dialogLogic.groupDialog.show"
            :show="dialogLogic.groupDialog.show"
            :isEdit="dialogLogic.groupDialog.isEdit"
            :initialData="dialogLogic.groupDialog.initialData"
            @close="dialogLogic.groupDialog.show = false"
            @submit="submitGroup"
        />

        <DeleteConfirmHost/>
      </div>
    </div>
  </div>

  <ConfirmDialog
      :show="showDevtoolsTip"
      title="无法自动打开开发者工具"
      :message="[
      '浏览器出于安全策略，页面无法强制打开 DevTools。',
      '',
      '请使用快捷键：',
      'Windows/Linux：F12 或 Ctrl + Shift + I',
      'macOS：⌥⌘I'
    ]"
      confirmText="我知道了"
      cancelText="关闭"
      :danger="false"
      :closeOnBackdrop="true"
      @cancel="closeDevToolsTip"
      @confirm="closeDevToolsTip"
  >
    <template #icon>
      <PhWarning :size="32" weight="duotone"/>
    </template>
  </ConfirmDialog>

  <Toast />
  <AmbientController v-if="store.isLoaded"/>
  <MusicMiniPlayer v-if="store.isLoaded"/>
  </ErrorBoundary>
</template>

<style>
html,
body {
  margin: 0;
  padding: 0;
  overflow: hidden;
}

::-webkit-scrollbar {
  width: 0;
  height: 0;
  background: transparent;
}
</style>
