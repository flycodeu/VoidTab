<script setup lang="ts">
import {computed, ref, watch, onUnmounted} from "vue";
import {useConfigStore} from "../../../stores/useConfigStore.ts";
import {useUiStore} from "../../../stores/ui/useUiStore.ts";
import type {SiteItem, BookmarkDensity} from "../../../core/config/types.ts";
import type {TileStyleOverride} from "../../../core/tiles/contracts.ts";
import SiteIcon from "./SiteIcon.vue";
import {markSiteIconMiss, resolveAndCacheSiteIcon} from "../../../shared/utils/siteIconCache.ts";
import {getDirectIconFallbackUrl, getInstantAutoIconUrl} from "../../../shared/utils/icon.ts";
import {getSiteBrandPreset, siteInitials} from "../../../shared/utils/brandIcons.ts";

const store = useConfigStore();
const ui = useUiStore();

const props = defineProps<{
  item: SiteItem;
  isEditMode?: boolean;
  density?: BookmarkDensity;
  flowOverride?: boolean;
  iconLimit?: number;
  tileWidth?: number;
  tileHeight?: number;
  cardSpanW?: number;
  cardSpanH?: number;
  priority?: 'high' | 'low';
  styleOverride?: TileStyleOverride;
}>();

const hasLoadError = ref(false);
const normalizedIconType = computed(() => {
  const t = props.item.iconType;
  if (t === "text" || t === "icon") return t;
  return "auto";
});
const isAuto = computed(() => normalizedIconType.value === "auto");
const hasBrandIcon = computed(() => !!getSiteBrandPreset(props.item)?.svg);
const hasLoadedIcon = ref(false);
const autoIconUrl = ref("");
const isObjectUrl = ref(false);
const resolveToken = ref(0);
const hasTriedForceRefresh = ref(false);
const directIconErrorUrl = ref("");
const iconSourceMode = ref<"instant" | "auto" | "none">("none");
const autoIconLowQuality = ref(false);
let deferredResolveTimer: ReturnType<typeof setTimeout> | null = null;
let deferredResolveAttempts = 0;
let scheduledResolveTimer: ReturnType<typeof setTimeout> | null = null;
let scheduledResolveIdleId: number | null = null;
const CARD_ICON_STARTUP_WINDOW_MS = 4500;
const cardCreatedAt = globalThis.performance?.now ? globalThis.performance.now() : Date.now();
const iconNow = () => globalThis.performance?.now ? globalThis.performance.now() : Date.now();
const isStartupIconWindow = () => iconNow() - cardCreatedAt < CARD_ICON_STARTUP_WINDOW_MS;

const revokeObjectUrl = () => {
  if (isObjectUrl.value && autoIconUrl.value.startsWith("blob:")) {
    URL.revokeObjectURL(autoIconUrl.value);
  }
  isObjectUrl.value = false;
};

const setAutoIconUrl = (url: string, objectUrl: boolean) => {
  if (url === autoIconUrl.value) return;
  revokeObjectUrl();
  autoIconUrl.value = url;
  isObjectUrl.value = objectUrl;
  hasLoadedIcon.value = false;
};

const clearDeferredResolveTimer = () => {
  if (!deferredResolveTimer) return;
  clearTimeout(deferredResolveTimer);
  deferredResolveTimer = null;
};

const clearScheduledResolve = () => {
  if (scheduledResolveTimer) {
    clearTimeout(scheduledResolveTimer);
    scheduledResolveTimer = null;
  }
  if (scheduledResolveIdleId !== null && typeof window !== "undefined") {
    const cancelIdle = (window as any).cancelIdleCallback as undefined | ((id: number) => void);
    if (cancelIdle) cancelIdle(scheduledResolveIdleId);
    scheduledResolveIdleId = null;
  }
};

const directIconUrl = computed(() => {
  return getDirectIconFallbackUrl(props.item.icon, props.item.iconValue, props.item.url);
});

const canUseDirectIconUrl = () => {
  const direct = directIconUrl.value;
  return !!direct && direct !== directIconErrorUrl.value;
};

