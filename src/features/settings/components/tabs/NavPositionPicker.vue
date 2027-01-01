<script setup lang="ts">
import {computed} from 'vue';
import {PhSidebar} from '@phosphor-icons/vue';
import type {SidebarPosition} from '../../../../core/config/types';
import {useConfigStore} from '../../../../stores/useConfigStore';

type Position = SidebarPosition | 'center';
const positions = [
  {value: 'center', label: '中间', rect: [17, 16, 22, 3]},
  {value: 'left', label: '左侧', rect: [5, 9, 4, 16]},
  {value: 'right', label: '右侧', rect: [47, 9, 4, 16]},
  {value: 'top', label: '顶部', rect: [17, 4, 22, 3]},
  {value: 'bottom', label: '底部', rect: [17, 27, 22, 3]},
] as const;
const store = useConfigStore();
const theme = computed(() => store.config.theme);
const selected = computed(() => {
  if (!theme.value.showSidebar) return null;
  return theme.value.homeStyle === 'modern' && theme.value.centerNav ? 'center' : theme.value.sidebarPos;
});

function select(position: Position) {
  const t = theme.value;
  t.showSidebar = true;
  t.centerNav = position === 'center';
  if (position === 'center') t.homeStyle = 'modern';
  else t.sidebarPos = position;
  void store.saveConfig();
}
</script>

<template>
  <div class="pref-row" role="group" aria-label="分组菜单位置">
    <div class="heading">
      <h3 class="pref-heading"><PhSidebar weight="duotone"/>分组菜单位置</h3>
      <span v-if="!theme.showSidebar">选择位置即可显示</span>
      <span v-else-if="store.config.layout.length < 2 && selected === 'center'">多个分组时显示</span>
    </div>
    <div class="positions pref-segment">
      <button v-for="p in positions" :key="p.value" type="button" :title="p.label" :aria-pressed="selected === p.value"
              @click="select(p.value)">
        <svg viewBox="0 0 56 34" fill="currentColor" aria-hidden="true">
          <rect x="1" y="1" width="54" height="32" rx="5" fill="none" stroke="currentColor" opacity=".35"/>
          <rect x="15" y="11" width="26" height="3" rx="1.5" opacity=".35"/>
          <rect v-for="i in 4" :key="i" :x="10 + 6.5*i" y="21" width="4" height="4" rx="1.2" opacity=".32"/>
          <rect :x="p.rect[0]" :y="p.rect[1]" :width="p.rect[2]" :height="p.rect[3]" rx="1.5"/>
        </svg>
        {{ p.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.heading > span {display: block; font-size: 12px; color: var(--settings-text-secondary); margin-top: 5px}
.positions svg {width: 40px; height: 25px}
.pref-segment.positions button {flex-direction: column; gap: 5px; padding-block: 9px; font-size: 12px}
@container preferences (max-width: 580px) {
  .heading {display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center}
  .positions svg {width: 34px; height: 21px}
}
</style>
