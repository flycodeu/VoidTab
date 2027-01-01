<script setup lang="ts">
import {computed, nextTick, ref, watch} from 'vue';
import {useEventListener, useWindowSize} from '@vueuse/core';
import {PhCheck, PhMagnifyingGlass, PhSquaresFour, PhX} from '@phosphor-icons/vue';
import type {SidebarPosition} from '../../../core/config/types';
import {useConfigStore} from '../../../stores/useConfigStore';
import {resolvePhosphorIcon} from '../../../shared/icons/lazyPhosphorIcon';

const props = defineProps<{position: SidebarPosition | 'center'; active: string; overflow: boolean}>();
const emit = defineEmits<{select: [id: string]}>();
const store = useConfigStore();
const groups = computed(() => store.config.layout);
const trigger = ref<HTMLButtonElement>();
const popup = ref<HTMLDialogElement>();
const choices = ref<HTMLElement>();
const open = ref(false);
const query = ref('');
const vertical = computed(() => props.position === 'left' || props.position === 'right');
const {width, height} = useWindowSize();
const results = computed(() => {
  const keyword = query.value.trim().toLowerCase();
  return groups.value.filter(group => group.title.toLowerCase().includes(keyword));
});


function revealActive() {
  const container = choices.value;
  const current = container?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!container || !current) return;
  const item = current.getBoundingClientRect();
  const frame = container.getBoundingClientRect();
  if (item.top < frame.top) container.scrollTop += item.top - frame.top;
  else if (item.bottom > frame.bottom) container.scrollTop += item.bottom - frame.bottom;
}

function positionPopup() {
  const box = popup.value;
  const anchor = trigger.value?.getBoundingClientRect();
  if (!box || !anchor) return;
  const viewport = window.visualViewport;
  const w = viewport?.width ?? width.value;
  const h = viewport?.height ?? height.value;
  const x = viewport?.offsetLeft ?? 0;
  const y = viewport?.offsetTop ?? 0;
  const pad = 12, gap = 9;
  const space = props.position === 'left' ? x + w - anchor.right : anchor.left - x;
  const side = vertical.value && space >= 260;
  const wide = groups.value.length > 12 && w > 620;
  const panelWidth = Math.min(wide ? 454 : 346, side ? space - gap - pad : w - 2 * pad);
  const above = anchor.top - y - pad - gap;
  const below = y + h - anchor.bottom - pad - gap;
  const upwards = !side && (below < 215 || props.position === 'bottom') && above > below;
  const available = side ? h - 2 * pad : upwards ? above : below;
  const panelHeight = Math.min(408, Math.max(136, available), h - 2 * pad);
  const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
  const left = side
      ? props.position === 'left' ? anchor.right + gap : anchor.left - gap - panelWidth
      : clamp(anchor.right - panelWidth, x + pad, x + w - pad - panelWidth);

  box.style.width = panelWidth + 'px';
  box.style.maxHeight = panelHeight + 'px';
  box.style.left = left + 'px';
  box.style.setProperty('--columns', wide ? '3' : '2');
  // 使用底边锚定向上展开的菜单，搜索结果变少时仍贴着触发按钮。
  if (upwards) {
    const edge = clamp(anchor.top - gap, y + pad + panelHeight, y + h - pad);
    box.style.top = 'auto';
    box.style.bottom = (window.innerHeight - edge) + 'px';
  } else {
    const top = side ? anchor.top - 12 : anchor.bottom + gap;
    box.style.top = clamp(top, y + pad, y + h - pad - panelHeight) + 'px';
    box.style.bottom = 'auto';
  }
}


watch([() => props.active, () => props.position, width, height], () => {
  if (popup.value?.open) {
    positionPopup();
    revealActive();
  }
}, {flush: 'post'});
watch(query, () => { if (choices.value) choices.value.scrollTop = 0; }, {flush: 'post'});
if (typeof window !== 'undefined' && window.visualViewport) {
  useEventListener(window.visualViewport, 'resize', () => { if (popup.value?.open) positionPopup(); });
}

async function showAll() {
  query.value = '';
  open.value = true;
  await nextTick();
  positionPopup();
  popup.value?.showModal();
  revealActive();
}
function closeAll() {
  popup.value?.close();
  open.value = false;
}
function choose(id: string) {
  if (open.value) closeAll();
  emit('select', id);
}
function chooseFirst(event: KeyboardEvent) {
  if (!event.isComposing && results.value.length) choose(results.value[0].id);
}
</script>

