<script setup lang="ts">
import {computed, inject} from 'vue';
import {useTileRuntimeContext, configureCardKey} from '../../../../core/tiles/context';
import {useMinute} from './useMinute';
import {defaultCity, readSolarCity} from './calendarMath';
import DayFace from './DayFace.vue';

const props = defineProps<{item:{id:string; title?:string}; isEditMode?:boolean}>();
const context = useTileRuntimeContext();
const configure = inject(configureCardKey, null);
const kind = computed(() => context?.value.tileType.slice('builtin:'.length) || 'milestone');
const city = computed(() => readSolarCity(context?.value.settings.solarCity) || defaultCity);
const date = computed(() => {
  const date = context?.value.settings.targetDate;
  return typeof date === 'string' ? date : '';
});
const now = useMinute();
</script>

<template>
  <button type="button" class="day-card" :disabled="props.isEditMode" @click="configure?.(item.id)">
    <DayFace :kind="kind" :now="now" :city="city" :date="date" :title="item.title"/>
  </button>
</template>

<style scoped>
.day-card{width:100%;height:100%;display:block;overflow:hidden;border-radius:inherit;background:transparent;padding:0}
.day-card:enabled{cursor:pointer}
.day-card:focus-visible{outline:2px solid var(--accent-color);outline-offset:-3px}
</style>
