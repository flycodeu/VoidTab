<script setup lang="ts">
import {inject, onBeforeUnmount, onMounted, ref, shallowRef, computed, CSSProperties, watch, watchEffect} from "vue";
import {VueDraggable} from "vue-draggable-plus";
import {useDebounceFn} from "@vueuse/core";

// Stores
import {useConfigStore} from "../../../stores/useConfigStore.ts";
import {useUiStore} from "../../../stores/ui/useUiStore.ts";
import {useStateStore} from "../../../stores/useStateStore.ts";

// Components
import {touchWorkspace} from "../../../core/tiles/siteFolders";
import FolderTile from "./FolderTile.vue";
import {getSiteBrandPreset} from "../../../shared/utils/brandIcons";
import {useSiteMove} from "../composables/useSiteMove";
import TileHost from "./TileHost.vue";
import AddCard from "./AddCard.vue";
import GroupHeaderBar from "../../widgets/components/widget-panel/GroupHeaderBar.vue";
import {useDeleteConfirm} from "../../confirm-delete/composables/useDeleteConfirm";
import {planFlowDrop} from '../../../core/tiles/flowDrop';
import {useFolderDrop} from "../composables/useFolderDrop";
import EmptyState from "../../../shared/ui/EmptyState.vue";
import {
  PhArrowDown,
  PhArrowLeft,
  PhArrowRight,
  PhArrowUp,
  PhArrowCounterClockwise,
  PhArrowsIn,
  PhArrowsOut,
  PhCopy,
  PhDesktop,
  PhDeviceMobile,
  PhDeviceTablet,
  PhPlus,
  PhFolderSimplePlus,
  PhSquaresFour,
  PhCaretDown,
  PhX,
} from "@phosphor-icons/vue";

// Composables
import {useVisibleGroups} from "../composables/useVisibleGroups.ts";
import {useToast} from "../../../shared/composables/useToast.ts";
import {queueSiteIconPreload, type SiteIconPreloadHandle} from "../../../shared/utils/iconPreloader.ts";
import {isExtensionContext} from "../../../shared/utils/icon.ts";

// Types
import type {GroupSortKey} from "../../../core/config/types.ts";
import type {GridPlacement, LayoutProfileId, TileLayouts, TileSizeRules} from "../../../core/tiles/contracts.ts";
import {resolveGridAlignment, shortcutLimit, cloneDefaultWorkspaceLayout, getFlowGridMetrics, measureTilePixels, getGridMetrics, MAX_TILE_SPAN, resolveLayoutProfileId, type GridMetrics} from "../../../core/tiles/gridMetrics.ts";
import {findFirstAvailablePlacement, solveCanvasLayout, type LayoutCommand} from "../../../core/tiles/layoutSolver.ts";
import {resolveTileDefinition} from "../../../core/tiles/registry.ts";
import {
  getTileDesktopSize,
  getTileFallbackTitle,
  getTileTitle,
  getTileUrl,
  getWorkspaceTileCount,
  getWorkspaceTiles,
  isComponentTile,
  isSiteTile,
  setTileLayouts,
  type RuntimeTile,
  type RuntimeWorkspace,
} from "../../../core/tiles/tileAccess.ts";

import {desktopEntries, fitSize, mixedColumns, type DesktopEntry} from '../../../core/tiles/mixedGrid';
import type {SiteTile} from '../../../core/tiles/contracts';
import {useFlowResize} from '../composables/useFlowResize';

type LayoutItem = DesktopEntry;
type LayoutGroup = RuntimeWorkspace;

const props = defineProps<{
  activeGroupId: string;
  isEditMode: boolean;
  siteCardW: number;
  siteCardH: number;
}>();

const emit = defineEmits<{
  (e: "openSettings"): void;
  (e: "openGroupDialog"): void;
  (e: "openWidgets", groupId?: string): void;
}>();

const store = useConfigStore();
const ui = useUiStore();
const statsStore = useStateStore();
const toast = useToast();
const modern = computed(() => store.config.theme.homeStyle === 'modern');
const moveTile = useSiteMove();
const canvasItems = perGroup(desktopEntries);
const layoutsOf = (item: LayoutItem) => item.tileType === 'folder' ? item.folder.layouts : item.layouts;
const folderMembers = perGroup(group => {
  const members = new Map<string,SiteTile[]>();
  for (const folder of group.folders || []) members.set(folder.id, []);
  for (const tile of group.tiles) if (isSiteTile(tile) && tile.folderId) members.get(tile.folderId)?.push(tile);
  return members;
});

const dialog = inject("dialog") as { openAddDialog: (gid: string) => void } | undefined;
const openAddDialog = (gid: string) => dialog?.openAddDialog?.(gid);

const {visibleGroups} = useVisibleGroups({
  groups: () => store.config.layout || [],
  isEditMode: () => props.isEditMode,
  activeGroupId: () => props.activeGroupId,
  showAllGroups: () => !!store.config.theme.showAllGroupsInMain,
  dragState: ui.dragState,
});

const visibleLayoutGroups = computed(() => visibleGroups.value as LayoutGroup[]);
const hasVisibleGroups = computed(() => visibleLayoutGroups.value.length > 0);

const activeGroupData = computed(() => {
  return (store.config.layout as any[]).find((g) => g.id === props.activeGroupId) as LayoutGroup | undefined;
});

/** ----------------------------------------------------------------
 * 严格网格系统 (Strict Grid System)
 * ---------------------------------------------------------------- */
const isMobile = ref(false);
let mq: MediaQueryList | null = null;
const MOBILE_COLS = 4;
const MOBILE_COLS_NARROW = 3;
const NARROW_MOBILE_WIDTH = 430;
const viewportW = ref(typeof window !== "undefined" ? window.innerWidth : 1280);
const mobileCols = computed(() => viewportW.value < NARROW_MOBILE_WIDTH ? MOBILE_COLS_NARROW : MOBILE_COLS);

const gridHostEl = ref<HTMLElement | null>(null);
const hostWidth = ref(1280);
const availableGridWidth = computed(() => Math.min(hostWidth.value, Number(store.config.theme.gridMaxWidth) || 2000));
let ro: ResizeObserver | null = null;
let onWindowResize: (() => void) | null = null;
let pendingGridMeasureFrame: number | null = null;

const activeLayoutProfile = computed<LayoutProfileId>(() =>
    resolveLayoutProfileId(availableGridWidth.value, isMobile.value)
);

const layoutProfileOptions = [
  {id: 'desktop' as const, label: '桌面', icon: PhDesktop},
  {id: 'tablet' as const, label: '平板', icon: PhDeviceTablet},
  {id: 'mobile' as const, label: '手机', icon: PhDeviceMobile},
];
const profileOverrideByGroup = ref<Partial<Record<string, LayoutProfileId>>>({});

const getGroupProfile = (group: LayoutGroup): LayoutProfileId =>
    props.isEditMode && isCanvasLayout(group)
        ? profileOverrideByGroup.value[group.id] || activeLayoutProfile.value
        : activeLayoutProfile.value;

const editPadding = 16;
const editInset = computed(() => props.isEditMode ? 2 * (editPadding + 1) : 0);
const flowTrailingCount = computed(() => Number(!modern.value) + Number(props.isEditMode));
const flowWidth = computed(() => Math.max(1, hostWidth.value - editInset.value));
const flowMetrics = computed(() => {
  const theme = store.config.theme;
  const options = ui.gridPreview ?? theme.flowGrid;
  const width = Math.min(flowWidth.value, options?.width ?? (theme.gridMaxWidth || 2000));
  return getFlowGridMetrics(flowWidth.value, resolveLayoutProfileId(width, isMobile.value), theme, options);
});
watchEffect(() => {
  ui.gridSpace = {width: flowWidth.value, canvas: activeGroupData.value?.workspaceLayout?.mode === 'canvas'};
});
const getGroupMetricsForProfile = (group: LayoutGroup, profile: LayoutProfileId): GridMetrics => {
  const width = Math.max(1, availableGridWidth.value - editInset.value);
  if (isCanvasLayout(group)) {
    const metrics = getGridMetrics(width, profile, group.workspaceLayout, profile === 'mobile' ? mobileCols.value : undefined);
    if (props.isEditMode && profileOverrideByGroup.value[group.id] && profile !== activeLayoutProfile.value) return metrics;
    const capacity = Math.max(1, Math.floor((width + metrics.gap) / (metrics.unit + metrics.gap)));
    return {...metrics, cols:Math.min(metrics.cols, capacity), unit:Math.min(width, metrics.unit)};
  }
  return flowMetrics.value;
};

// Keep one reactive result per workspace. Hidden workspaces can be garbage collected.
function perGroup<T>(derive: (group: LayoutGroup) => T) {
  const cache = new WeakMap<LayoutGroup, Readonly<{value: T}>>();
  return (group: LayoutGroup): T => {
    let result = cache.get(group);
    if (!result) {
      result = computed(() => derive(group));
      cache.set(group, result);
    }
    return result.value;
  };
}

const getGroupMetrics = perGroup(group => getGroupMetricsForProfile(group, getGroupProfile(group)));

const getWidgetTitle = (item: RuntimeTile) => getTileFallbackTitle(item, '未命名组件');

const getItemTitle = (item: any) => {
  if (!item) return "未命名项目";
  if (item.tileType === 'folder') return item.folder.title;
  if (isComponentTile(item)) return getWidgetTitle(item);
  return getTileTitle(item).trim() || "未命名网站";
};

const getItemKindLabel = (item: any) => isComponentTile(item) ? "组件" : "网站";

const isGroupEmpty = (group: LayoutGroup) => getWorkspaceTileCount(group) === 0 && !group.folders?.length;

const handleEmptyGroupAction = (groupId: string) => {
  openAddDialog(groupId);
  ui.announce("已打开添加网站窗口");
};

function recalcGrid() {
  const el = gridHostEl.value;
  if (!el) return;

  const shellWidth = el.clientWidth;
  if (shellWidth <= 0) return;

  const style = window.getComputedStyle(el);
  const padX = (parseFloat(style.paddingLeft || "0") + parseFloat(style.paddingRight || "0")) || 0;
  const width = Math.floor(Math.min(shellWidth, el.getBoundingClientRect().width) - padX);
  if (width <= 0) return;

  hostWidth.value = width;
}

/**
 * Container width changes caused by focus/sidebar transitions must update in the
 * next frame, not after the normal resize debounce. Otherwise a fixed grid is
 * briefly centered with stale column metrics and appears to jump.
 */
const scheduleImmediateGridMeasure = () => {
  if (pendingGridMeasureFrame !== null) return;
  pendingGridMeasureFrame = window.requestAnimationFrame(() => {
    pendingGridMeasureFrame = null;
    recalcGrid();
  });
};

