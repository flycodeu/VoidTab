<script setup lang="ts">
import {computed, onMounted, ref} from 'vue';
import type {SiteItem} from '../../../../core/config/types';
import {PhArrowClockwise, PhCopy, PhGlobeHemisphereEast} from '@phosphor-icons/vue';
import IpInfoDetailModal from './IpInfoDetailModal.vue';
import {fetchIpInfo, readCachedIpInfo, type IpInfo} from './ipInfoData';
import ToolWidgetState from '../../components/ToolWidgetState.vue';
import {useDeferredWidgetLoad} from '../../../../shared/composables/useDeferredWidgetLoad';
import {useTileSizeContext} from '../../../../core/tiles/context';
import {useToast} from '../../../../shared/composables/useToast';

const props = defineProps<{ item: SiteItem; isEditMode: boolean }>();

const info = ref<IpInfo | null>(null);
const loading = ref(false);
const errorMessage = ref('');
const showModal = ref(false);
const rootEl = ref<HTMLElement | null>(null);

const toast = useToast();
const tileSize = useTileSizeContext();
const compact = computed(() => tileSize.value.width < 175 || tileSize.value.height < 130);
async function copyIP() {
  if (!info.value || props.isEditMode) return;
  try {
    await navigator.clipboard.writeText(info.value.ip);
    toast.success('已复制公网 IP');
  } catch { openModal(); }
}

const locationText = computed(() => {
  const parts = [info.value?.country, info.value?.city].filter(Boolean);
  return parts.join(' · ') || '未知位置';
});

const loadInfo = async (force = false) => {
  if (loading.value) return;
  loading.value = true;
  errorMessage.value = '';
  try {
    info.value = await fetchIpInfo(force);
  } catch {
    errorMessage.value = 'IP 查询暂时不可用';
  } finally {
    loading.value = false;
  }
};

const restoreCachedInfo = () => {
  const cached = readCachedIpInfo();
  if (!cached) return false;
  info.value = cached;
  loading.value = false;
  errorMessage.value = '';
  return true;
};

const openModal = () => {
  if (props.isEditMode) return;
  showModal.value = true;
  if (!info.value && !errorMessage.value) void loadInfo();
};

onMounted(() => {
  restoreCachedInfo();
});

useDeferredWidgetLoad(rootEl, () => loadInfo(false), {
  delayMs: 1800,
  idleTimeoutMs: 6000,
  metricName: 'ipInfo.initial',
});
</script>

<template>
  <div
      ref="rootEl"
      class="ip-widget w-full h-full rounded-[18px] overflow-hidden cursor-pointer select-none"
      tabindex="0" aria-label="查看公网 IP 信息"
      @keydown.enter.self.prevent="openModal" @keydown.space.self.prevent="openModal"
      @click="openModal"
  >
    <ToolWidgetState
        v-if="!errorMessage && !info"
        type="loading"
        :compact="compact"
        title="查询中"
        description="正在获取当前公网 IP"
        :icon="PhGlobeHemisphereEast"
    />

    <ToolWidgetState
        v-else-if="errorMessage && !info"
        type="error"
        :compact="compact"
        title="IP 查询失败"
        :description="errorMessage"
        actionLabel="重试"
        @action="loadInfo(true)"
    />

    <div v-else-if="info" class="address">
      <div class="ip-head">
        <PhGlobeHemisphereEast weight="duotone" class="globe"/>
        <span>{{errorMessage?'上次查询':'公网 IP'}}</span>
        <button :disabled="loading || isEditMode" title="刷新" aria-label="刷新 IP 信息" @click.stop="loadInfo(true)">
          <PhArrowClockwise :size="15" :class="{'animate-spin': loading}"/>
        </button>
      </div>
      <button class="copy" title="复制公网 IP" aria-label="复制公网 IP" :disabled="isEditMode" @click.stop="copyIP">
        <strong>{{info.ip}}</strong><PhCopy :size="15"/>
      </button>
      <small>{{errorMessage || locationText}}</small>
      <small class="isp">{{info.isp || info.asn}}</small>
    </div>

    <Teleport to="body">
      <IpInfoDetailModal
          v-if="showModal"
          :show="showModal"
          :info="info"
          :loading="loading"
          :error-message="errorMessage"
          @close="showModal = false"
          @refresh="loadInfo(true)"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.ip-widget{container-type:size;min-width:0;color:white;background:radial-gradient(ellipse at 100% 0,#206575,#15304b 60%,#132034)}
.address{height:100%;padding:8%;display:flex;flex-direction:column;justify-content:center;gap:6%;text-align:left}
.ip-head,.copy{display:flex;align-items:center;gap:6px;max-width:100%;color:white}
.ip-head{font-size:12px}.globe{color:#85e5de;font-size:24px}.ip-head button{margin-left:auto;padding:4px}
.copy strong{font:600 clamp(13px,9cqw,25px)/1.25 ui-monospace,monospace;min-width:0;overflow:hidden;text-overflow:ellipsis}
.copy svg{flex:none}
.copy:hover,.ip-head button:hover{color:#85e5de}
small{font-size:12px;line-height:1.3;white-space:nowrap;color:#cce0ed;overflow:hidden;text-overflow:ellipsis}
@container (max-height:125px) and (min-width:130px){
 .address{padding:6px 10px;gap:4px}
 .ip-head{position:absolute;right:6px;top:50%;transform:translateY(-50%)}
 .ip-head span,.globe,.isp{display:none}
 .copy,small{max-width:calc(100% - 24px)}
 .copy strong{font-size:clamp(12px,7.5cqw,17px)}
}
@container (max-width:129px){
 .copy,.ip-head button,.isp{display:none}
 .address,.ip-head{align-items:center;flex-direction:column;justify-content:center}
 .globe{font-size:30px}small{max-width:100%}
}
@container (max-height:115px) and (max-width:129px){small{display:none}}
@container (max-height:105px){
  .ip-widget :deep(.tool-state--error){flex-direction:row;gap:6px;padding:4px}
  .ip-widget :deep(.tool-state--error .tool-state__icon){display:none}
}
@container (max-height:105px) and (max-width:130px){
  .ip-widget :deep(.tool-state--error .tool-state__copy){display:none}
}
</style>
