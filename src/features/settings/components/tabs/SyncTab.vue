<script setup lang="ts">
import {computed, ref} from 'vue';
import {useConfigStore} from '../../../../stores/useConfigStore.ts';
import type {WebDavProfile} from '../../../../core/sync';
import {
  PhCloudArrowUp, PhCloud, PhFolderSimple, PhGlobe, PhLock, PhUser, PhFile,
  PhCloudArrowDown,
  PhWarning,
  PhSpinner,
  PhCheck,
  PhLightning,
  PhInfo,
  PhTrash,
} from '@phosphor-icons/vue';

import AccountTransfer from '../AccountTransfer.vue';
import ConfirmDialog from '../../../../shared/ui/dialogs/ConfirmDialog.vue';
import SyncConflictDialog from '../SyncConflictDialog.vue';
import {useToast} from '../../../../shared/composables/useToast';

const store = useConfigStore();
const toast = useToast();

/** provider 收窄 */
const isWebdav = computed(() => store.config.sync?.provider === 'webdav');
const webdavProfile = computed(() => (isWebdav.value ? (store.config.sync as WebDavProfile) : null));

function configureWebdav() {
  if (isWebdav.value) return;
  store.config.sync = {
    ...store.config.sync,
    provider: 'webdav', enabled: false, autoSync: false, url: '', username: '', password: '',
    folder: 'voidtab', filename: 'voidtab-backup.json',
  };
  void store.saveConfig();
}

/** 基础字段 v-model 代理 */
const syncEnabled = computed({
  get: () => (store.config.sync as any)?.enabled ?? false,
  set: (v: boolean) => {
    (store.config.sync as any).enabled = v;
  }
});
const syncAuto = computed({
  get: () => (store.config.sync as any)?.autoSync ?? false,
  set: (v: boolean) => {
    (store.config.sync as any).autoSync = v;
  }
});

const syncCustomTiles = computed({
  get: () => (store.config.sync as any)?.syncCustomTiles === true,
  set: (v: boolean) => {
    (store.config.sync as any).syncCustomTiles = v;
  }
});

const intervalMinutesProxy = computed({
  get() {
    const v = (store.config.sync as any)?.intervalMinutes;
    return Number(v ?? 10);
  },
  set(v: number) {
    (store.config.sync as any).intervalMinutes = Number(v);
  }
});

const webdavFolder = computed({
  get: () => webdavProfile.value?.folder ?? '',
  set: (v: string) => {
    if (webdavProfile.value) webdavProfile.value.folder = v;
  }
});
const webdavFilename = computed({
  get: () => webdavProfile.value?.filename ?? '',
  set: (v: string) => {
    if (webdavProfile.value) webdavProfile.value.filename = v;
  }
});
const webdavUrl = computed({
  get: () => webdavProfile.value?.url ?? '',
  set: (v: string) => {
    if (webdavProfile.value) webdavProfile.value.url = v;
  }
});
const webdavUsername = computed({
  get: () => webdavProfile.value?.username ?? '',
  set: (v: string) => {
    if (webdavProfile.value) webdavProfile.value.username = v;
  }
});
const webdavPassword = computed({
  get: () => webdavProfile.value?.password ?? '',
  set: (v: string) => {
    if (webdavProfile.value) webdavProfile.value.password = v;
  }
});

/** 状态管理 */
const isTesting = ref(false);
const isUploading = ref(false);
const isDownloading = ref(false);
const testResult = ref<{ success: boolean; msg: string } | null>(null);

const showRestoreConfirm = ref(false);
const showV6SyncConfirm = ref(false);
const upgradeBusy = ref(false);
const uploadAfterV6Confirm = ref(false);
const recoveryBusyId = ref('');

/** 操作结果提示状态 */
const opResult = ref<{ success: boolean; msg: string } | null>(null);

/** 新增：说明折叠 */
const showRemoteHelp = ref(false);

/** 冲突状态 */
const conflictState = computed(() => store.syncConflictState);
const conflictSnapshot = computed(() => store.syncConflictSnapshot);
const hasConflict = computed(() =>
  conflictState.value === 'detected' || conflictState.value === 'pending'
);
const showConflictDialog = ref(false);
const conflictResolving = computed(() => conflictState.value === 'resolving');
const recoveryRecords = computed(() => store.config.sync.recoveryRecords || []);
const v6SyncConfirmationPending = computed(() => isWebdav.value
    && syncEnabled.value
    && store.config.sync.syncSchemaChannel !== 'v6');

