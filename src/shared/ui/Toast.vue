<script setup lang="ts">
import {reactive} from 'vue';
import {PhArrowCounterClockwise, PhCheckCircle, PhInfo, PhWarning, PhX, PhXCircle} from '@phosphor-icons/vue';
import {useToast, type ToastMessage} from '../composables/useToast';

const {toasts, remove, pause, resume, error: showError} = useToast();
const pending = reactive(new Set<string>());
const icons = {success: PhCheckCircle, error: PhXCircle, warning: PhWarning, info: PhInfo};
const labels = {success: '成功', error: '错误', warning: '提醒', info: '通知'};

function resumeIfIdle(event: Event, id: string) {
  const row = event.currentTarget as HTMLElement;
  const focus = (event as FocusEvent).relatedTarget;
  if (pending.has(id) || row.matches(':hover') || (focus instanceof Node && row.contains(focus))) return;
  if (event.type === 'mouseleave' && row.matches(':focus-within')) return;
  resume(id);
}

async function runAction(toast: ToastMessage) {
  if (pending.has(toast.id)) return;
  pending.add(toast.id);
  pause(toast.id);
  try {
    await toast.action?.handler();
  } catch {
    showError('操作失败，请重试。');
  } finally {
    pending.delete(toast.id);
    remove(toast.id, 'action');
  }
}
</script>

<template>
  <TransitionGroup name="toast" tag="div" class="toast-container" aria-label="通知消息">
    <div v-for="toast in toasts" :key="toast.id"
         class="toast-item" :class="[toast.type, {paused: toast.paused}]"
         :role="toast.type === 'error' ? 'alert' : 'status'"
         :aria-live="toast.type === 'error' ? 'assertive' : 'polite'" aria-atomic="true"
         @mouseenter="pause(toast.id)" @mouseleave="resumeIfIdle($event, toast.id)"
         @focusin="pause(toast.id)" @focusout="resumeIfIdle($event, toast.id)">
      <component :is="icons[toast.type]" class="symbol" :size="19" weight="duotone" aria-hidden="true"/>
      <p :title="toast.message"><span class="sr-only">{{ labels[toast.type] }}，</span>{{ toast.message }}</p>
      <button v-if="toast.action" type="button" class="toast-action" :disabled="pending.has(toast.id)"
              :aria-label="toast.action.label + '，' + toast.message" @click="runAction(toast)">
        <PhArrowCounterClockwise v-if="toast.action.label === '撤销'" :size="15" weight="bold"/>
        {{ toast.action.label }}
      </button>
      <button type="button" class="toast-close" aria-label="关闭通知" @click="remove(toast.id)">
        <PhX :size="14" weight="bold"/>
      </button>
      <div v-if="toast.action && toast.duration && toast.duration > 0"
           class="progress" :style="{animationDuration: toast.duration + 'ms'}" aria-hidden="true"/>
    </div>
  </TransitionGroup>
</template>

<style scoped>
.toast-container {
  position: fixed;
  z-index: 100004;
  inset-inline: 10px;
  bottom: calc(24px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}
.toast-item {
  --tone: var(--accent-color);
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  max-width: min(100%, 480px);
  min-height: 48px;
  padding: 9px 10px 9px 15px;
  background: var(--settings-panel);
  color: var(--text-primary);
  border: 1px solid var(--settings-border);
  border-radius: 14px;
  box-shadow: 0 7px 30px #09172625, 0 1px 5px #0b16371a;
  pointer-events: auto;
  overflow: hidden;
}
.success { --tone: #0ea679; }
.warning { --tone: #cf8720; }
.error { --tone: #ef465b; }
.symbol { flex: none; color: var(--tone); }
p {
  font-size: 13px;
  line-height: 1.55;
  min-width: 0;
  overflow-wrap: anywhere;
  max-height: 28dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
}
button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  min-height: 29px;
  gap: 5px;
}
button:focus-visible { outline: 2px solid var(--accent-color); }
.toast-action {
  font-size: 13px;
  font-weight: 600;
  color: color-mix(in srgb, var(--accent-color) 55%, var(--text-primary));
  background: rgba(var(--accent-color-rgb),.11);
  padding: 4px 10px;
}
.toast-action:hover { background: rgba(var(--accent-color-rgb),.19); }
.toast-close { width: 27px; color: var(--text-secondary); }
.toast-close:hover { background: var(--settings-input-bg); color: var(--text-primary); }
.progress {
  position: absolute;
  inset: auto 0 0;
  height: 2px;
  transform-origin: left;
  background: var(--tone);
  opacity: .55;
  animation: progress linear forwards;
}
.paused .progress { animation-play-state: paused; }
@keyframes progress { to { transform: scaleX(0); } }
@media (prefers-reduced-motion: no-preference) {
  .toast-enter-active, .toast-leave-active, .toast-move { transition: opacity .16s, transform .16s; }
  .toast-enter-from, .toast-leave-to { opacity: 0; transform: translateY(7px); }
}
@media (max-width: 640px) {
  .toast-container { bottom: calc(68px + env(safe-area-inset-bottom)); }
  .toast-item { gap: 7px; padding: 8px; }
  button { min-height: 35px; }
}
</style>
