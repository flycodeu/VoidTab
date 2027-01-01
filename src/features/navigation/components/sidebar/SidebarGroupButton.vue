<script setup lang="ts">
import {computed} from 'vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {getWorkspaceTileCount, type RuntimeWorkspace} from '../../../../core/tiles/tileAccess';
import {resolvePhosphorIcon} from '../../../../shared/icons/phosphorIconMap';

const props = defineProps<{
  group: RuntimeWorkspace;
  active: boolean;
  showDropHint: boolean;
  horizontal: boolean;
  onSelect: (groupId: string) => void;
  onContextMenu: (e: MouseEvent, group: RuntimeWorkspace) => void;
  onDragEnter: (groupId: string) => void;
  onDragLeave: () => void;
  onDrop: (groupId: string) => void;
}>();

const store = useConfigStore();
const IconComp = computed(() => resolvePhosphorIcon(props.group.icon, 'Folder'));
const count = computed(() => getWorkspaceTileCount(props.group, 'desktop'));
const dropHintId = computed(() => `group-${props.group.id}-drop-hint`);
const groupButtonLabel = computed(() =>
    `${props.active ? '当前分组' : '打开分组'}：${props.group.title}，${count.value} 个项目`
);
</script>

<template>
  <button
      type="button"
      @click="onSelect(group.id)"
      @contextmenu="onContextMenu($event, group)"
      @dragenter.prevent="onDragEnter(group.id)"
      @dragleave.prevent="onDragLeave"
      @dragover.prevent
      @drop.prevent="onDrop(group.id)"
      :title="`${group.title} · ${count} 项`"
      :aria-label="groupButtonLabel"
      :aria-current="active ? 'page' : undefined"
      :aria-describedby="showDropHint ? dropHintId : undefined"
      :data-group-id="group.id"
      class="group-button"
      :class="{'is-horizontal': horizontal, 'is-active': active, 'drop-hint': showDropHint}"
      :style="{'--group-color': group.iconColor || undefined}"
  >
    <span class="symbol">
      <component :is="IconComp" :size="horizontal ? 19 : 22" :weight="active ? 'fill' : 'regular'" aria-hidden="true"/>
      <span v-if="count > 0 && store.config.theme.showGroupCount" class="count" aria-hidden="true">
        {{ count > 99 ? '99+' : count }}
      </span>
    </span>
    <span class="title">{{ group.title }}</span>
    <span v-if="showDropHint" :id="dropHintId" class="sr-only">可将拖拽的网站放入此分组</span>
  </button>
</template>

<style scoped>
.group-button {
  --highlight: var(--group-color, var(--accent-color));
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  height: var(--group-size, 56px);
  padding-inline: 0;
  border-radius: 13px;
  color: var(--sidebar-text);
  user-select: none;
  transition: background-color .16s;
}
.group-button > * {pointer-events: none}
.group-button.is-horizontal:hover {background: color-mix(in srgb, currentColor 6%, transparent)}
.group-button:focus-visible {outline: 2px solid currentColor; outline-offset: -2px}
.group-button.is-horizontal.is-active {background: color-mix(in srgb, var(--highlight) 16%, transparent)}
.group-button.drop-hint {outline: 1px dashed var(--accent-color); outline-offset: -2px}
.group-button.drop-hint:hover {background: var(--sidebar-active)}
.symbol {position: relative; display: flex; color: var(--group-color, currentColor)}
.is-active .symbol {color: color-mix(in srgb, var(--highlight) 80%, var(--sidebar-text))}
.count {
  position: absolute;
  top: -4px;
  right: -12px;
  min-width: 15px;
  padding: 0 3px;
  border-radius: 9px;
  line-height: 15px;
  font-size: 9px;
  font-weight: 650;
  color: var(--sidebar-text);
  background: var(--sidebar-surface);
  box-shadow: 0 0 0 1px var(--sidebar-border);
}
.title {
  font-size: 12px;
  line-height: 16px;
  font-weight: 500;
  letter-spacing: normal;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.is-active .title {font-weight: 650}
.group-button:not(.is-horizontal) {
  isolation: isolate;
  color: inherit;
  gap: 4px;
  padding-inline: 2px;
  text-shadow: var(--home-text-shadow, none);
  transition: color .16s;
}
.group-button:not(.is-horizontal)::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset-inline: 0;
  height: min(calc(100% - 4px), 56px);
  border-radius: 14px;
  transition: background-color .16s, box-shadow .16s;
}
.group-button:not(.is-horizontal):hover::before {
  background: color-mix(in srgb, var(--ink) 7%, transparent);
}
.group-button:not(.is-horizontal) .symbol {color: inherit}
.group-button:not(.is-horizontal).is-active {
  color: color-mix(in srgb, var(--highlight) 32%, var(--ink));
  text-shadow: none;
}
.group-button:not(.is-horizontal).is-active::before {
  background: color-mix(in srgb, var(--surface) 64%, rgb(255 255 255 / .32));
  box-shadow: 0 2px 8px #0a273712, inset 0 0 0 1px var(--home-border,var(--sidebar-divider));
}
.group-button:not(.is-horizontal).is-active .symbol {
  color: color-mix(in srgb, var(--highlight) 52%, var(--ink));
}
.group-button:not(.is-horizontal) .count {text-shadow: none}
@media (prefers-reduced-motion: reduce) {
  .group-button:not(.is-horizontal), .group-button:not(.is-horizontal)::before {transition: none}
}
.group-button.is-horizontal {
  flex-direction: row;
  height: 44px;
  width: auto;
  gap: 7px;
  padding: 0 12px;
  border-radius: 12px;
}
.is-horizontal .title {font-size: 13px; max-width: 9em}
.is-horizontal .count {position: static; margin-left: 4px; align-self: center}
</style>