const openConflictDialog = () => { showConflictDialog.value = true; };

const handleKeepLocal = async () => {
  const res = await store.resolveKeepLocal();
  if (res.success) {
    showConflictDialog.value = false;
    toast.success(res.msg);
  } else {
    toast.error(res.msg);
  }
};

const handleUseRemote = async () => {
  const res = await store.resolveUseRemote();
  if (res.success) {
    showConflictDialog.value = false;
    toast.success(res.msg);
  } else {
    toast.error(res.msg);
  }
};

const handlePostpone = () => {
  store.resolvePostpone();
  showConflictDialog.value = false;
};

const handleExportLocal = () => {
  try {
    const data = JSON.stringify(store.config, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voidtab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    toast.info('请前往「数据」标签页导出备份');
  }
};

const sensitiveSyncFields = ['AI Key', 'WebDAV 密码', 'JWT 临时 Token'];
const webdavExamples = [
  {name: '坚果云', url: 'https://dav.jianguoyun.com/dav/', note: '使用账号邮箱和应用专用密码；网页版默认走内置代理。'},
  {name: 'Nextcloud / ownCloud', url: 'https://example.com/remote.php/dav/files/your-user/', note: '将 example.com 和 your-user 替换为自己的服务地址和用户名。'},
  {name: '群晖 Synology', url: 'https://example.com:5006/', note: '需要已启用 WebDAV Server，并确保证书和端口可访问。'},
];
const webdavErrorTips = [
  '401/403：账号或应用密码错误，或服务端未授权 WebDAV。',
  '404：服务器地址、文件夹或备份文件名不正确；恢复前需先备份一次。',
  '409：嵌套文件夹的父目录不存在，先在网盘里创建父目录。',
  '503/网络失败：网页版可能被 CORS 拦截；扩展版通常可直连已声明的 WebDAV host。',
];

const recoveryKindText = (kind: string) => {
  if (kind === 'install-intent-restored') return '安装意图';
  if (kind === 'missing-package') return '缺少组件包';
  if (kind === 'package-revoked') return '组件撤销';
  if (kind === 'layout-overlap') return '布局重叠';
  if (kind === 'revision-conflict') return '版本冲突';
  return '恢复记录';
};

const recoveryKindClass = (kind: string) => {
  if (kind === 'package-revoked' || kind === 'revision-conflict') return 'bad';
  if (kind === 'layout-overlap' || kind === 'missing-package') return 'warn';
  return 'info';
};

const showFeedback = (success: boolean, msg: string) => {
  opResult.value = {success, msg};
  if (success) toast.success(msg);
  else toast.error(msg);
  setTimeout(() => {
    opResult.value = null;
  }, 3000);
};

const lastSyncTimeStr = computed(() => {
  const t = (store.config.sync as any)?.lastSyncTime;
  if (!t) return '从未同步';
  return new Date(t).toLocaleString();
});

const handleTestConnection = async () => {
  if (!isWebdav.value || !webdavProfile.value) {
    testResult.value = {success: false, msg: '请先配置 WebDAV'};
    return;
  }

  const p = webdavProfile.value;
  if (!p.folder || !p.filename || !p.url || !p.username || !p.password) {
    testResult.value = {success: false, msg: '请先填写完整配置（含文件夹/文件名）'};
    return;
  }

  isTesting.value = true;
  testResult.value = null;

  const res = await store.testSyncConnection(p as any);
  const success = !!res?.ok;

  isTesting.value = false;
  testResult.value = {
    success,
    msg: res?.message || (success ? '连接成功！' : '连接失败，请检查 URL 或密码')
  };
};

const handleUpload = async () => {
  if (v6SyncConfirmationPending.value) {
    uploadAfterV6Confirm.value = true;
    showV6SyncConfirm.value = true;
    return;
  }

  isUploading.value = true;
  opResult.value = null;

  const res = await store.uploadBackup();

  isUploading.value = false;

  const isSuccess = res.success !== false;
  showFeedback(isSuccess, res.msg);
};

const openRestoreDialog = () => {
  showRestoreConfirm.value = true;
};

const executeRestore = async () => {
  showRestoreConfirm.value = false;
  isDownloading.value = true;
  opResult.value = null;

  try {
    const res = await store.downloadBackup();
    showFeedback(res.success !== false, res.msg);
  } catch (error) {
    showFeedback(false, '恢复失败，请检查网络或配置');
  } finally {
    isDownloading.value = false;
  }
};

const executeV6SyncConfirmation = async () => {
  upgradeBusy.value = true;
  const shouldUpload = uploadAfterV6Confirm.value;
  uploadAfterV6Confirm.value = false;

  try {
    const result = await store.confirmV6SyncUpgrade();
    if (!result.success) {
      showFeedback(false, result.message);
      return;
    }

    showV6SyncConfirm.value = false;
    showFeedback(true, result.message);
    if (shouldUpload) await handleUpload();
  } catch (error: any) {
    showFeedback(false, error?.message || 'v6 同步通道确认失败');
  } finally {
    upgradeBusy.value = false;
  }
};

const clearRecoveryRecords = async () => {
  store.config.sync.recoveryRecords = [];
  await store.saveConfig();
  showFeedback(true, '已清空恢复记录');
};

const fixRecoveryRecord = async (recordId: string) => {
  recoveryBusyId.value = recordId;
  try {
    const result = await store.resolveSyncRecoveryRecord(recordId);
    showFeedback(result.success, result.msg);
  } finally {
    recoveryBusyId.value = '';
  }
};

const ignoreRecoveryRecord = async (recordId: string) => {
  recoveryBusyId.value = recordId;
  try {
    const result = await store.ignoreSyncRecoveryRecord(recordId);
    showFeedback(result.success, result.msg);
  } finally {
    recoveryBusyId.value = '';
  }
};
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <div class="pref-line">
        <h3 class="pref-heading section-heading"><PhCloud weight="duotone"/>WebDAV 同步</h3>
        <span class="pref-note">上次同步 {{ lastSyncTimeStr }}</span>
      </div>
      <div v-if="isWebdav" class="sync-controls">
        <label class="pref-line">启用同步<input type="checkbox" v-model="syncEnabled" class="pref-switch"/></label>
        <label class="pref-line">自动同步<input type="checkbox" v-model="syncAuto" class="pref-switch"/></label>
        <label class="pref-line">
          同步间隔
          <select v-model.number="intervalMinutesProxy" class="pref-input">
            <option v-for="minutes in [5,10,15,30,60]" :key="minutes" :value="minutes">{{ minutes }} 分钟</option>
          </select>
        </label>
        <label class="pref-line">同步自定义组件代码<input type="checkbox" v-model="syncCustomTiles" class="pref-switch"/></label>
      </div>
      <div v-else class="pref-actions">
        <button type="button" class="pref-button" @click="configureWebdav">配置 WebDAV</button>
      </div>

      <AccountTransfer v-if="isWebdav" sync-only/>

      <!-- 冲突提示 banner -->
      <div
          v-if="hasConflict"
          class="flex items-center gap-2 px-3 py-2.5 rounded-xl border cursor-pointer hover:opacity-90 transition-opacity"
          style="background: rgba(245,158,11,0.10); border-color: rgba(245,158,11,0.30);"
          @click="openConflictDialog"
      >
        <PhWarning size="16" weight="fill" class="text-amber-400 shrink-0" />
        <div class="flex-1 min-w-0">
          <span class="text-xs font-bold text-amber-400">检测到同步冲突</span>
          <span class="text-xs opacity-60 ml-2" style="color: var(--settings-text);">
            {{ conflictState === 'pending' ? '已暂停自动同步' : '本设备与云端数据均有改动' }}
          </span>
        </div>
        <span class="text-xs font-bold shrink-0" style="color: var(--accent-color);">处理 →</span>
      </div>

      <div
          v-if="v6SyncConfirmationPending"
          class="flex items-start gap-2 px-3 py-2.5 rounded-xl border"
          style="background: rgba(245,158,11,0.10); border-color: rgba(245,158,11,0.30);"
      >
        <PhWarning size="16" weight="fill" class="text-amber-400 shrink-0 mt-0.5" />
        <div class="flex-1 min-w-0">
          <div class="text-xs font-bold text-amber-400">云同步已暂停</div>
          <div class="text-[11px] opacity-70 leading-relaxed mt-1" style="color: var(--settings-text);">
            确认所有设备均已升级后才会写入新版同步文件；旧备份只用于手动恢复，不会被覆盖。
          </div>
        </div>
        <button
            type="button"
            class="shrink-0 px-3 py-2 rounded-lg border border-current/25 text-xs font-bold disabled:opacity-50"
            :disabled="upgradeBusy"
            @click="showV6SyncConfirm = true"
        >确认升级</button>
      </div>

      <div v-if="recoveryRecords.length" class="recovery-panel">
        <div class="recovery-head">
          <div>
            <div class="recovery-title">同步恢复记录</div>
            <div class="recovery-sub">共 {{ recoveryRecords.length }} 条，需要确认组件包或布局状态</div>
          </div>
          <button type="button" class="clear-recovery-btn" @click="clearRecoveryRecords">
            <PhTrash size="14" weight="bold"/>
            清空
          </button>
        </div>

        <div class="recovery-list">
          <div v-for="record in recoveryRecords" :key="record.id" class="recovery-item">
            <div class="recovery-main">
              <span class="recovery-kind" :class="recoveryKindClass(record.kind)">
                {{ recoveryKindText(record.kind) }}
              </span>
              <span class="recovery-message">{{ record.message }}</span>
            </div>
            <div class="recovery-actions">
              <button
                  v-if="record.kind === 'layout-overlap'"
                  type="button"
                  class="recovery-action-btn"
                  :disabled="recoveryBusyId === record.id"
                  @click="fixRecoveryRecord(record.id)"
              >
                修复
              </button>
              <button
                  type="button"
                  class="recovery-action-btn ghost"
                  :disabled="recoveryBusyId === record.id"
                  @click="ignoreRecoveryRecord(record.id)"
              >
                忽略
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 操作反馈（更靠下更窄） -->
      <div v-if="opResult" class="feedback" :class="opResult.success ? 'ok' : 'bad'">
        <component :is="opResult.success ? PhCheck : PhWarning" size="16" weight="fill"/>
        <span class="truncate">{{ opResult.msg }}</span>
      </div>

      <p class="pref-note">云端备份会移除{{ sensitiveSyncFields.join('、') }}，恢复时保留本机的对应设置。</p>
    </section>

    <template v-if="isWebdav">
      <section class="pref-block">
        <h3 class="pref-heading section-heading"><PhCloudArrowUp weight="duotone"/>服务器配置</h3>
        <label class="pref-row">
          <span class="pref-heading"><PhGlobe/>服务器地址</span>
          <input v-model="webdavUrl" type="text" class="pref-input" placeholder="https://dav.jianguoyun.com/dav/"/>
        </label>
        <label class="pref-row">
          <span class="pref-heading"><PhUser/>账号</span>
          <input v-model="webdavUsername" type="text" class="pref-input" placeholder="用户名或邮箱"/>
        </label>
        <label class="pref-row">
          <span class="pref-heading"><PhLock/>密码</span>
          <input v-model="webdavPassword" type="password" class="pref-input" placeholder="部分服务需要应用专用密码"/>
        </label>
        <label class="pref-row">
          <span class="pref-heading"><PhFolderSimple/>文件夹</span>
          <input v-model="webdavFolder" type="text" class="pref-input" placeholder="voidtab"/>
        </label>
        <label class="pref-row">
          <span class="pref-heading"><PhFile/>文件名</span>
          <input v-model="webdavFilename" type="text" class="pref-input" placeholder="voidtab-backup.json"/>
        </label>

        <div v-if="testResult" class="feedback mt-3" :class="testResult.success ? 'ok' : 'bad'">
          <component :is="testResult.success ? PhCheck : PhWarning" size="16" weight="fill"/>
          <span class="truncate">{{ testResult.msg }}</span>
        </div>

        <!-- 按钮区：更紧凑、对齐 -->
        <div class="pref-actions">
          <button
              @click="handleTestConnection"
              :disabled="isTesting"
              class="pref-button"
          >
            <PhSpinner v-if="isTesting" class="animate-spin" size="16"/>
            <PhLightning v-else size="16" weight="bold"/>
            测试连接
          </button>

          <button
              @click="openRestoreDialog"
              :disabled="isDownloading"
              class="pref-button"
          >
            <PhSpinner v-if="isDownloading" class="animate-spin" size="16"/>
            <PhCloudArrowDown v-else size="16" weight="bold"/>
            恢复数据
          </button>

          <button
              @click="handleUpload"
              :disabled="isUploading"
              class="pref-button primary"
          >
            <PhSpinner v-if="isUploading" class="animate-spin" size="16"/>
            <PhCloudArrowUp v-else size="16" weight="bold"/>
            立即备份
          </button>
        </div>

        <!-- ✅ 新增：远程同步说明（默认不展示，点击才展开） -->
        <div class="help-actions">
          <button class="link" @click="showRemoteHelp = !showRemoteHelp">
            <PhInfo size="16" weight="duotone"/>
            {{ showRemoteHelp ? '收起说明' : 'WebDAV 填写与错误说明' }}
          </button>

          <Transition name="fade">
            <div v-if="showRemoteHelp" class="help">
              <div class="help-title">常见服务地址示例</div>
              <div class="example-list">
                <div v-for="item in webdavExamples" :key="item.name" class="example-item">
                  <div class="example-name">{{ item.name }}</div>
                  <code class="example-url">{{ item.url }}</code>
                  <div class="example-note">{{ item.note }}</div>
                </div>
              </div>

              <div class="help-title mt-3">常见错误</div>
              <ul class="help-list">
                <li v-for="tip in webdavErrorTips" :key="tip">{{ tip }}</li>
              </ul>

            </div>
          </Transition>
        </div>
      </section>
    </template>

    <!-- 恢复确认弹窗 -->
    <ConfirmDialog
        :show="showRestoreConfirm"
        title="恢复云端数据？"
        :message="[
        '此操作将下载云端备份文件，并完全覆盖当前的本地配置。',
        '建议您在恢复前先手动导出当前配置作为备份，操作不可撤销。'
      ]"
        confirmText="确认恢复"
        cancelText="取消"
        :danger="true"
        @cancel="showRestoreConfirm = false"
        @confirm="executeRestore"
    >
      <template #icon>
        <PhWarning :size="32" weight="duotone"/>
      </template>
    </ConfirmDialog>

    <ConfirmDialog
        :show="showV6SyncConfirm"
        title="启用新版同步？"
        :message="[
        '确认后，后续备份和自动同步会写入新版同步文件。',
        '请确认所有设备都已升级。原有备份文件保持为只读恢复源，不会被覆盖。'
      ]"
        confirmText="确认启用"
        cancelText="取消"
        :danger="true"
        :confirmDisabled="upgradeBusy"
        @cancel="() => { showV6SyncConfirm = false; uploadAfterV6Confirm = false; }"
        @confirm="executeV6SyncConfirmation"
    >
      <template #icon>
        <PhWarning :size="32" weight="duotone"/>
      </template>
    </ConfirmDialog>

    <!-- 冲突解决对话框 -->
    <SyncConflictDialog
        v-if="showConflictDialog && conflictSnapshot"
        :snapshot="conflictSnapshot"
        :resolving="conflictResolving"
        @keepLocal="handleKeepLocal"
        @useRemote="handleUseRemote"
        @postpone="handlePostpone"
        @exportLocal="handleExportLocal"
    />
  </div>
