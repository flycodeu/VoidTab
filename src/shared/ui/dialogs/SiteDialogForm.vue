<script setup lang="ts">
import {computed,nextTick,ref,watch} from 'vue';
import {PhCheck,PhFolder,PhGlobe,PhLink,PhListPlus,PhPlus,PhSpinner,PhTextT,PhUploadSimple,PhX} from '@phosphor-icons/vue';
import type {Workspace} from '../../../core/tiles/contracts';
import {useFocusTrap} from '../../composables/useFocusTrap';
import {useEscapeClose} from '../../composables/useEscapeClose';
import {resolvePhosphorIcon} from '../../icons/lazyPhosphorIcon';
import {getDirectIconFallbackUrl} from '../../utils/icon';
import {siteInitials} from '../../utils/brandIcons';
import SiteIcon from '../../../features/home/components/SiteIcon.vue';
import {readShortcutImage,type Draft,type IconMode} from './siteDraft';

const props=defineProps<{
  show:boolean;isEdit:boolean;groups:Workspace[];target?:Workspace;mode:IconMode;samples:Record<IconMode,Draft>;
  favicon:string;fetching:boolean;count:number;reset:number;notice:string;error:string;
}>();
const emit=defineEmits<{close:[];submit:[keepOpen:boolean];changeMode:[mode:IconMode];input:[];fetchIcon:[]}>();
const form=defineModel<Draft>({required:true});
const destination=defineModel<string>('destination',{required:true});
const folder=defineModel<string>('folder',{required:true});
const batch=defineModel<boolean>('batch',{required:true});
const list=defineModel<string>('list',{required:true});
const el=ref<HTMLElement | null>(null);
const field=ref<HTMLElement>();
const fileInput=ref<HTMLInputElement>();
const imageError=ref('');
const reading=ref(false);
const remarkOpen=ref(!!form.value.remark);
const active=computed(()=>props.show);
useFocusTrap(el,active);
useEscapeClose(active,()=>emit('close'));
const tabs=[
  {id:'auto',label:'网站图标'},{id:'text',label:'文字图标'},
  {id:'icon',label:'图标库'},{id:'image',label:'上传图片'},
] as const;
const preview=computed(()=>props.samples[props.mode]);
function tabLabel(mode:IconMode,label:string) {
  if(mode!=='image' || !props.samples.image.icon)return label;
  return props.mode==='image'?'更换图片':'已传图片';
}
function choose(mode:IconMode) {
  imageError.value='';
  if(mode==='image' && (!props.samples.image.icon || props.mode==='image'))fileInput.value?.click();
  else emit('changeMode',mode);
}
const icons=['Globe','Star','Heart','House','Cloud','Code','Bookmarks','Briefcase','MusicNote','GameController'];
const colors=['#4978ca','#7256c0','#aa5190','#b95348','#c36a23','#438340','#27806e','#247a96','#354056'];
const autoUrl=computed(()=>{
  const {icon,iconValue,url}=props.samples.auto;
  return getDirectIconFallbackUrl(icon,iconValue,url) || props.favicon;
});
const initials=computed(()=>siteInitials(props.samples.auto.title,props.samples.auto.url));
watch([()=>props.reset,batch],()=>{
  remarkOpen.value=!!form.value.remark;
  imageError.value='';
  void nextTick(()=>{
    const input=field.value;
    input?.focus();
    if (props.isEdit && input instanceof HTMLInputElement) {
      input.setSelectionRange(0,0);
      input.scrollLeft=0;
    }
  });
},{immediate:true});
async function upload(){
  const input=fileInput.value;
  const file=input?.files?.[0];
  if(!file || !input)return;
  input.value='';
  reading.value=true;
  imageError.value='';
  const draft=form.value;
  try{
    const icon=await readShortcutImage(file);
    if(form.value!==draft)return;
    form.value.icon=icon;
    emit('changeMode','image');
  }
  catch(e){imageError.value=e instanceof Error && e.name==='Error'?e.message:'图片无法读取，请换一张'}
  finally{reading.value=false}
}
</script>

