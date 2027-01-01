<script setup lang="ts">
import {computed, defineAsyncComponent, ref} from 'vue';
import {tools, type ToolId} from '../../core/search/toolCatalog';
import {useFocusTrap} from '../../shared/composables/useFocusTrap';
import ToolboxModal from './ToolboxModal.vue';

type Dialog = Exclude<ToolId, 'ai' | 'terminal'> | 'tools';
const props = defineProps<{id: Dialog; activeGroupId?: string}>();
const emit = defineEmits<{open: [id: ToolId]; close: []}>();
const container = ref<HTMLElement | null>(null);
const wrapDialog = computed(() => !['tools', 'base64', 'memo'].includes(props.id));
const title = computed(() => tools.find(tool => tool.id === props.id)?.title);
useFocusTrap(container, wrapDialog);

const Base64Tool = defineAsyncComponent(() => import('./Base64Tool.vue'));
const IpInfoTool = defineAsyncComponent(() => import('./IpInfoTool.vue'));
const SystemMonitorTool = defineAsyncComponent(() => import('./SystemMonitorTool.vue'));
const CalendarModal = defineAsyncComponent(() => import('../widgets/builtins/calendar/CalendarDetailModal.vue'));
const MemoModal = defineAsyncComponent(() => import('../widgets/builtins/terminal-buffer/TerminalModal.vue'));
const JwtModal = defineAsyncComponent(() => import('../widgets/builtins/jwt-sentry/JWTSentryModal.vue'));
const CronModal = defineAsyncComponent(() => import('../widgets/builtins/cron/CronModal.vue'));
const CodeLookupModal = defineAsyncComponent(() => import('../widgets/builtins/code-lookup/CodeLookupModal.vue'));
const HistoryModal = defineAsyncComponent(() => import('../widgets/builtins/search/HistoryModal.vue'));
</script>

<template>
  <Teleport to="body">
    <div ref="container" data-modal="1" @contextmenu.stop :tabindex="wrapDialog ? -1 : undefined"
         :role="wrapDialog ? 'dialog' : undefined" :aria-modal="wrapDialog || undefined"
         :aria-label="wrapDialog ? title : undefined">
      <ToolboxModal v-if="id === 'tools'" :active-group-id="activeGroupId" @open="emit('open', $event)" @close="emit('close')"/>
      <Base64Tool v-else-if="id === 'base64'" @close="emit('close')"/>
      <CalendarModal v-else-if="id === 'calendar'" show @close="emit('close')"/>
      <MemoModal v-else-if="id === 'memo'" show @close="emit('close')"/>
      <HistoryModal v-else-if="id === 'history'" show @close="emit('close')"/>
      <JwtModal v-else-if="id === 'jwt'" show temporary @close="emit('close')"/>
      <CronModal v-else-if="id === 'cron'" show @close="emit('close')"/>
      <CodeLookupModal v-else-if="id === 'codes'" show initial-query="" @close="emit('close')"/>
      <IpInfoTool v-else-if="id === 'ip'" @close="emit('close')"/>
      <SystemMonitorTool v-else-if="id === 'system'" @close="emit('close')"/>
    </div>
  </Teleport>
</template>