const scheduleDeferredResolveRetry = (token: number) => {
  if (deferredResolveAttempts >= 2) return;
  deferredResolveAttempts += 1;
  clearDeferredResolveTimer();
  deferredResolveTimer = setTimeout(() => {
    deferredResolveTimer = null;
    if (token !== resolveToken.value || !isAuto.value || autoIconUrl.value) return;
    void resolveAutoIcon(false);
  }, 1800 * deferredResolveAttempts);
};

const applyInstantAutoIcon = () => {
  if (!isAuto.value || hasBrandIcon.value || !props.item.url || autoIconUrl.value) return;
  const instantUrl = getInstantAutoIconUrl(props.item.url, props.item.icon, props.item.iconValue);
  if (!instantUrl || instantUrl === directIconErrorUrl.value) return;
  hasLoadError.value = false;
  iconSourceMode.value = "instant";
  autoIconLowQuality.value = false;
  setAutoIconUrl(instantUrl, false);
};

const scheduleAutoIconResolve = (forceRefresh = false) => {
  clearScheduledResolve();
  if (forceRefresh) {
    void resolveAutoIcon(true);
    return;
  }

  const startup = isStartupIconWindow();
  const delayMs = props.priority === "low"
      ? (startup ? 1600 : 700)
      : (startup ? 350 : 80);

  scheduledResolveTimer = setTimeout(() => {
    scheduledResolveTimer = null;
    const run = () => {
      scheduledResolveIdleId = null;
      void resolveAutoIcon(false);
    };

    if (typeof window === "undefined") {
      run();
      return;
    }

    const requestIdle = (window as any).requestIdleCallback as undefined | ((cb: () => void, options?: {timeout: number}) => number);
    if (requestIdle) {
      scheduledResolveIdleId = requestIdle(run, {timeout: props.priority === "low" ? 2600 : 1200});
    } else {
      scheduledResolveTimer = setTimeout(run, props.priority === "low" ? 700 : 0);
    }
  }, delayMs);
};

const resolveAutoIcon = async (forceRefresh = false) => {
  if (!isAuto.value || hasBrandIcon.value || hasLoadedIcon.value) {
    if (hasLoadedIcon.value) return;
    setAutoIconUrl("", false);
    iconSourceMode.value = "none";
    autoIconLowQuality.value = false;
    return;
  }

  if (!props.item.url) {
    setAutoIconUrl("", false);
    iconSourceMode.value = "none";
    autoIconLowQuality.value = false;
    hasLoadError.value = true;
    return;
  }

  const token = ++resolveToken.value;
  if (!forceRefresh && !autoIconUrl.value) {
    applyInstantAutoIcon();
  }

  const result = await resolveAndCacheSiteIcon(props.item.url, store.config.runtime, {
    forceRefresh,
    fastFirst: true,
    fastTimeoutMs: 900,
    timeoutMs: 1400,
  });

  if (token !== resolveToken.value || hasLoadedIcon.value) {
    if (result?.objectUrl && result.url.startsWith("blob:")) URL.revokeObjectURL(result.url);
    return;
  }

  if (!result?.url) {
    if (canUseDirectIconUrl()) {
      iconSourceMode.value = "auto";
      autoIconLowQuality.value = false;
      setAutoIconUrl(directIconUrl.value, false);
      hasLoadError.value = false;
    } else {
      iconSourceMode.value = "none";
      autoIconLowQuality.value = false;
      setAutoIconUrl("", false);
      hasLoadError.value = true;
    }
    if (!forceRefresh) scheduleDeferredResolveRetry(token);
    return;
  }

  clearDeferredResolveTimer();
  hasLoadError.value = false;
  iconSourceMode.value = "auto";
  autoIconLowQuality.value = !!result.lowQuality;
  setAutoIconUrl(result.url, !!result.objectUrl);
};