<template>
  <button v-if="overflow || open" ref="trigger" class="all" :class="{vertical}" type="button" title="全部分组" aria-label="全部分组"
          aria-haspopup="dialog" :aria-expanded="open" @click="showAll">
    <PhSquaresFour :size="19" weight="duotone" aria-hidden="true"/><span>全部</span>
  </button>
  <dialog v-if="open" ref="popup" class="groups-popup" data-wheel-lock="true" aria-label="全部分组"
          @click.self="closeAll" @cancel.prevent="closeAll" @close="open = false" @wheel.stop>
    <div class="sheet">
      <div class="query">
        <PhMagnifyingGlass :size="17" aria-hidden="true"/>
        <input v-model="query" aria-label="查找分组" type="search" placeholder="查找分组"
               :autofocus="width > 600" @keydown.enter.prevent="chooseFirst"/>
        <button type="button" aria-label="关闭全部分组" @click="closeAll"><PhX :size="16"/></button>
      </div>
      <div ref="choices" class="choices">
        <button v-for="g in results" :key="g.id" type="button" :aria-pressed="active === g.id"
                :title="g.title" @click="choose(g.id)">
          <span class="group-icon" :style="{'--color': g.iconColor, '--bg': g.iconBgColor}">
            <component :is="resolvePhosphorIcon(g.icon, 'Folder')" :size="18" weight="duotone" aria-hidden="true"/>
          </span>
          <span class="group-title">{{ g.title }}</span>
          <PhCheck v-if="active === g.id" class="check" :size="14" weight="bold" aria-hidden="true"/>
        </button>
        <p v-if="!results.length" role="status">没有匹配的分组</p>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.query, button {display: flex; align-items: center; gap: 6px}
button {justify-content: center; position: relative; flex: none; border-radius: 11px; font-size: 15px; font-weight: 500}
button:focus-visible {outline: 2px solid currentColor; outline-offset: -2px}
.all {height: 39px; padding: 0 10px 5px; font-size: 14px; gap: 5px; text-shadow: var(--home-text-shadow)}
.all:is(:hover,[aria-expanded=true]) {background: var(--home-hover,var(--sidebar-active))}
.all.vertical {flex-direction: column; font-size: 11px; width: 100%; height: var(--rail-picker, 54px); gap: 3px; padding: 0; text-shadow: none}
.all.vertical::before {
  content: '';
  position: absolute;
  top: 0;
  width: 55%;
  height: 1px;
  background: color-mix(in srgb, currentColor 18%, transparent);
}
.groups-popup {
  position: fixed; inset: auto; padding: 0; margin: 0; max-width: calc(100vw - 24px);
  color: var(--settings-text); background: var(--settings-panel); border: 1px solid var(--settings-border);
  border-radius: 18px; box-shadow: 0 12px 40px #07192530, 0 2px 8px #0719250c; overflow: hidden; overscroll-behavior: contain;
  --highlight: color-mix(in srgb, var(--accent-color) 14%, var(--settings-panel));
  --link: color-mix(in srgb, var(--accent-color) 70%, var(--settings-text));
}
.groups-popup::backdrop {background: #041c3014}
.sheet {display: flex; flex-direction: column; padding: 10px; max-height: inherit; min-height: 0}
.query {flex: none; gap: 8px; margin: 0 0 8px; padding: 3px 3px 3px 10px; border-radius: 11px; color: var(--settings-text-secondary); background: var(--settings-input-bg)}
.query input {flex: 1; min-width: 0; font-size: 13px; background: transparent; color: var(--settings-text); outline: none}
.query input::placeholder {color: var(--settings-text-secondary)}
.query:focus-within {box-shadow: inset 0 0 0 1px rgba(var(--accent-color-rgb), .46)}
.query button {width: 30px; height: 30px; border-radius: 9px}
.query button:hover {background: var(--settings-panel)}
.choices {
  min-height: 0; display: grid; grid-template-columns: repeat(var(--columns, 2), minmax(0,1fr));
  gap: 4px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin;
}
.choices button {
  min-width: 0; min-height: 44px; justify-content: start; text-align: left; font-size: 13px;
  line-height: 1.35; padding: 7px 8px; gap: 8px; text-shadow: none;
}
.choices button:hover {background: var(--settings-input-bg)}
.choices button[aria-pressed=true] {background: var(--highlight); font-weight: 650; color: var(--link)}
.group-icon {display: grid; place-items: center; flex: none; width: 28px; height: 28px; color: var(--color,var(--link)); background: var(--bg,var(--settings-input-bg)); border-radius: 8px}
.group-title {min-width: 0; overflow-wrap: anywhere}
.check {margin-left: auto; flex: none}
.choices p {grid-column: 1/-1; padding: 18px 0; font-size: 13px; text-align: center; color: var(--settings-text-secondary)}
@media (max-width: 540px) {
  .all:not(.vertical) span {display: none}
  .all:not(.vertical) {padding-inline: 8px}
  .choices button {padding-inline: 6px; gap: 6px}
  .group-icon {width: 24px; height: 24px}
}
</style>