const onMqChange = () => {
  isMobile.value = !!mq?.matches;
  recalcGrid();
};

onMounted(() => {
  mq = window.matchMedia("(max-width: 767px)");
  onWindowResize = () => {
    viewportW.value = window.innerWidth;
    scheduleImmediateGridMeasure();
  };
  window.addEventListener("resize", onWindowResize, {passive: true});
  onMqChange();
  mq.addEventListener?.("change", onMqChange);

  // ResizeObserver already runs after layout, before paint. Waiting another
  // frame here would briefly draw desktop tracks on a narrower screen.
  ro = new ResizeObserver(([entry]) => {
    const width = Math.floor(entry.contentRect.width);
    if (width > 0) hostWidth.value = width;
  });
  if (gridHostEl.value) ro.observe(gridHostEl.value);
});

onBeforeUnmount(() => {
  iconPreloadDisposed = true;
  cancelIconPreloadBatches();
  if (steadyIconPreloadTimer !== null) {
    window.clearTimeout(steadyIconPreloadTimer);
    steadyIconPreloadTimer = null;
  }
  mq?.removeEventListener?.("change", onMqChange);
  ro?.disconnect();
  if (onWindowResize) window.removeEventListener("resize", onWindowResize);
  if (pendingGridMeasureFrame !== null) window.cancelAnimationFrame(pendingGridMeasureFrame);
  resetLongPressState();
  suppressNextSiteClick = null;
  ro = null;
  onWindowResize = null;
  pendingGridMeasureFrame = null;
  stopCanvasGesture(false);
});

const trackWidth = (metrics: GridMetrics) =>
    measureTilePixels(metrics.cols, 1, metrics).width + editInset.value;

// Keep the measuring parent independent from the calculated track width.
const alignment = computed(() => resolveGridAlignment(
  ui.gridPreview ?? store.config.theme.flowGrid,
  !modern.value || store.config.theme.showAllGroupsInMain || visibleLayoutGroups.value.length > 1,
));
const groupStyle = (group: LayoutGroup): CSSProperties => {
  const metrics = getGroupMetrics(group);
  const minWidth = props.isEditMode ? 720 : 240;
  const width = Math.max(minWidth, trackWidth(metrics));
  if (isCanvasLayout(group)) return {maxWidth:Math.min(width,availableGridWidth.value)+'px'};
  // Automatic alignment keeps the main column centered under the clock and
  // lines up short rows with their headings. Explicit alignment also moves it.
  const align = (ui.gridPreview ?? store.config.theme.flowGrid)?.align;
  return {
    maxWidth:width+'px',
    marginLeft:align==='left' ? 0 : 'auto',
    marginRight:align==='right' ? 0 : 'auto',
  };
};

/** 固定单元网格：列数随容器变化，单元本身保持确定。 */
const gridStyleOf = perGroup<CSSProperties>(group => {
  const metrics = getGroupMetrics(group);
  const flow = !isCanvasLayout(group);
  const sizes = flow ? modelValueOf(group).map(item => renderPlacements(group)[item.id]) : [];
  if (flow) for (let i=0; i<flowTrailingCount.value; i++) sizes.push({x:0,y:0,w:1,h:1});
  const cols = flow ? mixedColumns(sizes, metrics.cols) : metrics.cols;
  return {
    display: 'grid',
    '--caption-height': Math.ceil(Number(store.config.theme.iconTextSize || 13)*1.35) + 7 + 'px',
    gridTemplateColumns: `repeat(${cols}, ${metrics.unit}px)`,
    gridAutoRows: `${isCanvasLayout(group) ? metrics.unit : Math.max(metrics.unit, minimumIconHeight.value)}px`,
    columnGap: metrics.gap+'px',
    rowGap: (metrics.rowGap ?? metrics.gap)+'px',
    width: '100%',
    minWidth: 0,
    justifyContent: !flow || alignment.value === 'center' ? 'safe center'
        : alignment.value === 'right' ? 'safe end' : 'start',
    justifyItems: 'stretch',
    alignItems: 'start',
    gridAutoFlow: 'row',
    '--edit-padding': editPadding + 'px',
    '--grid-unit': `${metrics.unit}px`,
    '--grid-gap': `${metrics.gap}px`,
  };
});
const minimumIconHeight = computed(() => {
  const {iconSize, iconTextSize, showIconName} = store.config.theme;
  return Number(iconSize) + (showIconName ? Math.ceil(Number(iconTextSize) * 1.35) + (modern.value ? 7 : 10) : 0);
});
const iconLimit = perGroup(group => {
  const {unit} = getGroupMetrics(group);
  if (!isCanvasLayout(group)) return unit;
  const caption = minimumIconHeight.value - Number(store.config.theme.iconSize);
  return Math.max(20,unit-caption);
});
const densityItemClass = computed(() => `density-mode-${store.config.theme.density || "normal"}`);

const PRELOAD_CURRENT_GROUP_LIMIT = 48;
const PRELOAD_NEIGHBOR_GROUP_LIMIT = 36;
const PRELOAD_STARTUP_WINDOW_MS = 5000;
const PRELOAD_STARTUP_CURRENT_GROUP_LIMIT = 18;
let primaryIconPreload: SiteIconPreloadHandle | null = null;
let secondaryIconPreload: SiteIconPreloadHandle | null = null;
let iconPreloadDisposed = false;
let steadyIconPreloadTimer: number | null = null;
const mainGridCreatedAt = globalThis.performance?.now ? globalThis.performance.now() : Date.now();
const gridNow = () => globalThis.performance?.now ? globalThis.performance.now() : Date.now();
const isStartupPreloadWindow = () => gridNow() - mainGridCreatedAt < PRELOAD_STARTUP_WINDOW_MS;

const isAutoIconSiteItem = (item: RuntimeTile) => {
  if (!item || !isSiteTile(item)) return false;
  const iconType = item.iconType || "auto";
  return iconType === "auto" && !getSiteBrandPreset(item) && typeof item.url === "string" && item.url.trim().length > 0;
};

const collectAutoIconUrls = (groups: LayoutGroup[], limit: number) => {
  const urls: string[] = [];
  const seen = new Set<string>();

  for (const group of groups) {
    for (const item of getWorkspaceTiles(group)) {
      if (!isAutoIconSiteItem(item)) continue;
      const url = getTileUrl(item).trim();
      if (!url || seen.has(url)) continue;
      seen.add(url);
      urls.push(url);
      if (urls.length >= limit) return urls;
    }
  }

  return urls;
};

const getNeighborGroups = () => {
  const groups = store.config.layout as LayoutGroup[];
  const activeIndex = groups.findIndex((group) => group.id === props.activeGroupId);
  if (activeIndex < 0) return [];

  return [groups[activeIndex - 1], groups[activeIndex + 1]].filter(Boolean) as LayoutGroup[];
};

const cancelIconPreloadBatches = () => {
  primaryIconPreload?.cancel();
  secondaryIconPreload?.cancel();
  primaryIconPreload = null;
  secondaryIconPreload = null;
};

const scheduleIconPreloadBatches = useDebounceFn(() => {
  if (iconPreloadDisposed) return;
  cancelIconPreloadBatches();

  const runtime = store.config.runtime;
  if (!runtime) return;

  const inExtension = isExtensionContext();
  const startup = isStartupPreloadWindow();
  if (startup && steadyIconPreloadTimer === null && typeof window !== "undefined") {
    steadyIconPreloadTimer = window.setTimeout(() => {
      steadyIconPreloadTimer = null;
      if (!iconPreloadDisposed) scheduleIconPreloadBatches();
    }, PRELOAD_STARTUP_WINDOW_MS + 350);
  } else if (!startup && steadyIconPreloadTimer !== null) {
    window.clearTimeout(steadyIconPreloadTimer);
    steadyIconPreloadTimer = null;
  }

  const currentGroup = activeGroupData.value;
  const currentLimit = inExtension
      ? (startup ? PRELOAD_STARTUP_CURRENT_GROUP_LIMIT : PRELOAD_CURRENT_GROUP_LIMIT)
      : (startup ? 8 : 12);
  const currentUrls = collectAutoIconUrls(currentGroup ? [currentGroup] : [], currentLimit);
  if (currentUrls.length) {
    primaryIconPreload = queueSiteIconPreload(currentUrls, runtime, {
      concurrency: startup ? (isMobile.value ? 1 : 2) : (isMobile.value ? 2 : (inExtension ? 5 : 2)),
      fastFirst: true,
      fastTimeoutMs: 900,
      timeoutMs: 1400,
      browserWarm: true,
      browserWarmLimit: startup ? 1 : (inExtension ? 3 : 2),
      backgroundUpgrade: false,
      idleTimeoutMs: startup ? 1200 : 250,
    });
  }

  const neighborUrls = startup ? [] : collectAutoIconUrls(getNeighborGroups(), inExtension ? PRELOAD_NEIGHBOR_GROUP_LIMIT : 4);
  if (neighborUrls.length) {
    secondaryIconPreload = queueSiteIconPreload(neighborUrls, runtime, {
      concurrency: inExtension ? 2 : 1,
      fastFirst: true,
      fastTimeoutMs: 1000,
      timeoutMs: 1800,
      browserWarm: true,
      browserWarmLimit: inExtension ? 2 : 1,
      backgroundUpgrade: false,
      idleTimeoutMs: inExtension ? 1600 : 5000,
    });
  }
}, 250, {maxWait: 1000});

const iconPreloadSignature = computed(() => {
  const groups = store.config.layout as LayoutGroup[];
  return [
    props.activeGroupId,
    store.config.runtime?.siteIcons?.version || 0,
    groups.map((group) => {
      const sample = collectAutoIconUrls([group], 12).join(",");
      return `${group.id}:${getWorkspaceTileCount(group)}:${sample}`;
    }).join("|"),
  ].join("::");
});

watch(iconPreloadSignature, () => scheduleIconPreloadBatches(), {immediate: true, flush: "post"});

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const clampSpan = (value: unknown, fallback: number, max = MAX_TILE_SPAN) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return clamp(Math.round(numeric), 1, max);
};

const clampCoordinate = (value: unknown, fallback = 0) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return clamp(Math.round(numeric), 0, 10000);
};

const isCanvasLayout = (group: LayoutGroup) => group.workspaceLayout?.mode === 'canvas';

const getTileSizeRules = (item: LayoutItem): TileSizeRules | undefined => {
  if (item.tileType === 'folder') return {min:{w:1,h:1},max:shortcutLimit,default:{w:1,h:1}};
  const definition = resolveTileDefinition(item.tileType, store.config.tileInstalls);
  return 'sizes' in definition ? definition.sizes : undefined;
};

