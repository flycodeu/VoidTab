<script setup lang="ts">
import {computed, ref, watch} from 'vue';
import {PhArchive, PhDownloadSimple, PhUploadSimple} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useToast} from '../../../shared/composables/useToast';
import {resolveTileDefinition} from '../../../core/tiles/registry';
import type {TileInstance} from '../../../core/tiles/contracts';

const store = useConfigStore();
const toast = useToast();
const input = ref<HTMLInputElement>();
const groupId = ref('');
const tileId = ref('');
const group = computed(() => store.config.layout.find(g => g.id === groupId.value));
const tile = computed(() => group.value?.tiles.find(t => t.id === tileId.value));
watch(() => store.config.layout.map(g => g.id), ids => {
  if (!ids.includes(groupId.value)) groupId.value = ids[0] || '';
}, {immediate: true});
watch(groupId, () => { tileId.value = ''; });

function name(item: TileInstance) {
  return item.title || (item.tileType === 'site' ? item.url : resolveTileDefinition(item.tileType, store.config.tileInstalls).label);
}

function exportTile() {
  if (!tile.value) return;
  const payload = store.exportTileInstanceForShare(groupId.value, tile.value.id);
  if (!payload) return toast.warning('该项目已被移动或删除。');
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  const filename = name(tile.value).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().slice(0, 80);
  link.download = (filename || 'tile') + '.voidtile-instance';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  const count = payload.sanitized.sensitiveFieldsRemoved.length;
  toast.success(count ? `已导出，已移除 ${count} 个敏感字段` : '已导出备份');
}

let importGroupId = '';
function chooseFile() {
  if (!input.value || !group.value) return;
  importGroupId = group.value.id;
  input.value.value = '';
  input.value.click();
}

async function importTile() {
  const file = input.value?.files?.[0];
  const destination = importGroupId;
  if (!file || !destination) return;
  try {
    const result = store.importTileInstanceToGroup(destination, JSON.parse(await file.text()));
    if (!result.success || !result.tile) return toast.error(result.message || '导入失败');
    if (groupId.value === destination) tileId.value = result.tile.id;
    toast.success(`已导入「${name(result.tile)}」`);
  } catch {
    toast.error('无法读取备份，请选择有效的卡片文件。');
  }
}
</script>

<template>
  <h3 class="pref-heading section-heading"><PhArchive weight="duotone"/>卡片备份</h3>
  <p v-if="!group" class="pref-note">请先在主页新建分组。</p>
  <div v-else class="transfer">
    <select v-model="groupId" class="pref-input" aria-label="导入或导出的分组">
      <option v-for="g in store.config.layout" :key="g.id" :value="g.id">{{ g.title }}</option>
    </select>
    <button type="button" class="pref-button" @click="chooseFile"><PhUploadSimple/>导入到分组</button>
    <select v-model="tileId" class="pref-input" aria-label="要导出的网站或卡片" :disabled="!group.tiles.length">
      <option disabled value="">{{ group.tiles.length ? '选择网站或卡片' : '当前分组为空' }}</option>
      <option v-for="(item, index) in group.tiles" :key="item.id" :value="item.id">
        {{ index + 1 }} · {{ name(item) }}
      </option>
    </select>
    <button type="button" class="pref-button" :disabled="!tile" @click="exportTile"><PhDownloadSimple/>导出备份</button>
    <input ref="input" hidden type="file" accept=".voidtile-instance,.json,.voidtab-tile.json,application/json" @change="importTile"/>
  </div>
</template>

<style scoped>
.transfer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  min-width: 0;
}
select { text-overflow: ellipsis; }
option { color: var(--settings-text); background: var(--settings-panel); }
</style>
