<script setup lang="ts">
import {computed} from 'vue';
import TileTransfer from '../../../context-menu/components/TileTransfer.vue';
import {PhDatabase, PhFlask, PhShieldCheck, PhTrash, PhWarning, PhSquaresFour, PhBroom, PhRobot, PhTerminalWindow, PhPuzzlePiece, PhCaretRight} from '@phosphor-icons/vue';
import type {SandboxRuntimeLimits, SandboxRuntimePermission} from '../../../../core/config/types.ts';
import type {HostFeature} from '../../../../core/tiles/contracts.ts';
import {DEFAULT_SANDBOX_LIMITS} from '../../../../core/tiles/sandboxRuntime.ts';
import {useConfigStore} from '../../../../stores/useConfigStore.ts';
import {useToast} from '../../../../shared/composables/useToast';

const store = useConfigStore();
const toast = useToast();
const emit = defineEmits<{close: []}>();
const actions = [
  {label: '自定义组件管理', icon: PhPuzzlePiece, event: 'voidtab:manage-widgets'},
  {label: '打开 AI 助手', icon: PhRobot, event: 'voidtab:open-ai'},
  {label: '打开终端', icon: PhTerminalWindow, event: 'voidtab:open-terminal'},
] as const;
function launch(event: typeof actions[number]['event']) {
  emit('close');
  window.dispatchEvent(new CustomEvent(event));
}

const pruneOrphanGrants = () => {
  const removed = store.pruneOrphanSandboxGrants();
  if (removed > 0) toast.success(`已清理 ${removed} 个已删除实例的授权与资源`);
  else toast.info('没有需要清理的失效授权');
};

const permissionLabels: Record<SandboxRuntimePermission, string> = {
  storage: '实例存储',
  network: '网络代理',
  openExternal: '打开外链',
  'clipboard.write': '写入剪贴板',
  notifications: '系统通知',
};

const hostFeatureLabels: Record<HostFeature, string> = {
  indexedStorage: '本地存储',
  syncStorage: '同步存储',
  networkProxy: '网络访问',
  clipboardWrite: '写入剪贴板',
  notifications: '系统通知',
  openExternal: '打开外链',
  contextMenus: '右键菜单',
  localFileImport: '本地文件导入',
  sandboxRuntime: 'Sandbox 运行时',
};

const sandboxRuntime = computed(() => store.config.runtime?.sandbox || {enabled: false});
const sandboxLimits = computed<SandboxRuntimeLimits>(() => ({
  ...DEFAULT_SANDBOX_LIMITS,
  ...(sandboxRuntime.value.limits || {}),
}));

const sandboxEnabled = computed({
  get: () => sandboxRuntime.value.enabled === true,
  set: (value: boolean) => store.setSandboxRuntimeEnabled(value),
});

