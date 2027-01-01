<script setup lang="ts">
import {onMounted, ref} from 'vue';
import IpInfoDetailModal from '../widgets/builtins/ip-info/IpInfoDetailModal.vue';
import {fetchIpInfo, type IpInfo} from '../widgets/builtins/ip-info/ipInfoData';

const emit = defineEmits<{close: []}>();
const info = ref<IpInfo | null>(null);
const loading = ref(false);
const errorMessage = ref('');
const refresh = async (force: boolean) => {
  if (loading.value) return;
  loading.value = true;
  errorMessage.value = '';
  try {
    info.value = await fetchIpInfo(force);
  } catch {
    errorMessage.value = '无法查询公网地址，请检查网络后重试。';
  } finally {
    loading.value = false;
  }
};
onMounted(() => refresh(false));
</script>

<template>
  <IpInfoDetailModal show :info="info" :loading="loading" :error-message="errorMessage"
                     @refresh="refresh(true)" @close="emit('close')"/>
</template>
