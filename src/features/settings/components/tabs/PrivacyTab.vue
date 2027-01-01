<script setup lang="ts">
import {defineAsyncComponent, ref} from 'vue';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {useHistoryStore} from '../../../../stores/useHistoryStore';
import {
  PhClockCounterClockwise,
  PhLock,
  PhShieldCheck,
  PhTrash,
} from '@phosphor-icons/vue';
import AccountTransfer from '../AccountTransfer.vue';
import ConfirmDialog from '../../../../shared/ui/dialogs/ConfirmDialog.vue';
import {useToast} from '../../../../shared/composables/useToast';

const store = useConfigStore();
const historyStore = useHistoryStore();
const toast = useToast();
const AccountNotes = defineAsyncComponent(() => import('../../../../shared/ui/dialogs/AccountNotes.vue'));
const showNotes = ref(false);
const showClearConfirm = ref(false);
const emit = defineEmits<{ (e: 'openPrivacyVault'): void }>();


const clearUsageRecords = async () => {
  await historyStore.clearAll();
  showClearConfirm.value = false;
  toast.success('VoidTab 使用记录已清空');
};
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <div class="pref-line">
        <h3 class="pref-heading section-heading"><PhLock weight="duotone"/>隐私空间</h3>
        <button class="pref-button primary" @click="emit('openPrivacyVault')">打开</button>
      </div>
    </section>
    <section class="pref-block">
      <div class="pref-line">
        <h3 class="pref-heading section-heading"><PhShieldCheck weight="duotone"/>账号与密码</h3>
        <button class="pref-button" @click="showNotes = true">管理</button>
      </div>
      <AccountTransfer/>
      <AccountNotes v-if="showNotes" @close="showNotes = false"/>
    </section>
    <section class="pref-block">
      <label class="pref-line">
        <span class="pref-heading section-heading"><PhClockCounterClockwise weight="duotone"/>VoidTab 使用记录</span>
        <input class="pref-switch" type="checkbox" v-model="store.config.theme.enableHistory" @change="store.saveConfig()"/>
      </label>
      <div class="pref-line">
        <span>本机记录</span>
        <button class="pref-button danger" @click="showClearConfirm = true"><PhTrash/>清空记录</button>
      </div>
    </section>
    <section class="pref-block">
      <h3 class="pref-heading section-heading"><PhShieldCheck weight="duotone"/>数据与权限</h3>
      <p class="pref-note">复制密码后，30 秒时核对剪贴板。内容已变化或无法读取时跳过清除。</p>
    </section>
    <ConfirmDialog
        :show="showClearConfirm"
        title="清空 VoidTab 使用记录？"
        :message="['这只会删除 VoidTab 内部记录的搜索、跳转和 AI 使用记录。', '不会影响分组、站点、组件、主题或浏览器历史。']"
        confirmText="确认清空"
        cancelText="取消"
        :danger="true"
        @cancel="showClearConfirm = false"
        @confirm="clearUsageRecords"
    >
      <template #icon>
        <PhTrash :size="32" weight="duotone"/>
      </template>
    </ConfirmDialog>
  </div>
</template>