watch(
    [() => props.item.url, () => normalizedIconType.value, () => props.item.icon, () => props.item.iconValue],
    () => {
      // Invalidate in-flight work immediately, before the debounce starts.
      resolveToken.value += 1;
      setAutoIconUrl("", false);
      hasLoadError.value = false;
      hasTriedForceRefresh.value = false;
      directIconErrorUrl.value = "";
      autoIconLowQuality.value = false;
      deferredResolveAttempts = 0;
      clearDeferredResolveTimer();
      clearScheduledResolve();
      if (!isAuto.value || hasBrandIcon.value) return;
      hasLoadedIcon.value = false;
      applyInstantAutoIcon();
      if (!autoIconUrl.value.startsWith('data:image/')) scheduleAutoIconResolve(false);
    },
    {immediate: true}
);

const getFallbackText = () => {
  const iconText = String(props.item.iconValue || "").trim();
  if (normalizedIconType.value === "text" && iconText) return iconText.substring(0, 4);

  return siteInitials(props.item.title || "", props.item.url || "");
};

const displayText = computed(() => {
  if (normalizedIconType.value === "icon") return "";
  return getFallbackText();
});

const handleFallback = () => {
  if (!isAuto.value) {
    hasLoadError.value = true;
    return;
  }

  // The browser's instant favicon is independent of the domain cache. Let the
  // scheduled lookup read a valid cached logo before requesting anything else.
  if (iconSourceMode.value === "instant") {
    directIconErrorUrl.value = autoIconUrl.value;
    setAutoIconUrl("", false);
    hasLoadError.value = true;
    return;
  }

  if (directIconUrl.value && autoIconUrl.value === directIconUrl.value) {
    directIconErrorUrl.value = directIconUrl.value;
  }

  if (iconSourceMode.value === "auto" && props.item.url && !!autoIconUrl.value) {
    markSiteIconMiss(props.item.url, store.config.runtime, {error: "img_error", preserveExisting: false});
    // Keep the text placeholder visible while the one recovery attempt runs.
    setAutoIconUrl("", false);
    hasLoadError.value = true;
    clearDeferredResolveTimer();
    if (!hasTriedForceRefresh.value) {
      hasTriedForceRefresh.value = true;
      clearScheduledResolve();
      void resolveAutoIcon(true);
      return;
    }
  }

  hasLoadError.value = true;
  resolveToken.value += 1;
  clearScheduledResolve();
  clearDeferredResolveTimer();
  autoIconLowQuality.value = false;
  setAutoIconUrl("", false);
};
const handleImgLoad = () => {
  hasLoadError.value = false;
  hasLoadedIcon.value = true;
  clearDeferredResolveTimer();
  clearScheduledResolve();
};

// A square shortcut remains an icon with its caption below. Rectangular
// shortcuts use the link card, which has space for the domain and notes.
const squareSpan = computed(() => props.cardSpanW === props.cardSpanH ? props.cardSpanW ?? 1 : 1);
const mode = computed(() => props.flowOverride
    ? (props.cardSpanW === props.cardSpanH ? 'icon' : 'card')
    : store.config.theme.siteLayoutMode || 'icon');

const cardCfg = computed(() => {
  const def = {showRemark: true, showDomain: true, w: 2, h: 1};
  return (store.config.theme as any).siteCard
      ? {...def, ...(store.config.theme as any).siteCard}
      : def;
});

const baseIconSize = computed(() => Number(store.config.theme.iconSize || 60));
const iconSize = computed(() => {
  if (squareSpan.value <= 1) return Math.min(props.iconLimit ?? Infinity,baseIconSize.value);
  const caption = store.config.theme.showIconName ? labelH.value + 6 : 0;
  const available = Math.min(props.tileWidth || Infinity, (props.tileHeight || Infinity) - caption);
  return Math.max(20,Math.round(Math.min(available, baseIconSize.value * squareSpan.value * 1.15)));
});
const cardRadius = computed(() => Number(store.config.theme.radius || 16));

// 实例外观三大形态级质变（微光 / 磨砂 / 黑晶）：
const hasStyleOverride = computed(() =>
    !!props.styleOverride && Object.keys(props.styleOverride).length > 0);

