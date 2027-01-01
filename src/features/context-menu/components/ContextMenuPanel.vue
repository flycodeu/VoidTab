<script setup lang="ts">
import {computed, nextTick, onMounted, onUnmounted, ref} from 'vue';
import {
  PhArrowUp, PhArrowDown, PhImage, PhArrowSquareOut, PhAppWindow, PhArrowBendUpLeft, PhArrowLeft, PhCaretRight, PhCheck, PhCode, PhCopy, PhFolderNotch, PhFolderSimplePlus,
  PhGear, PhLockKey, PhGridFour, PhPalette, PhPencilSimple, PhPlus, PhResize, PhStackPlus, PhTrash,
} from '@phosphor-icons/vue';
import {useEscapeClose} from '../../../shared/composables/useEscapeClose';
import type {ContextMenuState} from '../../../stores/ui/useUiStore';
import type {TileSize, Workspace} from '../../../core/tiles/contracts';
import CardSizePicker from './CardSizePicker.vue';
import type {SizeEditor} from './CardSizePicker.vue';

type Preset = 'clean' | 'soft' | 'vivid';
type Page = 'main' | 'look' | 'size' | 'move';
const props = defineProps<{
  menu: ContextMenuState;
  editing?: boolean;
  groups: Workspace[];
  sizeEditor?: SizeEditor | null;
  activePreset?: Preset | 'custom' | null;
  customSiteSize?: boolean;
  showAppearance: boolean;
  showDesigner: boolean;
  showDevTools: boolean;
}>();

const emit = defineEmits<{
  (e: 'accountNote'): void;
  (e: 'toggleGlobalEdit'): void;
  (e: 'newGroup'): void;
  (e: 'move', groupId: string): void;
  (e: 'delete'): void;
  (e: 'resize', w: number, h: number): void;
  (e: 'resetSiteSize'): void;
  (e: 'addSite'): void;
  (e: 'folder', mode: 'move' | 'create'): void;
  (e: 'unfolder'): void;
  (e: 'addWidget'): void;
  (e: 'openDesigner'): void;
  (e: 'stylePreset', preset: Preset | null): void;
  (e: 'configWidget'): void;
  (e: 'edit'): void;
  (e: 'copyLink'): void;
  (e: 'openSettings', tab?: string): void;
  (e: 'shiftGroup', by: number): void;
  (e: 'folderIntent', intent: 'manage'|'rename'|'dissolve'): void;
  (e: 'folderPreview', preview?: '2x2'|'3x3'): void;
  (e: 'openDevTools'): void;
  (e: 'close'): void;
}>();

const page = ref<Page>('main');
const presets = [
  {id: null, label: '跟随全局'},
  {id: 'vivid', label: '微光'},
  {id: 'soft', label: '磨砂'},
  {id: 'clean', label: '黑晶'},
] as const;
const site = computed(() => props.menu.type === 'site');
const hasGroup = computed(() => props.groups.some(group => group.id === props.menu.groupId));
const otherGroups = computed(() => props.groups.filter(group => group.id !== props.menu.groupId));
const groupIndex = computed(() => props.groups.findIndex(g=>g.id===props.menu.groupId));
const shortcuts = computed(() => {
  const editor = props.sizeEditor;
  if (!editor) return [];
  const {min,max,allowed} = editor;
  const common = [{w:1,h:1},{w:2,h:1},{w:1,h:2},{w:2,h:2},{w:3,h:3},{w:4,h:2}];
  return (allowed?.length ? allowed : common).filter(s=>s.w>=min.w && s.h>=min.h && s.w<=max.w && s.h<=max.h).slice(0,6);
});
const appearance = computed(() => site.value ? '网站外观' : '卡片外观');
const heading = computed(() => ({
  look: appearance.value, size: '卡片尺寸', move: '移动到分组', main: '快捷操作',
})[page.value]);
function openLink() {
  const url = props.menu.item?.url;
  if (url && /^https?:\/\//i.test(url)) window.open(url,'_blank','noopener,noreferrer');
}
const panel = ref<HTMLElement>();
const originalFocus = globalThis.document?.activeElement;
const margin = 10;

function place() {
  const el = panel.value;
  if (!el) return;
  const {x, y} = props.menu;
  const maxX = window.innerWidth - margin - el.offsetWidth;
  const maxY = window.innerHeight - margin - el.offsetHeight;
  el.style.left = Math.max(margin, Math.min(x, maxX)) + 'px';
  const above = y - el.offsetHeight;
  const top = y <= maxY ? y : above >= margin ? above : maxY;
  el.style.top = Math.max(margin, top) + 'px';
}

async function visit(destination: Page) {
  const previous = page.value;
  page.value = destination;
  await nextTick();
  if (!panel.value) return;
  panel.value.scrollTop = 0;
  place();
  const selector = destination === 'main' ? `[data-page="${previous}"]` : 'button';
  panel.value.querySelector<HTMLButtonElement>(selector)?.focus({preventScroll: true});
}

function dismiss() {
  if (originalFocus instanceof HTMLElement) originalFocus.focus({preventScroll: true});
  emit('close');
}

function onOutside(event: Event) {
  if (event.target instanceof Node && !panel.value?.contains(event.target)) emit('close');
}

function onAction(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('button:not([data-page]):enabled')) {
    emit('close');
  }
}

