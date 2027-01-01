<script setup lang="ts">
import {computed, ref} from 'vue';
import {useConfigStore} from '../../../../stores/useConfigStore.ts';
import {
  PhDownloadSimple,
  PhFileArrowUp,
  PhBookmarkSimple,
  PhWarning,
  PhCheck,
  PhCode,
  PhDatabase,
  PhTrash,
  PhArrowsClockwise,
  PhUploadSimple
} from '@phosphor-icons/vue';

import ConfirmDialog from '../../../../shared/ui/dialogs/ConfirmDialog.vue';

import {migrateConfig} from '../../../../core/config/migrate.ts';
import {normalizeConfig} from '../../../../core/config/normalize.ts';
import {mergeLocalSensitiveFields} from '../../../../core/config/sensitive.ts';
import {isConfigVersionTooNew, preflightConfigForReader} from '../../../../core/config/preflight.ts';
import {createImportValidationMessages, unwrapLegacyGroups, validateImportedConfig} from '../../../../core/config/validate.ts';
import {createConfigV6SyncExport, restoreConfigV6FromSyncExportWithReport} from '../../../../core/sync/v6Channel.ts';
import {migrateV5ToV6} from '../../../../core/config/migrateV5ToV6.ts';
import {normalizeConfigV6} from '../../../../core/config/v6.ts';
import {getStableConfigDeviceId} from '../../../../core/config/deviceId.ts';
import {exportBookmarksToHtml} from '../../../../core/bookmarks/export.ts';
import {
  isBrowserBookmarksSupported,
  hasBookmarksPermission,
  requestBookmarksPermission,
  readBrowserBookmarkGroups,
  writeGroupsToBrowser,
} from '../../../../core/bookmarks/browserBookmarks.ts';
import {hydrateTileInstallsFromRepository} from '../../../../core/tiles/packageRepository.ts';
import {useToast} from '../../../../shared/composables/useToast';

const store = useConfigStore();
const toast = useToast();
const fileInput = ref<HTMLInputElement | null>(null);
const bookmarkInput = ref<HTMLInputElement | null>(null);

// --- 弹窗相关状态：导入覆盖 ---
const showConfirm = ref(false);
const importing = ref(false);
const pendingData = ref<any>(null);
const pendingImportMessages = ref<string[]>([]);
const showV6SyncConfirm = ref(false);
const upgradeBusy = ref(false);

// --- 操作结果提示状态 ---
const opResult = ref<{ success: boolean; msg: string } | null>(null);

const showFeedback = (success: boolean, msg: string) => {
  opResult.value = {success, msg};
  if (success) toast.success(msg);
  else toast.error(msg);
  setTimeout(() => {
    opResult.value = null;
  }, 3000);
};

const v6SyncConfirmationPending = computed(() => store.config.sync.provider === 'webdav'
    && store.config.sync.enabled
    && store.config.sync.syncSchemaChannel !== 'v6');

const isV6WirePayload = (raw: unknown): raw is {version: 6} =>
    !!raw && typeof raw === 'object' && (raw as {version?: unknown}).version === 6;

const normalizeImportedConfig = async (raw: unknown) => {
  const existingInstalls = await hydrateTileInstallsFromRepository(store.config.tileInstalls);
  if (isV6WirePayload(raw)) {
    return restoreConfigV6FromSyncExportWithReport(raw, {
      existingInstalls,
      now: Date.now(),
    }).config;
  }
  const migrated = migrateConfig(raw);
  const next = normalizeConfigV6(migrateV5ToV6(normalizeConfig(migrated), {
    deviceId: getStableConfigDeviceId(),
    migratedAt: Date.now(),
  }).config);
  next.tileInstalls = existingInstalls;
  return next;
};

// ===============================
// 导出 JSON
// ===============================
const handleExport = () => {
  const exportData = createConfigV6SyncExport(store.config);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(exportData, null, 2)], {type: 'application/json'}));
  a.download = 'voidtab-backup.v6.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
  showFeedback(true, '已导出 JSON（不含 AI Key、WebDAV 密码和临时 Token）');
};

// 导出浏览器书签 HTML（只导出分组+网站）
const handleExportHtml = () => {
  try {
    const html = exportBookmarksToHtml(store.config);

    const blob = new Blob([html], {type: 'text/html;charset=utf-8'});
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `voidtab-bookmarks.html`;
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 0);

    showFeedback(true, '已导出浏览器书签 HTML（可在 Edge/Chrome 导入）');
  } catch {
    showFeedback(false, '导出 HTML 失败，请稍后重试');
  }
};

const triggerImport = () => fileInput.value?.click();

const cancelImport = () => {
  showConfirm.value = false;
  pendingData.value = null;
  pendingImportMessages.value = [];
};

