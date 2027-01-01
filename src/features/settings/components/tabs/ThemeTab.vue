<script setup lang="ts">
import {computed, ref} from 'vue';
import {usesSideRail} from '../../../navigation/components/sidebar/railLayout';
import WallpaperLibrary from '../../../../shared/ui/WallpaperLibrary.vue';
import {restoreOriginalWallpaper} from '../../../../core/wallpaper/appearance';
import {builtinWallpaper, setImageWallpaper, setMediaWallpaper, wallpaperFor, type ImageChoice} from '../../../../core/wallpaper/catalog';
import AccentPicker from './AccentPicker.vue';
import { useConfigStore } from '../../../../stores/useConfigStore';
import {
  PhSun,
  PhMoon,
  PhUploadSimple,
  PhMonitor,
  PhImage,
  PhTrash,
  PhCircleHalf, PhDrop, PhSparkle, PhSunDim, PhPaintBrush, PhTextT, PhHash, PhEyedropper, PhSlidersHorizontal,
  PhCheck, PhArrowCounterClockwise,
} from '@phosphor-icons/vue';
import { wallpaperStorage } from '../../../../core/wallpaper/storage';
import {useToast} from '../../../../shared/composables/useToast';
import { themePackPresets } from '../../../../core/theme/themePackPresets';
import type { ThemePackId } from '../../../../core/theme/themePackPresets';
import { applyThemePackToTheme } from '../../../../core/theme/applyThemePack';

const store = useConfigStore();
const toast = useToast();
const theme = computed(() => store.config.theme);
const sideRail = computed(() => usesSideRail(theme.value));
const classicRail = computed(() => sideRail.value && theme.value.homeStyle !== 'modern');
const titleVisible = computed({
  get: () => sideRail.value ? theme.value.showSidebarTitle : theme.value.showLogoText,
  set: (value: boolean) => {
    if (sideRail.value) theme.value.showSidebarTitle = value;
    else theme.value.showLogoText = value;
  },
});
const localWallpaper = computed(() => theme.value.wallpaper?.startsWith('idb:'));
const preset = computed(() => builtinWallpaper(theme.value.wallpaper));
const uploadInput = ref<HTMLInputElement>();
const wallpaperAddress = computed({
  get: () => localWallpaper.value || preset.value ? '' : theme.value.wallpaper,
  set: (value: string) => {
    if (value.trim()) setMediaWallpaper(theme.value, value, isVideoUrl(value) ? 'video' : 'image');
    else Object.assign(theme.value, {wallpaper: '', wallpaperType: ''});
  },
});
const logoUrl = computed(() => theme.value.customLogoUrl || '');

const modes = [
  {value: 'light', name: '浅色', icon: PhSun},
  {value: 'dark', name: '深色', icon: PhMoon},
  {value: 'system', name: '跟随系统', icon: PhMonitor},
] as const;
const emit = defineEmits<{clearLocalWallpaper: [key: string]}>();

function isVideoUrl(url: string) {
  const u = url.toLowerCase();
  return (
      u.endsWith('.mp4') ||
      u.endsWith('.webm') ||
      u.endsWith('.ogg') ||
      u.includes('video')
  );
}

// --- 壁纸上传：存 IndexedDB，config 只存 idb:key ---

let selection = 0;
async function chooseImage(choice: ImageChoice) {
  const id = ++selection;
  try {
    const path = await wallpaperFor(choice);
    if (id !== selection) return;
    setImageWallpaper(theme.value, path);
    await store.saveConfig();
  } catch {
    toast.error('未能设置壁纸，请检查图片和本机存储空间。');
  }
}

const handleWallpaperUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  if (file.size > 10 * 1024 * 1024) {
    toast.warning('文件过大，请上传 10MB 以内的图片或视频');
    input.value = '';
    return;
  }

  const mime = file.type || '';

  const isVideo = mime.startsWith('video/');
  const isImage = mime.startsWith('image/');

  if (!isVideo && !isImage) {
    toast.warning('不支持的文件类型');
    input.value = '';
    return;
  }

  //   存到 IndexedDB：避免 pinia/config 里出现巨大 base64 字符串
  let key = '';
  try {
    key = await wallpaperStorage.save(file, mime);
  } catch {
    toast.error('壁纸保存失败，请稍后重试');
    input.value = '';
    return;
  }

  selection++;
  setMediaWallpaper(theme.value, 'idb:' + key, isImage ? 'image' : 'video');
  if (await store.flushConfig()) toast.success('壁纸已更新');

  input.value = '';
};

function removeWallpaper() {
  const theme = store.config.theme;
  if (theme.wallpaper.startsWith('idb:')) emit('clearLocalWallpaper', theme.wallpaper.slice(4));
  theme.wallpaper = '';
  theme.wallpaperType = '';
  void store.saveConfig();
}