function onKey(event: KeyboardEvent) {
  if (event.defaultPrevented || !panel.value) return;
  const target = event.target as HTMLElement;
  const buttons = [...panel.value.querySelectorAll<HTMLButtonElement>('button:enabled:not([tabindex="-1"])')];
  const index = buttons.indexOf(target as HTMLButtonElement);
  if (!buttons.length) return;
  if (event.key === 'ArrowLeft' && page.value !== 'main') void visit('main');
  else if (event.key === 'ArrowRight' && target.dataset.page) target.click();
  else if (event.key === 'ArrowDown') buttons[(index + 1) % buttons.length].focus();
  else if (event.key === 'ArrowUp') buttons[index > 0 ? index - 1 : buttons.length - 1].focus();
  else if (event.key === 'Home') buttons[0].focus();
  else if (event.key === 'End') buttons[buttons.length - 1].focus();
  else return;
  event.preventDefault();
}

useEscapeClose(() => props.menu.show, () => page.value === 'main' ? dismiss() : void visit('main'));

let observer: ResizeObserver | undefined;
onMounted(() => {
  place();
  panel.value?.focus({preventScroll: true});
  if (panel.value) {
    observer = new ResizeObserver(place);
    observer.observe(panel.value);
  }
  window.addEventListener('resize', place);
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('focusin', onOutside, true);
});
onUnmounted(() => {
  observer?.disconnect();
  window.removeEventListener('resize', place);
  document.removeEventListener('pointerdown', onOutside, true);
  document.removeEventListener('focusin', onOutside, true);
});
</script>