const getCanvasSizeRules = (group: LayoutGroup) => Object.fromEntries(
    canvasItems(group).map((item) => [item.id, getTileSizeRules(item)]),
) as Record<string, TileSizeRules | undefined>;

const {flowResize, startFlowResize, cancelFlowResize} = useFlowResize(getTileSizeRules);
const getFlowItemSize = (item: LayoutItem, metrics: GridMetrics) => {
  if (flowResize.value?.id === item.id) return fitSize(flowResize.value, metrics.cols);
  if (item.tileType === 'folder') {
    const lateral = store.config.theme.folderLabel === 'right' && store.config.theme.showIconName;
    return fitSize(item.folder.flowSize || {w:lateral ? 2 : 1, h:1}, metrics.cols);
  }
  if (!isComponentTile(item)) {
    if (item.flowSize) return fitSize(item.flowSize,metrics.cols);
    if ((store.config.theme.siteLayoutMode || 'icon') !== 'card') return {w: 1, h: 1};
    return fitSize({
      w: clampSpan(props.siteCardW || store.config.theme.siteCard?.w || 3, 1),
      h: clampSpan(props.siteCardH || store.config.theme.siteCard?.h || 1, 1),
    },metrics.cols);
  }
  const size = getTileDesktopSize(item);
  return {
    w: clampSpan(size.w, 2, metrics.cols),
    h: clampSpan(size.h, 2),
  };
};

const getCanvasItemSize = (item: LayoutItem, metrics: GridMetrics) => {
  if (item.tileType === 'folder') return fitSize(layoutsOf(item)?.desktop || getFlowItemSize(item, metrics),metrics.cols);
  const desktopSize = getTileDesktopSize(item);
  const sizeRules = getTileSizeRules(item);
  const profileFallbackSize = metrics.profile === 'mobile' && !layoutsOf(item)?.mobile
      ? sizeRules?.mobileFallback
      : undefined;
  const preferredSize = profileFallbackSize || desktopSize || sizeRules?.default || {w: 1, h: 1};
  const hasStoredLayout = !!layoutsOf(item)?.desktop;
  const legacySiteCard = !isComponentTile(item)
      && !hasStoredLayout
      && (store.config.theme.siteLayoutMode || 'icon') === 'card';
  return {
    w: legacySiteCard
        ? clampSpan(props.siteCardW || store.config.theme.siteCard?.w || 3, 1, metrics.cols)
        : clampSpan(preferredSize.w, isComponentTile(item) ? 2 : 1, metrics.cols),
    h: legacySiteCard
        ? clampSpan(props.siteCardH || store.config.theme.siteCard?.h || 1, 1)
        : clampSpan(preferredSize.h, isComponentTile(item) ? 2 : 1),
  };
};

const isPlacementWithinMetrics = (placement: GridPlacement, metrics: GridMetrics) =>
    placement.x >= 0
    && placement.y >= 0
    && placement.w >= 1
    && placement.h >= 1
    && placement.x + placement.w <= metrics.cols;

const getStoredPlacement = (item: LayoutItem, profile: LayoutProfileId) =>
    layoutsOf(item)?.[profile] || layoutsOf(item)?.desktop;

const collectCanvasPlacements = (group: LayoutGroup, metrics = getGroupMetrics(group)) => {
  const placements: Record<string, GridPlacement> = Object.create(null);
  const ordered = [...canvasItems(group)].sort((a,b) =>
    Number(!!getStoredPlacement(b, metrics.profile)) - Number(!!getStoredPlacement(a, metrics.profile)));
  for (const item of ordered) {
    const stored = getStoredPlacement(item, metrics.profile);
    const fallback = getCanvasItemSize(item, metrics);
    const size = stored && (item.tileType === 'site' || item.tileType === 'folder')
      ? fitSize(stored,metrics.cols) : fallback;
    const candidate = stored
      ? {
          x: clampCoordinate(stored.x),
          y: clampCoordinate(stored.y),
          w: clampSpan(stored.w, size.w, metrics.cols),
          h: item.tileType === 'site' || item.tileType === 'folder' ? size.h : clampSpan(stored.h, size.h),
        }
        : undefined;
    if (candidate && isPlacementWithinMetrics(candidate, metrics)
        && !Object.values(placements).some((other) => candidate.x < other.x + other.w
            && candidate.x + candidate.w > other.x
            && candidate.y < other.y + other.h
            && candidate.y + candidate.h > other.y)) {
      placements[item.id] = candidate;
      continue;
    }
    const placement = findFirstAvailablePlacement(placements, metrics.cols, size);
    if (placement) placements[item.id] = placement;
  }
  return placements;
};

// Drag operations still compute snapshots for their explicit source/target profiles.
const canvasPreview = shallowRef<{group: LayoutGroup; placements: Record<string,GridPlacement>}>();
const renderPlacements = perGroup(group => {
  if (canvasPreview.value?.group === group) return canvasPreview.value.placements;
  const metrics = getGroupMetrics(group);
  if (isCanvasLayout(group)) return collectCanvasPlacements(group, metrics);
  const result: Record<string, GridPlacement> = Object.create(null);
  for (const tile of canvasItems(group)) {
    result[tile.id] = {x:0, y:0, ...getFlowItemSize(tile, metrics)};
  }
  return result;
});

const getTileRenderPlacement = (
    group: LayoutGroup,
    item: LayoutItem,
    metrics = getGroupMetrics(group),
): GridPlacement => {
  const cached = renderPlacements(group)[item.id];
  if (cached) return cached;
  const size = isCanvasLayout(group) ? getCanvasItemSize(item, metrics) : getFlowItemSize(item, metrics);
  return {x:0, y:0, ...size};
};

const getItemStyle = (group: LayoutGroup, item: LayoutItem): CSSProperties => {
  const metrics = getGroupMetrics(group);
  const canvas = isCanvasLayout(group);
  const placement = getTileRenderPlacement(group, item, metrics);
  if (canvas) {
    return {
      gridColumnStart: placement.x + 1,
      gridColumnEnd: `span ${placement.w}`,
      gridRowStart: placement.y + 1,
      gridRowEnd: `span ${placement.h}`,
      width: '100%',
      height: '100%',
      minWidth: 0,
      minHeight: 0,
    };
  }
  return {
    gridColumn: `span ${placement.w}`,
    gridRow: `span ${placement.h}`,
    width: '100%',
    height: '100%',
    minWidth: 0,
    minHeight: 0,
  };
};

const applyCanvasPlacements = (
    group: LayoutGroup,
    profile: LayoutProfileId,
    placements: Record<string, GridPlacement>,
) => {
  for (const item of canvasItems(group)) {
    const placement = placements[item.id];
    if (!placement) continue;
    const existing = layoutsOf(item);
    const layouts: TileLayouts = {
      desktop: existing?.desktop || {...placement},
      ...(existing?.tablet ? {tablet: existing.tablet} : {}),
      ...(existing?.mobile ? {mobile: existing.mobile} : {}),
      [profile]: {...placement},
    };
    if (samePlacement(existing?.[profile], placement)) continue;
    if (item.tileType === 'folder') {
      item.folder.layouts = layouts;
      touchWorkspace(group);
      continue;
    }
    setTileLayouts(item, layouts);
  }
};

const initializeCanvasLayout = (group: LayoutGroup, metrics = getGroupMetrics(group)) => {
  const placements = collectCanvasPlacements(group, metrics);
  applyCanvasPlacements(group, metrics.profile, placements);
  return placements;
};

const toggleCanvasLayout = (group: LayoutGroup) => {
  const current = group.workspaceLayout || cloneDefaultWorkspaceLayout();
  const nextMode = current.mode === 'canvas' ? 'flow' : 'canvas';
  group.workspaceLayout = {...current, mode: nextMode};
  touchWorkspace(group);
  if (nextMode === 'canvas') {
    group.sortKey = 'custom';
    initializeCanvasLayout(group);
    toast.success(`「${group.title}」已切换为自由布局。`);
    ui.announce(`${group.title}已切换为自由布局`);
  } else {
    toast.info(`「${group.title}」已切换为自动排列。`);
    ui.announce(`${group.title}已切换为自动排列`);
  }
  void store.saveConfig();
};

const compactCanvasLayout = (group: LayoutGroup) => {
  if (!isCanvasLayout(group)) return;
  const metrics = getGroupMetrics(group);
  const before = collectCanvasPlacements(group, metrics);
  const result = solveCanvasLayout({cols: metrics.cols, placements: before, sizeRules: getCanvasSizeRules(group)}, {
    type: 'compact',
    profile: metrics.profile,
  });
  applyCanvasPlacements(group, metrics.profile, result.placements);
  recordCanvasHistory({
    groupId: group.id,
    profile: metrics.profile,
    before: clonePlacementMap(before),
    after: clonePlacementMap(result.placements),
  });
  void store.saveConfig();
  toast.success('已整理当前布局。');
  ui.announce('已整理当前布局');
};

type CanvasGesture = {
  group: LayoutGroup;
  itemId: string;
  mode: 'move' | 'resize';
  pointerId: number;
  startX: number;
  startY: number;
  initial: GridPlacement;
  originalPlacements: Record<string, GridPlacement>;
  metrics: GridMetrics;
  rules: ReturnType<typeof getCanvasSizeRules>;
  deltaX: number;
  deltaY: number;
};

type CanvasHistoryEntry = {
  groupId: string;
  profile: LayoutProfileId;
  before: Record<string, GridPlacement>;
  after: Record<string, GridPlacement>;
};

let canvasGesture: CanvasGesture | null = null;
const canvasHistory = ref<CanvasHistoryEntry[]>([]);
const canvasRedoHistory = ref<CanvasHistoryEntry[]>([]);
const MAX_CANVAS_HISTORY = 40;

const clonePlacementMap = (placements: Record<string, GridPlacement>) => Object.fromEntries(
    Object.entries(placements).map(([id, placement]) => [id, {...placement}]),
) as Record<string, GridPlacement>;

const samePlacementMap = (left: Record<string, GridPlacement>, right: Record<string, GridPlacement>) => {
  const ids = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...ids].every((id) => {
    const a = left[id];
    const b = right[id];
    return !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  });
};

const recordCanvasHistory = (entry: CanvasHistoryEntry) => {
  if (samePlacementMap(entry.before, entry.after)) return;
  canvasHistory.value.push(entry);
  if (canvasHistory.value.length > MAX_CANVAS_HISTORY) canvasHistory.value.shift();
  canvasRedoHistory.value = [];
};

