<script setup lang="ts">
import {computed, defineAsyncComponent} from 'vue';
import {PhKey, PhLink, PhPackage, PhPower, PhTrash} from '@phosphor-icons/vue';
import type {BookmarkDensity} from '../../../core/config/types.ts';
import type {
  ComponentTile,
  DeclarativeTileDefinition,
  GridPlacement,
  LayoutProfileId,
  SandboxTileDefinition,
  TileInstance,
  TileRuntimeContext,
  TileSizeBreakpoint,
  TileSizeContext,
} from '../../../core/tiles/contracts.ts';
import {provideTileRuntimeContext} from '../../../core/tiles/context.ts';
import {evaluateTileCompatibility} from '../../../core/tiles/compatibility.ts';
import {
  getGrantedTileHostFeatures,
  listMissingTileCapabilityGrants,
  listRequiredTileHostFeatures,
} from '../../../core/tiles/capabilityGrants.ts';
import {getCurrentHostCapabilities} from '../../../core/tiles/hostCapabilities.ts';
import {resolveTileDefinition} from '../../../core/tiles/registry.ts';
import {tileStyleOverrideToCssVars} from '../../../core/tiles/style.ts';
import {measureTilePixels} from '../../../core/tiles/gridMetrics';
import {toLegacyTileHostItem} from '../../../core/tiles/tileHostAdapter.ts';
import {useConfigStore} from '../../../stores/useConfigStore.ts';
import WidgetCard from '../../widgets/components/WidgetCard.vue';
const DeclarativeTileHost = defineAsyncComponent(() => import('./DeclarativeTileHost.vue'));
import GlassCard from './GlassCard.vue';
const SandboxTileHost = defineAsyncComponent(() => import('./SandboxTileHost.vue'));

const props = defineProps<{
  /** Canonical runtime tile; child cards receive only the adapter projection. */
  tile: TileInstance;
  isEditMode: boolean;
  density?: BookmarkDensity;
  siteFlow?: boolean;
  priority?: 'high' | 'low';
  showWidgetName: boolean;
  profile?: LayoutProfileId;
  gridCols?: number;
  gridUnit?: number;
  gridRowHeight?: number;
  iconLimit?: number;
  gridGap?: number;
  gridRowGap?: number;
  placement: GridPlacement;
}>();

const emit = defineEmits<{
  (event: 'contextmenu', value: MouseEvent): void;
  (event: 'site-pointerdown', value: PointerEvent): void;
  (event: 'site-pointermove', value: PointerEvent): void;
  (event: 'site-pointerup', value: PointerEvent): void;
  (event: 'site-pointercancel', value: PointerEvent): void;
  (event: 'site-pointerleave', value: PointerEvent): void;
  (event: 'site-click-capture', value: MouseEvent): void;
  (event: 'recover-tile'): void;
  (event: 'delete-tile'): void;
}>();

