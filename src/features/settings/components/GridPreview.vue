<script setup lang="ts">
import GridAlignmentPicker from './GridAlignmentPicker.vue';
import {computed, onBeforeUnmount, ref} from 'vue';
import {PhArrowsHorizontal, PhArrowsVertical, PhColumns, PhFrameCorners, PhArrowCounterClockwise,
  PhArrowLineUp, PhArrowLineDown, PhCheck, PhSlidersHorizontal} from '@phosphor-icons/vue';
import {flowGridLimits, getFlowGridMetrics, measureTilePixels, normalizeFlowGrid, type FlowGridOptions} from '../../../core/tiles/gridMetrics';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useConfigStore} from '../../../stores/useConfigStore';

const emit = defineEmits<{close: []}>();
const store = useConfigStore();
const ui = useUiStore();
const top = ref(false);
const fields = [
  {key: 'columnGap', title: '横向间距', icon: PhArrowsHorizontal},
  {key: 'rowGap', title: '纵向间距', icon: PhArrowsVertical},
  {key: 'columns', title: '每行数量', icon: PhColumns},
  {key: 'width', title: '内容宽度', icon: PhFrameCorners},
] as const;
type Key = keyof typeof flowGridLimits;
const draft = computed<FlowGridOptions>(() => ui.gridPreview ?? {});
const space = computed(() => ui.gridSpace.width || window.innerWidth);
const metrics = computed(() => getFlowGridMetrics(space.value, 'desktop', store.config.theme, draft.value));
const actual = computed(() => {
  const m = metrics.value;
  return {columns: m.cols, width: Math.round(measureTilePixels(m.cols, 1, m).width),
    columnGap: Math.round(m.gap), rowGap: Math.round(m.rowGap ?? m.gap)};
});
const value = (key: Key) => draft.value[key] ?? actual.value[key];
const upper = (key: Key) => key === 'width'
  ? Math.max(flowGridLimits.width[0], Math.min(space.value, flowGridLimits.width[1])) : flowGridLimits[key][1];
function fill(key: Key) {
  const min = flowGridLimits[key][0];
  return Math.max(0, Math.min(100, (value(key) - min) / Math.max(1, upper(key) - min) * 100)) + '%';
}

function toggle(key: Key) {
  const next = {...draft.value};
  if (next[key] == null) next[key] = actual.value[key];
  else delete next[key];
  ui.gridPreview = normalizeFlowGrid(next);
}
function update(key: Key, event: Event) {
  const input = event.target as HTMLInputElement;
  if ((input.validity.valid || event.type === 'change') && Number.isFinite(input.valueAsNumber)) {
    ui.gridPreview = normalizeFlowGrid({...draft.value, [key]: input.valueAsNumber});
  }
}
function apply() {
  store.config.theme.flowGrid = {...draft.value};
  void store.saveConfig();
  emit('close');
}
onBeforeUnmount(() => {ui.gridPreview = null});
</script>

