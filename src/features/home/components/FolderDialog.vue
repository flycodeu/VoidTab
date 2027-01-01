<script setup lang="ts">
import {createDesktopFolder} from '../../../core/tiles/mixedGrid';
import {computed,inject,nextTick,onMounted,ref,watch} from 'vue';
import {VueDraggable} from 'vue-draggable-plus';
import {PhCheck,PhCaretDown,PhFolderSimple,PhPencilSimple,PhPlus,PhX,PhFolders,PhStack,PhWarningCircle,PhMagnifyingGlass,PhArrowLeft} from '@phosphor-icons/vue';
import ContextMenuPanel from '../../context-menu/components/ContextMenuPanel.vue';
import {useDeleteConfirm} from '../../confirm-delete/composables/useDeleteConfirm';
import type {ContextMenuState} from '../../../stores/ui/useUiStore';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useUiStore} from '../../../stores/ui/useUiStore';
import {useToast} from '../../../shared/composables/useToast';
import {useStateStore} from '../../../stores/useStateStore';
import {canMergeSites,suggestFolderName,dissolveFolder,saveFolder,sitesIn,reorderFolderSites} from '../../../core/tiles/siteFolders';
import {isSiteTile} from '../../../core/tiles/tileAccess';
import type {SiteTile} from '../../../core/tiles/contracts';
import {useSiteMove} from '../composables/useSiteMove';
import SiteMark from './SiteMark.vue';

