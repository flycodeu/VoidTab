import type {Component} from 'vue';

/** JSON-safe values accepted by persisted tile settings and manifests. */
export type JsonValue =
    | string
    | number
    | boolean
    | null
    | JsonValue[]
    | {[key: string]: JsonValue};

export type TileSize = {w: number; h: number};
export type GridPlacement = TileSize & {x: number; y: number};
export type LayoutProfileId = 'desktop' | 'tablet' | 'mobile';
export type RuntimeTarget = 'web' | 'extension';
export type TileSource = 'builtin' | 'declarative' | 'sandbox';
export type BuiltinTileType = `builtin:${string}`;
export type ExternalTileType = `external:${string}`;
export type TileType = 'site' | BuiltinTileType | ExternalTileType;
export type BuiltinTileId = 'site' | BuiltinTileType;

export interface TileSizeRules {
    default: TileSize;
    min: TileSize;
    max: TileSize;
    allowed?: TileSize[];
    mobileFallback?: TileSize;
}

export interface TileLayouts {
    desktop: GridPlacement;
    tablet?: GridPlacement;
    mobile?: GridPlacement;
}

export interface WorkspaceLayoutProfile {
    unit: number;
    gap: number;
    minCols: number;
    maxCols?: number;
}

export interface WorkspaceLayout {
    mode: 'flow' | 'canvas';
    manualOrder?: boolean;
    profiles: Partial<Record<LayoutProfileId, WorkspaceLayoutProfile>>;
}

export interface RevisionStamp {
    updatedAt: number;
    deviceId: string;
    sequence: number;
}

export interface TileBase {
    id: string;
    tileType: TileType;
    title?: string;
    layouts: TileLayouts;
    styleOverride?: TileStyleOverride;
    createdAt: number;
    revision: RevisionStamp;
}

/**
 * Bookmarks deliberately keep their searchable and importable fields at the
 * top level. Component-specific parameters belong exclusively in settings.
 */
export interface SiteTile extends TileBase {
    flowSize?: TileSize;
    folderId?: string;
    tileType: 'site';
    url: string;
    icon?: string;
    iconType?: 'auto' | 'text' | 'icon';
    iconValue?: string;
    bgColor?: string;
    remark?: string;
    tags?: string[];
}

export interface ComponentTile extends TileBase {
    tileType: BuiltinTileType | ExternalTileType;
    settings: Record<string, JsonValue>;
}

export type TileInstance = SiteTile | ComponentTile;

export interface TileStyleOverride {
    radius?: number;
    accent?: string;
    surface?: string;
    iconScale?: number;
    density?: 'compact' | 'normal' | 'comfortable';
    elevation?: 0 | 1 | 2 | 3;
}

export type TileStyleableToken = keyof TileStyleOverride;

export type TileSizeBreakpoint = 'mini' | 'normal' | 'wide' | 'tall' | 'large';

export interface TileSizeContext {
    profile: LayoutProfileId;
    cols: number;
    unit: number;
    gap: number;
    placement: GridPlacement;
    width: number;
    height: number;
    breakpoint: TileSizeBreakpoint;
}

export interface TileRuntimeContext {
    instanceId: string;
    tileType: TileType;
    source: TileSource | 'unsupported';
    settings: Readonly<Record<string, JsonValue>>;
    size: TileSizeContext;
}

export type TileCapability =
    | {type: 'storage'; scope: 'instance'}
    | {type: 'network'; hosts: string[]}
    | {type: 'openExternal'}
    | {type: 'clipboard.write'}
    | {type: 'notifications'};

export interface HostCapabilities {
    target: RuntimeTarget;
    hostVersion: string;
    browser: {family: 'chrome' | 'edge' | 'other'; version: number};
    features: {
        indexedStorage: boolean;
        syncStorage: boolean;
        networkProxy: boolean;
        clipboardWrite: boolean;
        notifications: boolean;
        openExternal: boolean;
        contextMenus: boolean;
        localFileImport: boolean;
        sandboxRuntime: boolean;
    };
}

export type HostFeature = keyof HostCapabilities['features'];