const applyCanvasHistory = (entry: CanvasHistoryEntry, direction: 'undo' | 'redo') => {
  const group = (store.config.layout as LayoutGroup[]).find((candidate) => candidate.id === entry.groupId);
  if (!group || !isCanvasLayout(group)) return false;
  applyCanvasPlacements(group, entry.profile, direction === 'undo' ? entry.before : entry.after);
  void store.saveConfig();
  return true;
};

const undoCanvasLayout = (group: LayoutGroup) => {
  for (let index = canvasHistory.value.length - 1; index >= 0; index -= 1) {
    const entry = canvasHistory.value[index];
    if (entry.groupId !== group.id) continue;
    canvasHistory.value.splice(index, 1);
    if (applyCanvasHistory(entry, 'undo')) {
      canvasRedoHistory.value.push(entry);
      toast.info('已撤销上一次布局操作。');
      ui.announce('已撤销上一次布局操作');
    }
    return;
  }
};

const redoCanvasLayout = (group: LayoutGroup) => {
  for (let index = canvasRedoHistory.value.length - 1; index >= 0; index -= 1) {
    const entry = canvasRedoHistory.value[index];
    if (entry.groupId !== group.id) continue;
    canvasRedoHistory.value.splice(index, 1);
    if (applyCanvasHistory(entry, 'redo')) {
      canvasHistory.value.push(entry);
      toast.info('已恢复布局操作。');
      ui.announce('已恢复布局操作');
    }
    return;
  }
};

const canUndoCanvasLayout = (group: LayoutGroup) => canvasHistory.value.some((entry) => entry.groupId === group.id);
const canRedoCanvasLayout = (group: LayoutGroup) => canvasRedoHistory.value.some((entry) => entry.groupId === group.id);

const overlapsPlacement = (left: GridPlacement, right: GridPlacement) =>
    left.x < right.x + right.w
    && left.x + left.w > right.x
    && left.y < right.y + right.h
    && left.y + left.h > right.y;

const hasPlacementCollision = (placements: Record<string, GridPlacement>, candidate: GridPlacement) =>
    Object.values(placements).some((placement) => overlapsPlacement(placement, candidate));

const buildFirstFitCanvasPlacements = (group: LayoutGroup, metrics: GridMetrics) => {
  const placements: Record<string, GridPlacement> = {};
  for (const item of canvasItems(group)) {
    const size = getCanvasItemSize(item, metrics);
    const placement = findFirstAvailablePlacement(placements, metrics.cols, size);
    if (placement) placements[item.id] = placement;
  }
  return placements;
};

const projectCanvasPlacementsToProfile = (
    group: LayoutGroup,
    sourcePlacements: Record<string, GridPlacement>,
    targetMetrics: GridMetrics,
) => {
  const placements: Record<string, GridPlacement> = {};
  const orderedItems = [...canvasItems(group)].sort((left, right) => {
    const a = sourcePlacements[left.id];
    const b = sourcePlacements[right.id];
    if (!a && !b) return left.id.localeCompare(right.id);
    if (!a) return 1;
    if (!b) return -1;
    if (a.y !== b.y) return a.y - b.y;
    if (a.x !== b.x) return a.x - b.x;
    return left.id.localeCompare(right.id);
  });

  for (const item of orderedItems) {
    const source = sourcePlacements[item.id];
    const fallbackSize = getCanvasItemSize(item, targetMetrics);
    const size = source
        ? {
          w: clampSpan(source.w, fallbackSize.w, targetMetrics.cols),
          h: clampSpan(source.h, fallbackSize.h),
        }
        : fallbackSize;
    const candidate = source
        ? {
          x: clamp(source.x, 0, Math.max(0, targetMetrics.cols - size.w)),
          y: clampCoordinate(source.y),
          ...size,
        }
        : undefined;
    if (candidate && isPlacementWithinMetrics(candidate, targetMetrics) && !hasPlacementCollision(placements, candidate)) {
      placements[item.id] = candidate;
      continue;
    }
    const placement = findFirstAvailablePlacement(placements, targetMetrics.cols, size);
    if (placement) placements[item.id] = placement;
  }
  return placements;
};

const getCanvasProfile = (group: LayoutGroup) => getGroupProfile(group);

const setCanvasProfileOverride = (group: LayoutGroup, profile: LayoutProfileId) => {
  if (!isCanvasLayout(group)) return;
  profileOverrideByGroup.value = {...profileOverrideByGroup.value, [group.id]: profile};
  ui.announce(`正在编辑${group.title}的${layoutProfileOptions.find((item) => item.id === profile)?.label || profile}布局`);
};

const samePlacement = (left: GridPlacement | undefined, right: GridPlacement | undefined) =>
    !!left && !!right && left.x === right.x && left.y === right.y && left.w === right.w && left.h === right.h;

const getCanvasProfileDiffCount = (group: LayoutGroup, profile: LayoutProfileId) => {
  if (!isCanvasLayout(group) || profile === 'desktop') return 0;
  return canvasItems(group).filter((item) => !samePlacement(layoutsOf(item)?.desktop, layoutsOf(item)?.[profile])).length;
};

const getCanvasProfileDiffLabel = (group: LayoutGroup) => {
  const profile = getCanvasProfile(group);
  const label = layoutProfileOptions.find((item) => item.id === profile)?.label || profile;
  const diff = getCanvasProfileDiffCount(group, profile);
  return profile === 'desktop' ? `${label}基准布局` : `${label}布局：${diff}项与桌面不同`;
};

const copyDesktopToCanvasProfile = (group: LayoutGroup) => {
  if (!isCanvasLayout(group)) return;
  const targetProfile = getCanvasProfile(group);
  if (targetProfile === 'desktop') return;
  const sourceMetrics = getGroupMetricsForProfile(group, 'desktop');
  const targetMetrics = getGroupMetricsForProfile(group, targetProfile);
  const before = collectCanvasPlacements(group, targetMetrics);
  const desktopPlacements = collectCanvasPlacements(group, sourceMetrics);
  const nextPlacements = projectCanvasPlacementsToProfile(group, desktopPlacements, targetMetrics);
  applyCanvasPlacements(group, targetProfile, nextPlacements);
  recordCanvasHistory({
    groupId: group.id,
    profile: targetProfile,
    before: clonePlacementMap(before),
    after: clonePlacementMap(nextPlacements),
  });
  void store.saveConfig();
  toast.success('已复制桌面布局到当前 Profile。');
  ui.announce('已复制桌面布局到当前Profile');
};

const resetCanvasProfile = (group: LayoutGroup) => {
  if (!isCanvasLayout(group)) return;
  const profile = getCanvasProfile(group);
  const metrics = getGroupMetricsForProfile(group, profile);
  const before = collectCanvasPlacements(group, metrics);
  const nextPlacements = buildFirstFitCanvasPlacements(group, metrics);
  applyCanvasPlacements(group, profile, nextPlacements);
  recordCanvasHistory({
    groupId: group.id,
    profile,
    before: clonePlacementMap(before),
    after: clonePlacementMap(nextPlacements),
  });
  void store.saveConfig();
  toast.info('已重置当前 Profile 布局。');
  ui.announce('已重置当前Profile布局');
};

const selectedCanvasTile = ref<{groupId: string; tileId: string} | null>(null);
const selectedCanvasGroup = computed(() => {
  const selection = selectedCanvasTile.value;
  if (!selection) return undefined;
  return (store.config.layout as LayoutGroup[]).find((group) => group.id === selection.groupId);
});
const selectedCanvasItem = computed(() => {
  const group = selectedCanvasGroup.value;
  const selection = selectedCanvasTile.value;
  if (!group || !selection) return undefined;
  return canvasItems(group).find(entry => entry.id === selection.tileId);
});
const showCanvasMobileToolbar = computed(() => {
  const group = selectedCanvasGroup.value;
  return props.isEditMode && isMobile.value && !!group && !!selectedCanvasItem.value && isCanvasLayout(group);
});
const selectedCanvasTitle = computed(() => selectedCanvasItem.value ? getItemTitle(selectedCanvasItem.value) : '当前卡片');

const selectCanvasTile = (group: LayoutGroup, item: LayoutItem) => {
  if (!props.isEditMode || !isCanvasLayout(group)) return;
  selectedCanvasTile.value = {groupId: group.id, tileId: item.id};
};

const isSelectedCanvasTile = (group: LayoutGroup, item: LayoutItem) =>
    selectedCanvasTile.value?.groupId === group.id && selectedCanvasTile.value?.tileId === item.id;

const runCanvasLayoutCommand = (
    group: LayoutGroup,
    item: LayoutItem,
    commandFactory: (placement: GridPlacement, metrics: GridMetrics) => LayoutCommand,
    announcement: string,
) => {
  if (!isCanvasLayout(group)) return false;
  const metrics = getGroupMetrics(group);
  const before = collectCanvasPlacements(group, metrics);
  const current = before[item.id];
  if (!current) return false;
  const result = solveCanvasLayout({
    cols: metrics.cols,
    placements: before,
    sizeRules: getCanvasSizeRules(group),
  }, commandFactory(current, metrics));
  if (result.rejected) {
    toast.warning(result.rejected.message);
    ui.announce(result.rejected.message);
    return false;
  }
  if (!result.changedTileIds.length) return false;
  applyCanvasPlacements(group, metrics.profile, result.placements);
  recordCanvasHistory({
    groupId: group.id,
    profile: metrics.profile,
    before: clonePlacementMap(before),
    after: clonePlacementMap(result.placements),
  });
  selectCanvasTile(group, item);
  void store.saveConfig();
  ui.announce(announcement);
  return true;
};

const moveCanvasTile = (group: LayoutGroup, item: LayoutItem, dx: number, dy: number) => runCanvasLayoutCommand(
    group,
    item,
    (placement, metrics) => ({
      type: 'move',
      profile: metrics.profile,
      tileId: item.id,
      x: Math.max(0, placement.x + dx),
      y: Math.max(0, placement.y + dy),
    }),
    `已移动${getItemTitle(item)}`,
);

const resizeCanvasTile = (group: LayoutGroup, item: LayoutItem, dw: number, dh: number) => runCanvasLayoutCommand(
    group,
    item,
    (placement, metrics) => ({
      type: 'resize',
      profile: metrics.profile,
      tileId: item.id,
      w: Math.max(1, placement.w + dw),
      h: Math.max(1, placement.h + dh),
      anchor: 'nw',
    }),
    `已调整${getItemTitle(item)}尺寸`,
);

const moveSelectedCanvasTile = (dx: number, dy: number) => {
  const group = selectedCanvasGroup.value;
  const item = selectedCanvasItem.value;
  if (!group || !item) return;
  moveCanvasTile(group, item, dx, dy);
};