// 读取 JSON 并触发弹窗
const handleImport = (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const r = new FileReader();
  r.onload = (ev) => {
    try {
      const raw = unwrapLegacyGroups(JSON.parse(String(ev.target?.result ?? '')));
      if (!raw || typeof raw !== 'object') {
        showFeedback(false, '导入失败：不是有效的配置 JSON');
        return;
      }

      try {
        preflightConfigForReader(raw);
      } catch (error) {
        if (isConfigVersionTooNew(error)) {
          showFeedback(false, `导入失败：备份需要 v${error.foundVersion} 客户端；当前数据未改动`);
          return;
        }
        throw error;
      }

      if (isV6WirePayload(raw)) {
        try {
          const restored = restoreConfigV6FromSyncExportWithReport(raw, {
            existingInstalls: store.config.tileInstalls,
            now: Date.now(),
          });
          const recoveryCount = restored.recoveryRecords.length;
          pendingImportMessages.value = [
            '将替换当前分组、网站和外观设置，保留本地组件包与运行数据。',
            ...(recoveryCount > 0
                ? [`检测到 ${recoveryCount} 条恢复记录，导入后可在“同步”页查看缺失组件包、布局重叠或冲突提示。`]
                : []),
          ];
        } catch (error: any) {
          showFeedback(false, `导入失败：${error?.message || 'v6 配置结构不符合要求'}`);
          return;
        }
      } else {
        const validation = validateImportedConfig(raw);
        if (!validation.ok) {
          showFeedback(false, `导入失败：${validation.errors[0] || '配置结构不符合要求'}`);
          return;
        }
        pendingImportMessages.value = createImportValidationMessages(validation);
      }

      pendingData.value = raw;
      showConfirm.value = true;

    } catch {
      showFeedback(false, '导入失败：文件格式不正确');
    }
  };

  r.readAsText(file);
  (e.target as HTMLInputElement).value = '';
};

// 用户点击“确认覆盖”后执行导入
const executeImport = async () => {
  if (!pendingData.value || importing.value) return;
  importing.value = true;

  try {
    const raw = pendingData.value;
    preflightConfigForReader(raw);
    const next = mergeLocalSensitiveFields(await normalizeImportedConfig(raw), store.config);

    // 保留 webdav 字段逻辑（不改变你原本行为）
    const cur = {...(store.config.sync as any)};
    const ns = {...(next.sync as any)};

    const keepIfEmpty = (k: string) => {
      if (ns[k] === undefined || ns[k] === null || ns[k] === '') ns[k] = cur[k];
    };

    if (cur?.provider === 'webdav' && ns?.provider === 'webdav') {
      keepIfEmpty('url');
      keepIfEmpty('username');
      keepIfEmpty('password');
      keepIfEmpty('folder');
      keepIfEmpty('filename');
    }

    // Sync routing is device-local state. A portable v6 file must never
    // silently authorize writes back to a legacy WebDAV filename.
    if (ns?.provider === 'webdav') {
      ns.syncSchemaUpgradePending = cur.syncSchemaUpgradePending;
      ns.syncSchemaChannel = cur.syncSchemaChannel;
    }

    ns.syncCustomTiles = cur.syncCustomTiles;
    next.sync = ns;
    if (!await store.replaceFromBackup(next, isV6WirePayload(raw))) return;

    showConfirm.value = false;
    pendingData.value = null;
    pendingImportMessages.value = [];

    showFeedback(true, '配置导入成功');

  } catch (error) {
    if (isConfigVersionTooNew(error)) {
      showFeedback(false, `导入失败：备份需要 v${error.foundVersion} 客户端；当前数据未改动`);
    } else {
      showFeedback(false, '无法导入，请检查备份格式或本地存储空间');
    }
  } finally {
    importing.value = false;
  }
};

const executeV6SyncConfirmation = async () => {
  upgradeBusy.value = true;
  try {
    const result = await store.confirmV6SyncUpgrade();
    if (result.success) {
      showV6SyncConfirm.value = false;
      showFeedback(true, result.message);
    } else {
      showFeedback(false, result.message);
    }
  } catch (error: any) {
    showFeedback(false, error?.message || 'v6 同步通道确认失败');
  } finally {
    upgradeBusy.value = false;
  }
};

// ===============================
// 导入浏览器书签
// ===============================
const triggerBookmarkImport = () => bookmarkInput.value?.click();

