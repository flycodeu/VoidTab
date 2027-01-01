<script setup lang="ts">
import {computed, defineAsyncComponent, ref} from 'vue';
import {PhImages} from '@phosphor-icons/vue';
import type {SiteItem} from '../../../../core/config/types';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {useTileSizeContext} from '../../../../core/tiles/context.ts';
import PhotoPreview from './PhotoPreview.vue';

const PhotoWallModal = defineAsyncComponent(() => import('./PhotoWallModal.vue'));
const props = defineProps<{item: SiteItem; isEditMode: boolean}>();
const store = useConfigStore();
const showModal = ref(false);
const tileSize = useTileSizeContext(() => ({w: props.item.w, h: props.item.h}));
const album = computed(() => store.config.runtime.photo.widgets[props.item.id]);
const photos = computed(() => album.value?.items ?? []);
const cover = computed(() => photos.value.find(photo => photo.id === album.value?.defaultId) ?? photos.value[0]);
</script>

<template>
  <button type="button" class="wall" :disabled="isEditMode" :aria-label="cover ? '管理照片墙' : '添加照片'"
          @click="showModal = true">
    <template v-if="cover">
      <PhotoPreview :photo="cover"/>
      <span v-if="photos.length > 1" class="counter"><PhImages/>{{ photos.length }}</span>
    </template>
    <span v-else class="add">
      <PhImages weight="duotone" :size="tileSize.breakpoint === 'mini' ? 20 : 28"/>添加照片
    </span>
  </button>
  <Teleport to="body">
    <PhotoWallModal v-if="showModal" :widget-id="item.id" @close="showModal = false"/>
  </Teleport>
</template>

<style scoped>
.wall {position: relative; width: 100%; height: 100%; overflow: hidden; background: var(--widget-surface); color: var(--widget-text); display: block}
.counter {position: absolute; top: 7px; right: 7px; display: flex; align-items: center; gap: 5px; background: #0718249c; color: white; padding: 4px 8px; border-radius: 15px; font-size: 11px}
.add {display: grid; place-items: center; gap: 7px; font-size: 12px}
.add svg {color: var(--accent-color)}
</style>
