import type {GridPlacement, TileLayouts, LayoutProfileId, WorkspaceLayout, WorkspaceLayoutProfile} from './contracts.ts';

export const MAX_TILE_SPAN = 16;
export const shortcutLimit = {w:4,h:3} as const;

export function shortcutSize(raw:unknown) {
    if (!isRecord(raw) || !Number.isFinite(raw.w) || !Number.isFinite(raw.h)) return;
    return {w:clampInt(raw.w,1,shortcutLimit.w,1),h:clampInt(raw.h,1,shortcutLimit.h,1)};
}

export const DEFAULT_WORKSPACE_LAYOUT: WorkspaceLayout = {
    mode: 'flow',
    profiles: {
        desktop: {unit: 96, gap: 16, minCols: 4, maxCols: 14},
        tablet: {unit: 88, gap: 16, minCols: 5, maxCols: 8},
        mobile: {unit: 76, gap: 12, minCols: 3, maxCols: 4},
    },
};

export interface GridMetrics {
    profile: LayoutProfileId;
    unit: number;
    gap: number;
    rowGap?: number;
    cols: number;
}

export const flowGridLimits = {
    columnGap: [0, 96],
    rowGap: [0, 96],
    columns: [1, 24],
    width: [240, 3840],
} as const;
export type GridAlignment = 'left' | 'center' | 'right';
export type FlowGridOptions = Partial<Record<keyof typeof flowGridLimits, number>> & {align?:GridAlignment};

export function resolveGridAlignment(options:FlowGridOptions | undefined, grouped:boolean) {
    return options?.align ?? (grouped ? 'left' : 'center');
}

const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(min, Math.min(max, Math.round(parsed)));
};

/** An absent value means automatic. Zero is a valid explicit gap. */
export function normalizeFlowGrid(raw: unknown): FlowGridOptions {
    const result: FlowGridOptions = {};
    if (!raw || typeof raw !== 'object') return result;
    const {align} = raw as FlowGridOptions;
    if (align === 'left' || align === 'right' || align === 'center') result.align = align;
    for (const key of Object.keys(flowGridLimits) as (keyof typeof flowGridLimits)[]) {
        const field = (raw as Record<string,unknown>)[key];
        const value = typeof field === 'string' && field.trim() ? Number(field) : field;
        const [min, max] = flowGridLimits[key];
        if (typeof value === 'number' && Number.isFinite(value)) {
            result[key] = clampInt(value, min, max, min);
        }
    }
    return result;
}

export const cloneDefaultWorkspaceLayout = (): WorkspaceLayout => JSON.parse(JSON.stringify(DEFAULT_WORKSPACE_LAYOUT)) as WorkspaceLayout;

export function resolveLayoutProfileId(availableWidth: number, isMobile: boolean): LayoutProfileId {
    if (isMobile || availableWidth < 768) return 'mobile';
    if (availableWidth < 1080) return 'tablet';
    return 'desktop';
}

export function normalizeWorkspaceLayoutProfile(
    raw: Partial<WorkspaceLayoutProfile> | undefined,
    fallback: WorkspaceLayoutProfile,
): WorkspaceLayoutProfile {
    const minCols = clampInt(raw?.minCols, 1, MAX_TILE_SPAN, fallback.minCols);
    const maxCols = clampInt(raw?.maxCols, minCols, MAX_TILE_SPAN, fallback.maxCols ?? MAX_TILE_SPAN);
    return {
        unit: clampInt(raw?.unit, 48, 160, fallback.unit),
        gap: clampInt(raw?.gap, 0, 48, fallback.gap),
        minCols,
        maxCols,
    };
}

export function normalizeWorkspaceLayout(raw: unknown): WorkspaceLayout {
    const candidate = raw && typeof raw === 'object' ? raw as Partial<WorkspaceLayout> : {};
    const profiles = candidate.profiles && typeof candidate.profiles === 'object'
        ? candidate.profiles
        : {};
    return {
        mode: candidate.mode === 'canvas' ? 'canvas' : 'flow',
        ...(candidate.manualOrder === true ? {manualOrder:true} : {}),
        profiles: {
            desktop: normalizeWorkspaceLayoutProfile(profiles.desktop, DEFAULT_WORKSPACE_LAYOUT.profiles.desktop!),
            tablet: normalizeWorkspaceLayoutProfile(profiles.tablet, DEFAULT_WORKSPACE_LAYOUT.profiles.tablet!),
            mobile: normalizeWorkspaceLayoutProfile(profiles.mobile, DEFAULT_WORKSPACE_LAYOUT.profiles.mobile!),
        },
    };
}

export function getGridMetrics(
    availableWidth: number,
    profile: LayoutProfileId,
    workspaceLayout?: WorkspaceLayout,
    mobileMaxCols?: number,
    legacyProfileOverride?: Partial<WorkspaceLayoutProfile>,
): GridMetrics {
    const fallback = normalizeWorkspaceLayoutProfile(
        legacyProfileOverride,
        DEFAULT_WORKSPACE_LAYOUT.profiles[profile]!,
    );
    const normalized = workspaceLayout ? normalizeWorkspaceLayout(workspaceLayout) : undefined;
    const spec = normalized?.profiles[profile] || fallback;
    const maxCols = profile === 'mobile' && mobileMaxCols
        ? Math.min(spec.maxCols ?? mobileMaxCols, mobileMaxCols)
        : spec.maxCols ?? MAX_TILE_SPAN;
    const rawCols = Math.floor((Math.max(0, availableWidth) + spec.gap) / (spec.unit + spec.gap));
    return {
        profile,
        unit: spec.unit,
        gap: spec.gap,
        cols: Math.max(spec.minCols, Math.min(Math.max(spec.minCols, rawCols), maxCols)),
    };
}

