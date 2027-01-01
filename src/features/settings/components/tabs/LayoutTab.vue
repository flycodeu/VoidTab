<script setup lang="ts">
import {computed, ref} from "vue";
import {useConfigStore} from "../../../../stores/useConfigStore.ts";
import {PhArrowsOutSimple, PhClock, PhColumns, PhFrameCorners, PhLayout, PhRows, PhSidebar, PhSquaresFour} from '@phosphor-icons/vue';
import {minimumRailWidth, railWidth, usesSideRail} from '../../../navigation/components/sidebar/railLayout';
import GridAlignmentPicker from '../GridAlignmentPicker.vue';
import NavPositionPicker from './NavPositionPicker.vue';

const store = useConfigStore();
const emit = defineEmits<{previewGrid: []}>();
const theme = computed(() => store.config.theme);
const width = computed({
  get: () => railWidth(theme.value),
  set: (value: number) => { theme.value.sidebarWidth = value; },
});
const sideMenu = computed(() => usesSideRail(theme.value));

const mode = computed<"icon" | "card">({
  get() {
    return store.config.theme.siteLayoutMode || "icon";
  },
  set(v) {
    store.config.theme.siteLayoutMode = v;
  },
});

const clampCardSize = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

const cardW = computed<number>({
  get() {
    return clampCardSize(store.config.theme.siteCard?.w, 1, 16, 3);
  },
  set(v) {
    store.config.theme.siteCard = {
      ...store.config.theme.siteCard,
      w: clampCardSize(v, 1, 16, 3),
    };
  },
});

const cardH = computed<number>({
  get() {
    return clampCardSize(store.config.theme.siteCard?.h, 1, 16, 1);
  },
  set(v) {
    store.config.theme.siteCard = {
      ...store.config.theme.siteCard,
      h: clampCardSize(v, 1, 16, 1),
    };
  },
});

const presets = ['1x1','2x1','3x1','4x1','2x2','3x3','custom'] as const;
const choosingCustom = ref(false);
const preset = computed(() => {
  const key = cardW.value + 'x' + cardH.value;
  return choosingCustom.value ? 'custom' : presets.find(p=>p===key) ?? 'custom';
});
function setPreset(value: typeof presets[number]) {
  choosingCustom.value = value === 'custom';
  if (choosingCustom.value) return;
  const [w,h] = value.split('x').map(Number);
  cardW.value = w;
  cardH.value = h;
  void store.saveConfig();
}
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <div class="pref-line">
        <h3 class="pref-heading"><PhArrowsOutSimple weight="duotone"/>图标布局</h3>
        <button class="pref-button" data-grid-preview @click="emit('previewGrid')">调整并预览</button>
      </div>
      <div class="pref-row">
        <h3 class="pref-heading"><PhColumns/>内容对齐</h3>
        <GridAlignmentPicker :options="theme.flowGrid" @change="theme.flowGrid=$event; store.saveConfig()"/>
      </div>
    </section>
    <section class="pref-block">
      <div class="pref-row">
        <h3 class="pref-heading"><PhLayout weight="duotone"/>网站样式</h3>
        <div class="pref-segment" role="group" aria-label="网站样式">
          <button @click="mode = 'icon'" :aria-pressed="mode === 'icon'"><PhSquaresFour size="19" weight="duotone"/>图标</button>
          <button @click="mode = 'card'" :aria-pressed="mode === 'card'"><PhRows size="19" weight="duotone"/>卡片</button>
        </div>
      </div>
      <template v-if="mode === 'card'">
        <div class="pref-row">
          <h3 class="pref-heading"><PhFrameCorners weight="duotone"/>卡片尺寸</h3>
          <div class="pref-segment card-sizes" role="group" aria-label="卡片尺寸">
            <button v-for="size in presets" :key="size" @click="setPreset(size)" :aria-pressed="preset === size">
              {{ size === 'custom' ? '自定义' : size.replace('x', '×') }}
            </button>
          </div>
        </div>
        <template v-if="preset === 'custom'">
          <label class="pref-row">
            <span class="pref-heading"><PhColumns/>宽度</span>
            <span class="pref-scale"><input type="range" v-model.number="cardW" min="1" max="16"/><output>{{ cardW }} 列</output></span>
          </label>
          <label class="pref-row">
            <span class="pref-heading"><PhRows/>高度</span>
            <span class="pref-scale"><input type="range" v-model.number="cardH" min="1" max="16"/><output>{{ cardH }} 行</output></span>
          </label>
        </template>
      </template>
    </section>
    <section class="pref-block">
      <label class="pref-line">
        <span class="pref-heading"><PhSidebar weight="duotone"/>显示分组栏</span>
        <input type="checkbox" class="pref-switch" v-model="store.config.theme.showSidebar"/>
      </label>
      <NavPositionPicker/>
      <template v-if="sideMenu">
        <label class="pref-line"><span>仅显示分组图标</span><input class="pref-switch" type="checkbox" v-model="theme.sidebarIconsOnly"/></label>
        <label class="pref-line"><span>自动隐藏侧栏</span><input class="pref-switch" type="checkbox" v-model="theme.sidebarAutoHide"/></label>
        <label class="pref-row"><span class="pref-heading">侧栏宽度</span>
          <span class="pref-scale"><input aria-label="侧栏宽度" type="range" :min="minimumRailWidth(theme.sidebarIconsOnly)" max="100" v-model.number="width"/><output>{{width}} px</output></span>
        </label>
        <label class="pref-row"><span class="pref-heading">侧栏不透明度</span>
          <span class="pref-scale"><input aria-label="侧栏不透明度" type="range" min="0" max="100" v-model.number="theme.sidebarOpacity"/><output>{{theme.sidebarOpacity}}%</output></span>
        </label>
      </template>
      <label class="pref-line"><span>记住上次分组</span><input class="pref-switch" type="checkbox" v-model="theme.rememberGroup"/></label>
      <label class="pref-line"><span>滚轮切换分组</span><input class="pref-switch" type="checkbox" v-model="theme.wheelSwitch"/></label>
      <label class="pref-line">
        <span class="pref-heading"><PhRows weight="duotone"/>显示全部分组</span>
        <input type="checkbox" class="pref-switch" v-model="store.config.theme.showAllGroupsInMain"/>
      </label>
      <label class="pref-line">
        <span class="pref-heading"><PhClock weight="duotone"/>显示时间</span>
        <input type="checkbox" class="pref-switch" v-model="store.config.theme.showTime"/>
      </label>
    </section>
  </div>
</template>

<style scoped>
.card-sizes button {padding-inline:2px;font-size:12px}
@container preferences (max-width:390px) {
  .card-sizes {grid-auto-flow:row;grid-template-columns:repeat(4,minmax(0,1fr))}
}
</style>
