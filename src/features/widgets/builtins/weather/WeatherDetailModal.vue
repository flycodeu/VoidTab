<script setup lang="ts">
import {computed, onMounted, onUnmounted, ref} from 'vue';
import {PhX, PhWind, PhDrop, PhSun, PhThermometer, PhCalendarBlank,PhMapPin} from '@phosphor-icons/vue';
import {useEscapeClose} from '../../../../shared/composables/useEscapeClose';
import {useFocusTrap} from '../../../../shared/composables/useFocusTrap';

const props = defineProps<{
  show: boolean;
  data: any;
  location: string;
}>();

const emit = defineEmits(['close', 'changeCity']);
const dialog = ref<HTMLElement | null>(null);
useFocusTrap(dialog, computed(() => props.show));
useEscapeClose(() => props.show, () => emit('close'));

let previousOverflow = '';
onMounted(() => {
  previousOverflow = document.body.style.overflow;
  if (props.show) document.body.style.overflow = 'hidden';
});
onUnmounted(() => {
  document.body.style.overflow = previousOverflow;
});

// === 1. 24小时列表（逻辑修正：从当前小时开始）===
const hourlyList = computed(() => {
  if (!props.data?.hourly?.time) return [];

  // 使用所选城市的当地小时，避免跨时区查询时按设备时间截取。
  const localHour = props.data.current?.time?.slice(0, 13);
  const index = props.data.hourly.time.findIndex((t: string) => t.slice(0, 13) === localHour);
  const startIndex = Math.max(0, index);

  // 截取从当前时间开始的 24 小时数据
  // 注意：需要确保 data.hourly 足够长（open-meteo 默认给 7 天数据，足够了）
  const slice = props.data.hourly.time.slice(startIndex, startIndex + 24);

  return slice.map((t: string, i: number) => {
    // 重新计算对应的原始索引
    const originalIndex = startIndex + i;
    const hour = Number(t.slice(11, 13));

    // 显示逻辑：第一个显示“现在”，其他的显示“16时”
    const timeLabel = i === 0 ? '现在' : `${hour}时`;

    return {
      time: timeLabel,
      temp: Math.round(props.data.hourly.temperature_2m[originalIndex]),
      isNight: hour < 6 || hour > 18
    };
  });
});

// === 2. 生成 SVG 温度曲线 (基于修正后的 hourlyList) ===
const chartPath = computed(() => {
  const list = hourlyList.value;
  if (!list.length) return '';

  const temps = list.map((item: any) => item.temp);
  const min = Math.min(...temps);
  const max = Math.max(...temps);
  const range = max - min || 1;

  // 容器宽度设为 1200 (足够宽以容纳24小时的滚动)
  // 每个点间距 50px
  const stepX = 50;

  const points = temps.map((t: number, i: number) => {
    const x = i * stepX + 25; // +25 是为了居中于 col
    const y = 50 - ((t - min) / range) * 30 - 10;
    return `${x},${y}`;
  });
  return `M ${points.join(' L ')}`;
});