const resizeSelectedCanvasTile = (dw: number, dh: number) => {
  const group = selectedCanvasGroup.value;
  const item = selectedCanvasItem.value;
  if (!group || !item) return;
  resizeCanvasTile(group, item, dw, dh);
};

const isInteractiveKeyboardTarget = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, select, button, a, [contenteditable="true"], [contenteditable=""]');
};

const getCanvasTileAriaLabel = (group: LayoutGroup, item: LayoutItem) => {
  if (!props.isEditMode || !isCanvasLayout(group)) return getItemTitle(item);
  const placement = getTileRenderPlacement(group, item);
  return `${getItemTitle(item)}，第${placement.x + 1}列第${placement.y + 1}行，${placement.w}乘${placement.h}`;
};

const handleCanvasTileKeydown = (event: KeyboardEvent, group: LayoutGroup, item: LayoutItem) => {
  if (!props.isEditMode || !isCanvasLayout(group) || isInteractiveKeyboardTarget(event.target)) return;
  const key = event.key;
  const withCommand = event.ctrlKey || event.metaKey;
  if (withCommand && key.toLowerCase() === 'z') {
    event.preventDefault();
    event.stopPropagation();
    if (event.shiftKey) redoCanvasLayout(group);
    else undoCanvasLayout(group);
    return;
  }
  if (withCommand && key.toLowerCase() === 'y') {
    event.preventDefault();
    event.stopPropagation();
    redoCanvasLayout(group);
    return;
  }

  const arrowDelta = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }[key] as [number, number] | undefined;
  if (!arrowDelta) return;
  event.preventDefault();
  event.stopPropagation();
  selectCanvasTile(group, item);
  if (event.shiftKey) resizeCanvasTile(group, item, arrowDelta[0], arrowDelta[1]);
  else moveCanvasTile(group, item, arrowDelta[0], arrowDelta[1]);
};

let suppressCanvasClickUntil = 0;
const onCellClick = (event:MouseEvent,group:LayoutGroup,item:LayoutItem) => {
  if (event.detail && performance.now() < suppressCanvasClickUntil) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  selectCanvasTile(group,item);
};

const stopCanvasGesture = (save = false) => {
  if (!canvasGesture) return;
  const gesture = canvasGesture;
  window.removeEventListener('pointermove', handleCanvasPointerMove);
  window.removeEventListener('pointerup', handleCanvasPointerUp);
  window.removeEventListener('pointercancel', cancelCanvasGesture);
  window.removeEventListener('blur', cancelCanvasGesture);
  window.removeEventListener('resize', cancelCanvasGesture);
  window.removeEventListener('keydown', cancelCanvasKey,true);
  canvasGesture = null;
  ui.setDragState(false);
  if (gesture.deltaX || gesture.deltaY) suppressCanvasClickUntil = performance.now() + 160;
  const after = canvasPreview.value?.placements;
  canvasPreview.value = undefined;
  if (save && after) {
    applyCanvasPlacements(gesture.group,gesture.metrics.profile,after);
    recordCanvasHistory({
      groupId: gesture.group.id,
      profile: gesture.metrics.profile,
      before: clonePlacementMap(gesture.originalPlacements),
      after: clonePlacementMap(after),
    });
    void store.saveConfig();
  }
};

const cancelCanvasGesture = () => stopCanvasGesture(false);
const cancelCanvasKey = (e:KeyboardEvent) => {
  if (e.key !== 'Escape') return;
  e.stopPropagation();
  cancelCanvasGesture();
};

const handleCanvasPointerMove = (event: PointerEvent) => {
  const gesture = canvasGesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const step = gesture.metrics.unit + gesture.metrics.gap;
  const deltaX = Math.round((event.clientX - gesture.startX) / step);
  const deltaY = Math.round((event.clientY - gesture.startY) / step);
  if (gesture.deltaX === deltaX && gesture.deltaY === deltaY) return;
  gesture.deltaX = deltaX;
  gesture.deltaY = deltaY;
  if (deltaX === 0 && deltaY === 0) {
    canvasPreview.value = undefined;
    return;
  }

  const command = gesture.mode === 'move'
      ? {
        type: 'move' as const,
        profile: gesture.metrics.profile,
        tileId: gesture.itemId,
        x: gesture.initial.x + deltaX,
        y: gesture.initial.y + deltaY,
      }
      : {
        type: 'resize' as const,
        profile: gesture.metrics.profile,
        tileId: gesture.itemId,
        w: gesture.initial.w + deltaX,
        h: gesture.initial.h + deltaY,
        anchor: 'nw' as const,
      };
  const result = solveCanvasLayout({
    cols: gesture.metrics.cols,
    placements: gesture.originalPlacements,
    sizeRules: gesture.rules,
  }, command);
  if (!result.rejected) canvasPreview.value = result.changedTileIds.length
    ? {group:gesture.group,placements:result.placements} : undefined;
};

const handleCanvasPointerUp = (event: PointerEvent) => {
  if (!canvasGesture || event.pointerId !== canvasGesture.pointerId) return;
  handleCanvasPointerMove(event);
  stopCanvasGesture(true);
};

const startCanvasGesture = (
    event: PointerEvent,
    group: LayoutGroup,
    item: LayoutItem,
    mode: 'move' | 'resize',
) => {
  if (!props.isEditMode || !isCanvasLayout(group) || event.button !== 0) return;
  const target = event.target as Element | null;
  if (mode === 'move' && target?.closest('.delete-btn, .move-btn, .canvas-resize-handle')) return;
  selectCanvasTile(group, item);
  stopCanvasGesture(false);
  const metrics = getGroupMetrics(group);
  const originalPlacements = collectCanvasPlacements(group, metrics);
  const initial = originalPlacements[item.id];
  if (!initial) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.currentTarget instanceof Element) event.currentTarget.setPointerCapture(event.pointerId);
  canvasGesture = {
    group,
    itemId: item.id,
    mode,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    initial,
    originalPlacements,
    metrics,
    rules: getCanvasSizeRules(group),
    deltaX:0,
    deltaY:0,
  };
  ui.setDragState(true, group.id, item);
  window.addEventListener('pointermove', handleCanvasPointerMove, {passive: false});
  window.addEventListener('pointerup', handleCanvasPointerUp, {passive: true});
  window.addEventListener('pointercancel', cancelCanvasGesture);
  window.addEventListener('resize', cancelCanvasGesture);
  window.addEventListener('blur', cancelCanvasGesture);
  window.addEventListener('keydown', cancelCanvasKey,true);
};

// Only canvas workspaces need positions. Avoid watching the entire site's
// tile tree (and allocating a serialized signature) on every flow-grid edit.
const incompleteCanvases = computed(() =>
    (store.config.layout as LayoutGroup[]).filter(group =>
        isCanvasLayout(group) && canvasItems(group).some(t => !layoutsOf(t)?.desktop)));

watch(incompleteCanvases, groups => {
  if (!groups.length) return;
  for (const group of groups) initializeCanvasLayout(group);
  void store.saveConfig();
}, {flush: 'post'});

watch(() => props.isEditMode, (editing) => {
  if (!editing) {
    cancelFlowResize();
    cancelCanvasGesture();
    selectedCanvasTile.value = null;
    profileOverrideByGroup.value = {};
  }
});

/** ----------------------------------------------------------------
 * 排序与拖拽
 * ---------------------------------------------------------------- */
const getSortKey = (group: LayoutGroup): GroupSortKey => (group.sortKey || "custom") as GroupSortKey;

const getDisplayItems = (group: LayoutGroup): LayoutItem[] => {
  const tiles = canvasItems(group);
  if (isCanvasLayout(group)) return tiles;
  const key = getSortKey(group);
  if (key === "custom") return tiles;

  const items = [...tiles];
  if (key === "name") {
    return items.sort((a, b) => getItemTitle(a).localeCompare(getItemTitle(b), "zh-CN"));
  }
  if (key === "lastVisited") {
    return items.sort((a, b) => {
      const timeA = statsStore.getLastVisited(a.id);
      const timeB = statsStore.getLastVisited(b.id);
      if (timeB !== timeA) return timeB - timeA;
      return getItemTitle(a).localeCompare(getItemTitle(b), "zh-CN");
    });
  }
  return items;
};

const modelValueOf = perGroup(getDisplayItems);

const recover = (item: LayoutItem) => {
  if (item.tileType.startsWith('external:')) window.dispatchEvent(new CustomEvent('voidtab:manage-widgets'));
  else emit('openWidgets');
};

const viewOnlyGroup = (gid: string) => ({
  name: `voidtab-view-only-${gid}`,
  pull: false,
  put: false,
});

const dropPlan = computed(() => {
  const {fromGroupId, item} = ui.dragState;
  const group = visibleLayoutGroups.value.find(g => g.id === fromGroupId);
  if (!item || !group || isCanvasLayout(group) || getSortKey(group) !== 'custom') return;
  const metrics = getGroupMetrics(group);
  const placements = renderPlacements(group);
  const entries = modelValueOf(group).map(({id}) => ({id, ...placements[id]}));
  return planFlowDrop(entries, item.id, {
    ...metrics, rowHeight:Math.max(metrics.unit, minimumIconHeight.value),
    align:alignment.value, inset:props.isEditMode ? editPadding : 0,
    trailing:flowTrailingCount.value,
  });
});

const folderDrop = useFolderDrop(() => dropPlan.value);
const mergePreview = folderDrop.preview;
const indicator = folderDrop.indicator;
let dragGeneration = 0;
const onDragStart = (event: any, group: LayoutGroup) => {
  const item = modelValueOf(group).find(entry => entry.id === event.item?.dataset.gridId);
  dragGeneration++;
  resetLongPressState();
  if (item) ui.setDragState(true, group.id, item);
  folderDrop.start();
};

const onDragEnd = () => {
  const dropTarget = folderDrop.finish();
  const ds = ui.dragState;
  if (dropTarget && ds.isDragging && ds.item?.id && ds.fromGroupId &&
      (dropTarget.folderId || dropTarget.groupId !== ds.fromGroupId)) {
    moveTile(ds.fromGroupId, dropTarget.groupId, ds.item.id, dropTarget.folderId);
  }
  const generation = dragGeneration;
  window.setTimeout(() => { if (generation === dragGeneration) ui.setDragState(false); }, 120);
};

const TOUCH_LONG_PRESS_MS = 450;
const TOUCH_MOVE_TOLERANCE = 10;
let longPressTimer: number | null = null;
let longPressState: { pointerId: number; startX: number; startY: number; item: any; groupId: string } | null = null;
let longPressTriggered = false;
let suppressNativeContextMenuUntil = 0;
let suppressNextSiteClick: { siteId: string; until: number } | null = null;