function original() {
  restoreOriginalWallpaper(theme.value);
  void store.saveConfig();
}

// --- Logo 上传仍可保持 base64（小图片没问题） ---
const handleLogoUpload = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;

  if (file.size > 2 * 1024 * 1024) {
    toast.warning('Logo 图片建议小于 2MB');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    if (e.target?.result) {
      theme.value.customLogoUrl = e.target.result as string;
      toast.success('Logo 已更新');
    }
  };
  reader.onerror = () => toast.error('Logo 读取失败，请重新选择文件');
  reader.readAsDataURL(file);
  (event.target as HTMLInputElement).value = '';
};

const removeLogo = () => {
  theme.value.customLogoUrl = '';
};

const readability = computed(() => store.config.theme.readability);

const readabilityModes = [
  {value: 'auto', label: '自动'},
  {value: 'darken', label: '加深'},
  {value: 'lighten', label: '提亮'},
] as const;

const readabilityStrength = computed({
  get: () => Number(readability.value.strength ?? 22),
  set: (v: number) => {
    readability.value.strength = Math.max(0, Math.min(100, Number(v)));
  },
});

const readabilityBlur = computed({
  get: () => Number(readability.value.blur ?? 0),
  set: (v: number) => {
    readability.value.blur = Math.max(0, Math.min(12, Number(v)));
  },
});

const readabilityDesaturate = computed({
  get: () => Number(readability.value.desaturate ?? 0),
  set: (v: number) => {
    readability.value.desaturate = Math.max(0, Math.min(100, Number(v)));
  },
});

/** ── Theme Pack ── */
const activePackId = computed(() => store.config.theme.activeThemePack);

const applyThemePack = (packId: ThemePackId) => {
  const preset = themePackPresets.find(p => p.id === packId);
  if (!preset) return;
  applyThemePackToTheme(store.config.theme as unknown as Record<string, unknown>, preset);
  void store.saveConfig();
  toast.success(`已应用「${preset.nameZh}」主题`);
};