const handleBookmarkUpload = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    const content = e.target?.result as string;
    if (!content) {
      showFeedback(false, '书签文件为空，请重新选择');
      return;
    }

    const result = store.importBookmarks(content);

    if (result.success) {
      const duplicateCount = Number(result.duplicateCount || 0);
      const invalidCount = Number(result.skippedInvalid || 0);
      const baseMsg = result.count ? `已导入 ${result.groupCount} 个分组、${result.count} 个书签` : '没有新增书签';
      const suffix = [
        duplicateCount > 0 ? `已跳过 ${duplicateCount} 个重复 URL` : '',
        invalidCount > 0 ? `已跳过 ${invalidCount} 个无效 URL` : '',
      ].filter(Boolean).join('，');
      showFeedback(true, suffix ? `${baseMsg}，${suffix}` : baseMsg);
    } else {
      showFeedback(false, result.message || '导入失败');
    }
  };

  reader.onerror = () => showFeedback(false, '无法读取书签文件，请重新选择');
  reader.readAsText(file);
  (event.target as HTMLInputElement).value = '';
};

// ===============================
// 浏览器书签直读/写入（仅扩展环境）
// ===============================
const browserSyncSupported = isBrowserBookmarksSupported();
const browserSyncBusy = ref(false);
const ensureBookmarkPermission = async () => {
  if (await hasBookmarksPermission()) return true;
  const granted = await requestBookmarksPermission();
  if (!granted) showFeedback(false, '未授予书签权限，无法同步');
  return granted;
};

const syncFromBrowser = async () => {
  if (browserSyncBusy.value) return;
  browserSyncBusy.value = true;
  try {
    if (!(await ensureBookmarkPermission())) return;
    const groups = await readBrowserBookmarkGroups();
    const result = store.mergeBrowserBookmarkGroups(groups);
    if (result.added > 0) {
      showFeedback(true, `已从浏览器合并：新增 ${result.added} 个书签（合并 ${result.mergedGroups} 个分组、新建 ${result.newGroups} 个分组），跳过 ${result.skipped} 个重复`);
    } else {
      showFeedback(true, `没有新书签需要合并（已跳过 ${result.skipped} 个重复）`);
    }
  } catch (error) {
    showFeedback(false, error instanceof Error ? error.message : '同步失败');
  } finally {
    browserSyncBusy.value = false;
  }
};

const exportToBrowser = async () => {
  if (browserSyncBusy.value) return;
  browserSyncBusy.value = true;
  try {
    if (!(await ensureBookmarkPermission())) return;
    const groups = store.collectBookmarkGroupsForBrowser();
    if (!groups.length) {
      showFeedback(false, '当前没有可导出的书签');
      return;
    }
    const result = await writeGroupsToBrowser(groups);
    showFeedback(true, `已导出到浏览器「VoidTab」书签夹：新增 ${result.addedBookmarks} 个书签、${result.createdFolders} 个文件夹，跳过 ${result.skipped} 个重复`);
  } catch (error) {
    showFeedback(false, error instanceof Error ? error.message : '导出失败');
  } finally {
    browserSyncBusy.value = false;
  }
};

// ===============================
// ✅ 新增：恢复默认设置（危险）双重确认
// ===============================
const showReset1 = ref(false);
const showReset2 = ref(false);
const resetBackupAcknowledged = ref(false);

const openReset = () => {
  resetBackupAcknowledged.value = false;
  showReset1.value = true;
};

const goResetStep2 = () => {
  showReset1.value = false;
  resetBackupAcknowledged.value = false;
  showReset2.value = true;
};

const cancelResetStep2 = () => {
  showReset2.value = false;
  resetBackupAcknowledged.value = false;
};

