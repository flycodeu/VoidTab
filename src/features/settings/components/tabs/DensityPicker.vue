<script setup lang="ts">
import {computed} from 'vue';
import {PhSquaresFour} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {applyIconDensityPreset,iconDensityPresets,matchesIconDensity} from '../../../../core/theme/densityPresets';
import type {BookmarkDensity} from '../../../../core/config/types';

const store = useConfigStore();
const theme = computed(() => store.config.theme);
const presets = [
  {key:'compact',label:'紧凑',size:6,count:4},
  {key:'normal',label:'标准',size:8,count:3},
  {key:'comfortable',label:'宽松',size:11,count:2},
] as const;
function apply(key:BookmarkDensity) {
  applyIconDensityPreset(theme.value,key);
  void store.saveConfig();
}
</script>

<template>
  <div class="pref-row">
    <h3 class="pref-heading"><PhSquaresFour weight="duotone"/>图标预设</h3>
    <div class="pref-segment density" role="group" aria-label="图标预设">
      <button v-for="p in presets" :key="p.key" type="button" :aria-pressed="matchesIconDensity(theme,p.key)"
              @click="apply(p.key)">
        <svg viewBox="0 0 38 14" width="38" height="14" fill="currentColor" aria-hidden="true">
          <rect v-for="n in p.count" :key="n" :x="2+(n-1)*(34-p.size)/(p.count-1)" :y="7-p.size/2"
                :width="p.size" :height="p.size" :rx="p.size*.28"/>
        </svg>
        <span>{{p.label}} <small>{{iconDensityPresets[p.key].iconSize}} px</small></span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.density button {flex-direction:column;gap:6px;padding:10px 2px}
small {font-size:11px;font-weight:400;opacity:.8;font-variant-numeric:tabular-nums}
</style>