<template>
  <div ref="panel" class="context-menu-panel-root" role="dialog" :aria-label="heading" tabindex="-1"
       :class="{wide: page === 'size'}" data-wheel-lock="true"
       @click.stop="onAction" @contextmenu.stop.prevent @keydown="onKey">
    <template v-if="page !== 'main'">
      <button type="button" data-page="main" class="back" :aria-label="'返回快捷操作，当前为' + heading" @click="visit('main')">
        <PhArrowLeft/>{{ heading }}
      </button>
      <hr/>
      <template v-if="page === 'look'">
        <button v-for="preset in presets" :key="preset.id || 'default'" type="button"
                :aria-pressed="activePreset === preset.id" @click="emit('stylePreset', preset.id)">
          <i class="sample" :class="preset.id || 'default'"/>{{ preset.label }}
          <PhCheck v-if="activePreset === preset.id" weight="bold" class="suffix"/>
        </button>
      </template>
      <CardSizePicker v-else-if="page === 'size' && sizeEditor" :editor="sizeEditor"
                      @pick="(value: TileSize) => emit('resize', value.w, value.h)"/>
      <template v-else-if="page === 'move'">
        <button v-for="group in otherGroups" :key="group.id" type="button" :title="group.title" @click="emit('move', group.id)">
          <PhFolderNotch/><span class="truncate">{{ group.title }}</span>
        </button>
      </template>
    </template>

    <template v-else-if="menu.type === 'blank'">
      <template v-if="hasGroup">
        <button type="button" @click="emit('addSite')"><PhPlus/>添加网站</button>
        <button type="button" @click="emit('addWidget')"><PhAppWindow/>添加卡片</button>
        <button type="button" @click="emit('folder', 'create')"><PhFolderSimplePlus/>新建文件夹</button>
      </template>
      <button type="button" @click="emit('newGroup')"><PhStackPlus/>新建分组</button>
      <hr/>
      <button v-if="hasGroup" type="button" @click="emit('toggleGlobalEdit')">
        <PhCheck v-if="editing"/><PhGridFour v-else/>{{ editing ? '完成整理' : '整理当前分组' }}
      </button>
      <button type="button" @click="emit('openSettings','theme')"><PhImage/>更换壁纸</button>
      <button type="button" @click="emit('openSettings')"><PhGear/>主页设置</button>
      <hr v-if="showDesigner || showDevTools"/>
      <button v-if="showDesigner" type="button" @click="emit('openDesigner')"><PhCode/>设计组件</button>
      <button v-if="showDevTools" type="button" @click="emit('openDevTools')"><PhCode/>开发者工具<small>F12</small></button>
    </template>

    <template v-else-if="menu.type === 'folder'">
      <div v-if="shortcuts.length" class="preview-label">桌面尺寸</div>
      <div v-if="sizeEditor && shortcuts.length" class="sizes" role="group" aria-label="快捷尺寸">
        <button type="button" v-for="s in shortcuts" :key="s.w+'x'+s.h"
                :aria-pressed="sizeEditor.current.w===s.w && sizeEditor.current.h===s.h"
                @click="emit('resize',s.w,s.h)">
          <i aria-hidden="true" :style="{width:8+s.w*4+'px',height:6+s.h*5+'px'}"/>{{s.w}}×{{s.h}}
        </button>
      </div>
      <hr v-if="sizeEditor && shortcuts.length"/>
      <button type="button" @click="emit('folderIntent','rename')"><PhPencilSimple/>重命名</button>
      <button type="button" @click="emit('addSite')"><PhPlus/>添加网站</button>
      <button type="button" @click="emit('folderIntent','manage')"><PhFolderNotch/>管理网站</button>
      <hr/>
      <div class="preview-label">内部预览</div>
      <div class="sizes" role="group" aria-label="文件夹预览">
        <button v-for="choice in ([undefined,'2x2','3x3'] as const)" :key="choice || 'auto'" type="button"
          :title="choice ? (choice === '2x2' ? '最多预览 4 个网站' : '最多预览 9 个网站') : '使用外观设置中的文件夹预览'"
          :aria-pressed="menu.item.preview===choice" @click="emit('folderPreview',choice)">{{choice?.replace('x','×') || '跟随全局'}}</button>
      </div>
      <hr/>
      <button class="danger" type="button" @click="emit('folderIntent','dissolve')"><PhArrowBendUpLeft/>解散文件夹</button>
    </template>

    <template v-else-if="menu.type === 'group'">
      <button type="button" @click="emit('folder', 'create')"><PhFolderSimplePlus/>新建文件夹</button>
      <button v-if="groupIndex > 0" type="button" @click="emit('shiftGroup',-1)"><PhArrowUp/>向前移动</button>
      <button v-if="groupIndex >= 0 && groupIndex < groups.length-1" type="button" @click="emit('shiftGroup',1)"><PhArrowDown/>向后移动</button>
      <button type="button" @click="emit('edit')"><PhPencilSimple/>编辑分组</button>
      <button type="button" @click="emit('toggleGlobalEdit')">
        <PhCheck v-if="editing"/><PhGridFour v-else/>{{ editing ? '完成整理' : '整理当前分组' }}
      </button>
      <hr/>
      <button type="button" class="danger" @click="emit('delete')"><PhTrash/>删除分组</button>
    </template>

    <template v-else>
      <div v-if="sizeEditor && shortcuts.length" class="sizes" role="group" aria-label="快捷尺寸">
        <button type="button" v-for="s in shortcuts" :key="s.w+'x'+s.h"
                :aria-pressed="sizeEditor.current.w===s.w && sizeEditor.current.h===s.h"
                @click="emit('resize',s.w,s.h)">
          <i aria-hidden="true" :style="{width:8+s.w*4+'px',height:6+s.h*5+'px'}"/>{{s.w}}×{{s.h}}
        </button>
      </div>
      <button v-if="customSiteSize && sizeEditor" type="button" @click="emit('resetSiteSize')">
        <PhArrowBendUpLeft/>恢复全局尺寸<small>{{sizeEditor.standard.w}} × {{sizeEditor.standard.h}}</small>
      </button>
      <hr v-if="sizeEditor && shortcuts.length"/>
      <template v-if="site">
        <button v-if="/^https?:/.test(menu.item?.url)" type="button" @click="openLink"><PhArrowSquareOut/>新标签页打开</button>
        <button type="button" @click="emit('edit')"><PhPencilSimple/>编辑网站</button>
        <button v-if="!menu.item?.folderId" type="button" @click="emit('folder', 'create')"><PhFolderSimplePlus/>用此网站新建文件夹</button>
        <button type="button" @click="emit('folder', 'move')"><PhFolderNotch/>移动到</button>
        <button v-if="menu.item?.folderId" type="button" @click="emit('unfolder')"><PhArrowBendUpLeft/>移出文件夹</button>
        <button v-if="menu.item?.url" type="button" @click="emit('copyLink')"><PhCopy/>复制链接</button>
      </template>
      <template v-else>
        <button type="button" @click="emit('configWidget')"><PhGear/>{{menu.item?.tileType?.startsWith('external:')?'管理卡片':'卡片设置'}}</button>
        <button v-if="otherGroups.length" type="button" data-page="move" @click="visit('move')">
          <PhFolderNotch/>移动到分组<PhCaretRight class="suffix"/>
        </button>
        <button v-if="sizeEditor" type="button" data-page="size" @click="visit('size')">
          <PhResize/>卡片尺寸<small>{{sizeEditor.current.w}} × {{sizeEditor.current.h}}</small><PhCaretRight class="suffix"/>
        </button>
      </template>
      <button type="button" @click="emit('accountNote')"><PhLockKey/>账号与密码</button>
      <button v-if="showAppearance" type="button" data-page="look" @click="visit('look')">
        <PhPalette/>{{ appearance }}<PhCaretRight class="suffix"/>
      </button>
      <hr/>
      <button type="button" class="danger" @click="emit('delete')"><PhTrash/>{{site ? '删除网站' : '删除卡片'}}</button>
    </template>
  </div>
