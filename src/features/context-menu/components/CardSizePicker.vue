<script lang="ts">
import type {TileSize} from '../../../core/tiles/contracts';

export type SizeEditor = {
  current: TileSize;
  min: TileSize;
  max: TileSize;
  standard: TileSize;
  allowed?: TileSize[];
};
</script>

<script setup lang="ts">
import {computed, ref} from 'vue';
import {PhArrowCounterClockwise} from '@phosphor-icons/vue';

const props = defineProps<{editor: SizeEditor}>();
const emit = defineEmits<{(e: 'pick', size: TileSize): void}>();
const highlighted = ref<TileSize>();
const preview = computed(() => highlighted.value ?? props.editor.current);
const same = (a: TileSize, b: TileSize) => a.w === b.w && a.h === b.h;
function valid(size: TileSize) {
  const {min, max, allowed} = props.editor;
  return size.w >= min.w && size.w <= max.w && size.h >= min.h && size.h <= max.h &&
    (!allowed?.length || allowed.some(option => same(option, size)));
}
const cells = computed(() => {
  const {w, h} = props.editor.max;
  return Array.from({length: w * h}, (_, i) => ({w: i % w + 1, h: Math.floor(i / w) + 1}));
});
const initial = computed(() => valid(props.editor.current) ? props.editor.current : cells.value.find(valid));

function step(event: KeyboardEvent, cell: TileSize) {
  const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
  const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
  if (!dx && !dy) return;
  const next = {w: cell.w + dx, h: cell.h + dy};
  if (!valid(next)) return;
  event.preventDefault();
  const grid = (event.target as HTMLElement).parentElement;
  grid?.querySelector<HTMLButtonElement>(`[data-cell="${next.w}x${next.h}"]`)?.focus();
}
</script>

<template>
  <div class="size-picker">
    <div class="readout">
      <span>宽 × 高</span>
      <strong>{{ preview.w }} × {{ preview.h }}</strong>
    </div>
    <div v-if="editor.allowed?.length" class="choices">
      <button v-for="option in editor.allowed" :key="option.w+'x'+option.h" type="button"
              :aria-pressed="same(option,editor.current)" @click="emit('pick',option)">
        {{ option.w }} × {{ option.h }}
      </button>
    </div>
    <div v-else class="cells" :style="{'--cols':editor.max.w}"
         @mouseleave="highlighted = undefined" @focusout="highlighted = undefined">
      <button v-for="cell in cells" :key="cell.w+'x'+cell.h" type="button"
              :data-cell="cell.w+'x'+cell.h" :disabled="!valid(cell)"
              :tabindex="initial && same(initial,cell) ? 0 : -1"
              :aria-label="`宽 ${cell.w} 格，高 ${cell.h} 格`"
              :aria-pressed="same(cell,editor.current)"
              :class="{lit: cell.w <= preview.w && cell.h <= preview.h, tip: same(cell,preview)}"
              @focus="highlighted = cell" @mouseenter="valid(cell) && (highlighted = cell)"
              @keydown="step($event,cell)" @click="emit('pick',cell)"/>
    </div>
    <button v-if="valid(editor.standard) && !same(editor.current,editor.standard)" type="button" class="reset"
            @click="emit('pick', editor.standard)">
      <PhArrowCounterClockwise :size="15"/>默认尺寸 {{editor.standard.w}} × {{editor.standard.h}}
    </button>
  </div>
</template>

<style scoped>
.size-picker { padding: 2px 7px 6px; }
.readout, .reset { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.readout { color: var(--text-secondary); font-size: 12px; padding: 0 3px 7px; }
strong { color: var(--text-primary); font-size: 13px; font-variant-numeric: tabular-nums; }
.cells { display: grid; grid-template-columns: repeat(var(--cols), minmax(22px, 1fr)); overflow: auto; }
.cells button { aspect-ratio: 1; max-height: 39px; width: 100%; padding: 2px; }
.cells button::before {
  content: '';
  display: block;
  width: 100%;
  height: 100%;
  background: color-mix(in srgb, var(--text-primary) 8%, transparent);
  border: 1px solid var(--settings-border);
  border-radius: 5px;
}
.cells button.lit::before { background: rgba(var(--accent-color-rgb),.22); border-color: rgba(var(--accent-color-rgb),.45); }
.cells button.tip::before { background: var(--accent-color); }
.cells button:disabled { cursor: default; }
.choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(65px, 1fr)); gap: 6px; }
.choices button, .reset { font-size: 12px; padding: 8px 4px; background: var(--settings-input-bg); border-radius: 8px; }
.choices button:hover, .choices button[aria-pressed=true], .reset:hover { background: rgba(var(--accent-color-rgb),.18); }
.reset { width: 100%; justify-content: center; margin-top: 8px; }
button:focus-visible { outline: 2px solid var(--accent-color); outline-offset: -2px; }
</style>
