<script setup lang="ts">
import {PhTextAlignLeft,PhTextAlignCenter,PhTextAlignRight,PhMagicWand} from '@phosphor-icons/vue';
import type {FlowGridOptions,GridAlignment} from '../../../core/tiles/gridMetrics';

const props = defineProps<{options?:FlowGridOptions}>();
const emit = defineEmits<{change:[value:FlowGridOptions]}>();
const choices = [
  {label:'默认',icon:PhMagicWand,value:undefined},
  {label:'靠左',icon:PhTextAlignLeft,value:'left'},
  {label:'居中',icon:PhTextAlignCenter,value:'center'},
  {label:'靠右',icon:PhTextAlignRight,value:'right'},
] as const;

function select(align?:GridAlignment) {
  const next = {...props.options};
  if (align) next.align = align;
  else delete next.align;
  emit('change',next);
}
</script>

<template>
  <div class="pref-segment alignment" role="group" aria-label="内容对齐">
    <button v-for="option in choices" :key="option.label" type="button" :aria-pressed="options?.align===option.value"
            @click="select(option.value)">
      <component :is="option.icon" :size="16" aria-hidden="true"/>{{option.label}}
    </button>
  </div>
</template>

<style scoped>
.alignment {container-type:inline-size}
.alignment button{gap:5px;padding-inline:4px}
@container (max-width:300px) {
  .alignment button{flex-direction:column;gap:3px}
}
</style>
