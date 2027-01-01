<script setup lang="ts">
import {computed} from 'vue';
import {useNow, useDateFormat, usePreferredDark} from '@vueuse/core';
import {useConfigStore} from '../../../../stores/useConfigStore.ts';

const store = useConfigStore();
const emit=defineEmits<{toggleFocus:[]}>();
const now = useNow({interval:1000});
const openCalendar = () => window.dispatchEvent(new CustomEvent('voidtab:open-tools',{detail:{id:'calendar'}}));

const timeStr = useDateFormat(now, 'HH:mm');
const dateStr = useDateFormat(now, 'MM月DD日 dddd');

// system 模式解析（非常关键）
const prefersDark = usePreferredDark();
const resolvedMode = computed<'light' | 'dark'>(() => {
  const m = store.config.theme.mode;
  if (m === 'system') return prefersDark.value ? 'dark' : 'light';
  return m;
});

// 颜色/阴影：不依赖 CSS 变量是否切换成功
const palette = computed(() => {
  return resolvedMode.value === 'dark'
      ? {
        primary: 'rgba(255,255,255,0.94)',
        secondary: 'rgba(255,255,255,0.70)',
        shadow: '0 16px 38px rgba(0,0,0,0.55)',
      }
      : {
        primary: 'rgba(17,24,39,0.92)',
        secondary: 'rgba(17,24,39,0.60)',
        shadow: '0 12px 28px rgba(0,0,0,0.14)',
      };
});

// 字体：techFont 时直接指定 monospace（避免你项目里 class 不存在）
const fontFamily = computed(() => {
  return store.config.theme.techFont
      ? `'JetBrains Mono','Inter',system-ui,-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif`
      : `'Inter',system-ui,-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif`;
});

const wrapStyle = computed(() => ({
  color: `var(--home-ink, ${palette.value.primary})`,
}));

const timeStyle = computed(() => ({
  color: `var(--home-ink, ${palette.value.primary})`,
  textShadow: `var(--home-text-shadow, ${palette.value.shadow})`,
  fontFamily: fontFamily.value,
  fontFeatureSettings: '"tnum"',
}));

const dateStyle = computed(() => ({
  color: `var(--home-ink, ${palette.value.secondary})`,
  fontFamily: fontFamily.value,
}));
</script>

<template>
  <div v-if="store.config.theme.homeStyle==='modern'" class="desktop-time">
    <button type="button" class="time" :aria-label="store.config.focusMode?'退出专注模式':'进入专注模式'" title="点击切换专注模式" @click.stop="emit('toggleFocus')">{{timeStr}}</button>
    <button type="button" class="date" title="查看日历" @click.stop="openCalendar">{{dateStr.replace(' ','　')}}</button>
  </div>
  <div
      v-else-if="store.config.theme.showTime"
      class="clock-wrap text-center select-none mb-3 z-30 transition-all"
      :style="wrapStyle"
  >
    <!-- 缩小字号（比你之前 7xl/8xl 克制很多） -->
    <h1 class="clock-time font-semibold tracking-tight" :style="timeStyle">
      {{ timeStr }}
    </h1>

    <p class="clock-date font-normal tracking-widest mt-1 opacity-85" :style="dateStyle">
      {{ dateStr }}
    </p>
  </div>
</template>

<style scoped>
.desktop-time{color:var(--home-ink);display:flex;flex-direction:column;align-items:center}
.time{font-family:"Segoe UI Variable Display","Segoe UI Light","Segoe UI",sans-serif;font-variant-numeric:tabular-nums;font-weight:320;font-size:clamp(58px, min(8.45svh, 11vw), 80px);letter-spacing:-.026em;line-height:1.08;text-shadow:0 3px 24px #05142120;transition:transform .2s}
.time:hover{transform:translateY(-2px)}
.date{text-shadow:var(--home-text-shadow);font-size:14px;line-height:20px;letter-spacing:1px;margin-top:7px;padding:0 7px;opacity:.93}
.date:hover{text-decoration:underline;text-underline-offset:5px}
@media(max-width:620px){.time{font-size:72px}.date{font-size:14px}}
@media(max-height:640px){.time{font-size:60px}.date{margin-top:3px}}
/* 进一步控制大小：Edge 风格更克制 */
.clock-time {
  font-size: clamp(36px, 4.2vw, 58px);
  line-height: 1.05;
}

/* 日期更小、更淡一些 */
.clock-date {
  font-size: clamp(12px, 1.3vw, 14px);
  letter-spacing: 0.18em;
}
</style>
