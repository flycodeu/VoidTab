<script setup lang="ts">
import {computed, onMounted, ref, watch} from 'vue';
import {PhCheck, PhImages, PhUploadSimple} from '@phosphor-icons/vue';
import {wallpapers, type ImageChoice} from '../../core/wallpaper/catalog';
import {wallpaperStorage} from '../../core/wallpaper/storage';
import {useConfigStore} from '../../stores/useConfigStore';
import PhotoPreview from '../../features/widgets/builtins/photo-wall/PhotoPreview.vue';

const props = defineProps<{picker?: boolean; current?: string}>();
const emit = defineEmits<{choose: [choice: ImageChoice]; upload: []}>();
const store = useConfigStore();
const category = ref('精选');
const limit = ref(9);
const local = ref<string[]>([]);
const failed = ref(false);
const sections = computed(() => ['精选', '风景', '人像', '动漫', '本机', ...(props.picker ? [] : ['照片墙'])]);
const presets = computed(() => wallpapers.filter(p => category.value === '精选' || p.category === category.value));
const photos = computed(() => {
  const albums = store.config.runtime.photo.widgets;
  return store.config.layout.flatMap(g => g.tiles.flatMap(tile => albums[tile.id]?.items ?? []));
});
const uploads = ref<{key:string; src:string}[]>([]);
watch(category, () => {limit.value = 9});
watch([category,limit,local], async ([section,count,keys], _, onCleanup) => {
  uploads.value = [];
  if (section !== '本机') return;
  let active = true;
  const urls: string[] = [];
  onCleanup(() => {
    active = false;
    urls.forEach(url => URL.revokeObjectURL(url));
  });
  const records = await Promise.all(keys.slice(0,count).map(key => wallpaperStorage.get(key).catch(() => undefined)));
  if (active) uploads.value = records.flatMap(record => {
    if (!record?.blob) return [];
    const src = URL.createObjectURL(record.blob);
    urls.push(src);
    return [{key:record.key,src}];
  });
});
async function refresh() {
  try {
    local.value = await wallpaperStorage.imageKeys();
    failed.value = false;
  } catch {
    failed.value = true;
  }
}
watch(() => props.current, value => {
  if (value?.startsWith('idb:') && !local.value.includes(value.slice(4))) {
    category.value = '本机';
    void refresh();
  }
});
onMounted(() => {
  if (props.current?.startsWith('idb:')) category.value = '本机';
  void refresh();
});
</script>

<template>
  <div class="library">
    <div class="filters" aria-label="壁纸分类" role="group">
      <button type="button" v-for="label in sections" :key="label" :aria-pressed="category===label" @click="category=label">{{label}}</button>
    </div>
    <div class="collection">
      <button class="scene" type="button" v-for="item in presets" :key="item.url" :aria-pressed="current===item.url"
              @click="emit('choose',{source:'builtin',url:item.url})">
        <img :src="item.thumbnail" loading="lazy" alt=""/>
        <span>{{item.title}}</span><i v-if="current===item.url"><PhCheck weight="bold"/></i>
      </button>
      <template v-if="category==='本机'">
        <button v-for="(file,index) in uploads" type="button" class="scene" :key="file.key"
                :aria-label="'本机图片 ' + (index+1)" :aria-pressed="current==='idb:'+file.key"
                @click="emit('choose',{source:'upload',key:file.key})">
          <img :src="file.src" alt="" loading="lazy"/><i v-if="current==='idb:'+file.key"><PhCheck weight="bold"/></i>
        </button>
      </template>
      <template v-if="category==='照片墙'">
        <button v-for="(photo,index) in photos.slice(0,limit)" :key="photo.id" type="button" class="scene"
                :aria-label="'使用照片墙图片 ' + (index+1)" @click="emit('choose',{source:'photo',photo})">
          <PhotoPreview :photo="photo"/>
        </button>
        <p v-if="!photos.length"><PhImages :size="22"/>暂无照片，可在照片墙卡片中添加。</p>
      </template>
      <button v-if="category!=='照片墙'" type="button" class="upload" @click="emit('upload')">
        <PhUploadSimple :size="21"/>{{picker ? '上传照片' : '上传壁纸'}}
      </button>
    </div>
    <p v-if="category==='本机' && failed" role="alert">无法读取本机图片</p>
    <button v-if="category==='本机' ? local.length>limit : category==='照片墙' && photos.length>limit"
            class="more" type="button" @click="limit+=9">显示更多图片</button>
  </div>
</template>

<style scoped>
.library {container-type:inline-size; min-width:0; width:100%; font-size:13px; color:var(--settings-text)}
.filters {display:flex; flex-wrap:wrap; gap:5px; margin:0 0 14px}
button {border:0; background:none; color:inherit; font:inherit; cursor:pointer}
.filters button,.more {padding:6px 11px; border-radius:9px; color:var(--settings-text-secondary)}
.filters button:hover,.more:hover {background:rgba(var(--accent-color-rgb),.06)}
.filters button[aria-pressed=true] {font-weight:600; color:color-mix(in srgb,var(--accent-color) 70%,var(--settings-text)); background:rgba(var(--accent-color-rgb),.13)}
.collection {display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:11px; padding:3px}
.collection button {aspect-ratio:1.68; position:relative; border-radius:13px; padding:0; overflow:hidden}
.scene {background:var(--settings-input-bg); box-shadow:inset 0 0 0 1px #7990a529}
.scene img {width:100%;height:100%;object-fit:cover; transition:transform .2s ease; display:block}
.scene:hover img {transform:scale(1.045)}
.scene span {position:absolute; inset:auto 0 0; padding:22px 9px 7px; color:white; font-size:12px; text-align:left; background:linear-gradient(transparent, #0a1624a6)}
.scene[aria-pressed=true] {outline:2px solid var(--accent-color); outline-offset:2px}
.scene i {position:absolute; top:7px; right:7px; display:grid; place-items:center; width:21px; height:21px; border-radius:50%; color:white; background:var(--accent-color)}
button.upload,p {display:flex;align-items:center;justify-content:center;gap:7px;color:var(--settings-text-secondary)}
button.upload {flex-direction:column;border:1px dashed rgba(var(--accent-color-rgb),.42);background:rgba(var(--accent-color-rgb),.045)}
button.upload:hover {background:rgba(var(--accent-color-rgb),.11)}
p {grid-column:1/-1; padding:22px 0}
@container (max-width:410px) {.collection{grid-template-columns:repeat(2,minmax(0,1fr))}.filters button{padding:6px 8px}}
@media(prefers-reduced-motion:reduce){.scene img{transition:none}}
</style>