<template>
  <div class="dock" :class="{top}">
    <div class="head">
      <div class="summary">
        <PhSlidersHorizontal weight="duotone" :size="19"/>
        <strong>实时预览</strong>
        <span role="status">{{ ui.gridSpace.canvas ? '仅用于自动排列的分组' : '可排 ' + actual.columns + ' 列 · ' + actual.width + ' px' }}</span>
      </div>
      <div class="actions">
        <button :aria-label="top ? '移到底部' : '移到顶部'" :title="top ? '移到底部' : '移到顶部'" @click="top = !top">
          <component :is="top ? PhArrowLineDown : PhArrowLineUp" size="17"/>
        </button>
        <button aria-label="全部自适应" title="全部自适应" @click="ui.gridPreview = {}">
          <PhArrowCounterClockwise size="16"/><span>全部自适应</span>
        </button>
        <button @click="emit('close')">取消</button>
        <button class="apply" @click="apply"><PhCheck size="15" weight="bold"/>应用</button>
      </div>
    </div>
    <div class="alignment-row">
      <span>内容对齐</span>
      <GridAlignmentPicker :options="draft" @change="ui.gridPreview=$event"/>
    </div>
    <div class="fields">
      <div v-for="f in fields" :key="f.key" class="field">
        <div class="label">
          <component :is="f.icon" size="16" weight="duotone"/>
          <label :for="'grid-' + f.key">{{ f.title }}</label>
          <button class="auto" :aria-label="f.title+'自动'" :aria-pressed="draft[f.key] == null"
                  :title="draft[f.key] == null ? '切换为手动' : '恢复自动'" @click="toggle(f.key)">
            {{ draft[f.key] == null ? '自动' : '手动' }}
          </button>
        </div>
        <div class="control">
          <input type="range" :id="'grid-' + f.key" :min="flowGridLimits[f.key][0]" :max="upper(f.key)"
                 :style="{'--fill':fill(f.key)}" :value="value(f.key)" @input="update(f.key, $event)"/>
          <div class="number">
            <input type="number" :aria-label="f.title+'数值'" :min="flowGridLimits[f.key][0]" :max="flowGridLimits[f.key][1]"
                   :value="value(f.key)" @input="update(f.key, $event)" @change="update(f.key, $event)"
                   @focus="($event.target as HTMLInputElement).select()"
                   @blur="($event.target as HTMLInputElement).value = String(value(f.key))"/>
            <span>{{ f.key === 'columns' ? '列' : 'px' }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dock {
  position:absolute;bottom:max(16px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);
  width:min(1100px,calc(100% - 32px));max-height:calc(100dvh - 32px);overflow:auto;
  padding:14px 22px 20px;background:var(--settings-panel);color:var(--settings-text);
  border:1px solid var(--settings-border);border-radius:22px;box-shadow:0 10px 55px #101b372b;
  font-size:13px;box-sizing:border-box
}
.dock.top {bottom:auto;top:max(16px,env(safe-area-inset-top))}
.head,.summary,.actions,button,.label,.control,.number {display:flex;align-items:center;gap:8px}
.head {justify-content:space-between;padding-bottom:12px;border-bottom:1px solid var(--settings-border-soft);margin-bottom:16px}
.summary strong {font-size:15px;font-weight:650}
.summary span,.number span {font-variant-numeric:tabular-nums;color:var(--settings-text-secondary)}
.summary span {margin-left:6px}
.summary svg,.label svg {color:var(--selection)}
.actions {gap:4px}
button {padding:8px 11px;justify-content:center;gap:5px;border-radius:10px;white-space:nowrap}
button:hover {background:var(--field)}
.apply {background:var(--accent-color);color:var(--accent-ink);font-weight:600;padding-inline:15px}
.apply:hover {background:var(--accent-color);filter:brightness(.94)}
.alignment-row{display:grid;grid-template-columns:auto minmax(0,370px);align-items:center;gap:16px;margin-bottom:13px;font-weight:550}
@media(max-width:425px){.alignment-row{grid-template-columns:minmax(0,1fr)}.alignment-row>span{display:none}}
.fields {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(18px,2.7vw,36px)}
.field {min-width:0}
.label {font-weight:550;gap:7px;margin-bottom:8px}
.auto {margin-left:auto;padding:3px 9px;font-weight:500;font-size:12px;color:var(--settings-text-secondary);background:var(--field)}
.auto[aria-pressed=true] {color:var(--ink);background:var(--tint);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--selection) 25%,transparent)}
input[type=range] {
  appearance:none;min-width:0;flex:1;width:100%;cursor:pointer;height:28px;
  background:linear-gradient(to right,var(--accent-color) var(--fill),color-mix(in srgb,var(--settings-text) 13%,var(--settings-panel)) var(--fill)) center/100% 5px no-repeat;
}
input[type=range]::-webkit-slider-thumb {
  appearance:none;width:16px;height:16px;border-radius:50%;background:var(--settings-panel);
  border:3px solid var(--accent-color);box-shadow:0 1px 5px #101b3733
}
input[type=range]::-moz-range-thumb {
  width:10px;height:10px;border-radius:50%;background:var(--settings-panel);
  border:3px solid var(--accent-color);box-shadow:0 1px 5px #101b3733
}
.number {background:var(--field);border-radius:9px;justify-content:flex-end;gap:4px;padding:6px 8px;flex:none}
.number input {text-align:right;width:35px;appearance:textfield;font-variant-numeric:tabular-nums;background:none}
.number input::-webkit-inner-spin-button,.number input::-webkit-outer-spin-button {-webkit-appearance:none;margin:0}
.number span {font-size:11px}
@media(max-width:820px){
  .fields{grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 24px}
  .dock{padding:12px 18px 16px}
  .head{margin-bottom:12px;padding-bottom:10px}
  .label{margin-bottom:4px}
  .actions span{display:none}
}
@media(max-width:570px){
  .dock{width:calc(100% - 16px);padding:10px 12px 14px;border-radius:17px;bottom:max(8px,env(safe-area-inset-bottom));font-size:12px}
  .dock.top{top:max(8px,env(safe-area-inset-top))}
  .summary{display:grid;gap:1px}
  .summary strong{font-size:13px}
  .summary span{font-size:11px;margin:0}
  .summary svg,.apply svg{display:none}
  .actions{gap:0}
  .actions button{padding:8px}
  .fields{gap:11px 16px}
  .number{gap:2px;padding:6px 4px}
  .number input{width:30px}
  .control,.label{gap:4px}
  .auto{padding:3px 6px}
}
</style>