const store=useConfigStore();
const ui=useUiStore();
const stats=useStateStore();
const toast=useToast();
const move=useSiteMove();
const dialog=inject('dialog') as {openAddDialog:(gid:string,folder?:string)=>void;openEditSiteDialog:(gid:string,item:SiteTile)=>void};
const state=computed(()=>ui.folderDialog!);
const group=computed(()=>store.config.layout.find(g=>g.id===state.value?.groupId));
const folder=computed(()=>group.value?.folders?.find(f=>f.id===state.value?.folderId));
const sites=computed(()=>group.value?.tiles.filter(isSiteTile) || []);
const members=computed(()=>folder.value && group.value ? sitesIn(group.value,folder.value.id) : []);
const activeSite=computed(()=>sites.value.find(s=>s.id===state.value?.siteId));
const element=ref<HTMLDialogElement>();
const nameField=ref<HTMLInputElement>();
const menu=ref<ContextMenuState>();
const deletion=useDeleteConfirm();
const merging=computed(()=>!!state.value?.mergeWithId && state.value.mode==='create');
const mergePair=computed(()=>sites.value.filter(s=>s.id===state.value?.siteId || s.id===state.value?.mergeWithId));
const returnFolder=ref<string>();
const columns=computed(()=>members.value.length<=9?3:4);
const renaming=ref(false);
const dragging=ref<SiteTile>();
const dropZone=ref<HTMLElement>();
let droppedOutside=false;
function startRename(){
  name.value=folder.value?.title || '';
  renaming.value=true;
  selectName();
}
function rename(){
  if(!renaming.value || !folder.value || !group.value)return;
  const title=name.value.trim();
  if(title!==folder.value.title){
    if(!title || !saveFolder(group.value,{id:folder.value.id,title},[],[],false)){
      error.value=title?'已有同名文件夹':'请输入名称';
      selectName();
      return;
    }
    void store.saveConfig();
  }
  renaming.value=false;
  error.value='';
}
function startDrag(event:{item:HTMLElement}){
  droppedOutside=false;
  dragging.value=members.value.find(s=>s.id===event.item.dataset.siteId);
}
// Keep the dialog mounted until Sortable has detached its document listeners.
function dropOutside(){droppedOutside=true}
function endDrag(event:{item:HTMLElement; originalEvent?:MouseEvent|TouchEvent}){
  const site=dragging.value;
  const rect=dropZone.value?.getBoundingClientRect();
  dragging.value=undefined;
  const e=event.originalEvent;
  const point=e && 'changedTouches' in e ? e.changedTouches[0] : e;
  if(!site)return;
  const inside=rect && point && point.clientX>=rect.left && point.clientX<=rect.right &&
      point.clientY>=rect.top && point.clientY<=rect.bottom;
  if(droppedOutside || inside)removeFromFolder(site);
}
const selected=ref<string[]>([]);
const picking=ref(false);
let initial:string[]=[];
const name=ref('');
const filter=ref('');
const error=ref('');
const confirming=ref(false);
const visible=computed(()=>sites.value.filter(s=>[s.title,s.url].join(' ').toLowerCase().includes(filter.value.trim().toLowerCase())));
const close=()=>{ui.folderDialog=null};
function back(){
  if(renaming.value){renaming.value=false;error.value='';return;}
  if(confirming.value && state.value.intent!=='dissolve'){confirming.value=false;return;}
  if(returnFolder.value && group.value?.folders?.some(f=>f.id===returnFolder.value)){
    ui.folderDialog={mode:'view',folderId:returnFolder.value,groupId:group.value.id};
    returnFolder.value=undefined;
  } else close();
}
function manage(){
  if(!folder.value) return;
  returnFolder.value=folder.value.id;
  state.value.mode='edit';
}
function showMenu(event:MouseEvent,site:SiteTile){
  const rect=(event.currentTarget as HTMLElement).getBoundingClientRect();
  menu.value={show:true,type:'site',x:event.clientX||rect.x+rect.width/2,y:event.clientY||rect.bottom,item:site,groupId:state.value.groupId};
}
function moveFromFolder(site:SiteTile){
  returnFolder.value=folder.value?.id;
  ui.folderDialog={mode:'move',siteId:site.id,groupId:state.value.groupId};
}
function removeFromFolder(site:SiteTile){
  if(move(state.value.groupId,state.value.groupId,site.id)) close();
}
function deleteSite(site:SiteTile){
  deletion.open({kind:'site',groupId:state.value.groupId,siteId:site.id});
  close();
}
async function copyLink(site:SiteTile){
  try {await navigator.clipboard.writeText(site.url);toast.success('链接已复制');}
  catch {toast.warning('请在编辑网站中复制链接');}
  close();
}
function selectName(){
  void nextTick(()=>{ nameField.value?.focus(); nameField.value?.select(); });
}
watch(()=>[state.value?.mode, state.value?.folderId, state.value?.siteId, state.value?.groupId],()=>{
  if(!state.value)return;
  menu.value=undefined;
  name.value=state.value.mode==='create' && group.value ? suggestFolderName(group.value) : folder.value?.title || '';
  initial=members.value.map(site=>site.id);
  selected.value=state.value.mode==='create' && state.value.siteId?[state.value.siteId]:[...initial];
  if (merging.value) selected.value=mergePair.value.map(s=>s.id);
  picking.value=state.value.mode==='edit' || selected.value.length>0;
  filter.value=''; error.value='';
  confirming.value=state.value.intent==='dissolve';
  renaming.value=state.value.mode==='view' && state.value.intent==='rename';
  if(renaming.value)selectName();
  if (state.value.mode==='create'||state.value.mode==='edit') selectName();
},{immediate:true});
watch([group,folder,activeSite],()=>{
  if(!group.value || (state.value?.folderId&&!folder.value) || (state.value?.mode==='move'&&!activeSite.value))close();
});
onMounted(()=>{element.value?.showModal();if(renaming.value)selectName()});
function save(){
  const g=group.value;
  const title=name.value.trim();
  if(!g)return;
  if(!title){error.value='请输入文件夹名称';return}
  if(merging.value && !canMergeSites(g,state.value.siteId!,state.value.mergeWithId!)){
    error.value='网站已移动或删除，请重新选择';return;
  }
  const id=folder.value?.id || 'folder-'+(globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2));
  const saved=state.value.mode==='create'
    ? createDesktopFolder(g,{id,title},selected.value,state.value.mergeWithId ?? state.value.siteId)
    : saveFolder(g,{id,title},selected.value,initial,false);
  if(!saved){
    error.value='此分组已有同名文件夹，请换个名称';return;
  }
  if (merging.value) {
    const groupId=g.id;
    const original=[...selected.value];
    toast.success('已合并到「'+title+'」',{action:{label:'撤销',handler:()=>{
      const current=store.config.layout.find(entry=>entry.id===groupId);
      if(!current) return;
      const now=sitesIn(current,id);
      if(current.folders?.find(f=>f.id===id)?.title!==title || now.length!==original.length ||
          now.some(site=>!original.includes(site.id))){
        toast.info('文件夹已变更，保留当前内容');
        return;
      }
      if(dissolveFolder(current,id)) void store.saveConfig();
    }}});
  }
  void store.saveConfig();
  close();
}
function dissolve(){
  const g=group.value,f=folder.value;
  if(!g||!f)return;
  const index=g.folders?.findIndex(entry=>entry.id===f.id) ?? -1;
  const id=g.id, saved={...f}, savedIds=members.value.map(site=>site.id);
  dissolveFolder(g,f.id);
  void store.saveConfig();close();
  toast.info('文件夹已解散，网站已移回分组',{action:{label:'撤销',handler:()=>{
    const current=store.config.layout.find(a=>a.id===id);
    if(!current||!saveFolder(current,saved,sitesIn(current).filter(s=>savedIds.includes(s.id)).map(s=>s.id),[],true)){
      toast.info('分组已变更，无法恢复原文件夹');return;
    }
    if (index>=0 && current.folders) {
      const restored=current.folders.pop();
      if(restored)current.folders.splice(index,0,restored);
    }
    void store.saveConfig();
  }}});
}
function choose(targetId:string,folderId?:string){
  if(activeSite.value && group.value)move(group.value.id,targetId,activeSite.value.id,folderId);
  close();
}
function add(){
  if(group.value && folder.value)dialog.openAddDialog(group.value.id,folder.value.id);
  close();
}
function edit(site:SiteTile){
  if(group.value)dialog.openEditSiteDialog(group.value.id,site);
  close();
}
function sort(order:SiteTile[]){
  if(group.value&&folder.value&&reorderFolderSites(group.value,folder.value.id,order.map(s=>s.id))) void store.saveConfig();
}
</script>