export interface CapabilityRequirement {
    feature: HostFeature;
    level: 'required' | 'optional';
    fallback?: 'hide-control' | 'read-only' | 'placeholder';
}

export interface TileCompatibility {
    targets: RuntimeTarget[];
    minHostVersion: string;
    minBrowserVersion?: Partial<Record<'chrome' | 'edge', number>>;
    capabilities?: CapabilityRequirement[];
    mobileSupport: 'full' | 'fallback-layout' | 'desktop-only';
}

export interface TileManifestWire {
    manifestVersion: 1;
    id: string;
    version: string;
    apiVersion: 1;
    source: 'declarative' | 'sandbox';
    metadata: {
        label: string;
        description?: string;
        icon: string;
        category: string;
    };
    sizes: TileSizeRules;
    renderer:
        | {kind: 'declarative'; coverView: string; dialogView?: string}
        | {kind: 'sandbox'; entry: string};
    settingsSchema?: JsonValue;
    styleable?: TileStyleableToken[];
    capabilities?: TileCapability[];
    compatibility: TileCompatibility;
    integrity: {
        sha256: string;
        assets: Record<string, string>;
        signature?: PackageSignature;
    };
}

export interface PackageSignature {
    algorithm: 'ed25519';
    keyId: string;
    value: string;
}

export type PackageAuditStatus =
    | 'trusted'
    | 'untrusted'
    | 'revoked'
    | 'hash-mismatch'
    | 'missing-package';

export interface PackageAuditRecord {
    packageId: string;
    tileType: ExternalTileType;
    version: string;
    sha256: string;
    status: PackageAuditStatus;
    source: 'builtin' | 'official' | 'local';
    runtime: 'declarative' | 'sandbox';
    checkedAt: number;
    signature?: PackageSignature;
    trustedBy?: string;
    reason?: string;
}

export interface PackageTrustIndexEntry {
    packageId: string;
    version?: string;
    sha256: string;
    trustedBy: string;
    packageUrl?: string;
    signature?: PackageSignature;
    publicKey?: {
        algorithm: 'ed25519';
        keyId: string;
        spki: string;
    };
}

export interface PackageRevocationEntry {
    packageId?: string;
    tileType?: ExternalTileType;
    sha256?: string;
    reason: string;
    revokedAt: number;
}

export interface PackageTrustIndex {
    version: 1;
    trustedPackages: PackageTrustIndexEntry[];
    revokedPackages: PackageRevocationEntry[];
}

export interface TilePackageResources {
    themeCss?: string;
    readme?: string;
    assets?: Record<string, string>;
}

export interface TileInstallIntent {
    tileType: ExternalTileType;
    packageId: string;
    version: string;
    source: 'official' | 'local';
    runtime: 'declarative' | 'sandbox';
    sha256: string;
    signature?: PackageSignature;
}

export type DeclarativeValue =
    | JsonValue
    | {from: 'settings' | 'data' | 'host'; path: string; fallback?: JsonValue};

export type DeclarativeAction =
    | {type: 'none'}
    | {type: 'openUrl'; url: DeclarativeValue}
    | {type: 'dialog'; view?: string}
    | {type: 'refresh'}
    | {type: 'copyText'; text: DeclarativeValue}
    | {type: 'toggleSetting'; path: string; value?: DeclarativeValue};

export interface DeclarativeNodeBase {
    id?: string;
    className?: string;
    hidden?: DeclarativeValue;
}

