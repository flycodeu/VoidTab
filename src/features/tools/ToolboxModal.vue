<script setup lang="ts">
import {computed, ref} from 'vue';
import {PhCheck, PhPushPin, PhX} from '@phosphor-icons/vue';
import {useConfigStore} from '../../stores/useConfigStore';
import {useFocusTrap} from '../../shared/composables/useFocusTrap';
import {useEscapeClose} from '../../shared/composables/useEscapeClose';
import {useToast} from '../../shared/composables/useToast';
import {availableTools, type Tool, type ToolId} from '../../core/search/toolCatalog';
import {toBuiltinTileType} from '../../core/tiles/tileType';
import {toolIcons} from './toolIcons';

const props = defineProps<{activeGroupId?: string}>();
const emit = defineEmits<{open: [id: ToolId]; close: []}>();
const store = useConfigStore();
const toast = useToast();
const panel = ref<HTMLElement | null>(null);
useFocusTrap(panel, ref(true));
useEscapeClose(true, () => emit('close'));

const sections = [
  {label: '日常', ids: ['memo', 'calendar', 'history', 'ai']},
  {label: '开发', ids: ['base64', 'jwt', 'cron', 'codes']},
  {label: '系统', ids: ['ip', 'system', 'terminal']},
] as const;
const tones: Record<ToolId, string> = {
  memo: '#bd801a', calendar: '#dc5348', history: '#2c8378', ai: '#8a61cc',
  base64: '#3673c6', jwt: '#9b57b2', cron: '#c16f2d', codes: '#318492',
  ip: '#4679cc', system: '#29896b', terminal: '#586577',
};
const sectionsWithTools = computed(() => {
  const available = availableTools(store.config.theme);
  return sections.map(section => ({
    label: section.label,
    items: section.ids.flatMap(id => available.filter(tool => tool.id === id)),
  }));
});
const group = computed(() => store.config.layout.find(item => item.id === props.activeGroupId) ?? store.config.layout[0]);
const pinned = (tool: Tool) => group.value?.tiles.some(tile => tile.tileType === toBuiltinTileType(tool.widget));
const pin = (tool: Tool) => {
  if (!group.value || !tool.widget || pinned(tool)) return;
  store.addWidget(group.value.id, tool.widget);
  toast.success(`已将「${tool.title}」固定到「${group.value.title}」`);
};
</script>

<template>
  <div class="tool-backdrop" data-modal="1" @click.self="emit('close')">
    <section class="toolbox" ref="panel" role="dialog" aria-modal="true" aria-labelledby="toolbox-title" tabindex="-1">
      <div class="heading">
        <h2 id="toolbox-title">工具箱</h2>
        <button class="icon-action" type="button" aria-label="关闭工具箱" @click="emit('close')">
          <PhX :size="18"/>
        </button>
      </div>
      <div v-for="section in sectionsWithTools" :key="section.label" class="tool-section">
        <h3>{{ section.label }}</h3>
        <div class="tool-list">
          <div v-for="tool in section.items" :key="tool.id" class="tool">
            <button class="launch" type="button" :title="tool.description" @click="emit('open', tool.id)">
              <span class="tool-icon" :style="{'--tone': tones[tool.id]}" aria-hidden="true">
                <component :is="toolIcons[tool.id]" :size="21" weight="duotone"/>
              </span>
              <strong>{{ tool.title }}</strong>
            </button>
            <button
              v-if="tool.widget && group" class="icon-action pin" type="button" :disabled="pinned(tool)"
              :aria-label="`${pinned(tool) ? '已固定' : '固定'}${tool.title}到${group.title}`"
              :title="`${pinned(tool) ? '已固定' : '固定'}到「${group.title}」`"
              @click="pin(tool)"
            >
              <PhCheck v-if="pinned(tool)" :size="17" weight="bold"/>
              <PhPushPin v-else :size="17"/>
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tool-backdrop {
  position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center;
  background: #041c3042; backdrop-filter: blur(7px);
}
.toolbox {
  width: min(624px, calc(100vw - 24px)); max-height: 90dvh; overflow: auto;
  overscroll-behavior: contain; scrollbar-width: thin; padding: 20px 22px 24px;
  border-radius: 25px; background: var(--settings-panel); color: var(--settings-text);
  border: 1px solid var(--settings-border); box-shadow: 0 16px 62px #061e3442;
}
.heading, .tool, .launch, .icon-action {display: flex; align-items: center}
.heading {justify-content: space-between}
h2 {font-size: 21px; font-weight: 650}
h3 {font-size: 12px; font-weight: 550; margin: 0 0 6px 2px; color: var(--settings-text-secondary)}
.tool-section {margin-top: 14px}
.tool-section + .tool-section {padding-top: 14px; border-top: 1px solid var(--settings-border)}
.tool-list {display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px 18px}
.tool {padding: 0 6px 0 0; border-radius: 13px; transition: background .16s}
.tool:hover, .tool:focus-within {background: var(--settings-input-bg)}
.icon-action {justify-content: center; width: 34px; height: 34px; border-radius: 50%; flex: none; color: var(--settings-text-secondary)}
.icon-action:not(:disabled):hover {background: rgba(var(--accent-color-rgb), .12); color: var(--accent-color)}
button:focus-visible {outline: 2px solid var(--accent-color); outline-offset: 2px}
.pin:disabled {color: var(--accent-color)}
.launch {padding: 8px 6px; text-align: left; gap: 12px; flex: 1; min-width: 0; border-radius: 13px}
.tool-icon {
  display: grid; place-items: center; width: 36px; height: 36px; border-radius: 11px; flex: none;
  color: color-mix(in srgb, var(--tone) 82%, var(--settings-text));
  background: color-mix(in srgb, var(--tone) 13%, var(--settings-panel));
}
strong {font-weight: 550; font-size: 14px; overflow-wrap: anywhere; line-height: 1.35}
@media (max-width: 520px) {
  .toolbox {padding: 16px}
  .tool-list {grid-template-columns: minmax(0, 1fr)}
  .tool {padding-inline: 0}
  .tool-section {margin-top: 10px}
  .tool-section + .tool-section {padding-top: 10px}
  .launch {padding: 5px 3px}
  h3 {margin-bottom: 4px}
}
</style>
