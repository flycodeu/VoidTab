<script setup lang="ts">
import {computed, defineAsyncComponent, nextTick, ref, watch} from 'vue';
import {onClickOutside, useEventListener} from '@vueuse/core';
import {
  PhBookmarkSimple, PhCaretDown, PhCheck, PhClockCounterClockwise, PhGear,
  PhGlobe, PhMagnifyingGlass, PhSparkle,
} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {useStateStore} from '../../../../stores/useStateStore';
import {useHistoryStore} from '../../../../stores/useHistoryStore';
import {findLocalResults} from '../../../../core/search/searchUtils';
import {resolveSearch, searchKeyAction, type SearchAction} from '../../../../core/search/searchActions';
import {availableTools, type ToolId} from '../../../../core/search/toolCatalog';
import {useEscapeClose} from '../../../../shared/composables/useEscapeClose';
import {toolIcons} from '../../../tools/toolIcons';
import EngineIcon from './EngineIcon.vue';

const ToolHost = defineAsyncComponent(() => import('../../../tools/ToolHost.vue'));
const props = defineProps<{activeGroupId?: string}>();
const store = useConfigStore();
const history = useHistoryStore();
const root = ref<HTMLElement | null>(null);
const input = ref<HTMLInputElement | null>(null);
const list = ref<HTMLElement | null>(null);
const engineButton = ref<HTMLButtonElement | null>(null);
const text = ref('');
const selection = ref(0);
const panel = ref<'results' | 'engines' | null>(null);
const dialog = ref<Exclude<ToolId, 'ai' | 'terminal'> | 'tools' | null>(null);
const composing = ref(false);

const engine = computed(() => store.config.searchEngines.find(eng => eng.id === store.config.currentEngineId)
  ?? store.config.searchEngines[0]);
const results = computed(() => resolveSearch(text.value, {
  engines: store.config.searchEngines,
  currentEngineId: store.config.currentEngineId,
  preferences: store.config.theme,
  isPrivate: store.isPrivacyEntryPhrase,
  findSites: query => findLocalResults(store.config.layout, query, 6, props.activeGroupId),
}));
const expanded = computed(() => panel.value === 'results' && results.value.length > 0 && !composing.value);
const selected = computed(() => expanded.value ? results.value[selection.value] : results.value[0]);
const getIcon = (action: SearchAction) => {
  switch (action.kind) {
    case 'tool': return toolIcons[action.id];
    case 'ai': return PhSparkle;
    case 'goto': return action.site ? PhBookmarkSimple : PhGlobe;
    case 'settings': return PhGear;
    default: return PhMagnifyingGlass;
  }
};

const closeLists = () => {
  panel.value = null;
  selection.value = 0;
};
onClickOutside(root, closeLists);
useEscapeClose(() => expanded.value || panel.value === 'engines', () => {
  if (panel.value === 'engines') engineButton.value?.focus();
  closeLists();
});
const showResults = () => {
  panel.value = 'results';
  selection.value = 0;
};
watch(text, () => {
  if (text.value) showResults();
  else closeLists();
}, {flush: 'sync'});
watch(results, () => { selection.value = 0; });
watch([selection, results], () => {
  if (expanded.value) list.value?.children[selection.value]?.scrollIntoView({block: 'nearest'});
}, {flush: 'post'});

const reset = () => {
  text.value = '';
  closeLists();
  input.value?.blur();
};
const manageEngines = () => {
  closeLists();
  window.dispatchEvent(new CustomEvent('voidtab:open-settings', {detail: {tab: 'search'}}));
};
const chooseEngine = (id: string) => {
  if (store.setCurrentEngine(id)) void store.saveConfig();
  input.value?.focus();
  showResults();
};

const openAi = (query = '') => {
  if (query) void history.addLog('ai', query);
  window.dispatchEvent(new CustomEvent('voidtab:open-ai', {detail: {query}}));
};
const openTool = (id: ToolId | 'tools') => {
  reset();
  if (id !== 'tools' && !availableTools(store.config.theme).some(tool => tool.id === id)) return;
  dialog.value = null;
  if (id === 'ai') openAi();
  else if (id === 'terminal') window.dispatchEvent(new CustomEvent('voidtab:open-terminal'));
  else dialog.value = id;
};
useEventListener(window, 'voidtab:open-tools', (event: Event) => {
  openTool((event as CustomEvent<{id?: ToolId}>).detail?.id || 'tools');
});