const presetMode = computed<'none' | 'glow' | 'glass' | 'stealth'>(() => {
  if (!hasStyleOverride.value) return 'none';
  const s = props.styleOverride!;
  if (s.elevation === 3 || s.density === 'comfortable') return 'glow';
  if (s.radius === 20 || s.density === 'normal') return 'glass';
  if (s.elevation === 0 || s.density === 'compact') return 'stealth';
  return 'glass';
});

const iconEffectiveRadius = computed(() => {
  const radius = props.styleOverride?.radius ?? store.config.theme.radius ?? 16;
  return Math.round(radius * iconSize.value / baseIconSize.value);
});

// 仅在磨砂 (glass) 与黑晶 (stealth) 模式下进行内缩，微光 (glow) 保持原生尺寸！
const ICON_PLATE_PADDING = 8;
const iconPlateInnerSize = computed(() =>
    Math.max(24, iconSize.value - ICON_PLATE_PADDING * 2));
const iconPlateInnerRadius = computed(() =>
    Math.max(4, Math.round(iconEffectiveRadius.value - ICON_PLATE_PADDING)));

const domain = computed(() => {
  const raw = String(props.item.url || "");
  if (!raw) return "";
  try {
    const u = raw.startsWith("http") ? new URL(raw) : new URL("https://" + raw);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return raw;
  }
});

const remarkText = computed(() => (props.item.remark || "").trim());

const handleClick = (e: MouseEvent) => {
  if (props.isEditMode || ui.dragState.isDragging) {
    e.preventDefault();
    e.stopPropagation();
  }
};

const labelH = computed(() => {
  if (!store.config.theme.showIconName) return 0;
  const textSize = Number(store.config.theme.iconTextSize || 12);
  return Math.ceil(textSize * 1.35) + (store.config.theme.homeStyle === "modern" ? 2 : 6);
});

const iconContainerStyle = computed(() => ({
  width: `${iconSize.value}px`,
  height: `${iconSize.value}px`,
  transform: 'scale(var(--tile-icon-scale, 1))',
  transformOrigin: 'center top',
  '--plate-radius': `${iconEffectiveRadius.value}px`,
}));

type DensityMode = "wide" | "compact" | "tiny";
type CardLayoutMode = "1x1" | "2x1" | "3x1" | "other";
const densityMode = ref<DensityMode>("wide");

const clampSpan = (v: unknown, fallback: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(16, Math.round(n)));
};

const cardSpanW = computed(() => clampSpan(props.cardSpanW ?? cardCfg.value.w, 2));
const cardSpanH = computed(() => clampSpan(props.cardSpanH ?? cardCfg.value.h, 1));

const cardLayoutMode = computed<CardLayoutMode>(() => {
  const w = cardSpanW.value;
  const h = cardSpanH.value;
  if (w === 1 && h === 1) return "1x1";
  if (w === 2 && h === 1) return "2x1";
  if (w >= 3 && h === 1) return "3x1";
  return "other";
});

const cardEl = ref<HTMLElement | null>(null);

const updateDensity = (w: number) => {
  if (cardLayoutMode.value === "1x1") {
    if (w <= 170) densityMode.value = "tiny";
    else if (w <= 230) densityMode.value = "compact";
    else densityMode.value = "wide";
    return;
  }
  if (cardLayoutMode.value === "2x1") {
    if (w <= 280) densityMode.value = "tiny";
    else if (w <= 380) densityMode.value = "compact";
    else densityMode.value = "wide";
    return;
  }
  if (cardLayoutMode.value === "3x1") {
    if (w <= 420) densityMode.value = "tiny";
    else if (w <= 560) densityMode.value = "compact";
    else densityMode.value = "wide";
    return;
  }
  if (w <= 240) densityMode.value = "tiny";
  else if (w <= 340) densityMode.value = "compact";
  else densityMode.value = "wide";
};

