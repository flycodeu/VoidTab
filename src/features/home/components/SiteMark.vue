<script setup lang="ts">
import {computed, ref, watch} from 'vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {readCachedSiteIcon} from '../../../shared/utils/siteIconCache';
import {getDirectIconFallbackUrl} from '../../../shared/utils/icon';
import type {SiteTile} from '../../../core/tiles/contracts';
import {isPlaceholderIcon} from '../../../shared/utils/iconPlaceholder';
import {getSiteBrandPreset, iconForeground, siteGradient, siteInitials} from '../../../shared/utils/brandIcons';
import {resolvePhosphorIcon} from '../../../shared/icons/lazyPhosphorIcon';

const props = defineProps<{site: SiteTile}>();
const brand = computed(() => getSiteBrandPreset(props.site));
const store = useConfigStore();
const cached = ref('');
const failed = ref('');
const direct = computed(() => {
  if (props.site.iconType && props.site.iconType !== 'auto') return '';
  return getDirectIconFallbackUrl(props.site.icon, props.site.iconValue, props.site.url);
});
const image = computed(() => direct.value && failed.value !== direct.value ? direct.value : cached.value);
const background = computed(() => {
  if (image.value) return '#f8fafc';
  if (brand.value) return brand.value.bgColor;
  if (props.site.iconType && props.site.iconType !== 'auto') return props.site.bgColor || 'var(--accent-color)';
  return siteGradient(props.site.title, props.site.url);
});
const initials = computed(() => props.site.iconType === 'text' && props.site.iconValue
    ? Array.from(props.site.iconValue).slice(0, 2).join('') : siteInitials(props.site.title, props.site.url));
function checkIcon(event: Event) {
  const img = event.target as HTMLImageElement;
  if (img.getAttribute('src') !== image.value || (event.type === 'load' && !isPlaceholderIcon(img))) return;
  if (image.value === direct.value) failed.value = direct.value;
  else cached.value = '';
}
// Folder thumbnails share the desktop cache. Opening a large folder never
// initiates a batch of favicon provider lookups.
watch(direct, () => { failed.value = ''; });
watch([() => props.site.url, () => props.site.iconType, brand, () => direct.value !== failed.value], async ([url,type,preset], _, onCleanup) => {
  cached.value = '';
  if (!url || preset || (type && type !== 'auto') || image.value) return;
  let cancelled = false;
  let blob = '';
  onCleanup(() => { cancelled = true; if (blob) URL.revokeObjectURL(blob); });
  const hit = await readCachedSiteIcon(url, store.config.runtime).catch(() => null);
  if (!hit) return;
  if (hit.objectUrl) blob = hit.url;
  if (!cancelled) cached.value = hit.url;
  else if (blob) URL.revokeObjectURL(blob);
}, {immediate:true});
</script>
<template>
  <span class="site-mark" :style="{background,color:brand?.color || iconForeground(background)}" aria-hidden="true">
    <img v-if="image" :key="image" :src="image" @load="checkIcon" alt="" referrerpolicy="no-referrer" draggable="false" @error="checkIcon">
    <span v-else-if="brand?.svg" v-html="brand.svg" />
    <component v-else-if="site.iconType==='icon' && site.iconValue" :is="resolvePhosphorIcon(site.iconValue,'Globe')" />
    <b v-else :style="{fontSize: initials.length > 1 ? '.78em' : '1em'}">{{ initials }}</b>
  </span>
</template>
<style scoped>
.site-mark{display:grid;place-items:center;width:30px;height:30px;flex:none;overflow:hidden;border-radius:28%;font-size:13px;font-weight:600;box-shadow:0 1px 3px #06162318}
.site-mark>span,.site-mark>svg{width:68%;height:68%}
.site-mark :deep(span svg),.site-mark img{width:100%;height:100%;object-fit:contain}
</style>
