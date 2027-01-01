<script setup lang="ts">
import {PhPlus} from '@phosphor-icons/vue';

defineProps<{
  size: number;
  radius: number;
  showName: boolean;
  textSize: number;
}>();

defineEmits<{
  (e: 'click'): void;
}>();
</script>

<template>
  <div class="ignore-drag w-full flex justify-center" @click="$emit('click')">
    <div
        class="flex flex-col items-center gap-1 cursor-pointer group hover:-translate-y-1 transition-transform w-full rounded-xl"
    >
      <div
          class="add-card flex items-center justify-center transition-all group-hover:shadow-lg group-hover:brightness-110"
          :style="{ width: size + 'px', height: size + 'px', borderRadius: radius + 'px' }"
      >
        <PhPlus
            :size="size * 0.5"
            weight="regular"
            class="opacity-55 group-hover:opacity-100 group-hover:text-[var(--accent-color)] transition-colors"
        />
      </div>

      <span
          v-if="showName"
          class="font-medium w-full text-center opacity-60 group-hover:opacity-100 transition-opacity truncate"
          :style="{ lineHeight: Math.ceil(textSize * 1.35 + 6) + 'px', fontSize: textSize + 'px' }"
      >
        添加
      </span>
    </div>
  </div>
</template>

<style scoped>
.add-card {
  border: 1px dashed color-mix(in srgb, currentColor 24%, transparent);
  background: color-mix(in srgb, currentColor 4%, transparent);
}
.add-card:hover {border-color: var(--accent-color)}
</style>