// The icon view has no card element. Only observe a mounted card, and let
// ResizeObserver supply the initial size without forcing synchronous layout.
watch([cardEl, cardLayoutMode], ([element], _, onCleanup) => {
  if (!element) return;
  if (typeof ResizeObserver === 'undefined') {
    updateDensity(element.clientWidth);
    return;
  }
  const observer = new ResizeObserver(([entry]) => {
    if (entry && entry.target === cardEl.value) updateDensity(entry.contentRect.width);
  });
  observer.observe(element);
  onCleanup(() => observer.disconnect());
}, {flush: 'post'});

onUnmounted(() => {
  resolveToken.value += 1;
  clearDeferredResolveTimer();
  clearScheduledResolve();
  revokeObjectUrl();
});

const cardIconSize = computed(() => {
  if (squareSpan.value > 1) {
    const reserved = 58 + Number(showRemarkRow.value) * 16 + Number(showDomainRow.value) * 16;
    return Math.max(24,Math.floor(Math.min(iconSize.value,(props.tileHeight || Infinity) - reserved)));
  }
  if (cardLayoutMode.value === "1x1") {
    if (densityMode.value === "tiny") return 34;
    if (densityMode.value === "compact") return 38;
    return 42;
  }
  if (cardLayoutMode.value === "2x1") {
    if (densityMode.value === "tiny") return 38;
    if (densityMode.value === "compact") return 44;
    return 48;
  }
  if (cardLayoutMode.value === "3x1") {
    if (densityMode.value === "tiny") return 42;
    if (densityMode.value === "compact") return 50;
    return 56;
  }
  if (densityMode.value === "tiny") return 40;
  if (densityMode.value === "compact") return 46;
  return 52;
});

const cardIconRadius = computed(() => {
  if (squareSpan.value > 1) return Math.round(cardIconSize.value * cardRadius.value / baseIconSize.value);
  if (cardLayoutMode.value === "1x1") return 12;
  if (densityMode.value === "tiny") return 13;
  if (densityMode.value === "compact") return 15;
  return 16;
});

const cardTextFontSize = computed(() => {
  const base = cardIconSize.value;
  const len = (displayText.value || "").length;
  if (len >= 4) return base * 0.28;
  if (len === 3) return base * 0.32;
  if (len === 2) return base * 0.4;
  return base * 0.48;
});

const showDot = computed(() => cardLayoutMode.value !== "1x1" && densityMode.value !== "tiny");

const showRemarkRow = computed(() => {
  if (!cardCfg.value.showRemark || !remarkText.value) return false;
  if (cardLayoutMode.value === "1x1") return false;
  return true;
});

const showDomainRow = computed(() => {
  if (!cardCfg.value.showDomain || !domain.value) return false;
  if (cardLayoutMode.value === "1x1") return false;
  if (densityMode.value === "tiny") return false;
  if (cardLayoutMode.value === "2x1" && densityMode.value === "compact") return false;
  return true;
});
</script>

