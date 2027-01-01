<script setup lang="ts">
import {computed} from 'vue';
import {PhCheck, PhClock, PhDesktop, PhCircleHalf, PhFolderSimple, PhFolders, PhImage, PhLayout, PhMagicWand,
  PhSlidersHorizontal, PhSquaresFour, PhTextT, PhUploadSimple} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import AccentPicker from './AccentPicker.vue';
import NavPositionPicker from './NavPositionPicker.vue';
import DensityPicker from './DensityPicker.vue';

const store = useConfigStore();
const emit = defineEmits<{customizeWallpaper: []; previewGrid: []}>();
const theme = computed(() => store.config.theme);
const styles = [{value: 'modern', name: '简约'}, {value: 'classic', name: '分组'}] as const;
const backgrounds = [
  {value: 'lake', name: '暮色湖畔'},
  {value: 'mist', name: '雾白'},
  {value: 'ink', name: '深海'},
] as const;
const folderGrids = [
  {value: 'auto', label: '自动'}, {value: '2x2', label: '2×2'}, {value: '3x3', label: '3×3'},
] as const;
const folderLabels = [{value: 'bottom', label: '下方'}, {value: 'right', label: '右侧'}] as const;
function selectGrid(value: typeof folderGrids[number]['value']) {
  theme.value.folderGrid = value;
  void store.saveConfig();
}
function selectLabel(value: typeof folderLabels[number]['value']) {
  theme.value.folderLabel = value;
  void store.saveConfig();
}
const selectedBackground = computed(() =>
    theme.value.wallpaper || theme.value.homeStyle !== 'modern' ? null : theme.value.homeBackground || 'lake');

function selectBackground(value: typeof backgrounds[number]['value']) {
  Object.assign(theme.value, {homeStyle: 'modern', homeBackground: value, wallpaper: '', wallpaperType: ''});
  void store.saveConfig();
}
function selectStyle(value: typeof styles[number]['value']) {
  if (value === theme.value.homeStyle) return;
  theme.value.homeStyle = value;
  if (value === 'modern' && theme.value.centerNav == null) theme.value.centerNav = true;
  void store.saveConfig();
}
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <div class="pref-row">
        <h3 class="pref-heading"><PhDesktop weight="duotone"/>首页样式</h3>
        <div class="pref-segment" role="group" aria-label="首页样式">
          <button v-for="style in styles" :key="style.value" :aria-pressed="theme.homeStyle === style.value"
                  @click="selectStyle(style.value)">
            <component :is="style.value === 'modern' ? PhSquaresFour : PhLayout" size="17" weight="duotone"/>
            {{ style.name }}
          </button>
        </div>
      </div>

      <div class="pref-row">
        <div>
          <h3 class="pref-heading"><PhImage weight="duotone"/>桌面背景</h3>
        </div>
        <div class="backgrounds" role="group" aria-label="桌面背景">
          <button v-for="bg in backgrounds" :key="bg.value" :class="bg.value"
                  :aria-pressed="selectedBackground === bg.value" @click="selectBackground(bg.value)">
            {{ bg.name }}
            <span v-if="selectedBackground === bg.value"><PhCheck size="12" weight="bold" aria-hidden="true"/></span>
          </button>
          <button class="customize" :aria-pressed="!!theme.wallpaper" aria-label="壁纸中心" @click="emit('customizeWallpaper')">
            <PhUploadSimple size="20"/>壁纸中心
          </button>
        </div>
      </div>
      <AccentPicker/>
    </section>

    <section class="pref-block">
      <NavPositionPicker/>
      <DensityPicker/>
      <div class="pref-line">
        <h3 class="pref-heading"><PhSlidersHorizontal/>间距、列数与对齐</h3>
        <button class="pref-button" data-grid-preview @click="emit('previewGrid')">调整并预览</button>
      </div>
    </section>

    <section class="pref-block">
      <div class="pref-row">
        <h3 class="pref-heading"><PhFolders weight="duotone"/>文件夹预览</h3>
        <div class="pref-segment" role="group" aria-label="文件夹预览">
          <button v-for="item in folderGrids" :key="item.value" :aria-pressed="(theme.folderGrid ?? 'auto') === item.value"
                  :title="item.value === 'auto' ? '按网站数量和可用空间自动排列' : item.value === '2x2' ? '最多预览 4 个网站' : '最多预览 9 个网站'"
                  @click="selectGrid(item.value)">
            <PhMagicWand v-if="item.value === 'auto'" size="18" weight="duotone"/>
            <span v-else class="mini-grid" aria-hidden="true" :class="{dense:item.value === '3x3'}">
              <i v-for="i in (item.value === '3x3' ? 9 : 4)" :key="i"/>
            </span>
            {{ item.label }}
          </button>
        </div>
      </div>
      <div class="pref-row">
        <div>
          <h3 class="pref-heading"><PhFolderSimple weight="duotone"/>文件夹名称</h3>
          <p v-if="!theme.showIconName" class="pref-note">开启网站名称后显示</p>
        </div>
        <div class="pref-segment" role="group" aria-label="文件夹名称位置">
          <button v-for="item in folderLabels" :key="item.value" :aria-pressed="(theme.folderLabel ?? 'bottom') === item.value"
                  :aria-label="'名称在' + item.label" @click="selectLabel(item.value)">
            <span class="label-sample" :class="item.value" aria-hidden="true">
              <span class="mini-grid"><i v-for="i in 4" :key="i"/></span>
            </span>
            {{ item.label }}
          </button>
        </div>
      </div>
      <label class="pref-row">
        <span class="pref-heading"><PhCircleHalf weight="duotone"/>文件夹底色浓度</span>
        <span class="pref-scale">
          <input type="range" min="0" max="100" v-model.number="theme.folderOpacity" aria-label="文件夹底色浓度"/>
          <output>{{ theme.folderOpacity }}%</output>
        </span>
      </label>
    </section>

    <section class="pref-block">
      <div class="pref-row">
        <h3 class="pref-heading"><PhTextT weight="duotone"/>显示内容</h3>
        <div class="toggles">
          <label class="pref-check">网站名称<input class="pref-switch" type="checkbox" aria-label="显示网站名称" v-model="theme.showIconName" @change="store.saveConfig()"/></label>
          <label class="pref-check">组件名称<input class="pref-switch" type="checkbox" aria-label="显示组件名称" v-model="theme.showWidgetName" @change="store.saveConfig()"/></label>
          <label class="pref-check"><PhClock aria-hidden="true" size="16"/>时间<input class="pref-switch" type="checkbox" aria-label="显示时间" v-model="theme.showTime" @change="store.saveConfig()"/></label>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.backgrounds {display: grid; grid-template-columns: repeat(3,minmax(0,1fr)) minmax(65px,.72fr); gap: 14px}