const run = (action = selected.value) => {
  if (composing.value) return;
  if (store.isPrivacyEntryPhrase(text.value)) {
    reset();
    window.dispatchEvent(new CustomEvent('voidtab:open-privacy-vault'));
    return;
  }
  if (!action) {
    input.value?.focus();
    return;
  }
  if (action.kind === 'settings') {
    manageEngines();
    return;
  }
  if (action.kind === 'tool') {
    openTool(action.id);
    return;
  }
  reset();
  if (action.kind === 'ai') {
    openAi(action.query);
    return;
  }
  if (action.kind === 'search') void history.addLog('search', action.label, {engineId: action.engineId});
  else {
    if (action.site && store.config.theme.enableHistory) useStateStore().recordVisit(action.site.id);
    void history.addLog('goto', action.url);
  }
  window.open(action.url, '_blank', 'noopener,noreferrer');
};

const handleKeydown = (event: KeyboardEvent) => {
  const action = searchKeyAction(event, composing.value, results.value.length, expanded.value ? selection.value : null);
  if (action === undefined) return;
  event.preventDefault();
  if (action === 'run') run();
  else {
    panel.value = 'results';
    selection.value = action;
  }
};
const toggleEngines = () => {
  if (panel.value === 'engines') return closeLists();
  panel.value = 'engines';
  void nextTick(() => root.value?.querySelector<HTMLButtonElement>('.engine-list [aria-pressed="true"]')?.focus());
};
const handleFocusOut = (event: FocusEvent) => {
  if (!root.value?.contains(event.relatedTarget as Node | null)) closeLists();
};
</script>

<template>
  <div ref="root" class="search-box" :class="{'is-classic': store.config.theme.homeStyle !== 'modern'}"
       @focusout="handleFocusOut" @click.stop @contextmenu.stop>
    <div class="search-shell" :class="{'effect-neon': store.config.theme.neonGlow}">
      <button ref="engineButton" type="button" class="engine" aria-label="切换搜索引擎"
              :aria-expanded="panel === 'engines'" aria-controls="engine-list"
              :title="engine ? '当前引擎 ' + engine.name + '，点击切换' : '设置搜索引擎'" @click="toggleEngines">
        <EngineIcon :engine="engine"/>
        <PhCaretDown :size="13"/>
      </button>
      <div class="separator"></div>
      <input ref="input" type="text" v-model="text" :data-home-search="composing ? undefined : ''"
             autocomplete="off" spellcheck="false" enterkeyhint="search"
             role="combobox" aria-autocomplete="list" aria-label="搜索网页、站点或工具" placeholder="搜索网页、站点或工具"
             :aria-expanded="expanded" aria-controls="search-results"
             :aria-activedescendant="expanded ? 'search-result-' + selection : undefined"
             autofocus @focus="showResults" @keydown="handleKeydown"
             @compositionstart="composing = true" @compositionend="composing = false"/>
      <button type="button" class="submit" aria-label="执行搜索" title="执行搜索" @click="run()">
        <PhMagnifyingGlass :size="23"/>
      </button>
    </div>

    <div v-if="panel === 'engines'" id="engine-list" class="engine-list" data-wheel-lock="true">
      <button v-for="item in store.config.searchEngines" :key="item.id" type="button" class="option"
              :aria-pressed="engine?.id === item.id" @click="chooseEngine(item.id)">
        <EngineIcon :engine="item"/>
        <span>{{ item.name }}</span>
        <PhCheck v-if="engine?.id === item.id" class="ml-auto" :size="17" weight="bold"/>
      </button>
      <div class="line"></div>
      <button type="button" class="option" @click="manageEngines"><PhGear :size="20"/>管理搜索引擎</button>
      <button v-if="store.config.theme.enableHistory" type="button" class="option" @click="openTool('history')">
        <PhClockCounterClockwise :size="20"/>历史记录
      </button>
    </div>

    <div v-if="expanded" ref="list" id="search-results" class="search-suggestions" role="listbox"
         data-wheel-lock="true" aria-label="搜索建议">
      <button v-for="(item, index) in results" :key="index" type="button" role="option" tabindex="-1"
              :id="'search-result-' + index" class="result" :aria-selected="selection === index"
              :title="item.kind === 'goto' ? item.url : item.label" @mousedown.prevent @click="run(item)">
        <component :is="getIcon(item)" :size="20" aria-hidden="true"/>
        <span>{{ item.label }}</span>
        <small>{{ item.hint }}</small>
      </button>
    </div>
  </div>
  <ToolHost v-if="dialog" :id="dialog" :active-group-id="activeGroupId" @open="openTool" @close="dialog = null"/>