<template>
  <dialog v-if="state && group" ref="element" aria-labelledby="folder-heading" class="folder-dialog"
          :class="{browsing:state.mode==='view', compact:merging || confirming, large:columns===4}"
          @cancel.prevent="back" @click.stop="($event.target===element)&&close()" @contextmenu.stop.prevent data-wheel-lock="true">
    <section>
      <header>
        <button v-if="returnFolder && state.mode!=='view' || confirming" class="icon" aria-label="返回" @click="back"><PhArrowLeft/></button>
        <h2 id="folder-heading" :aria-label="state.mode==='view' ? folder?.title : undefined" :autofocus="state.mode==='view'" tabindex="-1">
          <input v-if="renaming" v-model="name" ref="nameField" class="rename" aria-label="文件夹名称" maxlength="32"
                 @input="error=''" @keydown.enter.prevent="rename" @keydown.esc.stop.prevent="back" @blur="rename"/>
          <button v-else-if="state.mode==='view'" class="name" aria-label="重命名文件夹" title="重命名文件夹" @click="startRename">
            <span>{{folder?.title}}</span><PhPencilSimple :size="16"/>
          </button>
          <template v-else>{{confirming?'解散文件夹？':merging?'合并为文件夹':state.mode==='create'?'新建文件夹':state.mode==='edit'?'编辑文件夹':'移动到'}}</template>
        </h2>
        <button v-if="state.mode==='view' && renaming" class="icon" aria-label="确认重命名" @pointerdown.prevent @click="rename"><PhCheck/></button>
        <button v-else-if="state.mode==='view' && members.length" class="icon" aria-label="管理网站" title="管理网站" @click="manage"><PhFolders/></button>
        <button v-if="state.mode==='view' && members.length && !renaming" class="icon" aria-label="添加网站" title="添加网站" @click="add"><PhPlus/></button>
        <button class="icon" aria-label="关闭" @click="close"><PhX/></button>
      </header>
      <template v-if="state.mode==='view'">
        <p v-if="error" class="error" role="alert">{{error}}</p>
        <VueDraggable v-if="members.length" @start="startDrag" @end="endDrag" :model-value="members" @update:model-value="sort" :animation="160"
                      class="members" :delay="230" :delay-on-touch-only="true" :disabled="!!menu">
          <a v-for="site in members" :key="site.id" :data-site-id="site.id" class="member" :href="site.url" target="_blank" rel="noopener noreferrer"
             :title="site.title" @contextmenu.prevent.stop="showMenu($event,site)"
             @click="store.config.theme.enableHistory && stats.recordVisit(site.id)">
            <SiteMark :site="site"/><span class="label">{{site.title || site.url}}</span>
          </a>
        </VueDraggable>
        <div v-if="dragging" class="drop-zone" ref="dropZone" @dragover.prevent @drop.prevent="dropOutside"><PhArrowLeft/>拖到这里移回「{{group.title}}」</div>
        <div v-if="!members.length" class="empty">
          <PhFolderSimple weight="duotone" :size="44"/>
          <div class="empty-options">
            <button v-if="sites.length" class="muted" @click="manage"><PhFolders/>选择已有网站</button>
            <button class="primary" @click="add"><PhPlus/>添加网站</button>
          </div>
        </div>
      </template>
      <template v-else-if="state.mode==='move' && activeSite">
        <p class="moving"><SiteMark :site="activeSite"/>{{activeSite.title}}</p>
        <div class="choices">
          <div v-for="target in store.config.layout" :key="target.id">
            <button class="choice" :disabled="target.id===group.id&&!activeSite.folderId" @click="choose(target.id)">
              <PhStack weight="duotone"/><strong>{{target.title}}</strong><PhCheck v-if="target.id===group.id&&!activeSite.folderId"/>
            </button>
            <button v-for="f in target.folders" :key="f.id" class="choice nested" :disabled="target.id===group.id&&f.id===activeSite.folderId" @click="choose(target.id,f.id)">
              <PhFolderSimple weight="duotone"/>{{f.title}}<PhCheck v-if="target.id===group.id&&f.id===activeSite.folderId"/>
            </button>
          </div>
        </div>
        <footer><button class="primary" @click="state.mode='create'"><PhPlus/>新建文件夹</button></footer>
      </template>
      <template v-else-if="confirming">
        <p class="dissolve">「{{folder?.title}}」中的 {{members.length}} 个网站将移回「{{group.title}}」。</p>
        <footer><button class="muted" @click="back">取消</button><button class="danger" @click="dissolve">确认解散</button></footer>
      </template>
      <form v-else @submit.prevent="save">
        <div v-if="merging" class="pair">
          <div v-for="site in mergePair" :key="site.id"><SiteMark :site="site"/><span class="label">{{site.title}}</span></div>
        </div>
        <label class="field"><PhFolderSimple weight="duotone"/><input v-model="name" ref="nameField" type="text" aria-label="文件夹名称"
            placeholder="文件夹名称" maxlength="32" @input="error=''"/></label>
        <p v-if="error" class="error" role="alert"><PhWarningCircle/>{{error}}</p>
        <template v-if="!merging && sites.length">
          <button v-if="state.mode==='create'" type="button" class="selection picker-toggle" :aria-expanded="picking"
                  aria-controls="folder-choices" @click="picking=!picking">
            <PhFolders/>选择已有网站<small>{{selected.length ? '已选 '+selected.length+' 个' : '可选'}}</small><PhCaretDown/>
          </button>
          <div v-else class="selection"><span>选择网站</span><small>已选 {{selected.length}} 个</small></div>
          <div v-if="picking" id="folder-choices">
            <label v-if="sites.length>8" class="field search"><PhMagnifyingGlass/><input v-model="filter" type="search" aria-label="筛选网站" placeholder="搜索名称或网址"/></label>
            <div class="choices">
              <label v-for="site in visible" :key="site.id" class="choice">
                <SiteMark :site="site"/><span>{{site.title || site.url}}</span>
                <small v-if="site.folderId&&site.folderId!==folder?.id">从「{{group.folders?.find(f=>f.id===site.folderId)?.title}}」移入</small>
                <input v-model="selected" type="checkbox" :value="site.id" :aria-label="site.title"/>
              </label>
              <p v-if="!visible.length" class="empty">没有匹配的网站</p>
            </div>
          </div>
        </template>
        <footer>
          <button v-if="folder" class="unlink" type="button" @click="confirming=true">解散文件夹</button>
          <button class="muted" type="button" @click="back">取消</button>
          <button class="primary" type="submit"><PhCheck/>{{merging?'合并':folder?'保存更改':selected.length?'创建文件夹':'创建空文件夹'}}</button>
        </footer>
      </form>
    </section>
    <ContextMenuPanel v-if="menu" :key="menu.item.id" :menu="menu" :groups="store.config.layout"
                      :show-appearance="false" :show-designer="false" :show-dev-tools="false"
                      @close="menu=undefined" @edit="edit(menu.item)" @delete="deleteSite(menu.item)"
                      @copy-link="copyLink(menu.item)" @folder="moveFromFolder(menu.item)" @unfolder="removeFromFolder(menu.item)"/>
  </dialog>
