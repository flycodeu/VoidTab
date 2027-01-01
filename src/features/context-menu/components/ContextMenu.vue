<script setup lang="ts">
import {computed, defineAsyncComponent, inject, ref} from 'vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useSiteMove} from '../../home/composables/useSiteMove';
import {useDeleteConfirm} from '../../confirm-delete/composables/useDeleteConfirm';
import {useToast} from '../../../shared/composables/useToast';
import {tileStylePresets} from '../../../core/tiles/style';
import {resolveTileDefinition} from '../../../core/tiles/registry';
import {findTile, findWorkspace, getTileTitle, getTileDesktopSize, isSiteTile, touchRevision} from '../../../core/tiles/tileAccess';
import {shortcutLimit} from '../../../core/tiles/gridMetrics';
import {touchWorkspace} from '../../../core/tiles/siteFolders';
import ContextMenuPanel from './ContextMenuPanel.vue';

defineProps<{editing?: boolean}>();
const emit = defineEmits<{
  (e: 'edit'): void;
  (e: 'toggleEdit', groupId?: string): void;
  (e: 'editWidgetSettings', item: unknown): void;
  (e: 'openWidgets', groupId?: string): void;
  (e: 'openSettings', tab?: string): void;
  (e: 'openDevTools'): void;
}>();

const store = useConfigStore();
const ui = useUiStore();
const toast = useToast();
const moveTile = useSiteMove();
const deletion = useDeleteConfirm();
const dialog = inject<{openGroupDialog: () => void; openAddDialog: (gid: string, folderId?: string) => void}>('dialog');
const menu = computed(() => ui.contextMenu);
const group = computed(() => findWorkspace(store.config, menu.value.groupId));
const tile = computed(() => findTile(group.value, menu.value.item?.id));
const theme = computed(() => store.config.theme);

const AccountNotes = defineAsyncComponent(() => import('../../../shared/ui/dialogs/AccountNotes.vue'));
const accountTarget = ref<{id: string; title: string}>();
function openAccountNote() {
  if (!tile.value) return;
  accountTarget.value = {id: tile.value.id, title: getTileTitle(tile.value) || menu.value.item?.title || '卡片'};
}

const folder = computed(() => menu.value.type === 'folder'
    ? group.value?.folders?.find(f => f.id === menu.value.item?.id) : undefined);
const sizeEditor = computed(() => {
  if (theme.value.showTileSizeMenu === false) return null;
  const canvas = menu.value.canvas;
  if (folder.value) {
    const standard = {w:theme.value.folderLabel === 'right' && theme.value.showIconName ? 2 : 1,h:1};
    const size = canvas ? {w:canvas.w,h:canvas.h} : folder.value.flowSize;
    const cap = Math.max(1, theme.value.maxTileSpan || 6);
    return {current:size || standard,standard,min:{w:1,h:1},max:{w:Math.min(shortcutLimit.w,cap,canvas?.maxWidth ?? cap),h:Math.min(shortcutLimit.h,cap)}};
  }
  const item = tile.value;
  if (!item) return null;
  if (isSiteTile(item) && group.value?.workspaceLayout?.mode !== 'canvas') {
    const standard = theme.value.siteLayoutMode === 'card'
        ? {w: theme.value.siteCard?.w || 3, h:theme.value.siteCard?.h || 1} : {w:1,h:1};
    const max = Math.max(1, theme.value.maxTileSpan || 6);
    return {current:item.flowSize || standard, standard, min:{w:1,h:1}, max:{w:Math.min(max,shortcutLimit.w),h:Math.min(max,shortcutLimit.h)}};
  }
  const definition = resolveTileDefinition(item.tileType, store.config.tileInstalls);
  if (!('sizes' in definition)) return null;
  const {min, max, allowed, default: standard} = definition.sizes;
  const cap = Math.min(16, Math.max(1, theme.value.maxTileSpan || 6));
  const limit = {w: Math.max(min.w, Math.min(max.w, cap)), h: Math.max(min.h, Math.min(max.h, cap))};
  if (canvas) limit.w = Math.min(limit.w,canvas.maxWidth);
  const choices = allowed?.filter(s => s.w >= min.w && s.h >= min.h && s.w <= limit.w && s.h <= limit.h);
  if (allowed?.length && !choices?.length) return null;
  const current = canvas ? {w:canvas.w,h:canvas.h} : getTileDesktopSize(item);
  const single = choices?.length === 1 ? choices[0] : min.w === limit.w && min.h === limit.h ? min : null;
  if (single && single.w === current.w && single.h === current.h) return null;
  return {min, max: limit, current, standard, allowed: choices};
});

type Preset = keyof typeof tileStylePresets;
const activePreset = computed(() => {
  const style = tile.value?.styleOverride;
  if (!style) return null;
  return (Object.keys(tileStylePresets) as Preset[]).find(id => {
    const preset = tileStylePresets[id];
    return style.radius === preset.radius && style.accent === preset.accent;
  }) ?? 'custom';
});

function setAppearance(preset: Preset | null) {
  const item = tile.value;
  if (!item || preset === activePreset.value) return;
  const ok = preset
    ? store.updateTileStyleOverride(menu.value.groupId, item.id, {...tileStylePresets[preset]})
    : store.resetTileStyleOverride(menu.value.groupId, item.id);
  if (!ok) toast.warning('无法更新外观，请重新选择项目。');
}