</template>

<style scoped>
.sync-controls {display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px 40px}
.sync-controls label {cursor: pointer; font-size: 13px}
.sync-controls select {max-width: 104px}
@container preferences (max-width: 500px) {
  .sync-controls {grid-template-columns: minmax(0,1fr)}
  .pref-line {flex-wrap: wrap; gap: 8px}
}
.feedback {
  margin-top: 10px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  padding: 8px 10px;
  border-radius: 12px;
  max-width: 100%;
  border: 1px solid rgba(0, 0, 0, 0.08);
}

.dark .feedback {
  border-color: rgba(255, 255, 255, 0.10);
}

.feedback.ok {
  color: rgb(34 197 94);
  background: rgba(34, 197, 94, 0.08);
}

.feedback.bad {
  color: rgb(239 68 68);
  background: rgba(239, 68, 68, 0.08);
}

.recovery-panel {
  padding: 12px;
  border-radius: 14px;
  border: 1px solid rgba(245, 158, 11, 0.24);
  background: rgba(245, 158, 11, 0.08);
}

.recovery-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.recovery-title {
  font-size: 12px;
  font-weight: 600;
  color: rgb(217 119 6);
}

.recovery-sub {
  margin-top: 3px;
  font-size: 12px;
  line-height: 1.4;
  opacity: 0.68;
}

