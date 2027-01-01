<script setup lang="ts">
import {computed} from 'vue';
import {PhCheck, PhEyedropper, PhPalette} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {useToast} from '../../../../shared/composables/useToast';

const store = useConfigStore();
const toast = useToast();
const palette = [
  ['湖绿', '#147C80'], ['松绿', '#238355'], ['天蓝', '#007AFF'], ['靛蓝', '#465DC7'],
  ['紫罗兰', '#8055C5'], ['玫红', '#C53D72'], ['朱红', '#C54936'], ['琥珀', '#BC6808'], ['石墨', '#53657A'],
] as const;
const selected = computed(() => {
  const value = String(store.config.theme.accent || '').trim().toUpperCase();
  if (/^#[0-9A-F]{3}$/.test(value)) return '#' + [...value.slice(1)].map(c => c + c).join('');
  return /^#[0-9A-F]{6}$/.test(value) ? value : palette[0][1];
});
const custom = computed(() => !palette.some(([, hex]) => selected.value === hex));

function setColor(hex: string, commit = true) {
  store.config.theme.accent = hex.toUpperCase();
  if (commit) void store.saveConfig();
}

function enterHex(event: Event) {
  const field = event.target as HTMLInputElement;
  const code = field.value.trim().replace(/^#/, '');
  if (!/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(code)) {
    toast.warning('请输入 3 位或 6 位十六进制色值，如 #147C80');
    field.value = selected.value;
    return;
  }
  setColor('#' + (code.length === 3 ? [...code].map(c => c + c).join('') : code));
  field.value = selected.value;
}
</script>

<template>
  <div class="pref-row accent-picker" role="group" aria-label="主题色">
    <h3 class="pref-heading"><PhPalette weight="duotone"/>主题色</h3>
    <div class="accent-line">
      <div class="swatches">
        <button v-for="[label, hex] in palette" :key="hex" type="button" :aria-pressed="selected === hex"
                :aria-label="label" :title="label + ' ' + hex" :style="{backgroundColor: hex}" @click="setColor(hex)">
          <PhCheck v-if="selected === hex" size="15" weight="bold" aria-hidden="true"/>
        </button>
        <label class="custom" title="自定义主题色" :class="{selected: custom}">
          <PhEyedropper size="17" aria-hidden="true"/>
          <input type="color" aria-label="自定义主题色" :value="selected"
                 @input="setColor(($event.target as HTMLInputElement).value, false)"
                 @change="setColor(($event.target as HTMLInputElement).value)"/>
        </label>
      </div>
      <input class="hex" :value="selected" aria-label="主题色十六进制值" maxlength="7" spellcheck="false"
             @change="enterHex" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"/>
    </div>
  </div>
</template>

<style scoped>
.accent-line, .swatches {display: flex; align-items: center; flex-wrap: wrap}
.accent-line {gap: 15px 22px; justify-content: space-between}
.swatches {flex: 1; gap: 7px; justify-content: space-between}
button, .custom {
  display: grid;
  place-items: center;
  border-radius: 50%;
  width: 25px;
  height: 25px;
  border: 1px solid var(--settings-border);
  color: white;
}
button:hover, .custom:hover {transform: translateY(-1px)}
button[aria-pressed="true"], .custom:focus-within, .custom.selected {outline: 2px solid var(--ink); outline-offset: 2px}
.custom {position: relative; background: var(--settings-input-bg); color: var(--settings-text); overflow: hidden}
.custom.selected {background: var(--accent-color); color: var(--accent-ink, white)}
.custom input {position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer}
.hex {
  width: 84px;
  font: 13px/1.4 Consolas, monospace;
  padding: 8px 9px;
  border: 1px solid var(--settings-border);
  border-radius: 9px;
  color: var(--settings-text);
  background: var(--settings-input-bg);
  text-align: center;
}
@container preferences (max-width: 580px) {
  .accent-picker.pref-row {grid-template-columns: minmax(0, 1fr) auto}
  .accent-line {display: contents}
  .swatches {grid-row: 2; grid-column: 1/-1}
  .hex {grid-row: 1; grid-column: 2; font-size: 12px; padding-block: 5px}
}
@container preferences (max-width: 333px) {
  button, .custom {width: 22px; height: 22px}
  .swatches {gap: 4px}
}
</style>