<template>
  <div v-if="show" class="shade" data-modal="1" @click.self="emit('close')" @wheel.stop>
    <form ref="el" role="dialog" aria-modal="true" aria-labelledby="site-title" tabindex="-1"
          @submit.prevent="!reading && emit('submit',false)" @input="emit('input')">
      <header>
        <h2 id="site-title">{{isEdit?'编辑图标':batch?'批量添加':'添加网站'}}</h2>
        <button v-if="!isEdit" type="button" class="quiet" @click="batch=!batch"><PhListPlus/>{{batch?'单个添加':'批量添加'}}</button>
        <button type="button" class="close" aria-label="关闭" @click="emit('close')"><PhX/></button>
      </header>
      <div v-if="!isEdit" class="targets">
        <PhFolder weight="duotone"/>
        <select v-model="destination" aria-label="目标分组">
          <option v-for="g in groups" :key="g.id" :value="g.id">{{g.title}}</option>
        </select>
        <select v-if="target?.folders?.length || folder" v-model="folder" aria-label="目标文件夹">
          <option value="">分组首页</option>
          <option v-for="f in target?.folders" :key="f.id" :value="f.id">{{f.title}}</option>
        </select>
      </div>
      <label v-if="batch">每行一个网址，名称可写在空格后
        <textarea ref="field" v-model="list" rows="7" placeholder="https://github.com GitHub&#10;https://www.figma.com Figma"/>
        <small>共 {{count}} 个网站</small>
      </label>
      <template v-else>
        <div class="fields">
          <div>
            <label for="site-url">网址</label>
            <div class="line">
              <PhLink/>
              <input id="site-url" ref="field" v-model="form.url" inputmode="url" autocomplete="off" placeholder="https://example.com"/>
              <button type="button" :disabled="reading || fetching || !form.url.trim()" @click="emit('fetchIcon')">
                <PhSpinner v-if="fetching" class="animate-spin"/>{{fetching?'获取中':'获取图标'}}
              </button>
            </div>
          </div>
          <label>名称<span class="line"><PhTextT/><input v-model="form.title" placeholder="根据网址自动填写" maxlength="128"/></span></label>
        </div>
        <div class="visual">
          <input ref="fileInput" type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" @change="upload"/>
          <div class="tabs" role="group" aria-label="图标样式">
            <button v-for="tab in tabs" :key="tab.id" type="button" :aria-pressed="mode===tab.id"
                    :aria-label="tabLabel(tab.id,tab.label)" :disabled="reading" @click="choose(tab.id)">
              <span class="sample">
                <span v-if="tab.id==='image' && !samples.image.icon" class="upload">
                  <PhSpinner v-if="reading" class="animate-spin"/><PhUploadSimple v-else/>
                </span>
                <span v-else-if="tab.id==='auto' && !samples.auto.url" class="upload"><PhGlobe/></span>
                <SiteIcon v-else :item="{id:'draft-'+tab.id,...samples[tab.id]}" :size="50" :radius="14"
                  :text="tab.id==='text'?samples.text.iconValue:initials" :text-font-size="21"
                  :is-auto="samples[tab.id].iconType==='auto'"
                  :auto-icon-url="tab.id==='auto'?autoUrl:samples[tab.id].icon"/>
                <span v-if="mode===tab.id" class="check"><PhCheck weight="bold"/></span>
              </span>
              {{tabLabel(tab.id,tab.label)}}
            </button>
          </div>
          <small v-if="imageError" role="alert">{{imageError}}</small>
        </div>
        <template v-if="mode==='text' || mode==='icon'">
          <label class="inline-field" v-if="mode==='text'">图标文字<input v-model="form.iconValue" aria-label="图标文字" :placeholder="initials || '最多四个字'" maxlength="4"/></label>
          <template v-else>
            <div class="choices">
              <button v-for="icon in icons" :key="icon" :aria-label="icon" type="button" :aria-pressed="preview.iconValue===icon" @click="form.iconValue=icon">
                <component :is="resolvePhosphorIcon(icon)" weight="duotone"/>
              </button>
            </div>
            <input v-model="form.iconValue" aria-label="图标名称" placeholder="Phosphor 图标名称"/>
          </template>
          <div class="choices palette" role="group" aria-label="图标颜色">
            <button type="button" v-for="color in colors" :key="color" :style="{background:color}" class="swatch"
              :aria-pressed="form.bgColor===color" :aria-label="'颜色 '+color" @click="form.bgColor=color"/>
            <input type="color" v-model="form.bgColor" aria-label="自定义颜色"/>
          </div>
        </template>
        <button type="button" v-if="!remarkOpen" class="quiet" @click="remarkOpen=true"><PhPlus/>添加备注</button>
        <label v-else>备注<textarea v-model="form.remark" rows="2"/></label>
      </template>
      <small v-if="error" role="alert">{{error}}</small>
      <small v-else-if="notice" role="status">{{notice}}</small>
      <footer>
        <button v-if="!isEdit && !batch" type="button" :disabled="reading" @click="emit('submit',true)">保存并继续</button>
        <button v-else type="button" @click="emit('close')">取消</button>
        <button class="primary" type="submit" :disabled="reading">{{isEdit?'保存更改':batch?'批量保存':'添加网站'}}</button>
      </footer>
    </form>
  </div>
