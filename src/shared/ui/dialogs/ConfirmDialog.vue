<script setup lang="ts">
import {computed, ref} from 'vue';
import {useFocusTrap} from '../../composables/useFocusTrap';
import {useEscapeClose} from '../../composables/useEscapeClose';

type Message = string | string[];

const props = defineProps<{
  show: boolean;
  title: string;
  message: Message;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean; // 危险态：红色按钮
  closeOnBackdrop?: boolean;
  confirmDisabled?: boolean;
}>();

const emit = defineEmits<{
  (e: 'cancel'): void;
  (e: 'confirm'): void;
}>();

const dialogRef = ref<HTMLElement | null>(null);
const isActive = computed(() => props.show);
const titleId = `confirm-dialog-title-${Math.random().toString(36).slice(2)}`;
const messageId = `confirm-dialog-message-${Math.random().toString(36).slice(2)}`;
useFocusTrap(dialogRef, isActive);
useEscapeClose(isActive, () => emit('cancel'));

const onBackdrop = () => {
  if (props.closeOnBackdrop === false) return;
  emit('cancel');
};

const lines = computed(() => Array.isArray(props.message) ? props.message : [props.message]);
</script>

<template>
  <Teleport to="body">
    <Transition name="confirm">
      <div v-if="show" class="confirm-layer" data-modal="1" data-wheel-lock="true" @click.self="onBackdrop">
        <div
            ref="dialogRef"
            class="confirm-box"
            :class="{danger}"
            :role="danger ? 'alertdialog' : 'dialog'"
            aria-modal="true"
            :aria-labelledby="titleId"
            :aria-describedby="messageId"
            tabindex="-1"
            @keydown.esc.prevent.stop="emit('cancel')"
        >
          <div class="headline">
            <div v-if="$slots.icon" class="symbol" aria-hidden="true"><slot name="icon"/></div>
            <h3 :id="titleId">{{ title }}</h3>
          </div>
          <div :id="messageId" class="message">
            <p v-for="(line, index) in lines" :key="index">{{ line }}</p>
          </div>
          <slot name="body"/>
          <div class="actions">
            <button type="button" @click="emit('cancel')">{{ cancelText ?? '取消' }}</button>
            <button type="button" class="primary" :disabled="confirmDisabled" @click="emit('confirm')">
              {{ confirmText ?? '确认' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-layer {
  position: fixed;
  inset: 0;
  z-index: 100010;
  padding: 16px;
  display: grid;
  place-items: center;
  background: #06142a52;
  backdrop-filter: blur(5px);
}
.confirm-box {
  --cta: var(--accent-color);
  --cta-text: var(--accent-ink, white);
  width: min(370px, calc(100vw - 32px));
  max-height: calc(100dvh - 32px);
  overflow: auto;
  overscroll-behavior: contain;
  display: grid;
  gap: 14px;
  padding: 21px;
  border-radius: 20px;
  border: 1px solid var(--settings-border);
  background: var(--settings-panel);
  color: var(--text-primary);
  box-shadow: 0 20px 72px #0a173335, 0 3px 12px #0a173318;
  overflow-wrap: anywhere;
}
.confirm-box.danger { --cta: #d33547; --cta-text: white; }
.headline, .actions { display: flex; align-items: center; gap: 10px; }
.symbol {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: none;
  background: color-mix(in srgb, var(--cta) 11%, transparent);
  color: color-mix(in srgb, var(--cta) 75%, currentColor);
  border-radius: 12px;
}
.symbol :deep(svg) { width: 21px; height: 21px; }
h3 { font-size: 17px; line-height: 1.45; font-weight: 650; }
.message { font-size: 14px; line-height: 1.65; }
.message p + p { color: var(--text-secondary); margin-top: 5px; font-size: 13px; }
.actions { flex-wrap: wrap; justify-content: flex-end; margin-top: 6px; }
.actions button {
  padding: 8px 17px;
  font-weight: 550;
  font-size: 13px;
  line-height: 1.5;
  border-radius: 10px;
  min-width: 76px;
  min-height: 37px;
  background: var(--settings-input-bg);
}
.actions button.primary { background: var(--cta); color: var(--cta-text); }
.actions button:hover:not(:disabled) { filter: brightness(.91); }
.actions button:disabled { opacity: .45; cursor: not-allowed; }
.actions button:focus-visible { outline: 2px solid var(--accent-color); outline-offset: 2px; }
@media (max-width: 400px) {
  .confirm-box { padding: 17px; }
  .actions button { flex: 1 1 auto; min-height: 42px; }
}
@media (prefers-reduced-motion: no-preference) {
  .confirm-enter-active, .confirm-leave-active { transition: opacity .15s; }
  .confirm-enter-from, .confirm-leave-to { opacity: 0; }
  .confirm-enter-active .confirm-box { transition: transform .15s; }
  .confirm-enter-from .confirm-box { transform: translateY(5px); }
}
</style>
