<script setup lang="ts">
import {computed, nextTick, ref, watch} from 'vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useDebouncedFavicon} from '../../composables/icon/useDebouncedFavicon';
import {getSiteNameFromUrl} from '../../utils/url';
import {siteInitials,getSiteBrandPreset} from '../../utils/brandIcons';
import {normalizeShortcutUrl, parseShortcutList, type SiteSubmission,type Draft,type IconMode} from './siteDraft';
import SiteDialogForm from './SiteDialogForm.vue';

const props=defineProps<{
  show:boolean;isEdit:boolean;initialData?:Partial<Draft>;
  groupId:string;folderId?:string;
}>();
const emit=defineEmits<{close:[];submit:[data:SiteSubmission]}>();
const store=useConfigStore();
const form=ref<Draft>({title:'',url:'',iconType:'auto',iconValue:'',icon:'',bgColor:'#4978ca',remark:''});
const mode=ref<IconMode>('auto');
const batch=ref(false);
const list=ref('');
const destination=ref(props.groupId);
const folder=ref(props.isEdit?'':props.folderId || '');
const group=computed(()=>store.config.layout.find(g=>g.id===destination.value));
const parsed=computed(()=>parseShortcutList(list.value));
const notice=ref('');
const error=ref('');
const reset=ref(0);
let lastSuggestion='';
const url=computed(()=>normalizeShortcutUrl(form.value.url || ''));
const brand=computed(()=>getSiteBrandPreset({url:url.value}));
const lookup=computed(()=>props.show && !batch.value && mode.value==='auto' && !brand.value?.svg && /^https?:/.test(url.value)?url.value:'');
const {faviconUrl,isFetching,refresh}=useDebouncedFavicon(lookup,480,{runtime:computed(()=>store.config.runtime)});

const savedText=ref('');
const savedSymbol=ref('');
const replaceOriginal=ref(false);
let request=0;
function initializeForm(){
  request++;
  savedText.value='';
  savedSymbol.value='';
  replaceOriginal.value=false;
  notice.value='';
  const data=props.isEdit ? props.initialData : undefined;
  lastSuggestion='';
  form.value={title:data?.title || '',url:data?.url || '',iconType:data?.iconType || 'auto',
    iconValue:data?.iconValue || '',icon:data?.icon || '',bgColor:data?.bgColor || '#4978ca',remark:data?.remark || ''};
  mode.value=form.value.iconType==='icon'||form.value.iconType==='text'?form.value.iconType:'auto';
  if(mode.value==='auto' && /^data:image\//i.test(form.value.iconValue || form.value.icon)){
    mode.value='image';
    form.value.icon=form.value.iconValue || form.value.icon;
  }
  error.value='';
  list.value='';
  reset.value++;
}
watch(() => [props.show, props.isEdit, props.initialData], () => {
  if(props.show)initializeForm();
},{immediate: true});
watch(destination,()=>{folder.value=''});
watch(url, next=>{
  request++;
  replaceOriginal.value=false;
  const draft=form.value;
  if(draft.title && draft.title!==lastSuggestion) return;
  lastSuggestion=getSiteNameFromUrl(next);
  draft.title=lastSuggestion;
});
watch([batch,mode],()=>{error.value=''});
function draftFor(kind:IconMode): Draft {
  const data=form.value;
  const same=props.isEdit && !replaceOriginal.value && url.value===normalizeShortcutUrl(props.initialData?.url || '');
  const original=same && props.initialData?.iconType==='auto' && !/^data:image\//i.test(props.initialData.icon || '') ? props.initialData.icon : '';
  const originalValue=same && props.initialData?.iconType==='auto' && !/^data:image\//i.test(props.initialData.iconValue || '')
      ? props.initialData.iconValue : '';
  const text=mode.value==='text'?data.iconValue:savedText.value;
  const symbol=mode.value==='icon'?data.iconValue:savedSymbol.value;
  return {...data,url:url.value,title:data.title.trim() || getSiteNameFromUrl(url.value) || url.value,
    iconType:kind==='image'?'auto':kind,icon:kind==='image'?(data.icon.startsWith('data:image/')?data.icon:''):kind==='auto'?original || '':'',
    iconValue:kind==='text'?text.trim().slice(0,4) || siteInitials(data.title,url.value):
      kind==='icon'?symbol || 'Globe':kind==='auto'?originalValue || '':''};
}
const samples=computed(()=>({
  auto:draftFor('auto'), text:draftFor('text'), icon:draftFor('icon'), image:draftFor('image'),
}));
const preview=computed(()=>samples.value[mode.value]);
function changeMode(next:IconMode){
  if(mode.value===next)return;
  request++;
  notice.value='';
  if(mode.value==='text')savedText.value=form.value.iconValue;
  if(mode.value==='icon')savedSymbol.value=form.value.iconValue;
  mode.value=next;
  form.value.iconValue=next==='text'?savedText.value:next==='icon'?savedSymbol.value:'';
}
async function fetchIcon(){
  if(!/^https?:/.test(url.value)){error.value='请输入有效的网站地址';return;}
  changeMode('auto');
  const ticket=++request;
  error.value=notice.value='';
  await nextTick();
  if(ticket!==request || !props.show)return;
  if(!brand.value?.svg)await refresh(true,true);
  if(ticket!==request || !props.show || batch.value)return;
  if(brand.value?.svg || faviconUrl.value){
    replaceOriginal.value=true;
    notice.value='已获取网站图标';
  }else{
    notice.value='暂未获取到图标，可选择文字或上传图片';
  }
}
function submit(keepOpen:boolean){
  const target=group.value;
  if(!target || (!props.isEdit && folder.value && !target.folders?.some(f=>f.id===folder.value))){
    error.value='目标已变更，请重新选择分组或文件夹';return;
  }
  if(batch.value && parsed.value.errors.length){
    error.value='请检查第 '+parsed.value.errors.join('、')+' 行的网址';return;
  }
  const sites=batch.value?parsed.value.sites:[preview.value];
  if(!sites.length || sites.some(s=>!s.url)){error.value='请输入有效网址';return;}
  if(!batch.value && mode.value==='image' && !preview.value.icon){
    error.value='请先选择图片';return;
  }
  emit('submit',{sites,groupId:target.id,folderId:folder.value || undefined,keepOpen});
  if(keepOpen){
    initializeForm();
    notice.value='已添加 '+sites.length+' 个网站';
  }
}
</script>

<template>
  <SiteDialogForm v-model="form" v-model:list="list" v-model:batch="batch" v-model:destination="destination"
     v-model:folder="folder" :show="show" :is-edit="isEdit" :reset="reset" :target="group" :groups="store.config.layout"
     :mode="mode" :samples="samples" @fetch-icon="fetchIcon" :favicon="faviconUrl" :fetching="isFetching" :count="parsed.sites.length"
     :notice="notice" :error="error" @change-mode="changeMode" @close="emit('close')" @submit="submit"
     @input="error='';notice=''"/>
</template>
