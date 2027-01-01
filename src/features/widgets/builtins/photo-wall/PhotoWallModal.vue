<script setup lang="ts">
import {computed, ref} from 'vue';
import {PhCheckCircle, PhImage, PhTrash, PhX} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {idbDeleteBlob} from '../../../../core/storage/photoIdb';
import type {PhotoRef, PhotoWidgetState} from '../../../../core/config/types';
import {useEscapeClose} from '../../../../shared/composables/useEscapeClose';
import {useFocusTrap} from '../../../../shared/composables/useFocusTrap';
import {useToast} from '../../../../shared/composables/useToast';
import {setImageWallpaper, wallpaperFor} from '../../../../core/wallpaper/catalog';
import PhotoSources from './PhotoSources.vue';
import PhotoPreview from './PhotoPreview.vue';

const props = defineProps<{widgetId: string}>();
const emit = defineEmits<{close: []}>();
const dialog = ref<HTMLElement | null>(null);
const pendingRemoval = ref('');
const store = useConfigStore();
const toast = useToast();
const album = computed<PhotoWidgetState>(() => store.config.runtime.photo.widgets[props.widgetId] ?? {items: []});
const cover = computed(() => album.value.items.find(item => item.id === album.value.defaultId) ?? album.value.items[0]);

useFocusTrap(dialog, ref(true));
useEscapeClose(true, () => {
  if (pendingRemoval.value) pendingRemoval.value = '';
  else emit('close');
});

function save(items: PhotoRef[], defaultId?: string) {
  store.config.runtime.photo.widgets[props.widgetId] = {items, defaultId};
  void store.saveConfig();
}

function addPhotos(photos: PhotoRef[]) {
  save([...photos, ...album.value.items], cover.value?.id ?? photos[0]?.id);
}

const applying = ref(false);
async function useWallpaper(photo: PhotoRef) {
  if (applying.value) return;
  applying.value = true;
  try {
    const path = await wallpaperFor({source:'photo', photo});
    setImageWallpaper(store.config.theme, path);
    if (await store.flushConfig()) toast.success('已设为壁纸');
  } catch {
    toast.error('照片不可用，或本机存储空间不足。');
  } finally {
    applying.value = false;
  }
}

async function removePhoto(photo: PhotoRef) {
  try {
    if (photo.source === 'idb') await idbDeleteBlob(photo.blobKey);
    const items = album.value.items.filter(item => item.id !== photo.id);
    save(items, cover.value?.id === photo.id ? items[0]?.id : cover.value?.id);
    pendingRemoval.value = '';
  } catch {
    toast.error('删除失败，请检查浏览器存储权限。');
  }
}
</script>

<template>
  <div class="photo-backdrop" data-modal="1" @click.self="emit('close')">
    <section ref="dialog" role="dialog" aria-modal="true" aria-labelledby="photo-title" tabindex="-1">
      <header>
        <h2 id="photo-title">照片墙</h2><span>{{ album.items.length }} 张</span>
        <button type="button" aria-label="关闭照片墙" @click="emit('close')"><PhX :size="19"/></button>
      </header>
      <PhotoSources :widget-id="widgetId" @add="addPhotos"/>
      <div v-if="album.items.length" class="album">
        <article v-for="(photo, index) in album.items" :key="photo.id">
          <button type="button" class="photo" :aria-label="'设第' + (index + 1) + '张为封面'"
                  :aria-pressed="cover?.id === photo.id" @click="save(album.items, photo.id)">
            <PhotoPreview :photo="photo"/>
          </button>
          <div v-if="pendingRemoval === photo.id" class="row">
            <button type="button" @click="pendingRemoval = ''">取消</button>
            <button type="button" class="danger" @click="removePhoto(photo)">确认删除</button>
          </div>
          <div v-else class="row">
            <button type="button" @click="save(album.items, photo.id)">
              <PhCheckCircle v-if="cover?.id === photo.id" weight="fill" :size="15"/>
              {{ cover?.id === photo.id ? '封面' : '设为封面' }}
            </button>
            <button type="button" title="设为壁纸" :aria-label="'设第' + (index+1) + '张为壁纸'" :disabled="applying" @click="useWallpaper(photo)">
              <PhImage :size="16"/>壁纸
            </button>
            <button type="button" :aria-label="'删除第' + (index + 1) + '张照片'" @click="pendingRemoval = photo.id">
              <PhTrash :size="16"/>
            </button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.photo-backdrop {position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; background: #041c3042; backdrop-filter: blur(5px)}
section {width: min(654px, calc(100vw - 28px)); padding: 20px; border-radius: 24px; max-height: 86dvh; overflow: auto; background: var(--settings-surface); color: var(--settings-text)}
header,.row,button {display: flex; gap: 6px; align-items: center}
header {margin-bottom: 16px; gap: 9px}
header span {font-size: 13px; color: var(--settings-text-secondary)}
header button {margin-left: auto}
h2 {font-size: 20px; font-weight: 650}
button {justify-content: center; font-size: 12px; min-width: 32px; min-height: 34px; padding: 4px; border-radius: 10px}
button:hover {background: rgba(var(--accent-color-rgb),.12)}
.album {display: grid; gap: 12px; margin-top: 20px; grid-template-columns: repeat(auto-fill,minmax(min(172px,100%),1fr))}
.photo {display: block; width: 100%; aspect-ratio: 1; border-radius: 14px; padding: 0; overflow: hidden}
.photo[aria-pressed=true] {outline: 2px solid var(--accent-color); outline-offset: 2px}
.row {margin-top: 5px; justify-content: space-between; flex-wrap: wrap}
.row button:first-child svg {color: var(--accent-color)}
.danger {color: #d6463d}
</style>
