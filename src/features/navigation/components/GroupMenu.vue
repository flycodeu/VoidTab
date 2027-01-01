<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue';
import {useWindowSize} from '@vueuse/core';
import {VueDraggable} from 'vue-draggable-plus';
import {PhPlus} from '@phosphor-icons/vue';
import {getWorkspaceTileCount} from '../../../core/tiles/tileAccess';
import type {Workspace} from '../../../core/tiles/contracts';
import type {SidebarPosition} from '../../../core/config/types';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useConfigStore} from '../../../stores/useConfigStore';
import GroupPicker from './GroupPicker.vue';

const props=defineProps<{position:SidebarPosition|'center'; active:string;editing:boolean}>();
const emit=defineEmits<{select:[id:string];add:[]}>();
const store=useConfigStore(),ui=useUiStore();
const groups=computed(()=>store.config.layout);
const nav = ref<HTMLElement>();
const hot = ref('');
const {width} = useWindowSize();
const limit = computed(() => {
  const reserve = props.position === 'bottom' ? 192 : props.position === 'top' && width.value > 780 ? 390 : 94;
  const maxTabs = props.position === 'center' ? Math.min(12, Math.max(6, Math.floor(width.value / 160))) : 6;
  return Math.max(2, Math.min(maxTabs, Math.floor((width.value - reserve) / (store.config.theme.showGroupCount ? 87 : 69))));
});
const overflow = computed(() => groups.value.length > limit.value);
const visible = computed(() => {
  if (!overflow.value || props.editing) return groups.value;
  const first = groups.value.slice(0, limit.value);
  const active = groups.value.find(group => group.id === props.active);
  if (active && !first.includes(active)) first[first.length - 1] = active;
  return first;
});

function refresh() {
  const container = nav.value?.querySelector<HTMLElement>('.tabs');
  const current = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!container || !current) return;
  const item = current.getBoundingClientRect();
  const frame = container.getBoundingClientRect();
  if (item.left < frame.left) container.scrollLeft += item.left - frame.left;
  else if (item.right > frame.right) container.scrollLeft += item.right - frame.right;
}
onMounted(refresh);
watch([() => props.active, () => props.position, visible, width], refresh, {flush: 'post'});
function arrange(value:Workspace[]){
  if(value.length!==groups.value.length)return;
  store.config.layout=value;
  void store.saveConfig();
}
</script>

<template>
  <nav ref="nav" aria-label="分组导航" data-group-strip :data-position="position"
       class="navigation" :class="[position, {edge: position !== 'center'}]"
       @click.stop @contextmenu.stop.prevent>
    <VueDraggable :model-value="visible" @update:model-value="arrange" :disabled="!editing || ui.dragState.isDragging"
                  @start="ui.setGroupSorting(true)" @end="ui.setGroupSorting(false)" :animation="170" class="tabs">
      <button v-for="g in visible" :key="g.id" type="button" :data-group-id="g.id" :aria-pressed="active === g.id"
              :title="g.title" :style="{'--group-tint': g.iconColor}"
              :class="{hot: hot === g.id && ui.dragState.isDragging, tinted: !!g.iconColor}"
              @click="emit('select',g.id)" @contextmenu.stop.prevent="ui.openContextMenu($event, g, 'group', g.id)"
              @dragover.prevent="hot = g.id" @dragleave="hot = ''" @drop.prevent="hot=''">
        <span>{{ g.title }}</span><small v-if="store.config.theme.showGroupCount">{{ getWorkspaceTileCount(g, 'desktop') }}</small>
      </button>
    </VueDraggable>

    <GroupPicker :active="active" :overflow="overflow" :position="position" @select="emit('select',$event)"/>
    <button v-if="editing" type="button" class="create" title="新建分组" aria-label="新建分组" @click="emit('add')">
      <PhPlus :size="19"/>
    </button>

  </nav>
</template>

<style scoped>
.navigation, .tabs, button {display: flex; align-items: center; gap: 6px}
.navigation {color: var(--home-ink); justify-content: center; z-index: 36; max-width: 100%; min-width: 0}
.center {position: relative; align-self: center; margin: clamp(12px,2.2svh,24px) auto clamp(14px,2.5svh,26px)}
.tabs {min-width: 0; min-height: 0; overflow: auto hidden; scrollbar-width: none; padding: 4px; gap: clamp(9px,2vw,29px)}
button {justify-content: center; position: relative; flex: none; border-radius: 11px; font-size: 15px; font-weight: 500}
.navigation > button, .tabs button {padding: 0 10px 5px; height: 39px; letter-spacing: .4px; text-shadow: var(--home-text-shadow)}
.tabs button span {min-width: 0; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap}
button:focus-visible {outline: 2px solid currentColor; outline-offset: -2px}
.navigation > button:hover, .tabs button:hover, .tabs button.hot {background: var(--home-hover)}
.tabs button.hot {outline: 2px solid var(--accent-color)}
.tabs button[aria-pressed=true] {font-weight: 650}
.tabs button[aria-pressed=true]::after {
  content: ''; position: absolute; bottom: 0; width: 20px; height: 3px;
  background: color-mix(in srgb, var(--group-tint,var(--accent-color)) 48%,currentColor);
  box-shadow: 0 1px 5px #0b263343; border-radius: 6px;
}
.edge {
  position: fixed; z-index: 40; background: var(--home-panel); backdrop-filter: blur(20px); border-radius: 20px;
  border: 1px solid var(--home-border); box-shadow: 0 6px 24px #061c3412; padding: 3px;
}
.edge .tabs {gap: 5px}
.edge > button, .edge :deep(.all), .edge .tabs button {padding: 0 13px; height: 36px; text-shadow: none}
.edge .tabs button[aria-pressed=true] {background: var(--accent-color); color: var(--accent-ink)}
.edge .tabs button[aria-pressed=true]::after {display: none}
.edge .tabs button.tinted span::before {
  content: ""; display: inline-block; width: 7px; height: 7px; border-radius: 50%;
  background: var(--group-tint); margin-right: 5px; box-shadow: 0 0 0 1px #fff6;
}
.top, .bottom {left: 50%; transform: translateX(-50%); max-width: calc(100vw - 330px)}
.top {top: clamp(7px,calc(7svh - 54px),16px)}
.bottom {bottom: calc(14px + env(safe-area-inset-bottom))}
@media (max-width: 780px) {
  .bottom {max-width: calc(100vw - 132px)}
  .top {top: 64px; max-width: 94vw}
  .center .tabs {gap: 8px}
  button {font-size: 14px}
}
@media (max-width: 540px) {
  .navigation .tabs button span {max-width: 4em}
  .tabs button {padding-inline: 7px}
  .edge .tabs button {padding-inline: 6px}
  .navigation > .create {padding-inline: 8px}
}
</style>