const store = useConfigStore();
const tileType = computed(() => props.tile.tileType);
const definition = computed(() => resolveTileDefinition(tileType.value, store.config.tileInstalls));
const isWidget = computed(() => definition.value.renderer.kind === 'widget');
const isDeclarative = computed(() => definition.value.renderer.kind === 'declarative' && props.tile.tileType !== 'site');
const isSandbox = computed(() => definition.value.renderer.kind === 'sandbox' && props.tile.tileType !== 'site');
const isUnsupported = computed(() => definition.value.renderer.kind === 'unsupported');
const componentTile = computed(() => props.tile.tileType !== 'site' ? props.tile as ComponentTile : null);
const declarativeDefinition = computed<DeclarativeTileDefinition | null>(() =>
    definition.value.renderer.kind === 'declarative' ? definition.value as DeclarativeTileDefinition : null,
);
const sandboxDefinition = computed<SandboxTileDefinition | null>(() =>
    definition.value.renderer.kind === 'sandbox' ? definition.value as SandboxTileDefinition : null,
);
const sandboxRuntimeEnabled = computed(() => store.config.runtime?.sandbox?.enabled === true);
const hostCapabilities = computed(() => getCurrentHostCapabilities({sandboxRuntime: sandboxRuntimeEnabled.value}));
const tileStyleVars = computed(() => tileStyleOverrideToCssVars(props.tile.styleOverride));
const normalizePositiveInt = (value: unknown, fallback: number) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(1, Math.round(numeric));
};
const normalizeCoordinate = (value: unknown) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.round(numeric));
};
const resolveBreakpoint = (placement: GridPlacement): TileSizeBreakpoint => {
  if (placement.w <= 1 && placement.h <= 1) return 'mini';
  if (placement.w >= 3 || placement.h >= 3) return 'large';
  if (placement.w > placement.h) return 'wide';
  if (placement.h > placement.w) return 'tall';
  return 'normal';
};
const tilePlacement = computed<GridPlacement>(() => ({
  x: normalizeCoordinate(props.placement?.x),
  y: normalizeCoordinate(props.placement?.y),
  w: normalizePositiveInt(props.placement.w, 1),
  h: normalizePositiveInt(props.placement.h, 1),
}));
const renderItem = computed(() => ({
  ...toLegacyTileHostItem(props.tile),
  w: tilePlacement.value.w,
  h: tilePlacement.value.h,
}));
const tileSizeContext = computed<TileSizeContext>(() => {
  const placement = tilePlacement.value;
  const unit = Math.max(0, Math.round(Number(props.gridUnit || 0)));
  const gap = Math.max(0, Number(props.gridGap || 0));
  const {width, height} = unit > 0
    ? measureTilePixels(placement.w, placement.h, {unit, gap, rowGap: props.gridRowGap})
    : {width: 0, height: 0};
  return {
    profile: props.profile || 'desktop',
    cols: normalizePositiveInt(props.gridCols, placement.w),
    unit,
    gap,
    placement,
    width,
    height: height + ((props.gridRowHeight || unit) - unit) * placement.h,
    breakpoint: resolveBreakpoint(placement),
  };
});
const tileSettings = computed(() => props.tile.tileType === 'site' ? {} : props.tile.settings);
const tileRuntimeContext = computed<TileRuntimeContext>(() => ({
  instanceId: props.tile.id,
  tileType: props.tile.tileType,
  source: definition.value.source,
  settings: tileSettings.value,
  size: tileSizeContext.value,
}));
provideTileRuntimeContext(tileRuntimeContext);
const widgetNameMode = computed(() => {
  if (!props.showWidgetName || !isWidget.value) return 'none';
  if (props.siteFlow && store.config.theme.homeStyle === 'modern') return 'below';
  if (['ip_info','daylight','milestone','time_progress'].includes(renderItem.value.widgetType || '')) return 'below';
  return Math.max(1, Number(renderItem.value.h || 1)) === 1 ? 'overlay' : 'below';
});
const grantedHostFeatures = computed(() => {
  if (!('compatibility' in definition.value)) return [];
  if (definition.value.renderer.kind === 'sandbox') {
    return listRequiredTileHostFeatures(definition.value);
  }
  if (!componentTile.value) return [];
  return getGrantedTileHostFeatures(store.config.runtime?.tileGrants?.grants, componentTile.value.id);
});
const compatibilityStatus = computed(() => {
  if (!('compatibility' in definition.value)) return {state: 'supported' as const};
  return evaluateTileCompatibility({
    compatibility: definition.value.compatibility,
    host: hostCapabilities.value,
    grantedRequiredFeatures: grantedHostFeatures.value,
  });
});
const compatibilityBlocksRender = computed(() =>
    compatibilityStatus.value.state === 'blocked' || compatibilityStatus.value.state === 'unsupported',
);
// A sandbox tile whose package is fine but the global "Sandbox JS 本机实验" switch
// is still off. This is the most common cause of a freshly-created component not
// rendering, so we surface a one-click way to turn the runtime on.
const sandboxRuntimeMissing = computed(() =>
    definition.value.renderer.kind === 'sandbox'
    && !sandboxRuntimeEnabled.value
    && compatibilityStatus.value.state === 'unsupported',
);
const compatibilityMessage = computed(() => {
  if (sandboxRuntimeMissing.value) return 'Sandbox JS 运行时尚未启用，开启后即可运行此组件。';
  const status = compatibilityStatus.value;
  if (status.state === 'blocked' || status.state === 'unsupported') return status.reasons[0] || '组件当前不可用';
  if (status.state === 'degraded') return status.notices[0] || '组件正在降级运行';
  return '';
});
// A placed tile whose package install still exists but was disabled in 组件中心.
// Re-enabling it is the fix, so offer that instead of a dead-end "数据已保留".
const installRecord = computed(() => store.config.tileInstalls?.[tileType.value]);
const disabledInstall = computed(() =>
    isUnsupported.value
    && !!installRecord.value
    && installRecord.value.enabled === false
    && (installRecord.value.runtime === 'sandbox' || installRecord.value.runtime === 'declarative'),
);
const enableSandboxRuntime = () => store.setSandboxRuntimeEnabled(true);
const enableDisabledPackage = () => {
  if (installRecord.value) store.enableTilePackage(tileType.value);
};
const missingCapabilityGrants = computed(() => {
  if (!componentTile.value || !('compatibility' in definition.value) || definition.value.renderer.kind === 'sandbox') return [];
  return listMissingTileCapabilityGrants(definition.value, store.config.runtime?.tileGrants?.grants, componentTile.value.id);
});
const canRestoreAuthorization = computed(() =>
    compatibilityStatus.value.state === 'blocked' && missingCapabilityGrants.value.length > 0,
);
const capabilityLabels: Record<string, string> = {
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
const missingCapabilityLabel = computed(() =>
    missingCapabilityGrants.value.map((feature) => capabilityLabels[feature] || feature).join('、'),
);
const optionalHostOrigins = computed(() => {
  if (!('capabilities' in definition.value)) return [];
  const origins = new Set<string>();
  for (const capability of definition.value.capabilities || []) {
    if (capability.type !== 'network') continue;
    for (const host of capability.hosts || []) {
      try {
        const url = new URL(host.includes('://') ? host : `https://${host}`);
        if (url.protocol === 'https:') origins.add(`${url.protocol}//${url.host}/*`);
      } catch {
        // Invalid host declarations are ignored here; package parsing and fetch gating handle rejection.
      }
    }
  }
  return [...origins];
});
const restoreAuthorization = async () => {
  if (!componentTile.value) return;
  let features = [...missingCapabilityGrants.value];
  if (hostCapabilities.value.target === 'extension' && missingCapabilityGrants.value.includes('networkProxy')) {
    const results = await Promise.all(optionalHostOrigins.value.map((origin) => store.requestOptionalHostPermission(origin)));
    const granted = results.length > 0 && results.every((result) => result.ok && result.granted);
    if (!granted) features = features.filter((feature) => feature !== 'networkProxy');
  }
  if (features.length) store.grantTileCapabilities(componentTile.value.id, features);
};
const recoveryAction = computed(() => {
  if (sandboxRuntimeMissing.value) return {label: '启用运行时', icon: PhPower, run: enableSandboxRuntime};
  if (canRestoreAuthorization.value) return {label: '恢复授权', icon: PhKey, run: restoreAuthorization};
  if (disabledInstall.value) return {label: '启用组件', icon: PhPower, run: enableDisabledPackage};
  if (isUnsupported.value) return {label: '重新关联', icon: PhLink, run: () => emit('recover-tile')};
  return null;
});
</script>

<template>
  <div
      class="tile-host w-full h-full min-w-0 min-h-0"
      :style="tileStyleVars"
      :data-tile-type="tileType"
      :data-tile-renderer="definition.renderer.kind"
      :data-tile-density="tile.styleOverride?.density"
      :data-tile-profile="tileSizeContext.profile"
      :data-tile-breakpoint="tileSizeContext.breakpoint"
      @contextmenu.prevent.stop="emit('contextmenu', $event)"
  >
    <div
        v-if="compatibilityStatus.state === 'degraded'"
        class="compatibility-notice"
        role="status"
    >
      {{ compatibilityMessage }}
    </div>

    <div v-if="compatibilityBlocksRender || isUnsupported" class="unsupported-tile w-full h-full">
      <div class="unsupported-info" role="status">
        <PhPackage v-if="isUnsupported" class="package-icon" :size="28" weight="duotone" aria-hidden="true"/>
        <strong class="truncate max-w-full" :title="definition.label">{{ tile.title || definition.label }}</strong>
        <span>{{ compatibilityBlocksRender ? compatibilityMessage : disabledInstall ? '组件已禁用' : '缺少组件包' }}</span>
        <small v-if="missingCapabilityLabel && !sandboxRuntimeMissing">{{ missingCapabilityLabel }}</small>
      </div>
      <div class="unsupported-actions ignore-drag" @pointerdown.stop @mousedown.stop @touchstart.stop>
        <button v-if="recoveryAction" type="button" :title="recoveryAction.label" :aria-label="recoveryAction.label"
                @click.stop="recoveryAction.run()">
          <component :is="recoveryAction.icon" class="recovery-icon" :size="17" aria-hidden="true"/>
          <span>{{ recoveryAction.label }}</span>
        </button>
        <button v-if="!isEditMode" type="button" class="remove-card" title="删除卡片" aria-label="删除卡片"
                @click.stop="emit('delete-tile')">
          <PhTrash :size="17" aria-hidden="true"/>
        </button>
      </div>
    </div>

    <div
        v-else-if="isWidget"
        class="widget-host-shell w-full h-full overflow-hidden"
        :class="{'with-caption': widgetNameMode === 'below'}"
    >
      <WidgetCard :item="renderItem" :isEditMode="isEditMode"/>

      <div
          v-if="widgetNameMode === 'overlay'"
          class="absolute left-2 right-2 bottom-2 flex justify-center pointer-events-none z-10"
      >
        <div class="widget-name-pill max-w-full truncate">
          {{ renderItem.title || definition.label }}
        </div>
      </div>
    </div>

    <div
        v-else-if="isDeclarative && componentTile && declarativeDefinition"
        class="declarative-host-shell w-full h-full overflow-hidden"
    >
      <DeclarativeTileHost :tile="componentTile" :definition="declarativeDefinition"/>
    </div>

    <div
        v-else-if="isSandbox && componentTile && sandboxDefinition"
        class="sandbox-host-shell w-full h-full overflow-hidden"
    >
      <SandboxTileHost
          :tile="componentTile"
          :definition="sandboxDefinition"
          :enabled="sandboxRuntimeEnabled"
          @contextmenu="emit('contextmenu', $event)"
      />
    </div>

    <div
        v-else
        class="w-full h-full flex flex-col items-center justify-start"
        @pointerdown="emit('site-pointerdown', $event)"
        @pointermove="emit('site-pointermove', $event)"
        @pointerup="emit('site-pointerup', $event)"
        @pointercancel="emit('site-pointercancel', $event)"
        @pointerleave="emit('site-pointerleave', $event)"
        @click.capture="emit('site-click-capture', $event)"
    >
      <GlassCard
          :item="renderItem"
          :isEditMode="isEditMode"
          :density="density"
          :icon-limit="iconLimit"
          :tile-width="tileSizeContext.width" :tile-height="tileSizeContext.height"
          :flowOverride="tile.tileType==='site' && (!siteFlow || !!tile.flowSize)"
          :cardSpanW="tilePlacement.w"
          :cardSpanH="tilePlacement.h"
          :priority="priority"
          :styleOverride="tile.styleOverride"
      />
    </div>
    <div v-if="widgetNameMode === 'below' && !compatibilityBlocksRender"
         class="widget-caption truncate" :title="renderItem.title || definition.label"
         :style="{fontSize: store.config.theme.iconTextSize+'px'}">
      {{renderItem.title || definition.label}}
    </div>
  </div>
</template>

<style scoped>
.widget-host-shell.with-caption {height:calc(100% - var(--caption-height,26px))}
.widget-caption {
  height:var(--caption-height,26px);
  line-height:var(--caption-height,26px);
  text-align:center;
  color:var(--home-ink,var(--text-primary));
  text-shadow:var(--home-text-shadow,none);
  font-weight:500;
}
.widget-name-pill {
  padding: 6px 10px;
  border-radius: 10px;
  font-size: 11px;
  line-height: 1;
  font-weight: 700;
  background: rgba(var(--overlay-rgb), 0.25);
  border: 1px solid rgba(var(--overlay-rgb), 0.18);
  backdrop-filter: blur(10px) saturate(140%);
  -webkit-backdrop-filter: blur(10px) saturate(140%);
  color: var(--text-primary);
}

.tile-host {
  position: relative;
  --tile-radius: 18px;
  --tile-icon-scale: 1;
  --tile-elevation: 1;
  --tile-accent: var(--accent-color);
  --tile-accent-color: var(--accent-color);
  --tile-surface: transparent;
}

.compatibility-notice {
  position: absolute;
  left: 10px;
  right: 10px;
  top: 10px;
  z-index: 35;
  min-height: 28px;
  display: flex;
  align-items: center;
  padding: 6px 9px;
  border-radius: 10px;
  background: rgba(245, 158, 11, 0.13);
  border: 1px solid rgba(245, 158, 11, 0.22);
  color: rgb(217 119 6);
  font-size: 10px;
  line-height: 1.25;
  font-weight: 800;
  pointer-events: none;
}

.widget-host-shell {
  border-radius: var(--tile-radius);
}

.sandbox-host-shell {
  border-radius: var(--tile-radius);
}

.unsupported-tile {
  container-type: size;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 6px;
  border-radius: var(--tile-radius);
  background: var(--home-panel, var(--settings-panel));
  border: 1px solid var(--home-border, var(--settings-border));
  color: var(--home-ink, var(--text-primary));
  backdrop-filter: blur(16px);
}

.unsupported-info {
  display: grid;
  justify-items: center;
  width: 100%;
  min-height: 0;
  gap: 3px;
  text-align: center;
  font-size: 12px;
  line-height: 1.45;
  overflow-wrap: anywhere;
  overflow: auto;
}

.unsupported-info strong {font-size: 14px; font-weight: 600}
.unsupported-info span, .unsupported-info small {opacity: .8}
.package-icon {margin-bottom: 3px}
.unsupported-actions {display: flex; max-width: 100%; gap: 6px}
.recovery-icon {display: none}
.unsupported-actions:empty {display: none}
.unsupported-actions button {
  display: grid;
  place-items: center;
  min-height: 32px;
  padding: 0 11px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 500;
  background: var(--home-hover, var(--settings-input-bg));
}
.unsupported-actions button:hover {background: color-mix(in srgb, currentColor 22%, transparent)}
.unsupported-actions .remove-card {width: 32px; padding: 0}
.unsupported-actions .remove-card:hover {background: #c33242; color: #fff}
@container (max-height: 120px) {
  .package-icon {display: none}
}
@container (max-width: 124px) {
  .unsupported-actions {gap: 3px}
  .unsupported-actions button {padding: 0; width: 32px; min-width: 0}
  .unsupported-actions span {display: none}
  .recovery-icon {display: block}
}
@container (max-height: 82px) {
  .unsupported-info span, .unsupported-info small {display: none}
}
@container (max-height: 64px) {
  .unsupported-info {display: none}
}
</style>