<template>
  <a
      v-if="mode === 'card'"
      ref="cardEl"
      :href="item.url"
      target="_blank"
      @click="handleClick"
      class="site-card group block w-full h-full min-w-0 min-h-0 select-none"
      :class="[props.isEditMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer']"
      :data-density="densityMode"
      :data-layout="cardLayoutMode"
      :data-vertical="cardSpanH > 1 && cardSpanW <= cardSpanH"
  >
    <div class="card-shell w-full h-full min-w-0 min-h-0" :style="{ borderRadius: `var(--tile-radius, ${cardRadius}px)` }">
      <div class="card-inner w-full h-full min-w-0 min-h-0">
        <div class="card-left">
          <SiteIcon
              :item="item"
              :size="cardIconSize"
              :radius="cardIconRadius"
              :isAuto="isAuto"
              :autoIconUrl="autoIconUrl"
              :hasError="hasLoadError"
              :lowQuality="autoIconLowQuality"
              :text="displayText"
              :textFontSize="cardTextFontSize"
              :density="density"
              :priority="priority"
              @loaded="handleImgLoad"
              @fallback="handleFallback"
          />
        </div>

        <div class="card-right min-w-0">
          <div class="row row1 min-w-0">
            <div class="title truncate">
              {{ item.title || "未命名" }}
            </div>
            <div v-if="showDot" class="dot" aria-hidden="true"></div>
          </div>

          <div v-if="showDomainRow" class="row row2 truncate">
            {{ domain }}
          </div>

          <div v-if="showRemarkRow" class="row row3 min-w-0">
            <div class="sub truncate">
              {{ remarkText }}
            </div>

          </div>
        </div>
      </div>
    </div>
  </a>

  <a
      v-else
      :href="item.url"
      target="_blank"
      @click="handleClick"
      class="bookmark-icon group flex flex-col items-center transition-all duration-200"
      :data-enlarged="squareSpan > 1 || undefined"
      :title="item.title || item.url" :aria-label="item.title || item.url"
      :class="[props.isEditMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer']"
      :style="{ width: '100%', height: '100%' }"
  >
    <div class="flex-shrink-0 relative transition-transform duration-200 group-hover:-translate-y-1"
         :class="{
           'icon-plate': hasStyleOverride,
           'icon-plate-glow': presetMode === 'glow',
           'icon-plate-glass': presetMode === 'glass',
           'icon-plate-stealth': presetMode === 'stealth',
         }"
         :style="iconContainerStyle">
      <SiteIcon
          :item="item"
          :size="(presetMode === 'glass' || presetMode === 'stealth') ? iconPlateInnerSize : iconSize"
          :radius="(presetMode === 'glass' || presetMode === 'stealth') ? iconPlateInnerRadius : iconEffectiveRadius"
          :isAuto="isAuto"
          :autoIconUrl="autoIconUrl"
          :hasError="hasLoadError"
          :lowQuality="autoIconLowQuality"
          :text="displayText"
          :textFontSize="(() => {
          const base = iconSize;
          const len = (displayText || '').length;
          if (len >= 4) return base * 0.3;
          if (len === 3) return base * 0.35;
          if (len === 2) return base * 0.42;
          return base * 0.5;
        })()"
          :density="density"
          :priority="priority"
          @loaded="handleImgLoad"
          @fallback="handleFallback"
      />
    </div>

    <div
        v-if="store.config.theme.showIconName"
        class="w-full flex items-center justify-center px-1 mt-1"
        :style="{ height: labelH + 'px' }"
    >
      <span
          class="w-full truncate text-center leading-tight font-medium tracking-tight"
          :style="{
          fontSize: store.config.theme.iconTextSize + 'px',
          color: 'var(--home-ink, var(--text-primary))',
          textShadow: 'var(--home-text-shadow, 0 1px 2px rgba(0,0,0,.3))',
        }"
      >
        {{ item.title }}
      </span>
    </div>
  </a>
</template>

<style scoped>
/* icon 模式下的实例外观底板：仅当用户应用了预设(styleOverride)时出现。
   颜色/圆角/阴影来自 TileHost 挂在 .tile-host 上的 --tile-* 变量。 */
.icon-plate {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--plate-radius, 16px);
  transition: all 0.22s ease;
}

/* 1. 微光模式 (Ambient Glow Aura) - 图标不缩小，外周扩散出柔和品牌光晕 */
.icon-plate-glow {
  position: relative;
  border-radius: var(--plate-radius, 16px);
  box-shadow:
      0 0 24px color-mix(in srgb, var(--tile-accent-color, #3b82f6) 65%, transparent),
      0 4px 14px rgba(15, 23, 42, 0.12);
  transition: box-shadow 0.24s cubic-bezier(0.4, 0, 0.2, 1), transform 0.2s ease;
}

.group:hover .icon-plate-glow {
  box-shadow:
      0 0 36px color-mix(in srgb, var(--tile-accent-color, #3b82f6) 92%, transparent),
      0 8px 22px rgba(15, 23, 42, 0.2);
}

/* 2. 磨砂模式 (Frosted Glass Card) - Apple 级通透毛玻璃卡片 */
.icon-plate-glass {
  background: rgba(255, 255, 255, 0.55);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border: 1px solid rgba(255, 255, 255, 0.6);
  box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.8),
      0 6px 20px rgba(15, 23, 42, 0.08);
  transition: all 0.2s ease;
}

:global(.dark .icon-plate-glass) {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.22);
  box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.35),
      0 8px 24px rgba(0, 0, 0, 0.3);
}

.group:hover .icon-plate-glass {
  border-color: rgba(255, 255, 255, 0.9);
  box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.95),
      0 12px 28px rgba(15, 23, 42, 0.16);
}

