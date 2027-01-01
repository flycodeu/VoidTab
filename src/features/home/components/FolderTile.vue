<script setup lang="ts">
import {computed, ref} from 'vue';
import {useElementSize} from '@vueuse/core';
import {PhFolderSimplePlus,PhFolderSimple} from '@phosphor-icons/vue';
import type {SiteFolder,SiteTile,TileSize,Workspace} from '../../../core/tiles/contracts';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useConfigStore} from '../../../stores/useConfigStore';
import {DEFAULT_FOLDER_OPACITY} from '../../../core/wallpaper/appearance';
import {folderPreviewLayout} from '../../../core/tiles/siteFolders';
import SiteMark from './SiteMark.vue';

const props = defineProps<{group: Workspace; editing: boolean; iconLimit?:number; folder?:SiteFolder;members?:SiteTile[];size?:TileSize}>();
const emit = defineEmits<{contextmenu:[event:MouseEvent]}>();
const ui = useUiStore();
const store = useConfigStore();
const theme = computed(() => store.config.theme);
const dimensions = computed(() => ({
  '--folder-opacity': (theme.value.folderOpacity ?? DEFAULT_FOLDER_OPACITY) + '%',
  '--folder-size': Math.min(theme.value.iconSize,props.iconLimit ?? Infinity) + 'px',
  '--folder-radius': theme.value.radius + 'px',
  '--folder-font': theme.value.iconTextSize + 'px',
  '--folder-label': Math.max(18,Math.ceil(theme.value.iconTextSize*1.35+6)) + 'px',
}));
const lateral = computed(() => theme.value.showIconName && theme.value.folderLabel === 'right'
  && props.size?.w === 2 && props.size.h === 1);
const expanded = computed(() => !lateral.value && !!props.size && (props.size.w > 1 || props.size.h > 1));
const face = ref<HTMLElement>();
// Compact previews are always square and don't need a resize observer.
const {width, height} = useElementSize(computed(() => expanded.value ? face.value : null));
const preview = computed(() => folderPreviewLayout(
  props.members?.length ?? 0, props.folder?.preview ?? theme.value.folderGrid,
  expanded.value ? width.value : 1, expanded.value ? height.value : 1,
));
const sites = computed(() => props.members?.slice(0, preview.value.visible) ?? []);
const needsWrap = computed(() => expanded.value && sites.value.some(site => (site.title || site.url).length > 5));
const summary = computed(() => {
  const names = sites.value.map(site => site.title || site.url).join('、');
  return preview.value.remaining ? names + ' 等 ' + props.members?.length + ' 个网站' : names;
});

function show(){
  if (ui.dragState.isDragging) return;
  ui.folderDialog={groupId:props.group.id,folderId:props.folder?.id,mode:props.folder ? props.editing?'edit':'view' : 'create'};
}
</script>

<template>
  <button type="button" class="folder" :style="dimensions" :class="{lateral,expanded,'new-folder':!folder, clear:theme.folderOpacity===0}"
          :aria-label="folder?.title || '新建文件夹'" :aria-description="summary || undefined"
          :title="expanded && summary ? folder?.title : undefined"
          @click.stop="show" @contextmenu.prevent.stop="folder && emit('contextmenu',$event)">
    <span ref="face" class="face" :style="{'--cols':preview.cols,'--rows':preview.rows}" aria-hidden="true">
      <PhFolderSimplePlus v-if="!folder" class="folder-symbol"/>
      <span v-else-if="sites.length" class="cluster" :class="{wrap:needsWrap}">
        <span v-for="(site,index) in sites" :key="site.id" class="slot" :title="expanded ? site.title || site.url : undefined">
          <span class="mark">
            <SiteMark :site="site"/>
            <span v-if="expanded && preview.remaining && index===sites.length-1" class="more">+{{preview.remaining}}</span>
          </span>
          <span v-if="expanded && theme.showIconName" class="name">{{site.title || site.url}}</span>
        </span>
      </span>
      <PhFolderSimple v-else class="folder-symbol" weight="duotone"/>
    </span>
    <span v-if="theme.showIconName" class="caption">{{folder?.title || '新建文件夹'}}</span>
    <span v-if="summary && !editing" class="hint" aria-hidden="true">{{summary}}</span>
  </button>
</template>