const resetLongPressState = () => {
  if (longPressTimer != null) {
    window.clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  longPressState = null;
  longPressTriggered = false;
};

const shouldEnableLongPress = (e: PointerEvent) => {
  if (props.isEditMode || ui.dragState.isDragging || e.pointerType === 'mouse') return false;
  if (e.pointerType === "touch" || e.pointerType === "pen") return true;
  return !!window.matchMedia?.("(pointer: coarse)")?.matches;
};

const handleSitePointerDown = (e: PointerEvent, item: any, groupId: string) => {
  if (!item || isComponentTile(item)) return;
  if (!shouldEnableLongPress(e)) return;

  resetLongPressState();
  longPressState = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    item,
    groupId,
  };

  longPressTimer = window.setTimeout(() => {
    if (!longPressState) return;
    longPressTriggered = true;
    suppressNativeContextMenuUntil = Date.now() + 700;
    suppressNextSiteClick = {siteId: String(item.id || ""), until: Date.now() + 900};
    ui.openContextMenuAt(longPressState.startX, longPressState.startY, item, "site", groupId);
  }, TOUCH_LONG_PRESS_MS);
};

const handleSitePointerMove = (e: PointerEvent) => {
  if (!longPressState || longPressTriggered) return;
  if (e.pointerId !== longPressState.pointerId) return;

  const dx = Math.abs(e.clientX - longPressState.startX);
  const dy = Math.abs(e.clientY - longPressState.startY);
  if (dx > TOUCH_MOVE_TOLERANCE || dy > TOUCH_MOVE_TOLERANCE) {
    resetLongPressState();
  }
};

const handleSitePointerEnd = (e: PointerEvent) => {
  if (!longPressState || e.pointerId !== longPressState.pointerId) return;
  const fired = longPressTriggered;
  resetLongPressState();
  if (fired) {
    e.preventDefault();
    e.stopPropagation();
  }
};