/* 3. 黑晶模式 (Obsidian Stealth) - 黑曜石极客沉浸深色底座 */
.icon-plate-stealth {
  background: rgba(15, 17, 23, 0.88);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border: 1px solid rgba(255, 255, 255, 0.15);
  box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.22),
      0 8px 24px rgba(0, 0, 0, 0.45);
  transition: all 0.2s ease;
}

.group:hover .icon-plate-stealth {
  border-color: rgba(255, 255, 255, 0.35);
  box-shadow:
      inset 0 1px 0 rgba(255, 255, 255, 0.35),
      0 12px 32px rgba(0, 0, 0, 0.6);
}

.bookmark-icon[data-enlarged] {justify-content:center}
.site-card {
  min-width: 0;
  min-height: 0;
}

.card-shell {
  position: relative;
  height: 100%;
  width: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;

  border: 1px solid rgba(var(--overlay-rgb), 0.28);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.18) inset,
  0 calc(var(--tile-elevation, 1) * 8px + 2px) calc(var(--tile-elevation, 1) * 18px + 4px) rgba(15, 23, 42, 0.12);

  background:
      linear-gradient(135deg, color-mix(in srgb, var(--tile-surface) 24%, transparent), transparent),
      linear-gradient(180deg, rgba(var(--overlay-rgb), 0.22), rgba(var(--overlay-rgb), 0.12)),
      rgba(var(--overlay-rgb), 0.10);

  backdrop-filter: blur(14px) saturate(140%);
  -webkit-backdrop-filter: blur(14px) saturate(140%);

  transition: transform 0.18s ease,
  border-color 0.18s ease,
  box-shadow 0.18s ease,
  background 0.18s ease;
}

.card-shell::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, var(--tile-accent-color, var(--accent-color)) 18%, transparent), transparent 38%);
  opacity: 0.42;
}

.site-card:hover .card-shell {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--tile-accent-color, var(--accent-color)) 42%, transparent);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.20) inset,
  0 0 0 1px color-mix(in srgb, var(--tile-accent-color, var(--accent-color)) 14%, transparent),
  0 16px 34px rgba(15, 23, 42, 0.16),
  0 8px 22px color-mix(in srgb, var(--tile-accent-color, var(--accent-color)) 12%, transparent);
  background:
      linear-gradient(135deg, color-mix(in srgb, var(--tile-surface) 30%, transparent), transparent),
      linear-gradient(180deg, rgba(var(--overlay-rgb), 0.26), rgba(var(--overlay-rgb), 0.16)),
      rgba(var(--overlay-rgb), 0.12);
}

.card-inner {
  position: relative;
  z-index: 1;
  height: 100%;
  width: 100%;
  min-width: 0;
  min-height: 0;

  display: grid;
  grid-template-columns: auto 1fr;
  gap: 12px;
  padding: 14px;

  align-items: stretch;
}

.site-card[data-layout="1x1"] .card-inner {
  grid-template-columns: 1fr;
  grid-template-rows: auto 1fr;
  gap: 8px;
  padding: 10px;
  justify-items: center;
}

.site-card[data-layout="1x1"] .card-right {
  width: 100%;
  gap: 4px;
  align-content: start;
}

.site-card[data-layout="1x1"] .row1 {
  justify-content: center;
}

.site-card[data-layout="1x1"] .title {
  text-align: center;
  font-size: 12px;
}

.site-card[data-layout="1x1"] .row3 {
  display: none;
}

