<script setup lang="ts">
import SystemMonitorDetailModal from '../widgets/builtins/system-monitor/SystemMonitorDetailModal.vue';
import {useSystemStats} from '../widgets/builtins/system-monitor/useSystemStats';

const emit = defineEmits<{close: []}>();
const {stats} = useSystemStats({pingUrl: '/ping'});
</script>

<template>
  <SystemMonitorDetailModal show :stats="stats" @close="emit('close')"/>
</template>
