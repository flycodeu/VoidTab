<script setup lang="ts">
import {computed} from 'vue';
import {PhCornersOut, PhTextT, PhCornersIn, PhArrowsOutSimple, PhTextAa, PhCards} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import DensityPicker from './DensityPicker.vue';

const store = useConfigStore();
const emit = defineEmits<{previewGrid: []}>();
const theme = computed(() => store.config.theme);
const sliders = [
  {key: 'iconSize', icon: PhCornersOut, label: '图标尺寸', min: 44, max: 96, step: 2},
  {key: 'radius', icon: PhCornersIn, label: '圆角半径', min: 0, max: 60, step: 1},
  {key: 'gap', icon: PhArrowsOutSimple, label: '基础间距', min: 6, max: 60, step: 1},
] as const;
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <DensityPicker/>
      <div class="pref-line">
        <h3 class="pref-heading"><PhArrowsOutSimple/>间距、列数与宽度</h3>
        <button class="pref-button" data-grid-preview @click="emit('previewGrid')">调整并预览</button>
      </div>
      <label v-for="slider in sliders" :key="slider.key" class="pref-row"
             v-show="slider.key !== 'gap' || (theme.flowGrid?.columnGap == null && theme.flowGrid?.rowGap == null)">
        <span class="pref-heading"><component :is="slider.icon" weight="duotone"/>{{ slider.label }}</span>
        <span class="pref-scale">
          <input type="range" :min="slider.min" :max="slider.max" :step="slider.step"
                 v-model.number="theme[slider.key]" @change="store.saveConfig()"/>
          <output>{{ theme[slider.key] }} px</output>
        </span>
      </label>
    </section>
    <section class="pref-block">
      <label class="pref-line">
        <span class="pref-heading"><PhTextT/>显示网站名称</span>
        <input type="checkbox" class="pref-switch" v-model="theme.showIconName" @change="store.saveConfig()"/>
      </label>
      <label class="pref-line">
        <span class="pref-heading"><PhCards weight="duotone"/>显示组件名称</span>
        <input type="checkbox" class="pref-switch" v-model="theme.showWidgetName" @change="store.saveConfig()"/>
      </label>
      <label v-if="theme.showIconName || theme.showWidgetName" class="pref-row">
        <span class="pref-heading"><PhTextAa/>文字大小</span>
        <span class="pref-scale">
          <input type="range" min="10" max="20" v-model.number="theme.iconTextSize" @change="store.saveConfig()"/>
          <output>{{ theme.iconTextSize }} px</output>
        </span>
      </label>
    </section>
  </div>
</template>
