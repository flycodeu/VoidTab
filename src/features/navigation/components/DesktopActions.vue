<script setup lang="ts">
import {computed,inject,ref,onBeforeUnmount} from 'vue';
import {onClickOutside, onKeyStroke} from '@vueuse/core';
import {PhArrowsIn,PhArrowsOut,PhCheck,PhFolderSimplePlus,PhGlobe,PhImage,PhPencilSimple,PhPlus,PhSlidersHorizontal,PhSquaresFour,PhStackPlus,PhUploadSimple} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {usesSideRail} from './sidebar/railLayout';
import {useUiStore} from '../../../stores/ui/useUiStore';

const props=defineProps<{groupId:string; focus:boolean; editing:boolean}>();
const emit=defineEmits<{settings:[tab?:string];edit:[];widgets:[];group:[];focus:[]}>();
const store=useConfigStore();
const ui=useUiStore();
const dialog=inject('dialog') as {openAddDialog:(id:string)=>void};
const menu=ref(false);
let timer:ReturnType<typeof setTimeout>|undefined;
let pinned=false;
function dismiss(){clearTimeout(timer);menu.value=false;pinned=false}
function hover(e:PointerEvent,enter:boolean){
  if(e.pointerType!=='mouse' || pinned)return;
  clearTimeout(timer);
  timer=setTimeout(()=>{menu.value=enter},enter?200:220);
}
function toggle(){
  if(pinned){dismiss();return}
  clearTimeout(timer);
  menu.value=true;pinned=true;
}
onBeforeUnmount(dismiss);
const panel=ref<HTMLElement>();
const theme=computed(()=>store.config.theme);
const showTitle=computed(()=>usesSideRail(theme.value) ? theme.value.showSidebarTitle : theme.value.showLogoText);
const group=computed(()=>store.config.layout.find(g=>g.id===props.groupId));
onClickOutside(panel,dismiss);
onKeyStroke('Escape',dismiss);
function addFolder(){
  ui.folderDialog={mode:'create',groupId:props.groupId};
}
function tools(){window.dispatchEvent(new CustomEvent('voidtab:open-tools'))}
</script>
<template>
  <div v-if="!focus" class="brand">
    <img v-if="theme.customLogoUrl" :src="theme.customLogoUrl" alt="" draggable="false"/>
    <svg v-else viewBox="0 0 34 34" fill="none" aria-hidden="true"><circle cx="17" cy="17" r="10.8" stroke="currentColor" stroke-width="2.25"/><path d="M6 17C1 22-1 26 2 27.5C8 30 27 18 32 10C34 6 32 5 27 6" stroke="currentColor" stroke-width="2.15" stroke-linecap="round"/><circle cx="7.1" cy="5.8" r="1.9" fill="currentColor"/></svg>
    <span v-if="showTitle">{{theme.customLogoText || 'VoidTab'}}</span>
  </div>
  <div class="actions" role="toolbar" aria-label="快捷操作">
    <button v-if="editing" class="finish" @click="emit('edit')"><PhCheck :size="17"/>完成整理</button>
    <button v-if="focus || !theme.showTime" :aria-label="focus?'退出专注模式':'进入专注模式'" :title="focus?'退出专注模式':'进入专注模式'" @click="emit('focus')">
      <component :is="focus?PhArrowsIn:PhArrowsOut" :size="21"/>
    </button>
    <div ref="panel" v-if="!focus" class="relative" @pointerenter="hover($event,true)" @pointerleave="hover($event,false)">
      <button title="添加" aria-label="添加" :aria-expanded="menu" @click.stop="toggle"><PhPlus :size="23"/></button>
      <div v-if="menu" class="add-menu" data-wheel-lock="true" @click="dismiss">
        <p v-if="group" class="truncate">添加到「{{group.title}}」</p>
        <template v-if="group">
          <div class="quick-add">
            <button @click="dialog.openAddDialog(groupId)"><PhGlobe weight="duotone"/>添加网站</button>
            <button @click="emit('widgets')"><PhSquaresFour weight="duotone"/>添加卡片</button>
          </div>
          <button @click="addFolder"><PhFolderSimplePlus/>新建文件夹</button>
          <div class="rule"/>
        </template>
        <button @click="emit('group')"><PhStackPlus/>新建分组</button>
        <button @click="emit('settings','data')"><PhUploadSimple/>导入收藏</button>
        <button v-if="group" @click="emit('edit')"><PhPencilSimple/>{{editing?'完成整理':'整理当前分组'}}</button>
      </div>
    </div>
    <button title="桌面设置" aria-label="打开设置" @click="emit('settings')"><PhSlidersHorizontal :size="23"/></button>
  </div>
  <footer v-if="!focus">
    <button title="壁纸中心" aria-label="壁纸中心" @click="emit('settings','theme')">
      <PhImage :size="18"/><span>壁纸中心</span>
    </button>
    <button title="工具箱" aria-label="工具箱" @click="tools"><PhSquaresFour :size="18"/><span>工具箱</span></button>
  </footer>
