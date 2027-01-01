<script setup lang="ts">
import {computed, defineAsyncComponent, nextTick, ref, watch} from 'vue';
import {PhArrowCounterClockwise, PhGear, PhInfo, PhMagnifyingGlass, PhPalette, PhShieldCheck, PhSlidersHorizontal,
  PhX, PhImage, PhSquaresFour, PhLayout, PhSparkle, PhStack, PhCloud, PhDatabase} from '@phosphor-icons/vue';
import {useEscapeClose} from '../../../shared/composables/useEscapeClose';
import {useFocusTrap} from '../../../shared/composables/useFocusTrap';
import {useAppearanceHistory} from './useAppearanceHistory';
import AppearanceTab from './tabs/AppearanceTab.vue';
import GridPreview from './GridPreview.vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useUiStore} from '../../../stores/ui/useUiStore';

const props = defineProps<{show: boolean; initialTab?: string}>();
const emit = defineEmits<{close: []; openPrivacyVault: []}>();

const pages = {
  appearance: {label: '常用', component: AppearanceTab},
  theme: {label: '壁纸与主题', component: defineAsyncComponent(() => import('./tabs/ThemeTab.vue'))},
  icon: {label: '图标', component: defineAsyncComponent(() => import('./tabs/IconTab.vue'))},
  layout: {label: '布局', component: defineAsyncComponent(() => import('./tabs/LayoutTab.vue'))},
  effects: {label: '特效与声音', component: defineAsyncComponent(() => import('./tabs/EffectsTab.vue'))},
  template: {label: '布局模板', component: defineAsyncComponent(() => import('./tabs/TemplateTab.vue'))},
  search: {label: '搜索引擎', component: defineAsyncComponent(() => import('./tabs/SearchTab.vue'))},
  privacy: {label: '隐私', component: defineAsyncComponent(() => import('./tabs/PrivacyTab.vue'))},
  data: {label: '导入与备份', component: defineAsyncComponent(() => import('./tabs/DataTab.vue'))},
  sync: {label: '云端同步', component: defineAsyncComponent(() => import('./tabs/SyncTab.vue'))},
  advanced: {label: '高级', component: defineAsyncComponent(() => import('./tabs/AdvancedTab.vue'))},
  author: {label: '关于 VoidTab', component: defineAsyncComponent(() => import('./tabs/AuthorTab.vue'))},
};

type Page = keyof typeof pages;
const icons = {appearance:PhPalette,theme:PhImage,icon:PhSquaresFour,layout:PhLayout,effects:PhSparkle,
  template:PhStack,search:PhMagnifyingGlass,privacy:PhShieldCheck,data:PhDatabase,sync:PhCloud,
  advanced:PhSlidersHorizontal,author:PhInfo};
const categories = Object.keys(pages) as Page[];
const page = ref<Page>('appearance');
const isAppearance = computed(() => ['appearance','theme','icon','layout','effects','template'].includes(page.value));
const {canRevert, revert, clearLocalWallpaper} = useAppearanceHistory(isAppearance);

const dialog = ref<HTMLElement | null>(null);
const panel = ref<HTMLElement | null>(null);
const store = useConfigStore();
const ui = useUiStore();
let scrollBeforePreview = 0;
function previewGrid() {
  scrollBeforePreview = panel.value?.scrollTop ?? 0;
  ui.gridPreview = {...store.config.theme.flowGrid};
  void nextTick(() => dialog.value?.querySelector<HTMLInputElement>('input[type=range]')?.focus());
}
function exitPreview() {
  ui.gridPreview = null;
  void nextTick(() => {
    if (panel.value) panel.value.scrollTop = scrollBeforePreview;
    dialog.value?.querySelector<HTMLElement>('[data-grid-preview]')?.focus({preventScroll:true});
  });
}
function scrollPreview(event: WheelEvent) {
  if (!ui.gridPreview || event.ctrlKey || event.metaKey || event.target !== event.currentTarget) return;
  const main = document.getElementById('main-content');
  if (!main) return;
  const scale = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? main.clientHeight : 1;
  main.scrollTop += event.deltaY * scale;
}
const active = computed(() => props.show);
useFocusTrap(dialog, active);
useEscapeClose(active, () => ui.gridPreview ? exitPreview() : emit('close'));

watch(() => [props.show, props.initialTab] as const, ([show, tab]) => {
  if (show) page.value = tab && Object.prototype.hasOwnProperty.call(pages, tab) ? tab as Page : 'appearance';
}, {immediate: true});
watch(page, () => {
  if (panel.value) panel.value.scrollTop = 0;
  void nextTick(() => {
    dialog.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  });
}, {immediate:true});
const pageEvents = computed(() => {
  if (page.value === 'theme') return {clearLocalWallpaper};
  if (page.value === 'privacy') return {openPrivacyVault: () => emit('openPrivacyVault')};
  if (page.value === 'appearance') return {previewGrid, customizeWallpaper: () => {page.value = 'theme'}};
  if (page.value === 'layout' || page.value === 'icon') return {previewGrid};
  if (page.value === 'advanced') return {close: () => emit('close')};
  return {};
});

function tabKey(event: KeyboardEvent, current: Page, choices: readonly Page[], prefix: string) {
  const index = choices.indexOf(current);
  const next: Record<string, number> = {
    ArrowLeft: index - 1, ArrowUp: index - 1, ArrowRight: index + 1, ArrowDown: index + 1,
    Home: 0, End: choices.length - 1,
  };
  if (!(event.key in next)) return;
  event.preventDefault();
  const id = choices[(next[event.key] + choices.length) % choices.length];
  page.value = id;
  void nextTick(() => document.getElementById(prefix + id)?.focus());
}
</script>