<style scoped>
.folder{position:relative;display:flex;flex-direction:column;align-items:center;width:100%;height:100%;min-width:0;color:var(--home-ink,var(--text-primary));padding:0;border:0;background:transparent;border-radius:var(--folder-radius)}
.folder>*{pointer-events:none}
.face {
  flex:none;
  display:grid;
  place-items:center;
  width:var(--folder-size);
  height:var(--folder-size);
  border-radius:min(var(--folder-radius),34%);
  padding:calc(var(--folder-size)*.075);
  background:color-mix(in srgb,var(--folder-tint,var(--settings-panel)) var(--folder-opacity),transparent);
  box-shadow:inset 0 0 0 1px var(--folder-edge,#ffffff35),0 3px 12px #0514271a;
  backdrop-filter:blur(13px) saturate(1.12);
  transition:box-shadow .18s,transform .18s;
}
.expanded .face {
  flex:1;
  width:100%;
  height:auto;
  min-height:0;
  padding:6px;
  border-radius:clamp(14px,calc(var(--folder-radius) + 7px),24px);
}
.clear:not(.new-folder) .face {
  background:transparent;
  backdrop-filter:none;
  box-shadow:none;
}
.cluster {
  display:flex;
  flex-wrap:wrap;
  justify-content:center;
  align-content:center;
  width:min(100%,calc(var(--cols) * 96px));
  height:min(100%,calc(var(--rows) * 92px));
}
.slot {
  display:flex;
  flex-direction:column;
  justify-content:center;
  align-items:center;
  flex:0 0 calc(100% / var(--cols) - .1px);
  height:calc(100% / var(--rows) - .1px);
  container:member / size;
  min-width:0;
}
.expanded .slot {pointer-events:auto}
.mark {
  --size:min(86cqmin,calc(var(--folder-size)*.64));
  position:relative;
  width:var(--size);
  height:var(--size);
  flex:none;
}
.expanded .mark {--size:min(78cqw,calc(92cqh - var(--label-space,0px)),52px)}
.mark :deep(.site-mark) {width:100%;height:100%;font-size:calc(var(--size)*.45)}
.name {
  display:none;
  max-width:calc(100% - 5px);
  white-space:nowrap;
  overflow:hidden;
  text-overflow:ellipsis;
  margin-top:3px;
  line-height:14px;
  font-size:clamp(11px,14cqw,13px);
  font-weight:500;
  text-shadow:var(--home-text-shadow);
}
@container member (min-width:38px) and (min-height:38px) {
  .mark:has(+ .name) {--label-space:17px}
  .name {display:block}
}
@container member (min-width:38px) and (max-width:74px) and (min-height:62px) {
  .wrap .mark:has(+ .name) {--label-space:31px}
  .wrap .name {
    display:-webkit-box;
    -webkit-box-orient:vertical;
    -webkit-line-clamp:2;
    white-space:normal;
    text-wrap:balance;
    overflow-wrap:anywhere;
    min-height:28px;
    max-width:calc(100% - 3px);
  }
}
.more {
  position:absolute;
  right:-5px;
  bottom:-2px;
  padding:1px 4px;
  border-radius:12px;
  font:600 10px/13px system-ui,sans-serif;
  color:var(--settings-text,#18202c);
  background:var(--settings-panel,#fff);
  box-shadow:0 1px 4px #00152d33;
}
@container member (max-width:46px) or (max-height:38px) {
  .more {right:50%;transform:translateX(50%);bottom:0;padding:1px 3px;font-size:9px}
}
.folder-symbol{width:72%;height:72%;min-height:0}
.hint {
  position:absolute;
  bottom:calc(100% + 7px);
  left:50%;
  transform:translateX(-50%);
  display:none;
  width:max-content;
  max-width:min(230px,60vw);
  padding:7px 10px;
  overflow-wrap:anywhere;
  border-radius:10px;
  color:var(--settings-text,#18202c);
  background:var(--settings-panel,#fff);
  font:500 12px/1.6 system-ui,sans-serif;
  box-shadow:0 3px 14px #00152d29;
  z-index:2;
}
.folder:focus-visible .hint {display:block}
@media (hover:hover) {
  .folder:not(.expanded):hover .hint {display:block}
}
.caption{font-weight:500;font-size:var(--folder-font);white-space:nowrap;line-height:calc(var(--folder-label) - 4px);max-width:100%;margin-top:5px;overflow:hidden;text-overflow:ellipsis;text-shadow:var(--home-text-shadow);letter-spacing:.1px}
.folder:active .face{transform:scale(.98)}
.folder:focus-visible{outline:2px solid currentColor;outline-offset:4px}
.folder.lateral{flex-direction:row;justify-content:center;gap:8px;height:var(--folder-size)}
.lateral .caption{margin:0;min-width:0}
.new-folder .face{background:var(--home-hover,#8297ad30);box-shadow:none;border:1px dashed currentColor}
</style>
