<script setup lang="ts">
import {ref, watch} from 'vue';
import {idbGetBlob} from '../../../../core/storage/photoIdb';
import type {PhotoRef} from '../../../../core/config/types';

const props = defineProps<{photo: PhotoRef}>();
const src = ref('');
const failed = ref(false);

watch(() => props.photo, async (photo, _, onCleanup) => {
  let active = true;
  let blobUrl: string | undefined;
  onCleanup(() => {
    active = false;
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  });
  failed.value = false;
  src.value = '';
  if (photo.source === 'url') {
    src.value = photo.url;
    return;
  }
  try {
    const blob = await idbGetBlob(photo.blobKey);
    if (!active) return;
    if (!blob) {
      failed.value = true;
      return;
    }
    blobUrl = URL.createObjectURL(blob);
    src.value = blobUrl;
  } catch {
    if (active) failed.value = true;
  }
}, {immediate: true});
</script>

<template>
  <span v-if="failed" class="photo-failed">照片不可用</span>
  <img v-else-if="src" :src="src" alt="" draggable="false" loading="lazy" @error="failed = true"/>
</template>

<style scoped>
img,.photo-failed {display: block; width: 100%; height: 100%; object-fit: cover}
.photo-failed {display: grid; place-items: center; background: var(--settings-input-bg); color: var(--settings-text-secondary); font-size: 12px}
</style>