</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <div class="pref-line">
        <h3 class="pref-heading section-heading"><PhImage weight="duotone"/>壁纸中心</h3>
        <button v-if="theme.wallpaper" type="button" class="pref-button" @click="original">
          <PhArrowCounterClockwise/>恢复原图
        </button>
      </div>
      <WallpaperLibrary :current="theme.wallpaper" @choose="chooseImage" @upload="uploadInput?.click()"/>
      <div class="pref-row">
        <h3 class="pref-heading">图片或视频</h3>
        <div class="pref-line wallpaper">
          <input type="text" class="pref-input" v-model="wallpaperAddress" aria-label="自定义壁纸地址"
                 :placeholder="preset?.title || (localWallpaper ? '已使用本地壁纸' : '粘贴图片或视频地址')"/>
          <label class="pref-button upload">
            <PhUploadSimple/>上传
            <input ref="uploadInput" type="file" accept="image/*,video/mp4,video/webm" @change="handleWallpaperUpload"/>
          </label>
          <button v-if="theme.wallpaper" class="pref-button danger" @click="removeWallpaper" aria-label="清除壁纸" title="清除壁纸"><PhTrash/></button>
        </div>
      </div>
      <div class="pref-row">
        <h3 class="pref-heading"><PhCircleHalf weight="duotone"/>界面明暗</h3>
        <div class="pref-segment" role="group" aria-label="界面明暗">
          <button v-for="mode in modes" :key="mode.value" :aria-pressed="theme.mode === mode.value" @click="theme.mode = mode.value; store.saveConfig()">
            <component :is="mode.icon" size="17" aria-hidden="true"/>{{ mode.name }}
          </button>
        </div>
      </div>
      <div class="pref-row">
        <h3 class="pref-heading"><PhPaintBrush weight="duotone"/>主题风格</h3>
        <div class="packs" role="group" aria-label="主题风格">
          <button v-for="pack in themePackPresets" :key="pack.id" :title="pack.description"
                  :aria-pressed="activePackId === pack.id" @click="applyThemePack(pack.id)">
            <span :style="{background: pack.previewGradient}">
              <PhCheck v-if="activePackId === pack.id" size="15" weight="bold"/>
            </span>
            {{ pack.nameZh }}
          </button>
        </div>
      </div>
      <AccentPicker/>
    </section>
    <section v-if="theme.wallpaper || theme.homeStyle !== 'modern'" class="pref-block">
      <template v-if="theme.wallpaper">
        <label class="pref-row">
          <span class="pref-heading"><PhSunDim weight="duotone"/>壁纸亮度</span>
          <span class="pref-scale"><input type="range" v-model.number="theme.opacity" min="0" max="1" step="0.01" aria-label="壁纸亮度"/><output>{{ Math.round(theme.opacity * 100) }}%</output></span>
        </label>
        <label class="pref-row">
          <span class="pref-heading"><PhSparkle/>壁纸模糊</span>
          <span class="pref-scale"><input type="range" v-model.number="theme.blur" min="0" max="50" aria-label="壁纸模糊"/><output>{{ theme.blur }} px</output></span>
        </label>
      </template>
      <label class="pref-line">
        <span class="pref-heading"><PhCircleHalf weight="duotone"/>壁纸遮罩</span>
        <input type="checkbox" class="pref-switch" v-model="readability.enabled"/>
      </label>
      <template v-if="readability.enabled">
        <div class="pref-row">
          <h3 class="pref-heading"><PhSlidersHorizontal/>遮罩模式</h3>
          <div class="pref-segment" role="group" aria-label="遮罩模式">
            <button v-for="mode in readabilityModes" :key="mode.value" :aria-pressed="readability.mode === mode.value"
                    @click="readability.mode = mode.value">{{ mode.label }}</button>
          </div>
        </div>
        <label class="pref-row">
          <span class="pref-heading"><PhCircleHalf/>遮罩强度</span>
          <span class="pref-scale"><input type="range" v-model.number="readabilityStrength" min="0" max="100"/><output>{{ readabilityStrength }}%</output></span>
        </label>
        <label class="pref-row">
          <span class="pref-heading"><PhDrop/>背景柔化</span>
          <span class="pref-scale"><input type="range" v-model.number="readabilityBlur" min="0" max="12"/><output>{{ readabilityBlur }} px</output></span>
        </label>
        <label class="pref-row">
          <span class="pref-heading"><PhEyedropper/>降低饱和度</span>
          <span class="pref-scale"><input type="range" min="0" max="100" v-model.number="readabilityDesaturate"/><output>{{ readabilityDesaturate }}%</output></span>
        </label>
      </template>
    </section>

    <section class="pref-block">
      <template v-if="(classicRail && !theme.sidebarIconsOnly) || theme.homeStyle === 'modern'">
        <label class="pref-line">
          <span class="pref-heading"><PhTextT/>{{ classicRail ? '显示侧栏标题' : '显示顶部标题' }}</span>
          <input type="checkbox" class="pref-switch" v-model="titleVisible"/>
        </label>
        <input v-if="titleVisible" class="pref-input" type="text" maxlength="8" v-model="theme.customLogoText" placeholder="VoidTab" :aria-label="classicRail ? '侧栏标题' : '顶部标题'"/>
      </template>
      <div v-if="classicRail || theme.homeStyle === 'modern'" class="pref-line">
        <h3 class="pref-heading"><PhImage weight="duotone"/>{{ classicRail ? '侧栏标志' : '顶部标志' }}</h3>
        <div class="pref-actions">
          <img v-if="logoUrl" :src="logoUrl" class="logo" alt="自定义标志"/>
          <label class="pref-button upload">
            <PhUploadSimple/>上传图片
            <input type="file" accept="image/png,image/jpeg,image/svg+xml" @change="handleLogoUpload"/>
          </label>
          <button v-if="logoUrl" class="pref-button danger" @click="removeLogo" aria-label="清除标志"><PhTrash/></button>
        </div>
      </div>
      <label class="pref-line">
        <span class="pref-heading"><PhHash/>显示分组数量角标</span>
        <input type="checkbox" class="pref-switch" v-model="theme.showGroupCount"/>
      </label>
    </section>
  </div>
</template>

<style scoped>
.packs {display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 15px}
.packs button {font-size: 12px; color: var(--settings-text-secondary)}
.packs span {height: 55px; border-radius: 9px; display: grid; place-items: center; margin-bottom: 10px; box-shadow: inset 0 0 0 1px #15212e14}
.packs button:hover span, .packs [aria-pressed=true] span {outline: 2px solid var(--selection); outline-offset: 2px}
.packs svg {background: var(--settings-panel); color: var(--ink); padding: 3px; height: 21px; width: 21px; border-radius: 50%}
.pref-line.wallpaper {gap: 12px}
.upload, .wallpaper button {flex: none; position: relative}
.upload input {position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer}
.upload:focus-within {outline: 2px solid var(--selection)}
.logo {width: 30px; height: 30px; object-fit: contain; border-radius: 6px}
@container preferences (max-width: 390px) {
  .packs {grid-template-columns: repeat(2,minmax(0,1fr))}
  .pref-line.wallpaper {gap: 9px}
  .wallpaper .pref-button {padding-inline: 10px}
}
@container preferences (max-width: 348px) {
  .pref-line.wallpaper {flex-wrap: wrap; justify-content: flex-start}
}
</style>
