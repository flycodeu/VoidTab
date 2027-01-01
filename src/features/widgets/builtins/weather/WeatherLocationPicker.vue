<script setup lang="ts">
import {ref, watch} from 'vue';
import {PhCrosshair, PhMagnifyingGlass, PhMapPin} from '@phosphor-icons/vue';
import {fetchJsonWithRetry} from '../../../../shared/utils/network';
import {readWeatherCity, type WeatherCity} from './weatherCity';

defineProps<{searchOnly?: boolean}>();
const emit = defineEmits<{select: [WeatherCity | null]; place: [WeatherCity & {timezone?:string}]}>();
type Place = WeatherCity & {timezone?:string; admin1?: string; country?: string};
const keyword = ref('');
const results = ref<Place[]>([]);
const busy = ref(false);
const message = ref('');
let run = 0;

watch(keyword, () => {
  run++;
  busy.value = false;
  results.value = [];
  message.value = '';
});

async function search() {
  const name = keyword.value.trim();
  if (name.length < 2 || busy.value) return;
  const id = ++run;
  busy.value = true;
  message.value = '';
  try {
    const params = new URLSearchParams({name, count: '8', language: 'zh'});
    const data = await fetchJsonWithRetry<{results?: Place[]}>(
        'https://geocoding-api.open-meteo.com/v1/search?' + params,
        {}, {timeoutMs: 7000, retries: 1, metricName: 'weather.searchCity'});
    if (id !== run) return;
    results.value = (data.results ?? []).filter(item => readWeatherCity(item));
    if (!results.value.length) message.value = '没找到该城市，请尝试拼音或更完整的名称。';
  } catch {
    if (id === run) message.value = '城市查询失败，请检查网络后重新搜索。';
  } finally {
    if (id === run) busy.value = false;
  }
}
</script>

<template>
  <div class="locations">
    <form @submit.prevent="search">
      <input v-model="keyword" aria-label="城市名称" placeholder="输入城市名称或拼音" maxlength="80"/>
      <button type="submit" :disabled="busy || keyword.trim().length < 2"><PhMagnifyingGlass/>{{ busy ? '查询中' : '搜索' }}</button>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
    <button v-for="city in results" :key="city.latitude + ',' + city.longitude" type="button"
            @click="searchOnly ? emit('place',city) : emit('select',readWeatherCity(city))">
      <PhMapPin/>{{ city.name }}<small>{{ [city.admin1, city.country].filter(Boolean).join(' · ') }}</small>
    </button>
    <button v-if="!searchOnly" class="locate" type="button" @click="emit('select', null)"><PhCrosshair/>使用当前位置</button>
    <p v-if="!searchOnly">选择城市无需定位权限。天气由 Open-Meteo 提供。</p>
  </div>
</template>

<style scoped>
.locations {font-size: 14px; color: var(--settings-text)}
form, button {display: flex; gap: 8px; align-items: center}
form {margin-bottom: 10px}
input {border-radius: 12px; background: var(--settings-input-bg); padding: 12px; min-width: 0; flex: 1}
button {min-height: 42px; border-radius: 12px; padding: 8px 12px}
form button {background: var(--accent-color); color: var(--accent-ink, white)}
button:disabled {opacity: .6}
.locations > button {width: 100%; text-align: left; overflow-wrap: anywhere}
.locations > button:hover {background: var(--settings-input-bg)}
button svg {width: 17px; height: 17px; flex: none}
.locate {margin: 10px 0 4px}
.locate svg {color: var(--accent-color)}
p, small {font-size: 12px; color: var(--settings-text-secondary); margin-left: auto}
p {padding: 0 10px}
</style>