.site-card[data-layout="3x1"] .card-inner {
  gap: 14px;
  padding: 12px 16px;
}

.site-card[data-layout="3x1"] .title {
  font-size: 15px;
}

.card-left {
  display: flex;
  align-items: center;
  justify-content: center;
}

.card-right {
  min-width: 0;
  display: grid;
  gap: 6px;
  align-content: center;
}

.row {
  min-width: 0;
}

.row1 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.title {
  font-weight: 600;
  font-size: 14px;
  line-height: 1.35;
  color: var(--home-ink,var(--text-primary));
}

.dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--tile-accent-color, var(--accent-color)) 72%, transparent);
  border: 1px solid color-mix(in srgb, var(--tile-accent-color, var(--accent-color)) 24%, transparent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--tile-accent-color, var(--accent-color)) 10%, transparent);
}

.row2 {
  font-size: 12px;
  line-height: 1.15;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  color: var(--home-ink,var(--text-secondary));
  opacity: 0.78;
}

.row3 {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sub {
  font-size: 12px;
  line-height: 1.15;
  color: var(--text-primary);
  opacity: 0.72;
}

.truncate {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.site-card[data-layout="2x1"][data-density="compact"] .card-inner,
.site-card[data-layout="3x1"][data-density="compact"] .card-inner,
.site-card[data-layout="other"][data-density="compact"] .card-inner {
  gap: 10px;
  padding: 10px 12px;
}

.site-card[data-layout="2x1"][data-density="compact"] .title,
.site-card[data-layout="3x1"][data-density="compact"] .title,
.site-card[data-layout="other"][data-density="compact"] .title {
  font-size: 13px;
}

.site-card[data-layout="2x1"][data-density="compact"] .row2,
.site-card[data-layout="3x1"][data-density="compact"] .row2,
.site-card[data-layout="other"][data-density="compact"] .row2 {
  font-size: 11px;
  opacity: 0.74;
}

.site-card[data-layout="2x1"][data-density="compact"] .sub,
.site-card[data-layout="3x1"][data-density="compact"] .sub,
.site-card[data-layout="other"][data-density="compact"] .sub {
  font-size: 11px;
  opacity: 0.70;
}

.site-card[data-layout="2x1"][data-density="tiny"] .card-inner,
.site-card[data-layout="3x1"][data-density="tiny"] .card-inner,
.site-card[data-layout="other"][data-density="tiny"] .card-inner {
  gap: 10px;
  padding: 10px 10px;
}

.site-card[data-layout="2x1"][data-density="tiny"] .title,
.site-card[data-layout="3x1"][data-density="tiny"] .title,
.site-card[data-layout="other"][data-density="tiny"] .title {
  font-size: 12.5px;
}

.site-card[data-layout="2x1"][data-density="tiny"] .row2,
.site-card[data-layout="3x1"][data-density="tiny"] .row2,
.site-card[data-layout="other"][data-density="tiny"] .row2 {
  font-size: 11px;
  opacity: 0.70;
}

.site-card[data-layout="2x1"][data-density="tiny"] .sub,
.site-card[data-layout="3x1"][data-density="tiny"] .sub,
.site-card[data-layout="other"][data-density="tiny"] .sub {
  font-size: 11px;
  opacity: 0.66;
}

.site-card[data-layout="2x1"][data-density="tiny"] .dot,
.site-card[data-layout="3x1"][data-density="tiny"] .dot,
.site-card[data-layout="other"][data-density="tiny"] .dot {
  display: none;
}

.site-card[data-vertical=true] .card-shell .card-inner {display:flex;flex-direction:column;justify-content:center;text-align:center;padding:8px;gap:10px}
.site-card[data-vertical=true] .card-left {flex:none}
.site-card[data-vertical=true] .card-right {flex:none;width:100%;text-align:center}
.site-card[data-vertical=true] .row {justify-content:center}
.site-card[data-vertical=true] .dot {display:none}
.site-card[data-vertical=true] .row1 {justify-content:center}
.site-card .sub {color:var(--home-ink,var(--text-primary))}
</style>