</template>
<style scoped>
.shade{position:fixed;inset:0;display:grid;place-items:center;z-index:9999;background:#06162c48;backdrop-filter:blur(9px)}
form{--field:color-mix(in srgb,var(--settings-text) 6%,var(--settings-panel));outline:none;display:flex;flex-direction:column;gap:18px;
  background:var(--settings-panel);color:var(--settings-text);width:min(502px,calc(100% - 24px));padding:24px;overflow:auto;
  max-height:92dvh;overscroll-behavior:contain;border-radius:23px;font-size:14px;box-shadow:0 24px 68px #02152936;scrollbar-width:thin}
header,.targets,footer,button,.choices{display:flex;align-items:center;gap:9px}
form>*{flex-shrink:0}
h2{font-size:19px;font-weight:650;flex:1}
label{display:grid;gap:7px;min-width:0;font-size:13px;font-weight:500}
input:not([type=file],[type=color]),select,textarea,button{background:var(--field);padding:10px 13px;border-radius:11px;min-width:0;font-size:14px;font-weight:400}
select{flex:1;color:inherit}
option{background:var(--settings-panel);color:var(--settings-text)}
textarea{resize:vertical}
button{justify-content:center;gap:6px;font-weight:500}
button svg,.targets svg{font-size:18px;flex:none}
button:hover{filter:brightness(.94)}
button.quiet{background:transparent;width:fit-content;padding:3px 0;font-size:13px;color:var(--settings-text-secondary)}
button.quiet:hover{color:var(--settings-text)}
.close{border-radius:50%;padding:8px}
.fields{display:grid;gap:14px}
.fields label[for]{margin-bottom:7px}
.line{display:flex;min-width:0;align-items:center;background:var(--field);padding-left:13px;border-radius:12px;gap:9px}
.line>svg{flex:none;color:var(--settings-text-secondary);font-size:16px}
.line input:not([type=file],[type=color]){flex:1;background:none;padding:12px 0}
.line input:focus-visible{outline:none}
.line:focus-within{box-shadow:0 0 0 2px var(--accent-color)}
.line button{margin:4px;background:var(--settings-panel);color:var(--settings-text);padding:8px 12px;border-radius:9px;font-size:13px;white-space:nowrap}
button:disabled{opacity:.6;cursor:default}
.visual{border-top:1px solid var(--settings-border-soft);padding-top:18px}
.tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.tabs button{flex-direction:column;background:none;font-size:12px;gap:10px;padding:10px 0;border-radius:15px;color:var(--settings-text-secondary)}
.tabs button:hover{background:var(--field)}
.tabs button[aria-pressed=true]{color:var(--settings-text);background:color-mix(in srgb,var(--accent-color) 9%,transparent)}
.sample,.upload{position:relative;display:grid;width:50px;height:50px;place-items:center;border-radius:14px}
.upload{border:1px dashed var(--settings-text-secondary);color:var(--settings-text-secondary)}
.upload svg{font-size:23px}
.check{position:absolute;right:-5px;bottom:-4px;display:grid;place-items:center;border-radius:50%;height:20px;width:20px;color:var(--accent-ink,#fff);background:var(--accent-color);border:2px solid var(--settings-panel)}
.check svg{font-size:11px}
.inline-field{grid-template-columns:auto minmax(0,1fr);align-items:center;gap:12px}
.choices{gap:5px;justify-content:space-between;flex-wrap:wrap}
.choices button,input[type=color]{padding:5px;border-radius:8px;min-width:24px;height:28px;width:28px}
.choices.palette{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));justify-items:center;gap:4px}
.palette .swatch{width:23px;height:23px;min-width:23px;border-radius:50%}
.palette input[type=color]{padding:4px;background:conic-gradient(#ff5555,gold,#35c271,#2196f3,#914bd6,#ff5555);border-radius:50%;cursor:pointer}
.palette input::-webkit-color-swatch-wrapper{padding:0}
.palette input::-webkit-color-swatch{border:none;border-radius:50%}
.choices [aria-pressed=true]{outline:2px solid var(--accent-color);outline-offset:2px}
input:focus-visible,textarea:focus-visible,select:focus-visible,button:focus-visible{outline:2px solid var(--accent-color);outline-offset:1px}
footer{justify-content:flex-end;border-top:1px solid var(--settings-border-soft);padding-top:17px}
.primary{min-width:112px;background:var(--accent-color);color:var(--accent-ink,#fff)}
small{font-size:13px;color:var(--settings-text-secondary)}
[role=alert]{color:color-mix(in srgb,#ef4444 80%,currentColor)}
@media(max-width:370px){
  .choices.palette{gap:2px}
  .choices.palette .swatch{height:19px;width:19px;min-width:19px}
  .choices.palette input[type=color]{min-width:23px;width:23px;height:23px}
  .choices.palette [aria-pressed=true]{outline-offset:1px}
}
@media(max-width:410px){form{padding:17px;gap:14px}.tabs{gap:3px}.line{padding-left:8px;gap:5px}.line button{padding:8px}.choices{justify-content:flex-start}}
</style>