</template>

<style scoped>
.preview-label{font-size:12px;opacity:.7;padding:2px 10px 5px}
.context-menu-panel-root {
  position: fixed;
  z-index: 99999;
  top: 0;
  left: 0;
  width: min(250px, calc(100vw - 20px));
  max-height: calc(100dvh - 20px);
  overflow: auto;
  overscroll-behavior: contain;
  padding: 6px;
  border: 1px solid var(--settings-border);
  background: color-mix(in srgb, var(--settings-panel) 96%, transparent);
  backdrop-filter: blur(24px);
  color: var(--text-primary);
  border-radius: 14px;
  box-shadow: 0 12px 42px #06122b25, 0 2px 7px #06122b12;
  font-size: 13px;
  line-height: 1.45;
  user-select: none;
  scrollbar-width: thin;
  outline: none;
}
.wide { width: min(224px, calc(100vw - 20px)); }
button {
  display: flex;
  gap: 10px;
  width: 100%;
  min-height: 35px;
  align-items: center;
  padding: 6px 10px;
  border-radius: 8px;
  text-align: left;
  cursor: pointer;
  transition: background .12s;
}
button:hover, button:focus-visible { background: color-mix(in srgb, currentColor 7%, transparent); }
button:focus-visible { outline: 2px solid var(--accent-color); outline-offset: -2px; }
button > svg { width: 16px; height: 16px; opacity: .85; flex: none; }
hr { border: 0; border-top: 1px solid var(--settings-border); margin: 5px 7px; }
small { margin-left: auto; color: var(--text-secondary); font-size: 11px; font-variant-numeric: tabular-nums; }
button .suffix { margin-left: auto; width: 13px; opacity: .65; }
small + .suffix { margin-left: 0; }
.sizes {display:flex;align-items:stretch;gap:2px}
.sizes button {flex:1;flex-direction:column;justify-content:flex-end;font-size:11px;font-variant-numeric:tabular-nums;padding:7px 1px;gap:5px;min-height:30px;white-space:nowrap}
.sizes i {display:block;border:1.5px solid currentColor;box-shadow:inset 0 0 0 2px var(--settings-panel);background:color-mix(in srgb,currentColor 18%,transparent);border-radius:4px}
.back { font-weight: 650; }
.danger { color: color-mix(in srgb, #f04455 83%, var(--text-primary)); }
.danger:hover, .danger:focus-visible { background: #f0445515; }
button[aria-pressed=true] { color: color-mix(in srgb, var(--accent-color) 65%, var(--text-primary)); background: rgba(var(--accent-color-rgb),.12); }
.sample { width: 17px; height: 17px; border-radius: 6px; box-shadow: inset 0 0 0 1px #8896ab55; }
.default { background: linear-gradient(120deg,#e9eef6 50%,#637996 50%); }
.vivid { background: linear-gradient(140deg,#7ee3fa,#447bff 65%,#8565df); }
.soft { background: linear-gradient(140deg,#fff,#c3ecf8 70%,#80bcdf); }
.clean { background: linear-gradient(140deg,#535779,#0f172a 70%); }
@media (pointer: coarse) {
  .context-menu-panel-root { font-size: 14px; }
  button { min-height: 42px; }
}
</style>
