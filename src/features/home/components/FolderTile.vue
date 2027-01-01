<script setup lang="ts">
import {computed} from 'vue';
import {PhFolderSimplePlus,PhFolderSimple} from '@phosphor-icons/vue';
import type {SiteFolder,SiteTile,TileSize,Workspace} from '../../../core/tiles/contracts';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useConfigStore} from '../../../stores/useConfigStore';
import {folderPreviewColumns} from '../../../core/tiles/siteFolders';
import SiteMark from './SiteMark.vue';

const props = defineProps<{group: Workspace; editing: boolean; iconLimit?:number; folder?:SiteFolder;members?:SiteTile[];size?:TileSize}>();
const emit = defineEmits<{contextmenu:[event:MouseEvent]}>();
const ui = useUiStore();
const store = useConfigStore();
const theme = computed(() => store.config.theme);
const dimensions = computed(() => ({
  '--folder-size': Math.min(theme.value.iconSize,props.iconLimit ?? Infinity) + 'px',
  '--folder-radius': theme.value.radius + 'px',
  '--folder-font': theme.value.iconTextSize + 'px',
  '--folder-label': Math.max(18,Math.ceil(theme.value.iconTextSize*1.35+6)) + 'px',
}));
const lateral = computed(() => theme.value.showIconName && theme.value.folderLabel === 'right'
  && props.size?.w === 2 && props.size.h === 1);
const expanded = computed(() => !lateral.value && !!props.size && (props.size.w > 1 || props.size.h > 1));
const preview = computed(() => {
  const n = folderPreviewColumns(props.members?.length || 0, props.folder?.preview ?? theme.value.folderGrid);
  const {w,h} = props.size || {w:1,h:1};
  if (expanded.value && w > h) return {cols:n*2,rows:Math.ceil(n/2)};
  if (expanded.value && w < h) return {cols:Math.ceil(n/2),rows:n*2};
  return {cols:n,rows:n};
});
function show(){
  if (ui.dragState.isDragging) return;
  ui.folderDialog={groupId:props.group.id,folderId:props.folder?.id,mode:props.folder ? props.editing?'edit':'view' : 'create'};
}
</script>

<template>
  <button type="button" class="folder" :style="dimensions" :class="{lateral,expanded,'new-folder':!folder}"
          :aria-label="folder?.title || '新建文件夹'" :title="folder?.title || '新建文件夹'"
          @click.stop="show" @contextmenu.prevent.stop="folder && emit('contextmenu',$event)">
    <span class="face" :style="{'--cols':preview.cols,'--rows':preview.rows}">
      <PhFolderSimplePlus v-if="!folder" class="folder-symbol"/>
      <template v-else-if="members?.length">
        <span v-for="i in preview.cols*preview.rows" :key="i" class="slot" aria-hidden="true">
          <SiteMark v-if="members[i-1]" :site="members[i-1]"/>
          <span v-else class="empty-slot"/>
        </span>
      </template>
      <PhFolderSimple v-else class="folder-symbol" weight="duotone"/>
    </span>
    <span v-if="theme.showIconName" class="caption">{{folder?.title || '新建文件夹'}}</span>
  </button>
</template>

<style scoped>
.folder{position:relative;display:flex;flex-direction:column;align-items:center;width:100%;height:100%;min-width:0;color:var(--home-ink,var(--text-primary));padding:0;border:0;background:transparent;border-radius:var(--folder-radius)}
.folder>*{pointer-events:none}
.face{flex:none;display:grid;grid-template:repeat(var(--rows),minmax(0,1fr))/repeat(var(--cols),minmax(0,1fr));width:var(--folder-size);height:var(--folder-size);border-radius:min(var(--folder-radius),34%);padding:calc(var(--folder-size)*.105);gap:calc(var(--folder-size)*.06);background:linear-gradient(145deg,#ffffff6b,#ffffff38),#758a9c47;box-shadow:inset 0 0 0 1px #ffffff40,inset 0 1px #ffffff45,0 3px 12px #081b3026;backdrop-filter:blur(15px) saturate(1.4);transition:box-shadow .18s,transform .18s}
.expanded .face{width:100%;height:auto;flex:1;min-height:0;gap:5px;padding:8px;--mini-size:calc(var(--folder-size)*1.55)}
.slot{display:grid;place-items:center;container-type:size;min-width:0;min-height:0}
.slot :deep(.site-mark),.empty-slot{width:100%;height:100%;width:min(100cqmin,var(--mini-size,var(--folder-size)));height:min(100cqmin,var(--mini-size,var(--folder-size)));font-size:min(45cqmin,calc(var(--mini-size,var(--folder-size))*.45));box-shadow:0 .5px 1px #08162326}
.empty-slot{background:rgb(255 255 255 / .13);box-shadow:inset 0 .5px 1px #031d320d;border-radius:28%}
.folder-symbol{grid-area:1/1/-1/-1;align-self:center;justify-self:center;width:72%;height:72%}
.caption{font-weight:500;font-size:var(--folder-font);white-space:nowrap;line-height:calc(var(--folder-label) - 4px);max-width:100%;margin-top:5px;overflow:hidden;text-overflow:ellipsis;text-shadow:var(--home-text-shadow);letter-spacing:.1px}
.folder:active .face{transform:scale(.98)}
.folder:focus-visible{outline:2px solid currentColor;outline-offset:4px}
.folder.lateral{flex-direction:row;justify-content:center;gap:8px;height:var(--folder-size)}
.lateral .caption{margin:0;min-width:0}
.new-folder .face{background:var(--home-hover,#8297ad30);box-shadow:none;border:1px dashed currentColor}
</style>