</template>
<style scoped>
.brand,.actions,footer{display:flex;align-items:center;gap:8px;position:fixed;color:var(--home-ink);top:22px}
.brand{left:30px;font:600 17px/1 'Segoe UI Variable Display','Segoe UI',sans-serif;letter-spacing:-.35px;opacity:.95;min-height:40px;max-width:34vw;overflow:hidden;white-space:nowrap}
.brand img{object-fit:contain;border-radius:8px}
.brand span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.brand :is(svg,img){width:31px;height:31px;flex:none}
.actions{right:30px;gap:6px;pointer-events:auto}
button{display:flex;align-items:center;justify-content:center;gap:7px;height:40px;min-width:40px;border-radius:13px;transition:background .18s}
button:hover,button[aria-expanded=true]{background:var(--home-hover)}
button.finish{padding:0 13px;background:var(--accent-color);color:var(--accent-ink);font-size:14px}
.add-menu{position:absolute;right:0;top:48px;background:var(--settings-panel);border:1px solid var(--settings-border);color:var(--text-primary);border-radius:18px;box-shadow:0 15px 54px #07192533;width:min(226px,74vw);max-height:calc(100dvh - 100px);overflow:auto;padding:9px}
.add-menu .quick-add{display:flex;gap:7px;margin:2px 3px 9px}
.add-menu .quick-add button{flex-direction:column;justify-content:center;padding:0;gap:6px;height:74px;font-size:13px;background:var(--settings-input-bg)}
.add-menu .quick-add button:hover{background:rgba(var(--accent-color-rgb),.15)}
.add-menu .quick-add svg{width:24px;height:24px}
.add-menu p{font-size:12px;padding:9px 11px;color:var(--text-secondary)}
.add-menu button{font-size:14px;width:100%;justify-content:flex-start;gap:12px;padding:0 12px;border-radius:10px}
.add-menu button:hover{background:rgba(var(--accent-color-rgb),.11)}
.add-menu :deep(svg){width:19px;height:19px;color:var(--accent-color)}
.rule{border-top:1px solid var(--settings-border);margin:6px}
footer{top:auto;bottom:calc(14px + env(safe-area-inset-bottom));left:21px;right:21px;justify-content:space-between}
footer button{pointer-events:auto;font-size:13px;padding:0 12px;text-shadow:var(--home-text-shadow)}
@media(max-width:660px){.brand{top:12px;left:15px;font-size:16px}.brand :is(svg,img){width:27px}.actions{right:14px;top:12px}footer{bottom:calc(10px + env(safe-area-inset-bottom));left:8px;right:8px}footer button{padding:0 7px}}
@media(max-width:780px){
  :global(.modern-home[data-nav=bottom] header footer button span){display:none}
  :global(.modern-home[data-nav=bottom] header footer button){width:40px;padding:0}
}
@media(max-width:550px){.actions .finish{padding-inline:8px}.brand{max-width:26vw}}
</style>
