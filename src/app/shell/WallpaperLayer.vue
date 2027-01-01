<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue';
import {useConfigStore} from '../../stores/useConfigStore';
import {wallpaperStorage} from '../../core/wallpaper/storage';
import {sampleWallpaper, wallpaperAppearance, type WallpaperTone} from '../../core/wallpaper/appearance';

const store = useConfigStore();
const emit = defineEmits<{tone: [value: WallpaperTone]}>();
const sample = ref<number>();
const appearance = computed(() => wallpaperAppearance(store.config.theme, sample.value));
watch(() => appearance.value.tone, tone => emit('tone', tone), {immediate: true});

function measureMedia(event: Event) {
  sample.value = sampleWallpaper(event.currentTarget as HTMLImageElement | HTMLVideoElement);
}

const type = computed<'image' | 'video' | ''>(() => {
  const value = store.config.theme.wallpaperType;
  return value === 'image' || value === 'video' ? value : '';
});

const refStr = computed(() => (store.config.theme.wallpaper || '').trim());
const objectUrl = ref('');
const cacheState = ref<'idle' | 'cached' | 'remote' | 'error'>('idle');
const videoEl = ref<HTMLVideoElement | null>(null);
let resolveToken = 0;

const wallpaperBlurPx = computed(() => {
  const n = Number(store.config.theme.blur ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(60, n));
});

const isRemoteHttpImage = computed(() => {
  if (type.value !== 'image' || !refStr.value || refStr.value.startsWith('idb:') || refStr.value.startsWith('./wallpapers/')) return false;
  try {
    const parsed = new URL(refStr.value, window.location.href);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
});

const revokeObjectUrl = () => {
  if (objectUrl.value.startsWith('blob:')) URL.revokeObjectURL(objectUrl.value);
  objectUrl.value = '';
};

const resolvedSrc = computed(() => {
  if (refStr.value.startsWith('idb:')) return objectUrl.value;
  if (isRemoteHttpImage.value && objectUrl.value) return objectUrl.value;
  return refStr.value;
});

async function fetchRemoteImageToCache(url: string, token: number) {
  try {
    const response = await fetch(url, {
      cache: 'force-cache',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) return;
    const blob = await response.blob();
    if (token !== resolveToken) return;
    await wallpaperStorage.cacheRemoteImage(url, blob, blob.type || response.headers.get('content-type') || 'image/*');
  } catch {
    return;
  }
}

async function resolveWallpaperSource() {
  const token = ++resolveToken;
  revokeObjectUrl();
  cacheState.value = 'idle';

  if (!refStr.value) return;

  if (refStr.value.startsWith('idb:')) {
    const key = refStr.value.slice(4).trim();
    if (!key) return;

    const record = await wallpaperStorage.get(key).catch(() => null);
    if (token !== resolveToken) return;
    if (!record?.blob) {
      cacheState.value = 'error';
      // A temporary storage failure should not erase the saved selection.
      return;
    }

    objectUrl.value = URL.createObjectURL(record.blob);
    cacheState.value = 'cached';
    return;
  }

  if (isRemoteHttpImage.value) {
    const cached = await wallpaperStorage.getCachedRemoteImage(refStr.value).catch(() => undefined);
    if (token !== resolveToken) return;
    if (cached?.blob) {
      objectUrl.value = URL.createObjectURL(cached.blob);
      cacheState.value = 'cached';
      return;
    }

    cacheState.value = 'remote';
    void fetchRemoteImageToCache(refStr.value, token);
  }
}

const handleImageLoad = (event: Event) => {
  measureMedia(event);
  if (isRemoteHttpImage.value && !objectUrl.value) cacheState.value = 'remote';
};

const handleImageError = () => {
  if (isRemoteHttpImage.value && objectUrl.value) {
    revokeObjectUrl();
    cacheState.value = 'remote';
    return;
  }
  cacheState.value = 'error';
};

const syncVideoPlayback = () => {
  const video = videoEl.value;
  if (!video) return;
  if (document.hidden) {
    video.pause();
    return;
  }
  const playPromise = video.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch(() => null);
  }
};

const handleVideoError = () => {
  cacheState.value = 'error';
};

watch([refStr, type], () => {
  void resolveWallpaperSource();
}, {immediate: true});

watch(resolvedSrc, () => {
  sample.value = undefined;
  if (type.value === 'video') requestAnimationFrame(syncVideoPlayback);
});

onMounted(() => {
  document.addEventListener('visibilitychange', syncVideoPlayback);
  requestAnimationFrame(syncVideoPlayback);
});

onBeforeUnmount(() => {
  resolveToken += 1;
  document.removeEventListener('visibilitychange', syncVideoPlayback);
  revokeObjectUrl();
});

const mediaStyle = computed(() => {
  const {brightness, blur, desaturate} = appearance.value;
  const radius = Math.hypot(wallpaperBlurPx.value, blur);
  const filters = [];
  if (radius) filters.push(`blur(${radius}px)`);
  if (desaturate) filters.push(`saturate(${100 - desaturate}%)`);
  if (brightness !== 1) filters.push(`brightness(${brightness})`);
  return {
    filter: filters.join(' ') || 'none',
    transform: radius ? 'scale(1.04)' : 'none',
  };
});

// Classic built-in scenes are CSS backgrounds, not media elements.
const readabilityStyle = computed(() => {
  const {mask, blur, desaturate} = appearance.value;
  const filter = !refStr.value && (blur || desaturate)
    ? `blur(${blur}px) saturate(${100 - desaturate}%)` : 'none';
  return {background: mask, backdropFilter: filter, WebkitBackdropFilter: filter};
});
</script>

<template>
  <div class="wallpaper-layer" :class="{'classic-scene': !refStr && store.config.theme.homeStyle !== 'modern'}"
       aria-hidden="true" :data-cache-state="cacheState">
    <video
        v-if="type === 'video' && resolvedSrc"
        ref="videoEl"
        class="wallpaper-media"
        :style="mediaStyle"
        :src="resolvedSrc"
        autoplay
        muted
        loop
        playsinline
        preload="metadata"
        @loadeddata="measureMedia"
        @canplay="syncVideoPlayback"
        @error="handleVideoError"
        @stalled="syncVideoPlayback"
    />

    <img
        v-else-if="type === 'image' && resolvedSrc"
        class="wallpaper-media"
        :style="mediaStyle"
        :src="resolvedSrc"
        alt=""
        loading="eager"
        decoding="async"
        draggable="false"
        referrerpolicy="no-referrer"
        @load="handleImageLoad"
        @error="handleImageError"
    />

    <div v-if="readabilityStyle.background !== 'transparent' || readabilityStyle.backdropFilter !== 'none'"
         class="readability-layer" :style="readabilityStyle"></div>
  </div>
</template>

<style scoped>
.wallpaper-layer {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
}

.classic-scene {
  background: var(--default-wallpaper) center / var(--scene-size) no-repeat;
}

.wallpaper-media {
  display: block;
  background: #000;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.readability-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
</style>