<template>
  <div v-if="show" class="preferences" :class="{previewing: ui.gridPreview || page==='theme' || page==='appearance'}" data-modal="1"
       @click.self="!ui.gridPreview && emit('close')" @wheel.stop="scrollPreview">
    <section ref="dialog" role="dialog" aria-modal="true" :aria-label="ui.gridPreview ? '调整图标布局' : '设置'" tabindex="-1"
             :class="{sheet: !ui.gridPreview}">
        <GridPreview v-if="ui.gridPreview" @close="exitPreview"/>
        <template v-else>
        <aside>
          <div class="title"><PhGear size="21" weight="duotone"/>设置</div>
          <div role="tablist" aria-label="设置分类" class="categories">
            <button v-for="id in categories" :id="'settings-tab-'+id" :key="id" role="tab"
                    :aria-selected="page===id" aria-controls="settings-content" :tabindex="page===id ? 0 : -1"
                    @click="page=id" @keydown="tabKey($event,id,categories,'settings-tab-')">
              <component :is="icons[id]" size="18" :weight="page===id ? 'duotone' : 'regular'" aria-hidden="true"/>
              <span>{{pages[id].label}}</span>
            </button>
          </div>
        </aside>
        <div class="pane">
          <div class="toolbar">
            <h2>{{pages[page].label}}</h2>
            <div class="controls">
              <button v-if="isAppearance && canRevert" class="action" @click="revert" title="撤销本次外观修改" aria-label="撤销本次外观修改">
                <PhArrowCounterClockwise size="17"/><span class="optional">撤销</span>
              </button>
              <button class="action close" @click="emit('close')" aria-label="关闭设置" title="关闭 (Esc)">
                <PhX size="19"/>
              </button>
            </div>
          </div>
          <div id="settings-content" class="content" ref="panel" role="tabpanel" :aria-labelledby="'settings-tab-'+page">
            <component :is="pages[page].component" v-on="pageEvents"/>
          </div>
        </div>
        </template>
    </section>
  </div>
</template>

<style src="./preferences.css"></style>
<style scoped>
.preferences {
  --field: color-mix(in srgb, var(--settings-text) 5.5%, var(--settings-panel));
  --raised: var(--settings-panel);
  --selection: color-mix(in srgb, var(--accent-color) 77%, var(--settings-text));
  --tint: color-mix(in srgb, var(--accent-color) 10%, var(--settings-panel));
  --danger: #b33143;
  --ink: color-mix(in srgb, var(--accent-color) 38%, var(--settings-text));
  --gutter: clamp(18px, 2vw, 28px);
  position:fixed;inset:0;z-index:100;display:flex;justify-content:flex-end;
  background:rgb(8 17 31 / .085);color:var(--settings-text);text-shadow:none;
  font:14px/1.5 "Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI",sans-serif;
}
.dark .preferences {--raised:#34353c;--danger:#ff9096}
.preferences.previewing {background:transparent}
.sheet {
  width:min(828px,100%);height:100%;height:100dvh;display:flex;overflow:hidden;outline:none;
  background:var(--settings-panel);box-shadow:-8px 0 46px #08172722;
  border-left:1px solid var(--settings-border);animation:slide-in .22s cubic-bezier(.22,.68,.25,1);
}
@keyframes slide-in{from{transform:translateX(38px);opacity:0}}
@media(prefers-reduced-motion:reduce){.sheet{animation:none}}
aside{flex:0 0 166px;min-height:0;min-width:0;display:flex;flex-direction:column;padding:0 10px 14px;
  border-right:1px solid var(--settings-border-soft);background:color-mix(in srgb,var(--settings-text) 3.5%,var(--settings-panel))}
.title,.categories button,.toolbar,.action,.controls{display:flex;align-items:center;gap:9px}
.title,.toolbar{height:68px;flex:none;font-weight:650;font-size:18px;border-bottom:1px solid var(--settings-border-soft)}
.title{padding-left:22px;margin:0 -10px 14px}
.categories{display:flex;flex-direction:column;gap:4px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.categories button,.action{white-space:nowrap;border-radius:10px;flex:none;color:var(--settings-text-secondary)}
.categories button{height:42px;padding:0 12px;font-size:13px;gap:11px}
.categories button svg{flex:none}
.categories button span{line-height:20px}
@media(max-height:660px) and (min-width:581px) {
  .categories{gap:2px}
  .categories button{height:38px}
  .title{margin-bottom:8px}
}
.categories button:hover,.action:hover{background:var(--settings-input-bg);color:var(--settings-text)}
.categories button[aria-selected=true]{background:var(--tint);color:var(--ink);font-weight:650}
.pane{min-width:0;min-height:0;flex:1;display:flex;flex-direction:column}
.toolbar{padding:0 var(--gutter);justify-content:space-between;border-bottom:1px solid var(--settings-border-soft)}
.action{justify-content:center;font-size:13px;font-weight:500;padding:9px}
.action.close{background:var(--field);border-radius:50%}
.content{container:preferences / inline-size;min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;
  scrollbar-width:thin;scrollbar-gutter:stable;padding:24px var(--gutter) calc(36px + env(safe-area-inset-bottom));scroll-padding-block:24px}
@media(max-width:580px){
  .sheet{flex-direction:column;padding-top:62px;position:relative;border:none}
  aside{flex:none;padding:9px 12px;border-right:none}
  .categories{flex-direction:row;scrollbar-width:none}
  .categories button{height:38px;padding:0 11px;gap:7px}
  .title,.optional{display:none}
  .toolbar{position:absolute;inset:0 0 auto;height:62px}
  .pane{min-height:0}
  .content{padding-top:20px}
}
</style>