</template>
<style scoped>
.folder-dialog{--wash:color-mix(in srgb,var(--text-primary) 5%,transparent);margin:auto;border:1px solid var(--settings-border);background:var(--settings-panel,#fff);padding:0;color:var(--text-primary);width:min(456px,calc(100vw - 28px));border-radius:24px;max-height:90dvh;box-shadow:0 24px 80px #00152338,0 4px 14px #00152312;overscroll-behavior:contain;scrollbar-width:thin}
.folder-dialog::backdrop{background:#04152240;backdrop-filter:blur(12px) saturate(1.12)}
.folder-dialog.browsing{width:min(376px,calc(100vw - 28px));background:color-mix(in srgb,var(--settings-panel) 91%,transparent);border-color:#ffffff40}
.folder-dialog.browsing.large{width:min(482px,calc(100vw - 28px))}
.folder-dialog.compact{width:min(368px,calc(100vw - 28px))}
section{padding:20px 23px 22px;font-size:14px}
header,footer,.choice,button,.selection,.field,.error,.moving,.pair{display:flex;align-items:center;gap:9px}
header{gap:4px;margin-bottom:18px}
h2{outline:none;font-size:18px;font-weight:650;line-height:1.4;flex:1;min-width:0;overflow-wrap:anywhere}
button{justify-content:center;border-radius:10px;padding:7px 12px;min-height:34px;transition:background .16s}
button:hover,.choice:hover,.member:hover,.member:focus-visible{background:var(--wash)}
button:focus-visible,a:focus-visible{outline:2px solid var(--accent-color);outline-offset:1px}
.icon{padding:0;width:34px;color:var(--text-secondary);font-size:19px}
.rename{width:100%;font-size:inherit;background:var(--wash);border-radius:9px;padding:5px 8px;outline:1.5px solid var(--accent-color)}
.drop-zone{display:flex;align-items:center;justify-content:center;gap:8px;position:sticky;bottom:0;margin-top:12px;min-height:52px;border:1px dashed var(--accent-color);border-radius:14px;background:var(--wash)}
.drop-zone:hover{background:color-mix(in srgb,var(--accent-color) 18%,transparent)}
.name{max-width:100%;padding:0 5px;justify-content:flex-start}
.name span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.name svg{opacity:0;transition:opacity .16s;flex:none;color:var(--text-secondary)}
.name:hover svg,.name:focus-visible svg{opacity:.85}
@media(hover:none){.name svg{opacity:.7}}
footer{justify-content:flex-end;margin-top:20px;flex-wrap:wrap}
footer button,.empty-options button{height:37px;padding:0 16px;font-weight:500}
.muted{background:var(--wash)}
.primary{background:var(--accent-color);color:var(--accent-ink,#fff)}
.primary:hover,.danger:hover{filter:brightness(.94)}
.primary:hover{background:var(--accent-color)}
.primary svg{font-size:17px}
.danger,.danger:hover{color:#fff;background:#cb3d43}
.unlink,.error{color:color-mix(in srgb,#ea454d 83%,var(--text-primary));margin-right:auto}
.error{margin-top:9px;font-size:13px}
.dissolve{color:var(--text-secondary);line-height:1.65;overflow-wrap:anywhere}
.empty{display:flex;flex-direction:column;gap:18px;align-items:center;color:var(--text-secondary);margin:18px auto 12px}
.empty-options{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;color:var(--text-primary)}
.field,.moving{width:100%;padding:0 12px;height:42px;border-radius:11px;background:var(--wash);border:1px solid transparent}
.moving{padding:0;background:none;font-weight:500;overflow-wrap:anywhere;height:auto}
.field svg,.choice>svg{color:var(--accent-color);font-size:19px;flex:none}
.field input{flex:1;min-width:0;outline:0;color:inherit;background:none}
.field:focus-within{border-color:var(--accent-color);box-shadow:0 0 0 3px rgba(var(--accent-color-rgb),.1)}
.selection{justify-content:space-between;margin:20px 0 10px;font-weight:550}
.picker-toggle{justify-content:flex-start;width:100%;padding:9px 12px;margin:10px 0 0;background:var(--wash)}
.picker-toggle small{margin-left:auto}
.picker-toggle svg:first-child{color:var(--accent-color);font-size:18px}
.picker-toggle[aria-expanded=true] svg:last-child{transform:rotate(180deg)}
.picker-toggle + #folder-choices{margin-top:10px}
.selection small,.choice small{font-weight:400;color:var(--text-secondary);font-size:12px}
.search{height:35px;font-size:13px}
.search svg{font-size:15px;color:var(--text-secondary)}
.choices{max-height:39dvh;overflow-y:auto;margin:8px -7px 0;scrollbar-width:thin}
.choice{gap:12px;cursor:pointer;text-align:left;width:100%;padding:7px;border-radius:10px;justify-content:flex-start;overflow-wrap:anywhere}
.choice.nested{padding-left:30px}
.choice:disabled{color:var(--text-secondary);cursor:default}
.choice :deep(.site-mark){width:26px;height:26px}
.choice span,.choice small,.label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.choice small{max-width:48%}
input[type=checkbox]{width:16px;height:16px;flex:none;margin-left:auto;accent-color:var(--accent-color)}
.members{display:flex;flex-wrap:wrap;justify-content:flex-start;row-gap:12px;max-height:56dvh;overflow:auto;scrollbar-width:thin;padding:2px 2px 6px;margin:0 -5px}
.member,.pair div{display:flex;align-items:center;flex-direction:column;gap:10px;padding:8px 4px;border-radius:15px;width:33.333%;min-width:0;transition:background .16s}
.large .member{width:25%}
.members:not(:has(.member:nth-child(4))){justify-content:center}
.label{font-size:13px;max-width:100%;font-weight:500}
.member :deep(.site-mark),.pair :deep(.site-mark){width:52px;height:52px;font-size:21px;box-shadow:0 2px 6px #12284017;transition:transform .18s}
.member:hover :deep(.site-mark){transform:translateY(-2px)}
.pair{justify-content:center;gap:0;margin-bottom:14px}
.pair div{position:relative}
.pair div:first-child::after{content:'+';position:absolute;top:19px;right:-7px;color:var(--text-secondary);font-size:20px;font-weight:300}
@media(max-width:450px){section{padding:16px}footer button{padding:0 10px}.large .member{width:33.333%}.members{row-gap:8px}}
</style>