.backgrounds button {
  position: relative;
  display: flex;
  align-items: flex-end;
  padding: 10px 12px;
  height: clamp(72px, 10dvh, 90px);
  border-radius: 11px;
  font-size: 12px;
  font-weight: 550;
  color: #fff;
  box-shadow: inset 0 0 0 1px #1726380c;
}
.backgrounds .lake {background: linear-gradient(transparent 38%, #031522ac), url('../../../../assets/lake.webp') center 72% / cover}
.backgrounds .mist {background: var(--scene-mist) center / 100% 100%; color: #23404c}
.backgrounds .ink {background: var(--scene-ink) center / 100% 100%}
.backgrounds .customize {background: var(--field); color: var(--settings-text-secondary); flex-direction: column; align-items: center; justify-content: center; gap: 5px}
.backgrounds button:hover {filter: brightness(.95)}
.backgrounds button[aria-pressed=true] {outline: 2px solid var(--selection); outline-offset: 2px}
.backgrounds button span {position: absolute; top: 7px; right: 7px; display: grid; place-items: center; background: white; color: #163945; border-radius: 50%; width: 18px; height: 18px; box-shadow: 0 1px 4px #08161b29}
.mini-grid {
  width: 18px;
  height: 18px;
  padding: 2px;
  display: grid;
  grid-template-columns: repeat(2,1fr);
  gap: 2px;
  background: color-mix(in srgb, currentColor 12%, transparent);
  border-radius: 5px;
}
.mini-grid.dense {grid-template-columns: repeat(3,1fr); gap: 1px}
.mini-grid i {background: currentColor; border-radius: 1.5px}
.mini-grid i:nth-child(3n) {opacity: .6}
.label-sample {display: flex; align-items: center; gap: 2px}
.label-sample.bottom {flex-direction: column}
.label-sample .mini-grid {width: 15px; height: 15px; border-radius: 4px; gap: 1px}
.label-sample::after {content: ""; width: 12px; height: 2px; background: currentColor; border-radius: 3px}
.toggles {display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px 22px; min-height: 32px}
.toggles svg {margin-right: -7px}
@container preferences (max-width: 580px) {
  .backgrounds {gap: 10px}
  .backgrounds button {padding: 8px 6px}
  .toggles {display: grid}
  .toggles label {justify-content: space-between; min-height: 30px}
  .toggles svg {display: none}
}
@container preferences (max-width: 326px) {
  .backgrounds {grid-template-columns: repeat(2, minmax(0,1fr))}
  .backgrounds button {padding: 10px 12px}
}
</style>