const grantEntries = computed(() => Object.entries(sandboxRuntime.value.grants || {})
    .map(([key, record]) => ({
      key,
      ...record,
      permissionText: record.permissions.map((permission) => permissionLabels[permission] || permission).join('、'),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt));

const revokedEntries = computed(() => Object.entries(sandboxRuntime.value.revoked || {})
    .map(([key, record]) => ({
      key,
      ...record,
      permissionText: record.permissions.map((permission) => permissionLabels[permission] || permission).join('、'),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 8));

const tileGrantRuntime = computed(() => store.config.runtime?.tileGrants || {grants: {}, revoked: {}});
const tileGrantEntries = computed(() => Object.entries(tileGrantRuntime.value.grants || {})
    .map(([key, record]) => ({
      key,
      ...record,
      featureText: record.features.map((feature) => hostFeatureLabels[feature] || feature).join('、'),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt));

const tileRevokedEntries = computed(() => Object.entries(tileGrantRuntime.value.revoked || {})
    .map(([key, record]) => ({
      key,
      ...record,
      featureText: record.features.map((feature) => hostFeatureLabels[feature] || feature).join('、'),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 8));

const crashEntries = computed(() => Object.entries(sandboxRuntime.value.crashes || {})
    .map(([key, record]) => ({key, ...record}))
    .sort((a, b) => b.lastAt - a.lastAt));

const formatTime = (value?: number) => value ? new Date(value).toLocaleString() : '无';

const updateLimit = (key: keyof SandboxRuntimeLimits, rawValue: unknown) => {
  const value = Number(rawValue);
  if (!Number.isFinite(value)) return;
  store.updateSandboxRuntimeLimits({[key]: Math.round(value)} as Partial<SandboxRuntimeLimits>);
};

const updateLimitFromEvent = (key: keyof SandboxRuntimeLimits, event: Event, multiplier = 1) => {
  const target = event.target as HTMLInputElement | null;
  updateLimit(key, Number(target?.value) * multiplier);
};

// 桌面 / 右键菜单高级配置
const maxTileSpan = computed({
  get: () => store.config.theme?.maxTileSpan ?? 6,
  set: (value: number) => {
    const n = Math.max(2, Math.min(6, Math.round(Number(value) || 6)));
    store.config.theme.maxTileSpan = n;
  },
});
const showTileAppearanceMenu = computed({
  get: () => store.config.theme?.showTileAppearanceMenu !== false,
  set: (value: boolean) => { store.config.theme.showTileAppearanceMenu = value; },
});
const showTileSizeMenu = computed({
  get: () => store.config.theme?.showTileSizeMenu !== false,
  set: (value: boolean) => { store.config.theme.showTileSizeMenu = value; },
});
const showDesignerMenu = computed({
  get: () => store.config.theme?.showDesignerMenu === true,
  set: (value: boolean) => { store.config.theme.showDesignerMenu = value; },
});
const showDevToolsMenu = computed({
  get: () => store.config.theme?.showDevToolsMenu === true,
  set: (value: boolean) => { store.config.theme.showDevToolsMenu = value; },
});
const tileSpanOptions = [3, 4, 5, 6];
</script>

<template>
  <div class="pref-page">
    <section class="pref-block">
      <div class="shortcuts">
        <button v-for="action in actions" :key="action.event" class="pref-button" @click="launch(action.event)">
          <component :is="action.icon" weight="duotone" aria-hidden="true"/>
          {{ action.label }}<PhCaretRight class="ml-auto" aria-hidden="true"/>
        </button>
      </div>
    </section>
    <section class="pref-block">
      <TileTransfer/>
    </section>
    <section class="pref-block">
      <h3 class="pref-heading section-heading"><PhSquaresFour weight="duotone"/>桌面与右键菜单</h3>
      <label class="pref-line">
        组件最大尺寸
        <select v-model.number="maxTileSpan" class="pref-input span-select" aria-label="组件最大尺寸">
          <option v-for="n in tileSpanOptions" :key="n" :value="n">{{ n }}×{{ n }}</option>
        </select>
      </label>
      <div class="switch-grid">
        <label class="pref-line">网站与卡片外观<input v-model="showTileAppearanceMenu" type="checkbox" class="pref-switch"/></label>
        <label class="pref-line">卡片尺寸<input v-model="showTileSizeMenu" type="checkbox" class="pref-switch"/></label>
        <label v-if="store.config.theme.homeStyle === 'classic'" class="pref-line">
          设计组件<input v-model="showDesignerMenu" type="checkbox" class="pref-switch"/>
        </label>
        <label class="pref-line">开发者工具<input v-model="showDevToolsMenu" type="checkbox" class="pref-switch"/></label>
      </div>
    </section>
    <section class="pref-block">
      <details class="sandbox-details">
        <summary class="pref-heading section-heading"><PhShieldCheck weight="duotone"/>沙箱设置与授权记录<PhCaretRight class="caret"/></summary>
        <div class="pref-page mt-4">
          <section class="pref-block">
            <label class="pref-line">
              <span class="pref-heading"><PhFlask weight="duotone"/>Sandbox JS 本地实验</span>
              <input v-model="sandboxEnabled" type="checkbox" class="pref-switch" aria-label="启用 Sandbox JS 本地实验"/>
            </label>
            <p class="pref-note">仅在此设备运行导入的沙箱脚本。请只使用可信来源的组件包。</p>
          </section>
          <section class="pref-block">
            <h3 class="pref-heading section-heading"><PhDatabase weight="duotone"/>资源限额</h3>
            <div class="limit-grid">
              <label>
                <span>最大活动实例</span>
                <input
                    type="number"
                    min="1"
                    max="24"
                    :value="sandboxLimits.maxActiveInstances"
                    @change="updateLimitFromEvent('maxActiveInstances', $event)"
                />
              </label>
              <label>
                <span>每分钟请求数</span>
                <input
                    type="number"
                    min="5"
                    max="240"
                    :value="sandboxLimits.maxRequestsPerMinute"
                    @change="updateLimitFromEvent('maxRequestsPerMinute', $event)"
                />
              </label>
              <label>
                <span>实例存储（字节）</span>
                <input
                    type="number"
                    min="4096"
                    max="1048576"
                    step="1024"
                    :value="sandboxLimits.maxStorageBytes"
                    @change="updateLimitFromEvent('maxStorageBytes', $event)"
                />
              </label>
              <label>
                <span>网络响应（字节）</span>
                <input
                    type="number"
                    min="16384"
                    max="1048576"
                    step="1024"
                    :value="sandboxLimits.maxNetworkBytesPerRequest"
                    @change="updateLimitFromEvent('maxNetworkBytesPerRequest', $event)"
                />
              </label>
              <label>
                <span>熔断崩溃次数</span>
                <input
                    type="number"
                    min="1"
                    max="20"
                    :value="sandboxLimits.maxCrashCount"
                    @change="updateLimitFromEvent('maxCrashCount', $event)"
                />
              </label>
              <label>
                <span>熔断时长（分钟）</span>
                <input
                    type="number"
                    min="1"
                    max="1440"
                    :value="Math.round(sandboxLimits.fuseDurationMs / 60000)"
                    @change="updateLimitFromEvent('fuseDurationMs', $event, 60000)"
                />
              </label>
            </div>
          </section>

          <section class="pref-block">
            <div class="section-title">
              <PhShieldCheck size="20" weight="duotone"/>
              组件能力授权
            </div>
            <div v-if="tileGrantEntries.length" class="record-list">
              <article v-for="record in tileGrantEntries" :key="record.key" class="record-row">
                <div class="min-w-0">
                  <strong>{{ record.tileType || record.packageId }}</strong>
                  <span>{{ record.featureText || '无能力' }}</span>
                  <small>{{ formatTime(record.updatedAt || record.grantedAt) }}</small>
                </div>
                <button type="button" class="danger-btn" title="撤销授权" @click="store.revokeTileCapabilities(record.tileId)">
                  <PhTrash size="15" weight="bold"/>
                </button>
              </article>
            </div>
            <p v-else class="empty-copy">暂无已授权的声明式或内置组件实例。</p>

            <div v-if="tileRevokedEntries.length" class="revoked-box">
              <div class="text-[11px] font-extrabold opacity-70">最近撤销</div>
              <div v-for="record in tileRevokedEntries" :key="record.key" class="revoked-row">
                <span>{{ record.tileType || record.packageId }}</span>
                <small>{{ record.featureText }}</small>
              </div>
            </div>
          </section>

          <section class="pref-block">
            <div class="section-title sandbox-grant-head">
              <span class="flex items-center gap-2"><PhShieldCheck size="20" weight="duotone"/>Sandbox 实例授权</span>
              <button type="button" class="prune-btn" title="清理已删除组件残留的授权与本地资源" @click="pruneOrphanGrants">
                <PhBroom size="14" weight="bold"/>清理失效授权
              </button>
            </div>
            <div v-if="grantEntries.length" class="record-list">
              <article v-for="record in grantEntries" :key="record.key" class="record-row">
                <div class="min-w-0">
                  <strong>{{ record.tileType || record.packageId }}</strong>
                  <span>{{ record.permissionText || '无能力' }}</span>
                  <small>{{ formatTime(record.updatedAt || record.grantedAt) }}</small>
                </div>
                <button type="button" class="danger-btn" title="撤销授权" @click="store.revokeSandboxPermissions(record.tileId)">
                  <PhTrash size="15" weight="bold"/>
                </button>
              </article>
            </div>
            <p v-else class="empty-copy">暂无已授权的 Sandbox 实例。</p>

            <div v-if="revokedEntries.length" class="revoked-box">
              <div class="text-[11px] font-extrabold opacity-70">最近撤销</div>
              <div v-for="record in revokedEntries" :key="record.key" class="revoked-row">
                <span>{{ record.tileType || record.packageId }}</span>
                <small>{{ record.permissionText }}</small>
              </div>
            </div>
          </section>

          <section class="pref-block">
            <div class="section-title">
              <PhWarning size="20" weight="duotone"/>
              崩溃熔断
            </div>
            <div v-if="crashEntries.length" class="record-list">
              <article v-for="record in crashEntries" :key="record.key" class="record-row">
                <div class="min-w-0">
                  <strong>{{ record.packageId || record.tileId }}</strong>
                  <span>{{ record.reason || 'Sandbox 运行错误' }}</span>
                  <small>次数 {{ record.count }} · 最近 {{ formatTime(record.lastAt) }} · 熔断至 {{ formatTime(record.fusedUntil) }}</small>
                </div>
                <button type="button" class="clear-btn" @click="store.clearSandboxCrash(record.tileId)">
                  清除
                </button>
              </article>
            </div>
            <p v-else class="empty-copy">暂无 Sandbox 崩溃记录。</p>
          </section>
        </div>
      </details>
    </section>
  </div>
</template>

<style scoped>
.shortcuts {display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 13px}
.shortcuts .pref-button {padding-block: 14px; color: var(--ink); background: var(--field)}
.shortcuts button:hover {background: var(--tint)}
summary {cursor: pointer}
summary::-webkit-details-marker {display: none}
.caret {margin-left: auto; transition: transform .16s}
details[open] .caret {transform: rotate(90deg)}
.span-select {max-width: 100px}
.switch-grid {display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 15px 50px}
.pref-block :deep(.transfer) {gap: 13px}
.sandbox-details .pref-page {margin-top: 24px}
.pref-line {cursor: pointer; font-size: 13px}
.section-title {display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 14px}
.sandbox-grant-head {justify-content: space-between; flex-wrap: wrap}
.prune-btn {display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 500; color: var(--ink)}
@container preferences (max-width: 540px) {
  .shortcuts {grid-template-columns: minmax(0,1fr)}
}
@container preferences (max-width: 480px) {
  .switch-grid {grid-template-columns: minmax(0,1fr)}
  .pref-block :deep(.transfer) {gap: 14px 10px}
}

.limit-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px,100%), 1fr));
  gap: 18px;
}

.limit-grid label {
  min-width: 0;
  display: grid;
  gap: 9px;
}

.limit-grid span {
  font-size: 11px;
  font-weight: 600;
  opacity: 0.68;
}

.limit-grid input {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border-radius: 10px;
  border: 0;
  background: var(--settings-input-bg);
  font-size: 12px;
  font-weight: 600;
  outline: none;
}

.record-list {
  display: grid;
  gap: 10px;
}

.record-row {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 12px;
  border-radius: 12px;
  border: 1px solid var(--glass-border);
  background: rgba(var(--overlay-rgb), 0.07);
}

.record-row strong,
.record-row span,
.record-row small {
  display: block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.record-row strong {
  font-size: 12px;
  font-weight: 650;
}

.record-row span {
  margin-top: 3px;
  font-size: 11px;
  opacity: 0.7;
}

.record-row small {
  margin-top: 3px;
  font-size: 10px;
  opacity: 0.5;
}

.danger-btn,
.clear-btn {
  flex: 0 0 auto;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  font-size: 11px;
  font-weight: 650;
}

.danger-btn {
  width: 30px;
  color: rgb(220 38 38);
  background: rgba(220, 38, 38, 0.10);
}

.clear-btn {
  padding: 0 10px;
  color: var(--accent-color);
  background: rgba(var(--accent-color-rgb), 0.10);
}

.empty-copy {
  font-size: 11px;
  opacity: 0.56;
}

.revoked-box {
  display: grid;
  gap: 6px;
  padding: 10px;
  border-radius: 12px;
  background: rgba(var(--overlay-rgb), 0.06);
}

.revoked-row {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
}

.revoked-row span,
.revoked-row small {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.revoked-row small {
  opacity: 0.54;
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