.clear-recovery-btn {
  height: 30px;
  padding: 0 9px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border: 1px solid rgba(217, 119, 6, 0.24);
  color: rgb(217 119 6);
  font-size: 12px;
  font-weight: 600;
  transition: background .14s ease, transform .14s ease;
}

.clear-recovery-btn:hover {
  background: rgba(217, 119, 6, 0.10);
}

.clear-recovery-btn:active {
  transform: scale(0.98);
}

.recovery-list {
  margin-top: 10px;
  display: grid;
  gap: 7px;
}

.recovery-item {
  min-width: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 9px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.42);
}

.dark .recovery-item {
  background: rgba(255, 255, 255, 0.06);
}

.recovery-main {
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.recovery-kind {
  flex: 0 0 auto;
  border-radius: 999px;
  padding: 3px 7px;
  font-size: 12px;
  font-weight: 600;
}

.recovery-kind.info {
  color: rgb(37 99 235);
  background: rgba(37, 99, 235, 0.12);
}

.recovery-kind.warn {
  color: rgb(217 119 6);
  background: rgba(217, 119, 6, 0.14);
}

.recovery-kind.bad {
  color: rgb(220 38 38);
  background: rgba(220, 38, 38, 0.12);
}

.recovery-message {
  min-width: 0;
  font-size: 12px;
  line-height: 1.45;
  opacity: 0.78;
  overflow-wrap: anywhere;
}

.recovery-actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 6px;
}