const dailyList = computed(() => {
  if (!props.data?.daily?.time) return [];
  return props.data.daily.time.map((t: string, i: number) => {
    const date = new Date(t + 'T12:00:00');
    const weekMap = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    let label = weekMap[date.getDay()];
    if (i === 0) label = '今天';

    const dayMin = Math.round(props.data.daily.temperature_2m_min[i]);
    const dayMax = Math.round(props.data.daily.temperature_2m_max[i]);
    const totalRange = 50;
    const totalMin = -10;

    const leftPct = ((dayMin - totalMin) / totalRange) * 100;
    const widthPct = ((dayMax - dayMin) / totalRange) * 100;

    return {
      label,
      dateStr: `${date.getMonth() + 1}/${date.getDate()}`,
      max: dayMax,
      min: dayMin,
      barStyle: {
        left: `${Math.max(0, leftPct)}%`,
        width: `${Math.max(5, widthPct)}%`
      }
    };
  });
});
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="show" class="fixed inset-0 z-[99999] flex items-center justify-center p-4" data-modal="1">

        <div
            class="absolute inset-0 bg-black/60 backdrop-blur-md"
            @click="emit('close')"
        ></div>

        <div
            ref="dialog" role="dialog" aria-modal="true" aria-label="天气详情" tabindex="-1"
            class="weather-modal relative w-full max-w-[800px] max-h-[85vh] rounded-[28px] shadow-2xl flex flex-col text-white select-none overflow-hidden isolation-auto"
            @click.stop
        >
          <div
              class="absolute inset-0 bg-gradient-to-br from-[#1e3a8a] via-[#172554] to-[#0f172a] pointer-events-none"></div>
          <div
              class="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/20 rounded-full blur-[100px] pointer-events-none"></div>

          <button
              aria-label="关闭天气详情"
              class="absolute top-5 right-5 z-50 p-2 bg-white/10 hover:bg-white/20 rounded-full transition cursor-pointer backdrop-blur-sm"
              @click="emit('close')"
          >
            <PhX size="20"/>
          </button>

          <div class="relative z-10 flex-1 overflow-y-auto min-h-0 custom-scroll">
            <div class="flex flex-col p-4 sm:p-6 gap-4 sm:gap-6">

              <div class="flex flex-col sm:flex-row items-start justify-between sm:px-4 pt-2 sm:pt-4 relative">
                <div class="flex flex-col gap-2 min-w-0 w-full sm:w-auto">
                  <div class="flex flex-wrap items-center gap-2 pr-11">
                    <h2 class="text-xl sm:text-3xl font-bold tracking-wide break-all">{{ location }}</h2>
                    <button type="button" @click="emit('changeCity')"
                            class="shrink-0 text-sm bg-white/15 hover:bg-white/25 px-2 py-1 rounded-full flex items-center gap-1">
                      <PhMapPin size="14" weight="fill"/> 切换城市
                    </button>
                  </div>
                  <div class="text-sm sm:text-lg opacity-80 flex flex-wrap items-center gap-2">
                    {{ data.current.weatherDesc }}
                    <span class="opacity-50">|</span>
                    最高温度:{{ Math.round(data.daily.temperature_2m_max[0]) }}° 最低温度:{{
                      Math.round(data.daily.temperature_2m_min[0])
                    }}°
                  </div>
                </div>

                <div class="flex flex-col items-end mt-3 sm:mt-8 pr-2">
                  <div class="text-5xl sm:text-8xl font-light tracking-tighter leading-none">
                    {{ Math.round(data.current.temperature_2m) }}°
                  </div>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2 sm:gap-4">
                <div
                    class="bg-white/10 rounded-2xl p-3 flex flex-col items-center justify-center gap-1 backdrop-blur-md border border-white/5">
                  <PhWind size="20" class="opacity-70"/>
                  <span class="text-sm font-bold">{{ data.current.wind_speed_10m }} <span
                      class="text-xs font-normal opacity-60">km/h</span></span>
                  <span class="text-[10px] opacity-50">风速</span>
                </div>
                <div
                    class="bg-white/10 rounded-2xl p-3 flex flex-col items-center justify-center gap-1 backdrop-blur-md border border-white/5">
                  <PhDrop size="20" class="opacity-70"/>
                  <span class="text-sm font-bold">{{ data.current.relative_humidity_2m }}%</span>
                  <span class="text-[10px] opacity-50">湿度</span>
                </div>
                <div
                    class="bg-white/10 rounded-2xl p-3 flex flex-col items-center justify-center gap-1 backdrop-blur-md border border-white/5">
                  <PhThermometer size="20" class="opacity-70"/>
                  <span class="text-sm font-bold">{{ data.aqi ?? '--' }}</span>
                  <span class="text-[10px] opacity-50">空气质量</span>
                </div>
              </div>

              <div class="bg-white/5 rounded-3xl p-5 backdrop-blur-md border border-white/5 overflow-hidden">
                <div class="text-xs opacity-50 mb-4 flex items-center gap-1.5 font-bold uppercase tracking-wider">
                  <PhSun size="14"/>
                  24小时预报
                </div>

                <div class="overflow-x-auto custom-scroll-x relative w-full touch-pan-x pb-2">
                  <div class="min-w-[1200px] relative h-[100px]">

                    <svg class="absolute top-[35px] left-0 w-full h-[50px] pointer-events-none opacity-40 text-blue-200"
                         preserveAspectRatio="none">
                      <path :d="chartPath" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
                            stroke-linejoin="round"/>
                      <path :d="chartPath + ' V 100 H 0 Z'" fill="url(#grad)" stroke="none" opacity="0.3"/>
                      <defs>
                        <linearGradient id="grad" x1="0%" y1="0%" x2="0%" y2="100%">
                          <stop offset="0%" style="stop-color:white;stop-opacity:1"/>
                          <stop offset="100%" style="stop-color:white;stop-opacity:0"/>
                        </linearGradient>
                      </defs>
                    </svg>

                    <div class="flex absolute inset-0">
                      <div v-for="h in hourlyList" :key="h.time"
                           class="flex flex-col items-center gap-2 w-[50px] shrink-0">
                        <span class="text-[10px] opacity-60">{{ h.time }}</span>
                        <div class="h-8 flex items-center justify-center w-full mt-1">
                          <div class="w-1.5 h-1.5 bg-white rounded-full shadow-[0_0_6px_rgba(255,255,255,0.8)]"></div>
                        </div>
                        <span class="text-sm font-bold mt-2">{{ h.temp }}°</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="bg-white/5 rounded-3xl p-5 backdrop-blur-md border border-white/5">
                <div class="text-xs opacity-50 mb-3 flex items-center gap-1.5 font-bold uppercase tracking-wider">
                  <PhCalendarBlank size="14"/>
                  7天预报
                </div>
                <div class="flex flex-col gap-2">
                  <div v-for="day in dailyList" :key="day.dateStr"
                       class="flex items-center justify-between h-9 px-2 hover:bg-white/5 rounded-lg transition-colors group">
                    <div class="w-12 text-sm font-medium opacity-90">{{ day.label }}</div>
                    <div class="flex-1 flex items-center justify-center px-4">
                      <div class="flex items-center gap-3 w-full max-w-[300px]">
                        <span class="text-xs opacity-50 w-6 text-right tabular-nums">{{ day.min }}°</span>
                        <div class="flex-1 h-1.5 bg-white/10 rounded-full overflow-hidden relative">
                          <div
                              class="absolute h-full bg-gradient-to-r from-blue-300 to-yellow-200 rounded-full opacity-80 group-hover:opacity-100 transition-opacity"
                              :style="day.barStyle">
                          </div>
                        </div>
                        <span class="text-xs font-bold w-6 tabular-nums">{{ day.max }}°</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.weather-modal {
  background-color: #1e3a8a;
  border: 1px solid rgba(255, 255, 255, 0.15);
}

.fade-enter-active, .fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from, .fade-leave-to {
  opacity: 0;
}

/* 纵向滚动条 */
.custom-scroll::-webkit-scrollbar {
  width: 4px;
}

.custom-scroll::-webkit-scrollbar-track {
  background: transparent;
}

.custom-scroll::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.2);
  border-radius: 4px;
}

.custom-scroll:hover::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.4);
}

/* 横向滚动条 (如果不想要可见滚动条，可以把 width/height 改为 0，或者 display:none) */
.custom-scroll-x::-webkit-scrollbar {
  height: 4px; /* 保留细微的横向条，提示用户可滚动 */
}

.custom-scroll-x::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.2);
  border-radius: 4px;
}

.custom-scroll-x::-webkit-scrollbar-track {
  background: transparent;
}
</style>