type FlowAppearance = {
    iconSize?: number;
    iconTextSize?: number;
    showIconName?: boolean;
    gap?: number;
    homeStyle?: string;
    density?: string;
    flowGrid?: FlowGridOptions;
    gridMaxWidth?: number;
};

/** Automatic grids follow appearance changes. Canvas coordinates keep their own profile. */
export function getFlowGridMetrics(available: number, profile: LayoutProfileId, theme: FlowAppearance,
                                   options: FlowGridOptions = theme.flowGrid ?? {}): GridMetrics {
    const width = Math.max(1, Math.min(available, options.width ?? (Number(theme.gridMaxWidth) || 2000)));
    const baseGap = clampInt(theme.gap, 0, 60, 16);
    const icon = clampInt(theme.iconSize, 24, 160, 60);
    const label = theme.showIconName === false ? 8 : Math.round(clampInt(theme.iconTextSize, 10, 32, 13) * 1.35 + 2);
    // Grow the label area and the space between widgets together. Use only the
    // measured container so switching groups never moves the column lines.
    const baseUnit = Math.max(60, icon + label);
    const growth = Math.min(32, Math.max(0, (width - 720) / 40));
    const preferredUnit = theme.density === 'compact' ? 60 : 70;
    const extra = Math.max(0, growth - Math.max(0, baseUnit - preferredUnit));
    const extraGap = Math.min(60 - baseGap, Math.floor(extra / 3));
    const autoGap = baseGap + extraGap;
    let gap = options.columnGap ?? autoGap;
    const unit = baseUnit + extra - extraGap;
    const minCell = width < 560 ? Math.max(icon + 6, unit - 8) : unit;
    const limit = width < 560 ? 4 : options.width == null ? MAX_TILE_SPAN : flowGridLimits.columns[1];
    let cols = Math.max(1, Math.min(limit, Math.floor((width + gap) / (minCell + gap))));
    if (options.columns != null) {
        // Keep a requested column count across resizes. Reduce automatic gutters
        // before dropping columns, but never let adjacent icons overlap.
        const minWidth = icon + 6;
        const minGap = options.columnGap ?? 4;
        const capacity = Math.max(1, Math.floor((width + minGap) / (minWidth + minGap)));
        cols = Math.min(options.columns, capacity);
        if (cols > 1) gap = Math.min(gap, Math.floor((width - cols * minWidth) / (cols - 1)));
    }
    const cell = Math.max(1, Math.floor((width + gap) / cols) - gap);
    // Round after choosing columns so a wider viewport cannot lose a column.
    const cellWidth = Math.min(Math.floor(unit), cell);
    if (options.width != null && options.columnGap == null && cols > 1) {
        // Distribute spare pixels across the gutters without resizing widget rows.
        gap = Math.min(flowGridLimits.columnGap[1], (width - cols * cellWidth) / (cols - 1));
    }
    const metrics: GridMetrics = {profile, gap, cols, unit: cellWidth};
    const rowGap = options.rowGap ?? autoGap;
    if (rowGap !== gap) metrics.rowGap = rowGap;
    return metrics;
}

export function measureTilePixels(w: number, h: number, metrics: Pick<GridMetrics, 'unit' | 'gap' | 'rowGap'>) {
    const width = w * metrics.unit + (w - 1) * metrics.gap;
    const height = h * metrics.unit + (h - 1) * (metrics.rowGap ?? metrics.gap);
    return {width, height};
}

const coord = (value:unknown,min:number,max:number,fallback:number) =>
    typeof value === 'number' ? clampInt(value,min,max,fallback) : fallback;
const isRecord = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === "object" && !Array.isArray(value);

function normalizePlacement(raw: unknown, fallback: GridPlacement): GridPlacement {
    const value = isRecord(raw) ? raw : {};
    return {
        x: coord(value.x, 0, 10000, fallback.x),
        y: coord(value.y, 0, 10000, fallback.y),
        w: coord(value.w, 1, MAX_TILE_SPAN, fallback.w),
        h: coord(value.h, 1, MAX_TILE_SPAN, fallback.h),
    };
}

export function normalizeLayouts(raw: unknown): TileLayouts {
    const value = isRecord(raw) ? raw : {};
    const desktop = normalizePlacement(value.desktop, {x: 0, y: 0, w: 1, h: 1});
    const tablet = isRecord(value.tablet) ? normalizePlacement(value.tablet, desktop) : undefined;
    const mobile = isRecord(value.mobile) ? normalizePlacement(value.mobile, desktop) : undefined;
    return {desktop, ...(tablet ? {tablet} : {}), ...(mobile ? {mobile} : {})};
}