const executeResetAll = async () => {
  if (!resetBackupAcknowledged.value) {
    showFeedback(false, '请先确认已导出备份或不需要保留当前数据');
    return;
  }

  showReset2.value = false;

  try {
    await store.resetToDefault();
    location.reload();
  } catch {
    showFeedback(false, '恢复默认设置失败，请稍后重试');
  }
};
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <h3 class="pref-heading section-heading"><PhBookmarkSimple weight="duotone"/>浏览器书签</h3>
      <div class="pref-actions">
        <button v-if="browserSyncSupported" class="pref-button" :disabled="browserSyncBusy" @click="syncFromBrowser">
          <PhArrowsClockwise/>从浏览器合并
        </button>
        <button class="pref-button" @click="triggerBookmarkImport"><PhFileArrowUp/>导入 HTML</button>
        <button class="pref-button" @click="handleExportHtml" title="导出为浏览器书签 HTML"><PhCode/>导出 HTML</button>
        <button v-if="browserSyncSupported" class="pref-button" :disabled="browserSyncBusy" @click="exportToBrowser">
          <PhUploadSimple/>写入浏览器
        </button>
        <input type="file" ref="bookmarkInput" hidden accept=".html,.htm,text/html" @change="handleBookmarkUpload"/>
      </div>
    </section>

    <section class="pref-block">
      <h3 class="pref-heading section-heading"><PhDatabase weight="duotone"/>配置备份</h3>
      <p class="pref-note">账号与密码请到「隐私」单独导出。</p>
      <div class="pref-actions">
        <button class="pref-button primary" @click="handleExport"><PhDownloadSimple/>导出 JSON</button>
        <button class="pref-button" @click="triggerImport"><PhFileArrowUp/>导入 JSON</button>
        <input type="file" ref="fileInput" hidden accept=".json,application/json" @change="handleImport"/>
      </div>
    </section>

    <section v-if="v6SyncConfirmationPending" class="pref-block">
      <h3 class="pref-heading section-heading"><PhWarning weight="duotone"/>WebDAV 自动同步已暂停</h3>
      <p class="pref-note">所有设备升级后可启用新版同步文件，旧备份会保留。</p>
      <div class="pref-actions">
        <button class="pref-button" :disabled="upgradeBusy" @click="showV6SyncConfirm = true">确认设备已升级</button>
      </div>
    </section>
    <section class="pref-block">
      <h3 class="pref-heading section-heading"><PhWarning weight="duotone"/>重置本机</h3>
      <div class="pref-actions">
        <button class="pref-button danger" @click="openReset"><PhTrash/>恢复默认设置</button>
      </div>
    </section>
    <div v-if="opResult" role="status" class="flex items-center gap-2 text-sm" :style="{color: opResult.success ? 'var(--ink)' : 'var(--danger)'}">
      <component :is="opResult.success ? PhCheck : PhWarning" size="18" weight="fill"/>{{ opResult.msg }}
    </div>

    <!-- 导入覆盖确认 -->
    <ConfirmDialog
        :show="showConfirm"
        :confirmDisabled="importing"
        title="覆盖当前配置？"
        :message="pendingImportMessages.length ? pendingImportMessages : ['导入后将覆盖当前本地配置。']"
        confirmText="确认覆盖"
        cancelText="取消"
        :danger="true"
        @cancel="cancelImport"
        @confirm="executeImport"
    >
      <template #icon>
        <PhWarning :size="32" weight="duotone"/>
      </template>
    </ConfirmDialog>

    <!-- ✅ 重置 第一次确认 -->
    <ConfirmDialog
        :show="showReset1"
        title="恢复默认设置？"
        :message="[
        '该操作将清空本地保存的所有数据（包含分组/站点/主题/同步配置/历史等）。',
        '强烈建议先点击“导出 JSON”进行备份。',
        '此操作不可撤销。'
      ]"
        confirmText="我已了解，继续"
        cancelText="取消"
        :danger="true"
        :closeOnBackdrop="false"
        @cancel="showReset1 = false"
        @confirm="goResetStep2"
    >
      <template #icon>
        <PhWarning :size="32" weight="duotone"/>
      </template>
    </ConfirmDialog>

    <!-- ✅ 重置 第二次确认（最后确认） -->
    <ConfirmDialog
        :show="showReset2"
        title="最后确认：立即清空本地数据"
        :message="[
        '确认后将立即清空本地数据并刷新页面。',
        '如果你没有备份，数据将无法找回。'
      ]"
        confirmText="确认清空"
        cancelText="我再想想"
        :danger="true"
        :closeOnBackdrop="false"
        @cancel="cancelResetStep2"
        @confirm="executeResetAll"
        :confirmDisabled="!resetBackupAcknowledged"
    >
      <template #icon>
        <PhWarning :size="32" weight="duotone"/>
      </template>
      <template #body>
        <label class="reset-ack">
          <input v-model="resetBackupAcknowledged" type="checkbox" class="reset-ack-check"/>
          <span>我已导出 JSON 备份，或确认不需要保留当前数据。</span>
        </label>
      </template>
    </ConfirmDialog>

    <ConfirmDialog
        :show="showV6SyncConfirm"
        title="启用新版同步？"
        :message="[
          '确认后，后续同步只会读写同目录下的新版备份文件。',
          '请确认所有写入该文件的设备都已升级；原备份文件保持为只读恢复源。'
        ]"
        confirmText="确认启用"
        cancelText="取消"
        :danger="true"
        :confirmDisabled="upgradeBusy"
        @cancel="showV6SyncConfirm = false"
        @confirm="executeV6SyncConfirmation"
    >
      <template #icon><PhWarning :size="32" weight="duotone"/></template>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 0.3s ease-out forwards;
}

.reset-ack {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid rgba(239, 68, 68, 0.22);
  background: rgba(239, 68, 68, 0.08);
  text-align: left;
  font-size: 12px;
  line-height: 1.45;
  font-weight: 700;
}

.reset-ack-check {
  margin-top: 2px;
  width: 16px;
  height: 16px;
  flex: 0 0 auto;
  accent-color: rgb(239 68 68);
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(5px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