const handleSiteClickCapture = (e: MouseEvent, item: any) => {
  if (suppressNextSiteClick && Date.now() > suppressNextSiteClick.until) suppressNextSiteClick = null;
  if (!suppressNextSiteClick || suppressNextSiteClick.siteId !== String(item?.id || "")) {
    if (!props.isEditMode && !ui.dragState.isDragging && store.config.theme.enableHistory && isSiteTile(item))
      statsStore.recordVisit(item.id);
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  suppressNextSiteClick = null;
};

const handleBlankContextMenu = (e: MouseEvent, groupId: string) => {
  ui.openContextMenu(e, null, "blank", groupId);
};
const handleItemContextMenu = (e:MouseEvent,item:LayoutItem,group:LayoutGroup) => {
  if (ui.dragState.isDragging || Date.now() < suppressNativeContextMenuUntil) return;
  if (item.tileType === 'folder') ui.openContextMenu(e,item.folder,'folder',group.id);
  else ui.openContextMenu(e,item,isComponentTile(item) ? 'widget' : 'site',group.id);
  if (isCanvasLayout(group)) {
    const {x,w,h} = getTileRenderPlacement(group,item);
    ui.contextMenu.canvas = {
      w,h,maxWidth:getGroupMetrics(group).cols - x,
      resize: (width,height) => resizeCanvasTile(group,item,width-w,height-h),
    };
  }
};

const deletion = useDeleteConfirm();
const askDelete = (groupId: string, siteId: string) => deletion.open({kind:'site', groupId, siteId});
</script>

<template>
  <div class="w-full flex flex-col items-center">
    <div
        class="w-full"
        :class="modern ? 'desktop-grid' : 'classic-grid'"
        ref="gridHostEl"
    >
      <EmptyState
          v-if="!hasVisibleGroups"
          :icon="PhSquaresFour"
          title="还没有分组"
          description="新建一个分组，收纳常用网站和卡片。"
          actionLabel="新建分组"
          secondaryActionLabel="打开设置"
          ariaLabel="空白主页"
          @action="emit('openGroupDialog')"
          @secondaryAction="emit('openSettings')"
      />

      <template v-for="group in visibleLayoutGroups" :key="group.id">
        <div
            class="group-section animate-fade-in w-full mx-auto scroll-mt-24"
            :class="{'preview-bounds': ui.gridPreview && !isCanvasLayout(group)}"
            :style="groupStyle(group)"
            role="region"
            :aria-label="`${group.title}分组`"
            :aria-current="group.id === activeGroupId ? 'page' : undefined"
            data-group-section="1"
            :data-group-section-id="group.id"
        >
          <GroupHeaderBar
              v-if="!isEditMode && (!modern || visibleLayoutGroups.length > 1)"
              :sortable="!isCanvasLayout(group)"
              :group-name="group.title"
              :count="canvasItems(group).length"
              :sort-key="isCanvasLayout(group) ? 'custom' : getSortKey(group)"
              @update:sortKey="(key) => store.updateGroupSort(group.id, key)"
              :key="`header-${group.id}`"
          />

          <!-- 编辑模式分组标题：主题色 + 主题面板变量 -->
          <div
              v-if="isEditMode" @click.stop
              class="group-edit-title px-2 mb-3 font-bold tracking-wider text-sm flex items-center gap-2 select-none"
          >
            <div class="w-1 h-4 rounded-full group-edit-bar"></div>
            <button type="button" title="管理分组" class="group-settings" @click="ui.openContextMenu($event,group,'group',group.id)"><span class="truncate">{{ group.title }}</span><PhCaretDown :size="14"/></button>
            <div class="ml-auto flex items-center gap-2">
              <select v-if="!isCanvasLayout(group)" aria-label="内容排序" class="layout-mode-chip"
                      :value="getSortKey(group)" @change="store.updateGroupSort(group.id, ($event.target as HTMLSelectElement).value as GroupSortKey)">
                <option value="custom">手动排序</option><option value="name">按名称排序</option><option value="lastVisited">最近访问</option>
              </select>
              <button
                  type="button"
                  class="layout-mode-chip ignore-drag"
                  :class="{ 'is-canvas': isCanvasLayout(group) }"
                  :aria-pressed="isCanvasLayout(group)"
                  :title="isCanvasLayout(group) ? '切换为自动排列' : '切换为自由布局'"
                  @click.stop="toggleCanvasLayout(group)"
              >
                {{ isCanvasLayout(group) ? '自由布局' : '自动排列' }}
              </button>
              <button
                  v-if="isCanvasLayout(group)"
                  type="button"
                  class="layout-compact-btn ignore-drag"
                  @click.stop="compactCanvasLayout(group)"
              >
                整理
              </button>
              <button
                  v-if="isCanvasLayout(group)"
                  type="button"
                  class="layout-compact-btn ignore-drag"
                  :disabled="!canUndoCanvasLayout(group)"
                  @click.stop="undoCanvasLayout(group)"
              >
                撤销
              </button>
              <button
                  v-if="isCanvasLayout(group)"
                  type="button"
                  class="layout-compact-btn ignore-drag"
                  :disabled="!canRedoCanvasLayout(group)"
                  @click.stop="redoCanvasLayout(group)"
              >
                重做
              </button>
            </div>
          </div>

          <div
              v-if="isEditMode && isCanvasLayout(group)"
              class="canvas-profile-manager ignore-drag"
          >
            <div class="canvas-profile-tabs" role="tablist" :aria-label="`${group.title}布局Profile`">
              <button
                  v-for="profile in layoutProfileOptions"
                  :key="profile.id"
                  type="button"
                  role="tab"
                  class="canvas-profile-tab"
                  :class="{ active: getCanvasProfile(group) === profile.id }"
                  :aria-selected="getCanvasProfile(group) === profile.id"
                  :title="`${profile.label}布局`"
                  @click.stop="setCanvasProfileOverride(group, profile.id)"
              >
                <component :is="profile.icon" size="15" weight="bold" aria-hidden="true"/>
                <span>{{ profile.label }}</span>
                <span
                    v-if="getCanvasProfileDiffCount(group, profile.id) > 0"
                    class="canvas-profile-diff"
                    :title="`${getCanvasProfileDiffCount(group, profile.id)}项与桌面布局不同`"
                >
                  {{ getCanvasProfileDiffCount(group, profile.id) }}
                </span>
              </button>
            </div>
            <div class="canvas-profile-actions">
              <span class="canvas-profile-summary">{{ getCanvasProfileDiffLabel(group) }}</span>
              <button
                  type="button"
                  class="canvas-profile-action"
                  title="复制桌面布局到当前 Profile"
                  aria-label="复制桌面布局到当前 Profile"
                  :disabled="getCanvasProfile(group) === 'desktop'"
                  @click.stop="copyDesktopToCanvasProfile(group)"
              >
                <PhCopy size="15" weight="bold" aria-hidden="true"/>
              </button>
              <button
                  type="button"
                  class="canvas-profile-action"
                  title="重置当前 Profile 布局"
                  aria-label="重置当前 Profile 布局"
                  @click.stop="resetCanvasProfile(group)"
              >
                <PhArrowCounterClockwise size="15" weight="bold" aria-hidden="true"/>
              </button>
            </div>
          </div>

          <EmptyState
              v-if="isGroupEmpty(group)"
              :icon="PhSquaresFour"
              :actionIcon="PhPlus"
              title="这个分组还没有内容"
              description="也可以从其他分组移入网站。"
              actionLabel="添加网站"
              secondaryActionLabel="添加卡片"
              extraActionLabel="新建文件夹"
              @extraAction="ui.folderDialog = {mode:'create', groupId:group.id}"
              :ariaLabel="`${group.title}分组为空`"
              @action="handleEmptyGroupAction(group.id)"
              @secondaryAction="emit('openWidgets', group.id)"
          />

          <div v-if="!isGroupEmpty(group) || isEditMode" class="w-full"
               :class="{'wide-canvas': isCanvasLayout(group) && trackWidth(getGroupMetrics(group)) > availableGridWidth}">
            <VueDraggable
              :key="group.id + '-' + (group.sortKey || 'custom')"
              :modelValue="modelValueOf(group)"
              :group="viewOnlyGroup(group.id)"
              :sort="false"
              :delay-on-touch-only="true" :delay="160"
              draggable=".site-tile[data-grid-id]"
              filter=".ignore-drag,input,textarea,select,[contenteditable=true]"
              :prevent-on-filter="false"
              class="w-full tile-lane"
              :class="{'edit-grid-shell': isEditMode, 'canvas-grid-shell': isCanvasLayout(group)}"
              ghost-class="sortable-ghost"
              @start="(e) => onDragStart(e, group)"
              @end="onDragEnd"
              :style="gridStyleOf(group)"
              :disabled="isCanvasLayout(group) || getSortKey(group)!=='custom'"
              @contextmenu.prevent.self="handleBlankContextMenu($event, group.id)"
              role="list"
              :aria-label="`${group.title}内容网格`"
          >
            <div
                v-for="item in modelValueOf(group)"
                :key="item.id"
                :style="getItemStyle(group, item)"
                class="site-tile relative"
                :data-grid-id="item.id"
                :data-single-column="getTileRenderPlacement(group,item).w===1 && (item.tileType==='site' || item.tileType==='folder') && store.config.theme.showIconName || undefined"
                :data-folder-id="item.tileType==='folder' ? item.folder.id : undefined"
                :data-site-id="item.tileType==='site' ? item.id : undefined"
                :class="[{ 'is-resizing':flowResize?.id===item.id, 'merge-target': mergePreview===item.id, 'arrange-mode': isEditMode, 'canvas-tile': isCanvasLayout(group), 'canvas-arrange-mode': isCanvasLayout(group) && isEditMode, 'canvas-selected': isSelectedCanvasTile(group, item) }, densityItemClass]"
                role="listitem"
                :tabindex="isEditMode ? 0 : undefined"
                :aria-label="getCanvasTileAriaLabel(group, item)"
                :aria-roledescription="isEditMode && isCanvasLayout(group) ? '可移动卡片' : undefined"
                @focusin="selectCanvasTile(group, item)"
                @click.capture="onCellClick($event,group,item)"
                @keydown="(e:any) => handleCanvasTileKeydown(e, group, item)"
                @pointerdown.capture="(e:any) => startCanvasGesture(e, group, item, 'move')"
            >
              <div
                  class="site-wrap relative w-full h-full min-w-0 min-h-0"
                  :class="isEditMode ? 'overflow-visible' : 'overflow-visible rounded-[18px]'"
              >
                <FolderTile v-if="item.tileType==='folder'" :group="group" :folder="item.folder" :icon-limit="iconLimit(group)"
                            :members="folderMembers(group).get(item.folder.id)" :editing="isEditMode"
                            :size="getTileRenderPlacement(group,item)"
                            @contextmenu="handleItemContextMenu($event,item,group)"/>
                <TileHost v-else
                    :tile="item"
                    :isEditMode="isEditMode"
                    :density="store.config.theme.density"
                    :siteFlow="!isCanvasLayout(group)"
                    :priority="group.id === activeGroupId ? 'high' : 'low'"
                    :showWidgetName="!!store.config.theme.showWidgetName"
                    :profile="getGroupMetrics(group).profile"
                    :gridCols="getGroupMetrics(group).cols"
                    :gridUnit="getGroupMetrics(group).unit"
                    :icon-limit="iconLimit(group)"
                    :gridRowHeight="isCanvasLayout(group) ? undefined : Math.max(getGroupMetrics(group).unit,minimumIconHeight)"
                    :gridGap="getGroupMetrics(group).gap"
                    :gridRowGap="getGroupMetrics(group).rowGap"
                    :placement="getTileRenderPlacement(group, item)"
                    @contextmenu="handleItemContextMenu($event,item,group)"
                    @site-pointerdown="(e:any) => handleSitePointerDown(e, item, group.id)"
                    @site-pointermove="(e:any) => handleSitePointerMove(e)"
                    @site-pointerup="(e:any) => handleSitePointerEnd(e)"
                    @site-pointercancel="(e:any) => handleSitePointerEnd(e)"
                    @site-pointerleave="(e:any) => handleSitePointerEnd(e)"
                    @site-click-capture="(e:any) => handleSiteClickCapture(e, item)"
                    @recover-tile="recover(item)"
                    @delete-tile="askDelete(group.id, item.id)"
                />

                <span v-if="mergePreview===item.id" class="merge-hint" role="status">
                  <PhFolderSimplePlus :size="15" weight="fill"/>{{item.tileType==='folder' ? '松开移入文件夹' : '松开合并为文件夹'}}
                </span>
                <button
                    v-if="isEditMode && item.tileType==='site'"
                    class="move-btn ignore-drag" type="button"
                    :aria-label="'移动 '+getItemTitle(item)" title="移入文件夹或分组"
                    @click.stop="ui.folderDialog={groupId:group.id,siteId:item.id,mode:'move'}"
                ><PhFolderSimplePlus size="16"/></button>
                <button
                    v-if="isEditMode && item.tileType!=='folder'"
                    class="delete-btn ignore-drag"
                    :title="`移除${getItemKindLabel(item)}：${getItemTitle(item)}`"
                    :aria-label="`移除${getItemKindLabel(item)}：${getItemTitle(item)}`"
                    @click.stop="askDelete(group.id, item.id)"
                >
                  <PhX size="12" weight="bold" aria-hidden="true"/>
                </button>

                <button v-if="isEditMode" type="button"
                    class="canvas-resize-handle ignore-drag"
                    title="拖动调整尺寸" @click.stop.prevent
                    :aria-label="'调整'+getItemTitle(item)+'尺寸'"
                    @pointerdown.stop.prevent="isCanvasLayout(group) ? startCanvasGesture($event,group,item,'resize')
                        : startFlowResize($event,group,item,getTileRenderPlacement(group,item),getGroupMetrics(group), minimumIconHeight)"
                >
                  <span aria-hidden="true">↘</span>
                  <span v-if="flowResize?.id===item.id" class="resize-size">{{flowResize.w}} × {{flowResize.h}}</span>
                </button>
              </div>
            </div>

            <FolderTile v-if="isEditMode" class="ignore-drag" :group="group" :icon-limit="iconLimit(group)" editing/>
            <!-- 新增卡片 -->
            <div v-if="!modern && !isGroupEmpty(group)" :style="{ gridColumn: 'span 1', gridRow: 'span 1' }"
                 class="site-tile ignore-drag flex flex-col items-center justify-start">
              <AddCard
                  class="ignore-drag"
                  :size="Number(store.config.theme.iconSize)"
                  :radius="Number(store.config.theme.radius)"
                  :showName="!!store.config.theme.showIconName"
                  :textSize="Number(store.config.theme.iconTextSize)"
                  @click="openAddDialog(group.id)"
                  role="button"
                  tabindex="0"
                  :aria-label="`向${group.title}分组添加网站`"
                  @keydown.enter.prevent="openAddDialog(group.id)"
                  @keydown.space.prevent="openAddDialog(group.id)"
              />
            </div>
            <div v-if="indicator?.groupId === group.id" class="drop-position" aria-hidden="true"
                 :style="{left:indicator.left+'px',top:indicator.top+'px',width:indicator.width+'px',height:indicator.height+'px'}"/>
            </VueDraggable>
          </div>
        </div>
      </template>
    </div>

    <div
        v-if="showCanvasMobileToolbar"
        class="canvas-mobile-toolbar ignore-drag"
        role="toolbar"
        :aria-label="`${selectedCanvasTitle}布局调整`"
    >
      <button type="button" title="左移" aria-label="左移" @click.stop="moveSelectedCanvasTile(-1, 0)">
        <PhArrowLeft size="18" weight="bold" aria-hidden="true"/>
      </button>
      <button type="button" title="上移" aria-label="上移" @click.stop="moveSelectedCanvasTile(0, -1)">
        <PhArrowUp size="18" weight="bold" aria-hidden="true"/>
      </button>
      <button type="button" title="下移" aria-label="下移" @click.stop="moveSelectedCanvasTile(0, 1)">
        <PhArrowDown size="18" weight="bold" aria-hidden="true"/>
      </button>
      <button type="button" title="右移" aria-label="右移" @click.stop="moveSelectedCanvasTile(1, 0)">
        <PhArrowRight size="18" weight="bold" aria-hidden="true"/>
      </button>
      <span class="canvas-mobile-toolbar-divider" aria-hidden="true"></span>
      <button type="button" title="缩小" aria-label="缩小" @click.stop="resizeSelectedCanvasTile(-1, -1)">
        <PhArrowsIn size="18" weight="bold" aria-hidden="true"/>
      </button>
      <button type="button" title="放大" aria-label="放大" @click.stop="resizeSelectedCanvasTile(1, 1)">
        <PhArrowsOut size="18" weight="bold" aria-hidden="true"/>
      </button>
    </div>

  </div>
</template>

<style scoped>
/* ---------------------------------
 * 拖拽 ghost：主题色
 * --------------------------------- */
.sortable-ghost {
  opacity: 0.35;
  background: rgba(var(--accent-color-rgb), 0.22);
  border: 1px solid rgba(var(--accent-color-rgb), 0.35);
  border-radius: 16px;
  filter: grayscale(20%);
}

/* ---------------------------------
 * 编辑模式：网格容器（替代 bg-white/5 这类写死）
 * --------------------------------- */
.group-settings{display:inline-flex;align-items:center;gap:6px;max-width:14em;padding:3px 5px;border-radius:7px}
.group-settings:hover{background:var(--home-hover,#899aaa25)}
.tile-lane {position:relative}
.drop-position {
  position:absolute;
  z-index:21;
  pointer-events:none;
  border-radius:16px;
  background:color-mix(in srgb,var(--accent-color) 18%,transparent);
  box-shadow:inset 0 0 0 2px var(--accent-color),0 0 0 1px #fffd,0 3px 12px #06192330;
}
.merge-target{z-index:20}
.merge-target .site-wrap{border-radius:20px;outline:2px solid white;background:color-mix(in srgb,var(--accent-color) 25%,#fff5);box-shadow:0 0 0 5px color-mix(in srgb,var(--accent-color) 78%,transparent)}
.merge-hint{pointer-events:none;position:absolute;left:50%;transform:translateX(-50%);bottom:calc(100% + 11px);white-space:nowrap;background:var(--settings-panel,#fff);box-shadow:0 4px 18px #06203638;color:var(--text-primary);font-size:12px;font-weight:600;display:flex;align-items:center;gap:6px;padding:7px 10px;border-radius:11px;animation:fadeIn .15s ease-out}
.merge-hint svg{color:var(--accent-color)}
.move-btn {
  position:absolute;top:-6px;left:-6px;width:25px;height:25px;border-radius:50%;
  display:grid;place-items:center;z-index:3;color:var(--text-primary);background:var(--settings-panel);
  box-shadow:0 1px 6px #06162333;
}
.move-btn:hover {color:var(--accent-ink);background:var(--accent-color)}
.group-section + .group-section {margin-top: clamp(32px, 4.5svh, 54px)}
.preview-bounds {position:relative}
.preview-bounds::after {
  content:'';position:absolute;inset:-8px -5px;pointer-events:none;
  border-inline:1px dashed color-mix(in srgb,var(--home-ink,var(--text-primary)) 42%,transparent);
}
.arrange-mode {cursor:grab}
.arrange-mode .site-wrap :deep(:is(.widget-host-shell,.sandbox-host-shell,.declarative-host-shell)) {pointer-events:none}
.arrange-mode.is-resizing {z-index:30}
@media (hover:hover) and (pointer:fine) {
  .arrange-mode:not(:hover,:focus-within,.is-resizing) :is(.delete-btn,.move-btn,.canvas-resize-handle) {
    opacity:0;pointer-events:none;
  }
}
.arrange-mode :is(.delete-btn,.move-btn,.canvas-resize-handle) {transition:opacity .12s,background-color .12s}
.arrange-mode .canvas-resize-handle {
  background:var(--settings-panel,#fff);color:var(--text-primary);border-radius:50%;
  box-shadow:0 2px 7px #08152335;border:1px solid #80808038;
  bottom:-4px;right:-4px;width:24px;height:24px;
}
.arrange-mode .canvas-resize-handle:hover,.arrange-mode.is-resizing .canvas-resize-handle {background:var(--accent-color);color:var(--accent-ink,#fff)}
.arrange-mode .canvas-resize-handle>span:first-child {font-weight:600;font-size:16px}
.arrange-mode[data-single-column] .canvas-resize-handle {bottom:var(--caption-height);right:-5px}
.resize-size {position:absolute;right:32px;white-space:nowrap;padding:5px 9px;border-radius:8px;background:#162431eb;color:white}
.wide-canvas {overflow-x: auto; overscroll-behavior-x: contain}
.group-edit-title {flex-wrap: wrap}
.group-edit-title > div {flex-wrap: wrap}
.group-edit-title select option {color:var(--text-primary);background:var(--settings-panel,#fff)}
.edit-grid-shell {
  background: rgba(var(--accent-color-rgb), 0.06);
  border: 1px dashed rgba(var(--accent-color-rgb), 0.22);
  border-radius: 18px;
  padding: var(--edit-padding);
}

/* neon 模式时编辑容器轻微发光 */
:global(.theme-neon .edit-grid-shell) {
  box-shadow: 0 0 22px rgba(var(--accent-color-rgb), 0.10);
  border-color: rgba(var(--accent-color-rgb), 0.28);
}

/* ---------------------------------
 * 编辑模式：分组标题
 * --------------------------------- */
.group-edit-title {
  color: var(--home-ink,var(--accent-color));
}

.group-edit-bar {
  background: var(--accent-color);
}

/* ---------------------------------
 * 进入动画
 * --------------------------------- */
.animate-fade-in {
  animation: fadeIn 0.25s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* ---------------------------------
 * 网格 item hover
 * --------------------------------- */
.site-tile {
  transition: transform 160ms cubic-bezier(0.16, 1, 0.3, 1);
  isolation: isolate;
}

.canvas-grid-shell {
  position: relative;
  background-image:
      linear-gradient(rgba(var(--accent-color-rgb), 0.075) 1px, transparent 1px),
      linear-gradient(90deg, rgba(var(--accent-color-rgb), 0.075) 1px, transparent 1px);
  background-size: calc(var(--grid-unit) + var(--grid-gap)) calc(var(--grid-unit) + var(--grid-gap));
  background-position: 16px 16px;
}

.layout-mode-chip,
.layout-compact-btn {
  min-height: 30px;
  border-radius: 999px;
  border: 1px solid rgba(var(--accent-color-rgb), 0.22);
  color: var(--text-primary);
  background: rgba(var(--overlay-rgb), 0.16);
  padding: 0 10px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.03em;
  transition: background 160ms ease, border-color 160ms ease, transform 160ms ease;
}

.layout-mode-chip:hover,
.layout-compact-btn:hover {
  border-color: rgba(var(--accent-color-rgb), 0.55);
  background: rgba(var(--accent-color-rgb), 0.14);
  transform: translateY(-1px);
}

.layout-mode-chip.is-canvas {
  color: var(--accent-color);
  border-color: rgba(var(--accent-color-rgb), 0.55);
  background: rgba(var(--accent-color-rgb), 0.18);
}

.layout-compact-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
  transform: none;
}

.canvas-profile-manager {
  width: 100%;
  margin: -4px 0 12px;
  padding: 0 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.canvas-profile-tabs {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 4px;
  border-radius: 13px;
  background: rgba(var(--overlay-rgb), 0.12);
  border: 1px solid rgba(var(--overlay-rgb), 0.12);
}

.canvas-profile-tab {
  min-height: 30px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 9px;
  border-radius: 10px;
  border: 1px solid transparent;
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0;
  transition: background 160ms ease, border-color 160ms ease, color 160ms ease;
}

.canvas-profile-tab:hover,
.canvas-profile-tab.active {
  color: var(--accent-color);
  border-color: rgba(var(--accent-color-rgb), 0.36);
  background: rgba(var(--accent-color-rgb), 0.13);
}

.canvas-profile-diff {
  min-width: 17px;
  height: 17px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  padding: 0 5px;
  background: rgba(var(--accent-color-rgb), 0.18);
  color: var(--accent-color);
  font-size: 10px;
  line-height: 1;
}

.canvas-profile-actions {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
}

.canvas-profile-summary {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 700;
}

.canvas-profile-action {
  width: 30px;
  height: 30px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  border: 1px solid rgba(var(--accent-color-rgb), 0.22);
  color: var(--text-primary);
  background: rgba(var(--overlay-rgb), 0.14);
  transition: background 160ms ease, border-color 160ms ease, color 160ms ease, transform 160ms ease;
}

.canvas-profile-action:hover:not(:disabled),
.canvas-profile-action:focus-visible:not(:disabled) {
  color: var(--accent-color);
  border-color: rgba(var(--accent-color-rgb), 0.54);
  background: rgba(var(--accent-color-rgb), 0.14);
  outline: none;
}

.canvas-profile-action:active:not(:disabled) {
  transform: translateY(1px);
}

.canvas-profile-action:disabled {
  opacity: 0.36;
  cursor: not-allowed;
}

@media (max-width: 767px) {
  .canvas-profile-manager {
    align-items: stretch;
    flex-direction: column;
    gap: 7px;
  }

  .canvas-profile-tabs {
    width: 100%;
  }

  .canvas-profile-tab {
    flex: 1;
    justify-content: center;
    padding: 0 6px;
  }

  .canvas-profile-actions {
    justify-content: space-between;
  }

  .canvas-profile-summary {
    max-width: none;
    flex: 1;
  }
}

.site-tile:hover {
  transform: translateY(-3px) scale(1.035);
  z-index: 10;
}

.site-tile.arrange-mode:hover {
  transform: translateY(-2px) scale(1.01);
}

.canvas-arrange-mode {
  touch-action: none;
  cursor: grab;
}

.canvas-arrange-mode:active {
  cursor: grabbing;
}

.canvas-resize-handle {
  position: absolute;
  right: -7px;
  bottom: -7px;
  z-index: 51;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  border: 1px solid rgba(var(--accent-color-rgb), 0.5);
  color: var(--text-primary);
  background: rgba(var(--overlay-rgb), 0.54);
  box-shadow: 0 7px 18px rgba(15, 23, 42, 0.18);
  cursor: nwse-resize;
  font-size: 14px;
  line-height: 1;
  touch-action: none;
}

.canvas-resize-handle:hover {
  color: var(--accent-color);
  border-color: var(--accent-color);
  background: rgba(var(--accent-color-rgb), 0.18);
}

.canvas-tile:focus-visible {
  outline: 2px solid rgba(var(--accent-color-rgb), 0.72);
  outline-offset: 5px;
  border-radius: 18px;
}

.canvas-selected .site-wrap::after {
  content: "";
  position: absolute;
  inset: -4px;
  z-index: 48;
  pointer-events: none;
  border-radius: 20px;
  border: 1px solid rgba(var(--accent-color-rgb), 0.72);
  box-shadow: 0 0 0 3px rgba(var(--accent-color-rgb), 0.14);
}

.canvas-mobile-toolbar {
  position: fixed;
  left: 50%;
  bottom: calc(env(safe-area-inset-bottom) + 14px);
  z-index: 80;
  display: none;
  align-items: center;
  justify-content: center;
  gap: 7px;
  max-width: calc(100vw - 24px);
  padding: 8px;
  border-radius: 18px;
  border: 1px solid rgba(var(--overlay-rgb), 0.24);
  background: rgba(var(--overlay-rgb), 0.72);
  color: var(--text-primary);
  box-shadow: 0 16px 42px rgba(15, 23, 42, 0.24);
  backdrop-filter: blur(18px) saturate(150%);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
  transform: translateX(-50%);
}

.canvas-mobile-toolbar button {
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  border: 1px solid rgba(var(--accent-color-rgb), 0.22);
  background: rgba(var(--overlay-rgb), 0.24);
  color: var(--text-primary);
  transition: background 160ms ease, border-color 160ms ease, color 160ms ease, transform 160ms ease;
}

.canvas-mobile-toolbar button:active {
  transform: translateY(1px);
}

.canvas-mobile-toolbar button:hover,
.canvas-mobile-toolbar button:focus-visible {
  color: var(--accent-color);
  border-color: rgba(var(--accent-color-rgb), 0.58);
  background: rgba(var(--accent-color-rgb), 0.14);
  outline: none;
}

.canvas-mobile-toolbar-divider {
  width: 1px;
  height: 24px;
  margin: 0 2px;
  background: rgba(var(--overlay-rgb), 0.32);
}

@media (max-width: 767px) {
  .canvas-mobile-toolbar {
    display: flex;
  }
}

/* ---------------------------------
 * 删除按钮：主题适配 + hover 走危险色
 * --------------------------------- */
.delete-btn {
  position: absolute;
  top: -8px;
  right: -8px;
  z-index: 50;

  width: 24px;
  height: 24px;
  border-radius: 999px;

  display: flex;
  align-items: center;
  justify-content: center;

  background: var(--settings-panel, #fff);
  border: 1px solid rgba(127, 127, 127, 0.28);
  color: var(--text-primary);

  box-shadow: 0 6px 16px rgba(0, 0, 0, 0.18);
  cursor: pointer;
  transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
}

.delete-btn:hover {
  background: rgba(239, 68, 68, 0.92); /* red-500 */
  border-color: rgba(239, 68, 68, 0.92);
  transform: scale(1.1);
  color: #fff;
  box-shadow: 0 10px 22px rgba(239, 68, 68, 0.22);
}

/* neon 模式下：删除按钮 hover 更亮一点 */
:global(.theme-neon .delete-btn:hover) {
  box-shadow: 0 10px 22px rgba(239, 68, 68, 0.24),
  0 0 16px rgba(239, 68, 68, 0.22);
}
</style>