</template>

<style scoped>
.search-box {
  width: min(100%, 660px);
  position: relative;
  z-index: 3;
  color: #142a32;
  --search-background: #fcfffff2;
  --search-popup: #fff;
  --search-active: #e7eff0;
  --search-hover: #f5f8f9;
  --search-muted: #596e77;
  --search-accent: #085957;
  --search-icon: #334f5f;
  --search-separator: #d4dfe2;
  --search-hint: #627682;
}
.search-box.is-classic {width: min(100%, 680px); margin-bottom: 16px}
html.dark .search-box.is-classic,
html.dark .modern-home:not([data-background=mist]) .search-box,
.modern-home[data-background=ink] .search-box {
  color: #f4f7f8;
  --search-background: #17252ef2;
  --search-popup: #17252e;
  --search-active: #2b424d;
  --search-hover: #233640;
  --search-muted: #b4c6ce;
  --search-accent: #94e3de;
  --search-icon: #c7dbe2;
  --search-separator: #445c68;
  --search-hint: #b5c6cf;
}
.modern-home[data-background=ink] .search-box {
  --search-background: rgb(240 250 255 / 12%);
  --search-popup: #1c304b;
  --search-icon: #eff7ff;
  --search-hint: #cbd9ec;
  --search-separator: #ffffff38;
}
.search-shell, .engine, .submit, .option, .result {display: flex; align-items: center}
.search-shell {
  height: 50px;
  padding: 0 10px 0 13px;
  background: var(--search-background);
  border-radius: 25px;
  box-shadow: 0 4px 22px #0617201c, 0 1px 3px #0617200a;
  transition: background .18s, box-shadow .18s;
}
.search-shell.effect-neon {box-shadow: 0 0 10px var(--accent-color)}
.search-shell:focus-within {
  background: var(--search-popup);
  box-shadow: 0 8px 30px #04172229, 0 0 0 3px #ffffff2b;
}
.search-shell input {
  height: 100%;
  flex: 1;
  min-width: 0;
  padding: 0 17px;
  background: transparent;
  border: 0;
  outline: none;
  font-size: 16px;
  letter-spacing: .15px;
  color: inherit;
}
.search-shell input::placeholder {font-size: 15px; color: var(--search-hint)}
.engine, .submit {height: 40px; justify-content: center; color: var(--search-icon); flex: none}
.engine {gap: 8px; padding: 0 10px; font-size: 23px; border-radius: 22px; color: var(--search-hint)}
.separator {height: 21px; margin-left: 5px; border-right: 1px solid var(--search-separator)}
.submit {border-radius: 50%; width: 40px; margin-right: 3px}
.search-suggestions, .engine-list {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  max-height: min(44svh, 365px);
  padding: 8px;
  overflow: auto;
  scrollbar-width: thin;
  overscroll-behavior: contain;
  background: var(--search-popup);
  border-radius: 20px;
  box-shadow: 0 10px 40px #00182233, 0 2px 6px #00182214;
}
.engine-list {width: min(100%, 208px); right: auto}
.line {height: 1px; background: var(--search-separator); margin: 4px 10px}
.option, .result {
  width: 100%;
  gap: 12px;
  border-radius: 12px;
  text-align: left;
  padding: 11px 13px;
  font-size: 14px;
  line-height: 1.55;
}
.option .engine-icon {font-size: 20px}
.option > svg, .result > svg {flex: none}
.result span, .result small, .option span {overflow: hidden; text-overflow: ellipsis; white-space: nowrap}
.result small {margin-left: auto; max-width: 46%; flex: none; color: var(--search-muted); font-size: 12px}
.submit:hover, .engine:hover, .option:hover, .result[aria-selected=true] {background: var(--search-active)}
.result[aria-selected=true] {color: var(--search-accent)}
.result[aria-selected=true]::after {content: '↵'; line-height: 1; font-size: 17px}
.result[aria-selected=false]:hover {background: var(--search-hover)}
@media (max-width: 620px) {
  .search-shell {height: 46px; padding: 0 5px}
  .engine {gap: 5px}
  .separator {margin-left: 0}
  .search-shell input {padding: 0 10px}
  .search-shell input::placeholder {font-size: 14px}
  .result {gap: 8px; padding: 11px 8px}
}
</style>