.recovery-action-btn {
  min-height: 26px;
  padding: 0 8px;
  border-radius: 9px;
  background: rgba(var(--accent-color-rgb), 0.12);
  color: var(--accent-color);
  border: 1px solid rgba(var(--accent-color-rgb), 0.22);
  font-size: 12px;
  font-weight: 600;
}

.recovery-action-btn.ghost {
  color: rgb(100 116 139);
  background: rgba(100, 116, 139, 0.10);
  border-color: rgba(100, 116, 139, 0.18);
}

.recovery-action-btn:disabled {
  opacity: 0.45;
  cursor: wait;
}

.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 说明折叠 */
.link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  font-weight: 600;
  opacity: 0.78;
  transition: opacity .12s ease, transform .12s ease;
}

.link:hover {
  opacity: 1;
}

.link:active {
  transform: scale(0.98);
}

.help {
  margin-top: 10px;
  padding: 12px 12px;
  border-radius: 14px;
  border: 1px solid rgba(var(--accent-color-rgb), 0.18);
  background: rgba(var(--accent-color-rgb), 0.06);
}

.help-title {
  font-weight: 600;
  font-size: 12px;
  margin-bottom: 6px;
}

.example-list {
  display: grid;
  gap: 8px;
}

.example-item {
  display: grid;
  gap: 3px;
  padding: 9px 10px;
  border-radius: 12px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  background: rgba(255, 255, 255, 0.04);
}

.dark .example-item {
  border-color: rgba(255, 255, 255, 0.10);
}

.example-name {
  font-size: 12px;
  font-weight: 600;
}

.example-url {
  display: block;
  padding: 6px 8px;
  border-radius: 8px;
  overflow-wrap: anywhere;
  background: rgba(0, 0, 0, 0.06);
  font-size: 12px;
  opacity: 0.86;
}

.dark .example-url {
  background: rgba(255, 255, 255, 0.08);
}

.example-note {
  font-size: 12px;
  opacity: 0.66;
  line-height: 1.45;
}

.help-text {
  font-size: 12px;
  opacity: 0.78;
  line-height: 1.5;
}

.help-list {
  margin: 0;
  padding-left: 16px;
  display: grid;
  gap: 5px;
  font-size: 12px;
  line-height: 1.45;
  opacity: 0.76;
}

/* 未启用提示 icon */
.fade-enter-active, .fade-leave-active {
  transition: opacity .18s ease;
}

.fade-enter-from, .fade-leave-to {
  opacity: 0;
}
</style>