export type DeclarativeViewNode =
    | (DeclarativeNodeBase & {
    type: 'text';
    text: DeclarativeValue;
    variant?: 'title' | 'body' | 'caption' | 'metric';
    align?: 'left' | 'center' | 'right';
})
    | (DeclarativeNodeBase & {
    type: 'image';
    src: DeclarativeValue;
    alt?: DeclarativeValue;
    fit?: 'cover' | 'contain';
    radius?: number;
})
    | (DeclarativeNodeBase & {
    type: 'icon';
    name: DeclarativeValue;
    label?: DeclarativeValue;
    tone?: 'default' | 'accent' | 'muted';
    size?: 'sm' | 'md' | 'lg';
})
    | (DeclarativeNodeBase & {
    type: 'button';
    label: DeclarativeValue;
    action: DeclarativeAction;
    tone?: 'primary' | 'secondary' | 'ghost';
})
    | (DeclarativeNodeBase & {
    type: 'stack';
    direction?: 'row' | 'column';
    gap?: number;
    align?: 'start' | 'center' | 'end' | 'stretch';
    children: DeclarativeViewNode[];
})
    | (DeclarativeNodeBase & {
    type: 'grid';
    columns?: number;
    gap?: number;
    children: DeclarativeViewNode[];
})
    | (DeclarativeNodeBase & {
    type: 'row' | 'column';
    gap?: number;
    align?: 'start' | 'center' | 'end' | 'stretch';
    children: DeclarativeViewNode[];
})
    | (DeclarativeNodeBase & {
    type: 'spacer';
    size?: number;
})
    | (DeclarativeNodeBase & {
    type: 'divider';
    orientation?: 'horizontal' | 'vertical';
})
    | (DeclarativeNodeBase & {
    type: 'number';
    value: DeclarativeValue;
    variant?: 'title' | 'body' | 'caption' | 'metric';
    align?: 'left' | 'center' | 'right';
    numberStyle?: 'decimal' | 'percent';
    minimumFractionDigits?: number;
    maximumFractionDigits?: number;
})
    | (DeclarativeNodeBase & {
    type: 'date';
    value: DeclarativeValue;
    variant?: 'title' | 'body' | 'caption' | 'metric';
    align?: 'left' | 'center' | 'right';
    dateStyle?: 'short' | 'medium' | 'long' | 'full' | 'none';
    timeStyle?: 'short' | 'medium' | 'long' | 'none';
})
    | (DeclarativeNodeBase & {
    type: 'relative-time';
    value: DeclarativeValue;
    variant?: 'title' | 'body' | 'caption' | 'metric';
    align?: 'left' | 'center' | 'right';
})
    | (DeclarativeNodeBase & {
    type: 'dialog';
    title?: DeclarativeValue;
    children: DeclarativeViewNode[];
});

export type DeclarativeGranularity = 'second' | 'minute' | 'hour' | 'day';

/**
 * Named, declarative data sources. Views read their output through the
 * `data.<key>` namespace; a view can never compute time or fetch on its own.
 * P5/P6 ship the offline set (`static`/`clock`/`countdown`); external network
 * providers stay gated behind capability/cache/error design.
 */
export type DeclarativeProvider =
    | {type: 'static'; value: JsonValue}
    | {type: 'clock'; granularity?: DeclarativeGranularity}
    | {type: 'countdown'; target: DeclarativeValue; granularity?: DeclarativeGranularity}
    | {
    type: 'fetch';
    url: DeclarativeValue;
    method?: 'GET' | 'HEAD';
    responseType?: 'json' | 'text';
    refreshMs?: number;
    cacheTtlMs?: number;
    timeoutMs?: number;
    maxBytes?: number;
};

export interface DeclarativeTilePackageWire {
    kind: 'voidtab.tile-package';
    packageVersion: 1;
    manifest: TileManifestWire;
    views: Record<string, DeclarativeViewNode>;
    providers?: Record<string, DeclarativeProvider>;
    defaultSettings?: Record<string, JsonValue>;
    resources?: TilePackageResources;
}

export interface SandboxTileSource {
    entry: string;
    scripts: Record<string, string>;
    styles?: string;
    html?: string;
}

export interface SandboxTilePackageWire {
    kind: 'voidtab.tile-package';
    packageVersion: 1;
    manifest: TileManifestWire & {
        source: 'sandbox';
        renderer: {kind: 'sandbox'; entry: string};
    };
    sandbox: SandboxTileSource;
    defaultSettings?: Record<string, JsonValue>;
    resources?: TilePackageResources;
}

export interface BuiltinTileRegistration {
    id: BuiltinTileId;
    apiVersion: 1;
    version: string;
    metadata: TileManifestWire['metadata'];
    sizes: TileSizeRules;
    settingsSchema?: JsonValue;
    styleable?: TileStyleableToken[];
    capabilities?: TileCapability[];
    compatibility: TileCompatibility;
    renderer: {kind: 'vue'; cover: Component; dialog?: Component};
}

