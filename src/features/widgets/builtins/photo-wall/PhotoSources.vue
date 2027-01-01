<script setup lang="ts">
import {onBeforeUnmount, ref} from 'vue';
import {PhImage, PhImages, PhPlus} from '@phosphor-icons/vue';
import type {PhotoRef} from '../../../../core/config/types';
import {idbSetBlob, idbDeleteBlob} from '../../../../core/storage/photoIdb';

import WallpaperLibrary from '../../../../shared/ui/WallpaperLibrary.vue';
import {wallpaperStorage} from '../../../../core/wallpaper/storage';
import type {ImageChoice} from '../../../../core/wallpaper/catalog';

const library = ref(false);
const props = defineProps<{widgetId?: string}>();
const emit = defineEmits<{add: [photos: PhotoRef[]]}>();
const input = ref<HTMLInputElement>();
const url = ref('');
const error = ref('');
const saving = ref(false);
let disposed = false;
onBeforeUnmount(() => { disposed = true; });

const photoId = () => 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2);

async function fromLibrary(choice: ImageChoice) {
  if (saving.value || choice.source === 'photo') return;
  const id = photoId();
  error.value = '';
  if (choice.source === 'builtin') {
    emit('add', [{id, source:'url', url:choice.url, createdAt:Date.now()}]);
    return;
  }
  saving.value = true;
  try {
    const file = await wallpaperStorage.get(choice.key);
    if (!file?.blob) throw new Error();
    const blobKey = (props.widgetId || 'wall') + ':' + id;
    await idbSetBlob(blobKey, file.blob);
    if (disposed) await idbDeleteBlob(blobKey);
    else emit('add', [{id, source:'idb', blobKey, createdAt:Date.now()}]);
  } catch {
    error.value = '无法读取这张本机图片。';
  } finally {
    saving.value = false;
  }
}

function addUrl() {
  try {
    const parsed = new URL(url.value.trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
    emit('add', [{id: photoId(), source: 'url', url: parsed.href, createdAt: Date.now()}]);
    url.value = '';
    error.value = '';
  } catch {
    error.value = '请输入以 https:// 或 http:// 开头的完整图片地址。';
  }
}

async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('invalid image');
  const bitmap = await createImageBitmap(file);
  try {
    if (file.size < 200 * 1024) return file;
    const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const format = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    return await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob ?? file), format, .85));
  } finally {
    bitmap.close();
  }
}

async function selectFiles(event: Event) {
  const element = event.target as HTMLInputElement;
  const files = Array.from(element.files || []);
  if (!files.length || saving.value) return;
  const added: PhotoRef[] = [];
  const keys: string[] = [];
  saving.value = true;
  error.value = '';
  try {
    for (const file of files) {
      if (disposed) break;
      const id = photoId();
      const blobKey = (props.widgetId || 'wall') + ':' + id;
      await idbSetBlob(blobKey, await compressImage(file));
      keys.push(blobKey);
      added.push({id, source: 'idb', blobKey, createdAt: Date.now()});
    }
    if (!disposed) {
      emit('add', added);
      keys.length = 0;
    }
  } catch {
    error.value = '未能保存照片，请检查图片格式和浏览器存储空间。';
  } finally {
    await Promise.allSettled(keys.map(idbDeleteBlob));
    saving.value = false;
    element.value = '';
  }
}
</script>

<template>
  <div class="sources">
    <div class="pickers">
    <button type="button" class="pick-files" :disabled="saving" @click="input?.click()">
      <PhImages :size="22" weight="duotone"/>{{ saving ? '正在保存照片…' : '选择本机照片' }}
    </button>
    <button type="button" class="pick-files" :aria-expanded="library" @click="library=!library">
      <PhImage :size="22" weight="duotone"/>壁纸中心
    </button>
    </div>
    <WallpaperLibrary v-if="library" picker @choose="fromLibrary" @upload="input?.click()"/>
    <input ref="input" hidden class="hidden" type="file" accept="image/*" multiple @change="selectFiles"/>
    <form @submit.prevent="addUrl">
      <input v-model="url" type="text" placeholder="或粘贴图片链接" aria-label="图片链接"/>
      <button type="submit" :disabled="!url.trim() || saving" aria-label="添加图片链接"><PhPlus :size="17"/>添加</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.sources {display: grid; gap: 10px; font-size: 14px; min-width: 0}
form, button {display: flex; gap: 7px; align-items: center}
button {justify-content: center; border-radius: 12px; padding: 10px 13px; color: var(--accent-ink, white); background: var(--accent-color)}
button:disabled {opacity: .55}
.pickers {display:grid; grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr)); gap:8px}
.pick-files {min-height: 54px; border: 1px dashed var(--accent-color); background: rgba(var(--accent-color-rgb),.09); color: var(--settings-text)}
p {font-size: 12px; line-height: 1.6; color: var(--settings-text-secondary)}
input[type=text] {padding: 11px; flex: 1; min-width: 0; border-radius: 12px; background: var(--settings-input-bg)}
</style>
