<script setup lang="ts">
import {nextTick, onMounted, ref} from 'vue';
import {PhX} from '@phosphor-icons/vue';
import {useFocusTrap} from '../../shared/composables/useFocusTrap';
import {useEscapeClose} from '../../shared/composables/useEscapeClose';
import Base64CodecWidget from '../widgets/builtins/base64-codec/Base64CodecWidget.vue';

const emit = defineEmits<{close: []}>();
const panel = ref<HTMLElement | null>(null);
useFocusTrap(panel, ref(true));
useEscapeClose(true, () => emit('close'));
onMounted(() => nextTick(() => panel.value?.querySelector('textarea')?.focus()));
</script>

<template>
  <div class="tool-backdrop" data-modal="1" @click.self="emit('close')">
    <section ref="panel" class="codec-panel" role="dialog" aria-modal="true" aria-labelledby="codec-title" tabindex="-1">
      <div class="flex items-center justify-between mb-3">
        <h2 id="codec-title" class="font-semibold text-lg">Base64 编解码</h2>
        <button type="button" class="p-2 rounded-full" aria-label="关闭 Base64 编解码" @click="emit('close')">
          <PhX :size="18"/>
        </button>
      </div>
      <Base64CodecWidget standalone/>
    </section>
  </div>
</template>

<style scoped>
.tool-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: grid;
  place-items: center;
  background: #041c303d;
  backdrop-filter: blur(5px);
}
.codec-panel {
  display: flex;
  flex-direction: column;
  width: min(600px, calc(100vw - 32px));
  height: min(540px, 88dvh);
  padding: 20px;
  border-radius: 25px;
  background: var(--settings-surface);
  color: var(--settings-text);
  box-shadow: 0 12px 70px #061e3447;
}
</style>
