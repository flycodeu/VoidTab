<script setup lang="ts">
import {computed, type Component} from 'vue';
import type {ThemeConfig} from '../../../../core/config/types';
import {useConfigStore} from '../../../../stores/useConfigStore.ts';
import {
  PhTextT, PhLightning, PhFrameCorners,
  PhSpeakerHigh, PhSpeakerSlash,
  PhWaveSine, PhWind, PhDrop,
  PhCloudRain, PhWaves, PhFire, PhMusicNotes,
} from '@phosphor-icons/vue';
import {AMBIENT_SOUNDS} from '../../../audio/ambientSounds.ts';
import {ambientBlocked} from '../../../audio/ambientEngine.ts';

const store = useConfigStore();

// === 氛围音 ===
const ambient = computed(() => store.config.audio.ambient);

const ambientVolumePct = computed({
  get: () => Math.round((ambient.value.volume ?? 0.5) * 100),
  set: (v: number) => {
    const n = Math.min(100, Math.max(0, Number(v)));
    ambient.value.volume = Number.isFinite(n) ? n / 100 : 0.5;
  },
});

const ambientIconMap: Record<string, Component> = {
  WaveSine: PhWaveSine,
  Wind: PhWind,
  Drop: PhDrop,
  CloudRain: PhCloudRain,
  Waves: PhWaves,
  Fire: PhFire,
  MusicNotes: PhMusicNotes,
};

function selectAmbient(id: string) {
  ambient.value.currentId = id;
  if (!ambient.value.enabled) ambient.value.enabled = true;
}

type FontOption = { label: string; value: ThemeConfig['techFontFamily'] };

const fontOptions: FontOption[] = [
  {label: '系统默认', value: 'default'},
  {label: 'JetBrains Mono', value: 'JetBrains Mono'},
  {label: 'Fira Code', value: 'Fira Code'},
  {label: 'Orbitron', value: 'Orbitron'},
  {label: 'Space Grotesk', value: 'Space Grotesk'},
  {label: 'Roboto Mono', value: 'Roboto Mono'},
  {label: 'IBM Plex Sans', value: 'IBM Plex Sans'},
  {label: 'Noto Sans SC', value: 'Noto Sans SC'}
];

// 字体是否启用：不选=default
const techEnabled = computed({
  get: () => store.config.theme.techFont && store.config.theme.techFontFamily !== 'default',
  set: (v: boolean) => {
    store.config.theme.techFont = v;
    if (!v) store.config.theme.techFontFamily = 'default';
    else if (store.config.theme.techFontFamily === 'default') store.config.theme.techFontFamily = 'JetBrains Mono';
  }
});

// 呼吸灯频率（秒）
const breathSeconds = computed({
  get: () => Number(store.config.theme.breathingDuration || 3),
  set: (v: number) => {
    const n = Math.min(10, Math.max(1, Number(v)));
    store.config.theme.breathingDuration = Number.isFinite(n) ? n : 3;
  }
});
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <label class="pref-line">
        <span class="pref-heading"><PhTextT weight="duotone"/>自定义字体</span>
        <input type="checkbox" class="pref-switch" v-model="techEnabled"/>
      </label>
      <select v-model="store.config.theme.techFontFamily"
              @change="store.config.theme.techFont = store.config.theme.techFontFamily !== 'default'"
              class="pref-input" aria-label="字体">
        <option v-for="font in fontOptions" :key="font.value" :value="font.value" :style="{fontFamily: font.value}">{{ font.label }}</option>
      </select>
    </section>
    <section class="pref-block">
      <label class="pref-line">
        <span class="pref-heading"><PhLightning weight="duotone"/>侧栏呼吸灯</span>
        <input type="checkbox" class="pref-switch" v-model="store.config.theme.breathingLight"/>
      </label>
      <label v-if="store.config.theme.breathingLight" class="pref-row">
        <span class="pref-heading"><PhWaveSine/>呼吸周期</span>
        <span class="pref-scale"><input type="range" min="1" max="10" step=".5" v-model.number="breathSeconds"/><output>{{ breathSeconds.toFixed(1) }} 秒</output></span>
      </label>
      <label class="pref-line">
        <span class="pref-heading"><PhFrameCorners weight="duotone"/>霓虹边框</span>
        <input type="checkbox" class="pref-switch" v-model="store.config.theme.neonGlow"/>
      </label>
    </section>
    <section class="pref-block">
      <label class="pref-line">
        <span class="pref-heading"><PhMusicNotes weight="duotone"/>氛围音</span>
        <input type="checkbox" class="pref-switch" v-model="ambient.enabled"/>
      </label>
      <div class="sounds" role="group" aria-label="氛围音">
        <button v-for="sound in AMBIENT_SOUNDS" :key="sound.id" class="pref-button" @click="selectAmbient(sound.id)"
                :aria-pressed="ambient.currentId === sound.id && ambient.enabled">
          <component :is="ambientIconMap[sound.icon] || PhMusicNotes" weight="duotone"/>
          {{ sound.label }}
        </button>
      </div>
      <label class="pref-row">
        <span class="pref-heading"><PhSpeakerHigh weight="duotone"/>音量</span>
        <span class="pref-scale"><input type="range" min="0" max="100" v-model.number="ambientVolumePct" :disabled="!ambient.enabled"/><output>{{ ambientVolumePct }}%</output></span>
      </label>
      <div v-if="ambient.enabled && ambientBlocked" class="pref-heading">
        <PhSpeakerSlash/>浏览器已拦截自动播放，点击页面即可开始。
      </div>
    </section>
  </div>
</template>

<style scoped>
.sounds {display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 8px}
.sounds button {padding: 12px 4px; background: var(--field)}
.sounds button[aria-pressed=true] {background: var(--tint); color: var(--ink); font-weight: 600; box-shadow: inset 0 0 0 1px var(--selection)}
@container preferences (max-width: 490px) {.sounds {grid-template-columns: repeat(2,minmax(0,1fr))}}
</style>