/**
 * Runtime-neutral representation used by the P2 adapter. Built-in Vue
 * components stay in the registration layer; the host only needs this shape
 * to select a site or widget presentation.
 */
export interface BuiltinTileDefinition {
    id: BuiltinTileId;
    source: 'builtin';
    label: string;
    description?: string;
    icon: string;
    category: string;
    sizes: TileSizeRules;
    styleable?: TileStyleableToken[];
    compatibility: TileCompatibility;
    renderer: {kind: 'site'} | {kind: 'widget'; widgetType: string};
}

/**
 * A recoverable placeholder for packages whose renderer is intentionally not
 * available in this host. P3 reserves external ids but does not execute them.
 */
export interface UnsupportedTileDefinition {
    id: TileType;
    source: 'unsupported';
    label: string;
    description: string;
    styleable?: TileStyleableToken[];
    renderer: {kind: 'unsupported'; reason: 'external-runtime-disabled' | 'missing-builtin'};
}

export interface DeclarativeTileDefinition {
    id: ExternalTileType;
    source: 'declarative';
    label: string;
    description?: string;
    icon: string;
    category: string;
    version: string;
    sizes: TileSizeRules;
    settingsSchema?: JsonValue;
    styleable?: TileStyleableToken[];
    capabilities?: TileCapability[];
    compatibility: TileCompatibility;
    renderer: {kind: 'declarative'; coverView: string; dialogView?: string};
    views: Record<string, DeclarativeViewNode>;
    providers?: Record<string, DeclarativeProvider>;
    defaultSettings: Record<string, JsonValue>;
    packageHash: string;
    audit?: PackageAuditRecord;
    resources?: TilePackageResources;
}

export interface SandboxTileDefinition {
    id: ExternalTileType;
    source: 'sandbox';
    label: string;
    description?: string;
    icon: string;
    category: string;
    version: string;
    sizes: TileSizeRules;
    settingsSchema?: JsonValue;
    styleable?: TileStyleableToken[];
    capabilities?: TileCapability[];
    compatibility: TileCompatibility;
    renderer: {kind: 'sandbox'; entry: string};
    sandbox: SandboxTileSource;
    defaultSettings: Record<string, JsonValue>;
    packageHash: string;
    audit?: PackageAuditRecord;
    resources?: TilePackageResources;
}

export type TileDefinition =
    | BuiltinTileDefinition
    | DeclarativeTileDefinition
    | SandboxTileDefinition
    | UnsupportedTileDefinition;

export type ResolvedTileDefinition =
    | (TileManifestWire & {packageRef: {id: string; version: string; hash: string}})
    | BuiltinTileRegistration;

export interface SiteFolder {
    /** Index among visible desktop entries. Older folders default to leading slots. */
    flowIndex?: number;
    flowSize?: TileSize;
    layouts?: TileLayouts;
    preview?: '2x2' | '3x3';
    id: string;
    title: string;
}

export interface Workspace {
    folders?: SiteFolder[];
    id: string;
    title: string;
    icon: string;
    iconColor?: string;
    iconBgColor?: string;
    sortKey?: 'custom' | 'name' | 'lastVisited';
    workspaceLayout: WorkspaceLayout;
    tiles: TileInstance[];
    revision: RevisionStamp;
}

export interface TileInstallRecord {
    tileType: TileType;
    version: string;
    source: 'builtin' | 'official' | 'local';
    runtime: 'declarative' | 'sandbox';
    sha256: string;
    enabled: boolean;
    installedAt: number;
    updatedAt: number;
    pinnedVersion?: boolean;
    manifest?: TileManifestWire;
    views?: Record<string, DeclarativeViewNode>;
    providers?: Record<string, DeclarativeProvider>;
    sandbox?: SandboxTileSource;
    defaultSettings?: Record<string, JsonValue>;
    installIntent?: TileInstallIntent;
    audit?: PackageAuditRecord;
    resources?: TilePackageResources;
}

/** The P0 target shape; not wired into the existing v5 store until P3. */
export interface TileConfigV6Draft {
    version: 6;
    layout: Workspace[];
    tileInstalls: Record<string, TileInstallRecord>;
}