const customSiteSize = computed(() => !!tile.value && isSiteTile(tile.value) && !!tile.value.flowSize &&
    group.value?.workspaceLayout?.mode !== 'canvas');
function resetSiteSize(){
  const item=tile.value;
  if(!item || !isSiteTile(item) || !customSiteSize.value)return;
  delete item.flowSize;
  touchRevision(item);
  void store.saveConfig();
}
function resize(width: number, height: number) {
  const item = tile.value;
  const limits = sizeEditor.value;
  if (!limits || limits.current.w === width && limits.current.h === height) return;
  if (menu.value.canvas) {
    menu.value.canvas.resize(width,height);
    return;
  }
  if (folder.value && group.value) {
    folder.value.flowSize = {w:width,h:height};
    touchWorkspace(group.value);
    void store.saveConfig();
    return;
  }
  if (!item) return;
  if (isSiteTile(item) && group.value?.workspaceLayout?.mode !== 'canvas') {
    if (width === limits.standard.w && height === limits.standard.h) delete item.flowSize;
    else item.flowSize = {w:width,h:height};
    touchRevision(item);
    void store.saveConfig();
    return;
  }
  if (width < limits.min.w || height < limits.min.h || width > limits.max.w || height > limits.max.h
      || !store.updateItemSize(menu.value.groupId, item.id, width, height)) {
    toast.warning('这张卡片不支持该尺寸。');
  }
}

function folderIntent(intent: 'manage'|'rename'|'dissolve') {
  const {item,groupId} = menu.value;
  ui.folderDialog = intent === 'manage' ? {mode:'edit',groupId,folderId:item.id}
    : {mode:intent === 'rename' ? 'view':'edit',groupId,folderId:item.id,intent};
}
function folderPreview(preview?: '2x2'|'3x3') {
  const workspace = group.value;
  const folder = workspace?.folders?.find(f => f.id === menu.value.item?.id);
  if (!workspace || !folder || folder.preview === preview) return;
  if (preview) folder.preview = preview;
  else delete folder.preview;
  touchWorkspace(workspace);
  void store.saveConfig();
}
function shiftGroup(by: number) {
  const list = store.config.layout;
  const index = list.findIndex(g => g.id === menu.value.groupId);
  if (index < 0 || !list[index+by]) return;
  list.splice(index+by,0,...list.splice(index,1));
  void store.saveConfig();
}

function moveTo(targetId: string) {
  if (tile.value && !moveTile(menu.value.groupId, targetId, tile.value.id)) {
    toast.warning('无法移动，请检查目标分组。');
  }
}

async function copyLink() {
  const item = tile.value;
  if (!item || !isSiteTile(item)) return;
  try {
    await navigator.clipboard.writeText(item.url);
    toast.success('链接已复制', {duration: 1800});
  } catch {
    toast.warning('复制失败，请在编辑网站中复制链接。');
  }
}

function openDelete() {
  const {type, groupId, item} = menu.value;
  if (type === 'group') deletion.open({kind: 'group', groupId});
  if (type === 'site' || type === 'widget') deletion.open({kind: type, groupId, siteId: item.id});
}

function openDesigner() {
  window.dispatchEvent(new CustomEvent('voidtab:open-designer'));
}
</script>

<template>
  <Teleport to="body">
    <AccountNotes v-if="accountTarget" :target="accountTarget" @close="accountTarget = undefined" />
    <ContextMenuPanel
        @account-note="openAccountNote"
        v-if="menu.show"
        :key="[menu.type, menu.groupId, menu.item?.id, menu.x, menu.y].join(':')"
        :menu="menu"
        :editing="editing"
        :groups="store.config.layout"
        :size-editor="sizeEditor"
        :custom-site-size="customSiteSize"
        @reset-site-size="resetSiteSize"
        :active-preset="activePreset"
        :show-appearance="theme.showTileAppearanceMenu !== false"
        :show-designer="theme.homeStyle === 'classic' && theme.showDesignerMenu === true"
        :show-dev-tools="theme.showDevToolsMenu === true"
        @close="ui.closeContextMenu"
        @new-group="dialog?.openGroupDialog()"
        @toggle-global-edit="emit('toggleEdit', menu.groupId)"
        @move="moveTo"
        @delete="openDelete"
        @resize="resize"
        @folder="mode => ui.folderDialog = {groupId: menu.groupId, siteId: menu.type === 'site' ? menu.item.id : undefined, mode}"
        @folder-intent="folderIntent"
        @folder-preview="folderPreview"
        @shift-group="shiftGroup"
        @unfolder="moveTo(menu.groupId)"
        @add-site="dialog?.openAddDialog(menu.groupId,menu.type==='folder'?menu.item.id:undefined)"
        @add-widget="emit('openWidgets', menu.groupId)"
        @open-designer="openDesigner"
        @style-preset="setAppearance"
        @copy-link="copyLink"
        @config-widget="emit('editWidgetSettings', menu.item)"
        @open-settings="tab=>emit('openSettings',tab)"
        @open-dev-tools="emit('openDevTools')"
        @edit="emit('edit')"
    />
  </Teleport>
</template>
