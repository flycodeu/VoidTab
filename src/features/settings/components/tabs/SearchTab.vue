<script setup lang="ts">
import {nextTick, ref} from 'vue';
import {PhArrowDown, PhArrowUp, PhCheckCircle, PhGlobe, PhPlusCircle, PhPencilSimple, PhTrash} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import type {SearchEngine} from '../../../../core/config/types';
import {resolvePhosphorIcon} from '../../../../shared/icons/phosphorIconMap';

const store = useConfigStore();
const name = ref('');
const url = ref('');
const editing = ref('');
const error = ref('');
const nameInput = ref<HTMLInputElement | null>(null);

function edit(engine?: SearchEngine) {
  editing.value = engine?.id || '';
  name.value = engine?.name || '';
  url.value = engine?.url || '';
  error.value = '';
  if (engine) void nextTick(() => nameInput.value?.focus());
}

function submit() {
  const result = editing.value
      ? store.updateEngine(editing.value, {name: name.value, url: url.value})
      : store.addEngine(name.value, url.value);
  if (!result.ok) {
    error.value = result.message;
    return;
  }
  edit();
  void store.saveConfig();
}
function remove(id: string) {
  store.removeEngine(id);
  if (editing.value === id) edit();
  void store.saveConfig();
}
function move(id: string, direction: -1 | 1) {
  store.moveEngine(id, direction);
  void store.saveConfig();
}
function choose(id: string) {
  if (store.setCurrentEngine(id)) void store.saveConfig();
}
</script>

<template>
  <section>
    <h3 class="pref-heading section-heading"><PhGlobe weight="duotone"/>默认搜索引擎</h3>
    <div class="engines">
      <div v-for="(engine, index) in store.config.searchEngines" :key="engine.id" class="engine">
        <button class="select" :aria-pressed="engine.id === store.config.currentEngineId"
                :aria-label="'设为默认搜索引擎 ' + engine.name" @click="choose(engine.id)">
          <component :is="resolvePhosphorIcon(engine.icon, 'Globe') || PhGlobe" size="19" aria-hidden="true"/>
          <span class="truncate">{{ engine.name }}</span>
          <PhCheckCircle v-if="engine.id === store.config.currentEngineId" size="18" weight="fill" aria-hidden="true"/>
        </button>
        <button :aria-label="'上移 ' + engine.name" title="上移" :disabled="index === 0"
                @click="move(engine.id, -1)"><PhArrowUp size="16"/></button>
        <button :aria-label="'下移 ' + engine.name" title="下移" :disabled="index === store.config.searchEngines.length - 1"
                @click="move(engine.id, 1)"><PhArrowDown size="16"/></button>
        <button :aria-label="'编辑 ' + engine.name" title="编辑" @click="edit(engine)"><PhPencilSimple size="17"/></button>
        <button :aria-label="'删除 ' + engine.name" title="删除" class="remove" :disabled="store.config.searchEngines.length === 1"
                @click="remove(engine.id)"><PhTrash size="17"/></button>
      </div>
    </div>
    <form @submit.prevent="submit">
      <h3 class="pref-heading section-heading"><component :is="editing ? PhPencilSimple : PhPlusCircle" weight="duotone"/>{{ editing ? '编辑搜索引擎' : '添加搜索引擎' }}</h3>
      <div class="fields">
        <input class="pref-input" ref="nameInput" v-model="name" placeholder="名称" aria-label="搜索引擎名称" required/>
        <input class="pref-input" v-model="url" placeholder="https://example.com/search?q={query}" aria-label="搜索地址" required/>
      </div>
      <p :role="error ? 'alert' : undefined" :class="{error}">{{ error || '用 {query} 或 %s 标记搜索词，也可用等号结尾的地址。' }}</p>
      <div class="form-actions">
        <button v-if="editing" type="button" class="pref-button" @click="edit()">取消</button>
        <button type="submit" class="pref-button primary">{{ editing ? '保存' : '添加引擎' }}</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
h3 {font-size: 14px; font-weight: 600; margin-bottom: 17px}
.engines {display: grid; grid-template-columns: minmax(0, 1fr)}
.engine, button, .form-actions {display: flex; align-items: center}
.engine {padding: 9px 0; gap: 7px; min-width: 0}
.engine + .engine {border-top: 1px solid var(--settings-border-soft)}
button {
  padding: 10px;
  color: var(--settings-text-secondary);
  border-radius: 9px;
  font-size: 13px;
  gap: 12px;
}
button:hover:not(:disabled) {background: var(--settings-input-bg)}
button.remove:hover:not(:disabled) {color: #d53b44}
button:disabled {opacity: .3}
.select {flex: 1; min-width: 0; color: var(--settings-text); font-size: 14px}
.select :deep(svg) {flex-shrink: 0}
.select[aria-pressed="true"] {background: var(--tint); color: var(--ink); font-weight: 600}
form {margin-top: 21px; border-top: 1px solid var(--settings-border); padding-top: 26px}
.fields {display: grid; grid-template-columns: minmax(0,1fr) minmax(0,2.5fr); gap: 14px}
p {font-size: 12px; color: var(--settings-text-secondary); margin: 13px 0 20px; line-height: 1.7}
p.error {color: #dc4545}
.form-actions {justify-content: end; gap: 12px}
@container preferences (max-width: 500px) {
  .fields {grid-template-columns: minmax(0,1fr)}
  .engine button {padding: 8px}
  .engine {gap: 3px}
  .select {gap: 8px}
}
@container preferences (max-width: 333px) {
  .engine {gap: 2px}
  .engine button {padding-inline: 6px}
}
</style>
