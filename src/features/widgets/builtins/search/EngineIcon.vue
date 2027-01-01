<script setup lang="ts">
import {computed, ref, watch} from 'vue';
import type {SearchEngine} from '../../../../core/config/types';
import {extractDomain, matchBrandPreset} from '../../../../shared/utils/brandIcons';
import {resolvePhosphorIcon} from '../../../../shared/icons/lazyPhosphorIcon';

const props = defineProps<{engine?: SearchEngine}>();
const broken = ref(false);
const image = computed(() => {
  const icon = props.engine?.icon?.trim() || '';
  return /^(?:https?:|data:image\/|blob:|chrome-extension:|moz-extension:|\/)/i.test(icon) ? icon : '';
});
watch(image, () => { broken.value = false; });
const domain = computed(() => extractDomain(props.engine?.url || ''));
const brand = computed(() => matchBrandPreset(props.engine?.url || '')?.svg);
</script>

<template>
  <span class="engine-icon" aria-hidden="true">
    <img v-if="image && !broken" :src="image" alt="" referrerpolicy="no-referrer" @error="broken = true"/>
    <svg v-else-if="domain === 'bing.com'" viewBox="0 0 24 24">
      <path d="M5 1v18l4 3V3z" fill="#008bce"/>
      <path d="m9 22 12-7.8-4-2.1-8 5z" fill="#00ac9a"/>
      <path d="m11 7 2.1 5 4 1.5 3.9.7L19 10z" fill="#25c8d5"/>
    </svg>
    <strong v-else-if="domain === 'baidu.com'">百</strong>
    <span v-else-if="brand" v-html="brand"/>
    <component v-else :is="resolvePhosphorIcon(engine?.icon, 'Globe')" :size="'100%'"/>
  </span>
</template>

<style scoped>
.engine-icon {display: grid; place-items: center; width: 1em; height: 1em; flex: none}
.engine-icon img, .engine-icon span, .engine-icon svg {width: 100%; height: 100%; object-fit: contain}
strong {font-size: .82em; line-height: 1; color: #2456dd}
</style>
