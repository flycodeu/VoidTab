import type {
    ConfigV5,
    Group,
    SiteItem,
    WidgetType,
    RuntimeConfig,
    SiteIconCacheRecord,
    SiteIconProvider,
    SiteIconPathMissRecord,
    SiteIconProviderStatRecord,
    SidebarPosition,
    PrivacyConfig,
    PrivacyVaultEnvelope,
    AiConfig,
    AiPromptTemplate,
    AudioConfig,
} from './types';
import type {SyncProfile} from '../sync/types';
import {DEFAULT_FOLDER_OPACITY} from '../wallpaper/appearance';
import {defaultConfig} from './default';
import {LEGACY_CONFIG_VERSION} from './types';
import {createLegacyBufferNote, normalizeMemoCategories, normalizeMemoNotes} from './memoNotes';
import {cloneDefaultAiPromptTemplates} from './aiPromptTemplates';
import {MAX_TILE_SPAN, normalizeFlowGrid, normalizeWorkspaceLayout} from '../tiles/gridMetrics';
import type {GridPlacement, TileLayouts} from '../tiles/contracts';

function deepClone<T>(obj: T): T {
    return JSON.parse(JSON.stringify(obj));
}

function isRecordLike(value: any): value is Record<string, any> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function clamp(n: any, min: number, max: number, fallback: number) {
    const v = Number(n);
    if (!Number.isFinite(v)) return fallback;
    return Math.max(min, Math.min(max, v));
}

function clampInt(n: any, min: number, max: number, fallback: number) {
    return Math.round(clamp(n, min, max, fallback));
}

function normalizePlacement(raw: any, fallbackW: number, fallbackH: number): GridPlacement | undefined {
    if (!isRecordLike(raw)) return undefined;
    const x = clampInt(raw.x, 0, 10000, 0);
    const y = clampInt(raw.y, 0, 10000, 0);
    const w = clampInt(raw.w, 1, MAX_TILE_SPAN, fallbackW);
    const h = clampInt(raw.h, 1, MAX_TILE_SPAN, fallbackH);
    return {x, y, w, h};
}

function normalizeTileLayouts(raw: any, fallbackW: number, fallbackH: number): TileLayouts | undefined {
    if (!isRecordLike(raw)) return undefined;
    const desktop = normalizePlacement(raw.desktop, fallbackW, fallbackH);
    if (!desktop) return undefined;
    const tablet = normalizePlacement(raw.tablet, fallbackW, fallbackH);
    const mobile = normalizePlacement(raw.mobile, fallbackW, fallbackH);
    return {
        desktop,
        ...(tablet ? {tablet} : {}),
        ...(mobile ? {mobile} : {}),
    };
}

function normalizeSiteCard(inputSiteCard: any, defSiteCard: any) {
    const siteCard = (inputSiteCard && typeof inputSiteCard === 'object') ? inputSiteCard : {};

    return {
        w: clampInt(siteCard.w, 1, MAX_TILE_SPAN, defSiteCard.w),
        h: clampInt(siteCard.h, 1, MAX_TILE_SPAN, defSiteCard.h),
        showRemark: themeFlag(siteCard.showRemark, defSiteCard.showRemark),
        showDomain: themeFlag(siteCard.showDomain, defSiteCard.showDomain),
    };
}

function normalizeReadability(inputRb: any, defRb: any) {
    const rb = (inputRb && typeof inputRb === 'object') ? inputRb : {};

    const mode = (rb.mode === 'darken' || rb.mode === 'lighten' || rb.mode === 'auto')
        ? rb.mode
        : defRb.mode;

    const out: any = {
        enabled: themeFlag(rb.enabled, defRb.enabled),
        mode,
        strength: clamp(rb.strength, 0, 100, defRb.strength),
        blur: clamp(rb.blur, 0, 12, defRb.blur),
        desaturate: clamp(rb.desaturate, 0, 100, defRb.desaturate),
    };

    if (typeof rb.tint === 'string') {
        out.tint = rb.tint;
    } else if (typeof defRb.tint === 'string') {
        out.tint = defRb.tint;
    }

    return out;
}

const SIDEBAR_POSITIONS = new Set<SidebarPosition>(['left', 'right', 'top', 'bottom']);

function normalizeSidebarPosition(value: any, fallback: SidebarPosition = 'left'): SidebarPosition {
    return SIDEBAR_POSITIONS.has(value as SidebarPosition) ? value as SidebarPosition : fallback;
}

function themeFlag(value: unknown, fallback: boolean): boolean {
    if (typeof value === 'boolean') return value;
    const flag = typeof value === 'string' ? value.trim().toLowerCase() : value;
    if (flag === 1 || flag === '1' || flag === 'true') return true;
    if (flag === 0 || flag === '0' || flag === 'false') return false;
    return fallback;
}

// Apply the same defaults on load, backup restore and before each storage write.
function normalizeThemeFields(raw: Record<string, unknown>) {
    const defaults = defaultConfig.theme;
    const switches: Record<string, boolean> = {};
    const fields: Record<string, number | string> = {};
    for (const [key, fallback] of Object.entries(defaults)) {
        const value = raw[key];
        if (typeof fallback === 'boolean') switches[key] = themeFlag(value, fallback);
        if (typeof fallback === 'number') {
            const number = typeof value === 'string' && value.trim() ? Number(value) : value;
            fields[key] = typeof number === 'number' && Number.isFinite(number) ? number : fallback;
        }
        if (typeof fallback === 'string') fields[key] = typeof value === 'string' ? value : fallback;
    }
    // Before the sidebar had its own switch, only a visible custom title carries over.
    const customLogoText = String(fields.customLogoText);
    const title = customLogoText.trim();
    const legacyTitle = switches.showLogoText && title.length > 0 && title !== defaults.customLogoText;
    switches.showSidebarTitle = themeFlag(raw.showSidebarTitle, legacyTitle);
    return {...fields, ...switches, customLogoText};
}

function normalizeSync(inputSync: any, fallback: SyncProfile): SyncProfile {
    const input = (inputSync && typeof inputSync === 'object') ? inputSync : {};
    const provider = input.provider === 'none' || input.provider === 'webdav'
        ? input.provider
        : fallback.provider;

    const base: any = {
        ...fallback,
        ...input,
        provider,
        enabled: typeof input.enabled === 'boolean' ? input.enabled : fallback.enabled,
        autoSync: typeof input.autoSync === 'boolean' ? input.autoSync : fallback.autoSync,
        lastSyncTime: Number.isFinite(Number(input.lastSyncTime)) ? Number(input.lastSyncTime) : fallback.lastSyncTime,
        lastRemoteEtag: typeof input.lastRemoteEtag === 'string' ? input.lastRemoteEtag : fallback.lastRemoteEtag,
        lastRemoteMtime: typeof input.lastRemoteMtime === 'string' ? input.lastRemoteMtime : fallback.lastRemoteMtime,
        syncCustomTiles: typeof input.syncCustomTiles === 'boolean' ? input.syncCustomTiles : ((fallback as any).syncCustomTiles ?? false),
        intervalMinutes: clampInt(input.intervalMinutes, 1, 1440, fallback.intervalMinutes ?? 10),
        // Conflict detection fields — preserved as-is when restoring from remote
        lastSyncedHash: typeof input.lastSyncedHash === 'string' ? input.lastSyncedHash : undefined,
        conflictState: undefined,     // never restore conflict state from remote payload
        conflictSnapshot: undefined,  // never restore conflict snapshot from remote payload
        recoveryRecords: Array.isArray(input.recoveryRecords)
            ? input.recoveryRecords
                .filter(isRecordLike)
                .map((record: any, index: number) => ({
                    id: typeof record.id === 'string' && record.id ? record.id : `recovery-${index}`,
                    kind: record.kind === 'install-intent-restored'
                    || record.kind === 'missing-package'
                    || record.kind === 'package-revoked'
                    || record.kind === 'layout-overlap'
                    || record.kind === 'revision-conflict'
                        ? record.kind
                        : 'missing-package',
                    message: typeof record.message === 'string' ? record.message : '',
                    createdAt: Number.isFinite(Number(record.createdAt)) ? Number(record.createdAt) : 0,
                    workspaceId: typeof record.workspaceId === 'string' ? record.workspaceId : undefined,
                    tileId: typeof record.tileId === 'string' ? record.tileId : undefined,
                    tileType: typeof record.tileType === 'string' ? record.tileType : undefined,
                }))
                .slice(0, 50)
            : undefined,
    };

    if (provider === 'webdav') {
        base.url = typeof input.url === 'string' ? input.url : (fallback as any).url;
        base.username = typeof input.username === 'string' ? input.username : (fallback as any).username;
        base.password = typeof input.password === 'string' ? input.password : (fallback as any).password;
        base.folder = typeof input.folder === 'string' && input.folder.trim() ? input.folder : (fallback as any).folder;
        base.filename = typeof input.filename === 'string' && input.filename.trim() ? input.filename : (fallback as any).filename;
    }

    return base as SyncProfile;
}

function normalizeAiPromptTemplate(input: any, fallbackIndex: number): AiPromptTemplate | null {
    if (!isRecordLike(input)) return null;

    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const content = typeof input.content === 'string' ? input.content : '';
    if (!title || !content.trim()) return null;

    const now = Date.now();
    return {
        id: typeof input.id === 'string' && input.id.trim()
            ? input.id.trim()
            : `ai-template-${now}-${fallbackIndex}`,
        title,
        category: typeof input.category === 'string' && input.category.trim()
            ? input.category.trim()
            : '自定义',
        description: typeof input.description === 'string' ? input.description : '',
        content,
        systemPrompt: typeof input.systemPrompt === 'string' ? input.systemPrompt : '',
        createdAt: Number.isFinite(Number(input.createdAt)) ? Number(input.createdAt) : now,
        updatedAt: Number.isFinite(Number(input.updatedAt)) ? Number(input.updatedAt) : now,
    };
}

function normalizeAi(inputAi: any, fallback: AiConfig): AiConfig {
    const input = isRecordLike(inputAi) ? inputAi : {};
    const templates = Array.isArray(input.templates)
        ? input.templates
            .map((template: any, index: number) => normalizeAiPromptTemplate(template, index))
            .filter((template: AiPromptTemplate | null): template is AiPromptTemplate => !!template)
        : cloneDefaultAiPromptTemplates();

    return {
        baseUrl: typeof input.baseUrl === 'string' ? input.baseUrl : fallback.baseUrl,
        apiKey: typeof input.apiKey === 'string' ? input.apiKey : fallback.apiKey,
        model: typeof input.model === 'string' ? input.model : fallback.model,
        temperature: clamp(input.temperature, 0, 2, fallback.temperature),
        maxHistory: clampInt(input.maxHistory, 1, 50, fallback.maxHistory),
        systemPrompt: typeof input.systemPrompt === 'string' ? input.systemPrompt : fallback.systemPrompt,
        templates,
    };
}

function normalizeAudio(inputAudio: any, fallback: AudioConfig): AudioConfig {
    const input = isRecordLike(inputAudio) ? inputAudio : {};
    const ambient = isRecordLike(input.ambient) ? input.ambient : {};
    return {
        ambient: {
            enabled: typeof ambient.enabled === 'boolean' ? ambient.enabled : fallback.ambient.enabled,
            currentId: typeof ambient.currentId === 'string' && ambient.currentId.trim()
                ? ambient.currentId.trim()
                : fallback.ambient.currentId,
            volume: clamp(ambient.volume, 0, 1, fallback.ambient.volume),
        },
    };
}

function normalizePrivacyVault(inputVault: any): PrivacyVaultEnvelope | null {
    if (!isRecordLike(inputVault)) return null;

    const kdf = isRecordLike(inputVault.kdf) ? inputVault.kdf : {};
    const kdfName = kdf.name === 'PBKDF2-SHA256' || kdf.name === 'Argon2id'
        ? kdf.name
        : 'PBKDF2-SHA256';
    const salt = typeof kdf.salt === 'string' ? kdf.salt : '';
    const ciphertext = typeof inputVault.ciphertext === 'string' ? inputVault.ciphertext : '';
    const verifier = typeof inputVault.verifier === 'string' ? inputVault.verifier : '';

    if (!salt || !ciphertext || !verifier) return null;

    const base = {
        version: 1 as const,
        alg: 'AES-256-GCM' as const,
        verifier,
        ciphertext,
        updatedAt: Number.isFinite(Number(inputVault.updatedAt)) ? Number(inputVault.updatedAt) : 0,
    };

    if (kdfName === 'Argon2id') {
        return {
            ...base,
            kdf: {
                name: 'Argon2id',
                memoryKiB: clampInt(kdf.memoryKiB, 7168, 262144, 19456),
                iterations: clampInt(kdf.iterations, 1, 10, 2),
                parallelism: clampInt(kdf.parallelism, 1, 4, 1),
                salt,
            },
        };
    }

    return {
        ...base,
        kdf: {
            name: 'PBKDF2-SHA256',
            iterations: clampInt(kdf.iterations, 100000, 1200000, 600000),
            salt,
        },
    };
}

function normalizePrivacy(inputPrivacy: any, fallback: PrivacyConfig): PrivacyConfig {
    const input = isRecordLike(inputPrivacy) ? inputPrivacy : {};
    const entry = isRecordLike(input.entry) ? input.entry : {};
    const vault = normalizePrivacyVault(input.vault);

    return {
        enabled: typeof input.enabled === 'boolean' ? input.enabled : !!vault,
        vault,
        entry: {
            trigger: 'keyboard',
            phrase: typeof entry.phrase === 'string' && entry.phrase.trim()
                ? entry.phrase.trim().slice(0, 32)
                : fallback.entry.phrase,
            autoLockMinutes: clampInt(entry.autoLockMinutes, 1, 240, fallback.entry.autoLockMinutes),
            hideWhenLocked: typeof entry.hideWhenLocked === 'boolean'
                ? entry.hideWhenLocked
                : fallback.entry.hideWhenLocked,
            syncEnabled: typeof entry.syncEnabled === 'boolean'
                ? entry.syncEnabled
                : fallback.entry.syncEnabled,
        },
    };
}

function generateColor(str: string) {
    const colors = [
        '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981',
        '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef',
        '#f43f5e', '#0f172a', '#475569', '#059669', '#7c3aed'
    ];
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    return colors[Math.abs(hash) % colors.length];
}

function getSmartInitials(str: string) {
    const clean = (str || '').trim().replace(/[^\u4e00-\u9fa5a-zA-Z0-9]/g, '');
    if (!clean) return (str || 'A').substring(0, 2).toUpperCase();

    if (/[\u4e00-\u9fa5]/.test(clean)) return clean.substring(0, 2);
    return clean.substring(0, 4).toUpperCase();
}

function isInternalUrl(url: any) {
    return !!url && /^(https?:\/\/)?(192\.168|10\.|172\.(1[6-9]|2\d|3[0-1])|localhost|127\.)/.test(url);
}

const SITE_ICON_PROVIDER_SET = new Set<SiteIconProvider>([
    'browser_favicon',
    'first_party_proxy',
    'cn_favicon',
    'google_s2',
    'yandex',
    'duckduckgo',
    'icon_horse',
    'favicon_im',
    'unavatar',
    'site_manifest',
    'site_favicon',
    'preset',
    'unknown',
]);

function normalizeSiteIconProvider(provider: any, source: string): SiteIconProvider {
    if (typeof provider === 'string' && SITE_ICON_PROVIDER_SET.has(provider as SiteIconProvider)) {
        return provider as SiteIconProvider;
    }
    if (source.includes('/api/favicon')) return 'first_party_proxy';
    if (source.includes('api.iowen.cn/favicon/')) return 'cn_favicon';
    if (source.includes('t2.gstatic.com/faviconv2') || source.includes('google.com/s2/favicons')) return 'google_s2';
    if (source.includes('duckduckgo.com/ip3/')) return 'duckduckgo';
    if (source.includes('favicon.yandex.net/favicon/')) return 'yandex';
    if (source.includes('icon.horse/icon/')) return 'icon_horse';
    if (source.includes('favicon.im/')) return 'favicon_im';
    if (source.includes('unavatar.io/')) return 'unavatar';
    return 'unknown';
}

function normalizeOptionalSiteIconProvider(provider: any, source: string): SiteIconProvider | undefined {
    if (typeof provider !== 'string') return undefined;
    return normalizeSiteIconProvider(provider, source);
}

function normalizeProviderBackoffUntil(value: any): Partial<Record<SiteIconProvider, number>> | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const out: Partial<Record<SiteIconProvider, number>> = {};
    for (const [provider, untilRaw] of Object.entries(value)) {
        if (!SITE_ICON_PROVIDER_SET.has(provider as SiteIconProvider)) continue;
        const until = Number(untilRaw);
        if (!Number.isFinite(until) || until <= 0) continue;
        out[provider as SiteIconProvider] = until;
    }
    return Object.keys(out).length ? out : undefined;
}

function normalizePathMisses(value: any): Record<string, SiteIconPathMissRecord> | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const out: Record<string, SiteIconPathMissRecord> = {};
    for (const [key, raw] of Object.entries(value)) {
        if (!raw || typeof raw !== 'object') continue;
        const retryAfter = Number((raw as any).retryAfter);
        const failCount = Number((raw as any).failCount);
        const lastStatusRaw = Number((raw as any).lastStatus);
        if (!Number.isFinite(retryAfter) || retryAfter <= 0) continue;
        if (!Number.isFinite(failCount) || failCount <= 0) continue;
        out[String(key)] = {
            retryAfter,
            failCount,
            lastStatus: Number.isFinite(lastStatusRaw) ? lastStatusRaw : undefined,
        };
    }
    return Object.keys(out).length ? out : undefined;
}

function normalizeProviderStats(value: any): Partial<Record<SiteIconProvider, SiteIconProviderStatRecord>> | undefined {
    if (!value || typeof value !== 'object') return undefined;
    const out: Partial<Record<SiteIconProvider, SiteIconProviderStatRecord>> = {};
    for (const [provider, raw] of Object.entries(value)) {
        if (!SITE_ICON_PROVIDER_SET.has(provider as SiteIconProvider)) continue;
        if (!raw || typeof raw !== 'object') continue;
        const failCount = Number((raw as any).failCount);
        const lastFailAt = Number((raw as any).lastFailAt);
        const lastStatusRaw = Number((raw as any).lastStatus);
        if (!Number.isFinite(failCount) || failCount <= 0) continue;
        if (!Number.isFinite(lastFailAt) || lastFailAt <= 0) continue;
        out[provider as SiteIconProvider] = {
            failCount,
            lastFailAt,
            lastStatus: Number.isFinite(lastStatusRaw) ? lastStatusRaw : undefined,
        };
    }
    return Object.keys(out).length ? out : undefined;
}

function normalizeTerminalBuffer(input: any, fallback: RuntimeConfig['terminal_buffer']): RuntimeConfig['terminal_buffer'] {
    const base = isRecordLike(input) ? input : {};
    const buffer = typeof base.buffer === 'string' ? base.buffer : fallback.buffer;
    const categories = normalizeMemoCategories(base.categories, fallback.categories);
    const activeCategoryCandidate = typeof base.activeCategory === 'string' && base.activeCategory.trim()
        ? base.activeCategory.trim()
        : fallback.activeCategory;
    const activeCategory = activeCategoryCandidate === 'all' || categories.some((item) => item.id === activeCategoryCandidate)
        ? activeCategoryCandidate
        : 'all';
    const notes = (() => {
        if (Array.isArray(base.notes)) return normalizeMemoNotes(base.notes, fallback.notes, categories);
        if (Array.isArray(base.commands)) return normalizeMemoNotes(base.commands, [], categories);
        const legacyNote = createLegacyBufferNote(buffer);
        if (legacyNote) return [legacyNote];
        return normalizeMemoNotes(undefined, fallback.notes);
    })();

    return {
        buffer,
        theme: typeof base.theme === 'string' && base.theme.trim() ? base.theme : fallback.theme,
        activeCategory,
        categories,
        notes,
    };
}

function normalizeRuntimeCron(input: any, fallback: RuntimeConfig['cron']): RuntimeConfig['cron'] {
    const base = isRecordLike(input) ? input : {};
    return {
        expr: typeof base.expr === 'string' && base.expr.trim() ? base.expr : fallback.expr,
        theme: typeof base.theme === 'string' && base.theme.trim() ? base.theme : fallback.theme,
    };
}

function normalizeRuntimeAuth(input: any, fallback: RuntimeConfig['auth']): RuntimeConfig['auth'] {
    const base = isRecordLike(input) ? input : {};
    return {
        jwtToken: typeof base.jwtToken === 'string' ? base.jwtToken : fallback.jwtToken,
    };
}

const TERMINAL_RUNTIME_THEMES = new Set<RuntimeConfig['terminal']['theme']>(['dark', 'light', 'hacker']);

function normalizeRuntimeTerminal(input: any, fallback: RuntimeConfig['terminal']): RuntimeConfig['terminal'] {
    const base = isRecordLike(input) ? input : {};
    const history = Array.isArray(base.history)
        ? base.history.filter((item: any): item is string => typeof item === 'string')
        : [...fallback.history];
    const theme = TERMINAL_RUNTIME_THEMES.has(base.theme) ? base.theme : fallback.theme;

    return {
        history,
        theme,
        isOpen: typeof base.isOpen === 'boolean' ? base.isOpen : fallback.isOpen,
    };
}

function normalizeRuntimeWidgets(input: any, fallback: RuntimeConfig['widgets']): RuntimeConfig['widgets'] {
    const base = isRecordLike(input) ? input : {};
    const merit = isRecordLike(base.merit) ? base.merit : {};

    return {
        ...deepClone(fallback),
        ...base,
        merit: {
            value: isRecordLike(merit.value) ? merit.value : {},
            sound: isRecordLike(merit.sound) ? merit.sound : {},
        },
    };
}

function normalizeRuntimePhoto(input: any): RuntimeConfig['photo'] {
    const base = isRecordLike(input) ? input : {};
    return {
        widgets: isRecordLike(base.widgets) ? base.widgets : {},
    };
}

function normalizeRuntimeMusicEmbed(input: any): RuntimeConfig['musicEmbed'] {
    const base = isRecordLike(input) ? input : {};
    const rawWidgets = isRecordLike(base.widgets) ? base.widgets : {};
    const widgets: RuntimeConfig['musicEmbed']['widgets'] = {};

    for (const [id, value] of Object.entries(rawWidgets)) {
        if (!isRecordLike(value)) continue;
        const provider = typeof value.provider === 'string' ? value.provider : '';
        const resourceId = typeof value.resourceId === 'string' ? value.resourceId : '';
        const customUrl = typeof value.customUrl === 'string' ? value.customUrl : '';
        const marker = `${provider} ${resourceId} ${customUrl}`.toLowerCase();
        if (
            provider === 'netease'
            || marker.includes('music.163.com')
            || marker.includes('pt_outchain_player')
            || marker.includes('outchain/player')
        ) {
            continue;
        }
        widgets[String(id)] = value as RuntimeConfig['musicEmbed']['widgets'][string];
    }

    return {
        widgets,
    };
}

const SANDBOX_PERMISSION_SET = new Set(['storage', 'network', 'openExternal', 'clipboard.write', 'notifications']);
const TILE_HOST_FEATURE_SET = new Set([
    'indexedStorage',
    'syncStorage',
    'networkProxy',
    'clipboardWrite',
    'notifications',
    'openExternal',
    'contextMenus',
    'localFileImport',
    'sandboxRuntime',
]);
type RuntimeSandboxGrantMap = NonNullable<RuntimeConfig['sandbox']['grants']>;
type RuntimeSandboxGrant = RuntimeSandboxGrantMap[string];
type RuntimeSandboxCrashMap = NonNullable<RuntimeConfig['sandbox']['crashes']>;
type RuntimeTileGrantMap = NonNullable<NonNullable<RuntimeConfig['tileGrants']>['grants']>;
type RuntimeTileGrant = RuntimeTileGrantMap[string];

function normalizeSandboxGrantRecord(raw: any, key: string): RuntimeSandboxGrant | null {
    if (!isRecordLike(raw)) return null;
    const permissions = Array.isArray(raw.permissions)
        ? [...new Set(raw.permissions.filter((item: any) => SANDBOX_PERMISSION_SET.has(item)))]
        : [];
    if (!permissions.length) return null;
    const tileId = typeof raw.tileId === 'string' && raw.tileId.trim() ? raw.tileId.trim() : key;
    return {
        tileId,
        tileType: typeof raw.tileType === 'string' ? raw.tileType : '',
        packageId: typeof raw.packageId === 'string' ? raw.packageId : '',
        permissions: permissions as RuntimeSandboxGrant['permissions'],
        grantedAt: Number.isFinite(Number(raw.grantedAt)) ? Number(raw.grantedAt) : 0,
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
    };
}

function normalizeSandboxGrantMap(raw: any): RuntimeSandboxGrantMap {
    const out: RuntimeSandboxGrantMap = {};
    if (!isRecordLike(raw)) return out;
    for (const [key, value] of Object.entries(raw)) {
        const record = normalizeSandboxGrantRecord(value, key);
        if (record) out[key] = record;
    }
    return out;
}

function normalizeTileCapabilityGrantRecord(raw: any, key: string): RuntimeTileGrant | null {
    if (!isRecordLike(raw)) return null;
    const features = Array.isArray(raw.features)
        ? [...new Set(raw.features.filter((item: any) => TILE_HOST_FEATURE_SET.has(item)))]
        : [];
    if (!features.length) return null;
    const tileId = typeof raw.tileId === 'string' && raw.tileId.trim() ? raw.tileId.trim() : key;
    return {
        tileId,
        tileType: typeof raw.tileType === 'string' ? raw.tileType : '',
        packageId: typeof raw.packageId === 'string' ? raw.packageId : '',
        features: features as RuntimeTileGrant['features'],
        grantedAt: Number.isFinite(Number(raw.grantedAt)) ? Number(raw.grantedAt) : 0,
        updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
    };
}

function normalizeTileCapabilityGrantMap(raw: any): RuntimeTileGrantMap {
    const out: RuntimeTileGrantMap = {};
    if (!isRecordLike(raw)) return out;
    for (const [key, value] of Object.entries(raw)) {
        const record = normalizeTileCapabilityGrantRecord(value, key);
        if (record) out[key] = record;
    }
    return out;
}

function normalizeRuntimeTileGrants(input: any): NonNullable<RuntimeConfig['tileGrants']> {
    const base = isRecordLike(input) ? input : {};
    return {
        grants: normalizeTileCapabilityGrantMap(base.grants),
        revoked: normalizeTileCapabilityGrantMap(base.revoked),
    };
}

function normalizeSandboxCrashMap(raw: any): RuntimeSandboxCrashMap {
    const out: RuntimeSandboxCrashMap = {};
    if (!isRecordLike(raw)) return out;
    for (const [key, value] of Object.entries(raw)) {
        if (!isRecordLike(value)) continue;
        const count = clampInt(value.count, 0, 1000, 0);
        if (count <= 0) continue;
        out[key] = {
            tileId: typeof value.tileId === 'string' && value.tileId.trim() ? value.tileId.trim() : key,
            packageId: typeof value.packageId === 'string' ? value.packageId : '',
            count,
            firstAt: Number.isFinite(Number(value.firstAt)) ? Number(value.firstAt) : 0,
            lastAt: Number.isFinite(Number(value.lastAt)) ? Number(value.lastAt) : 0,
            fusedUntil: Number.isFinite(Number(value.fusedUntil)) && Number(value.fusedUntil) > 0 ? Number(value.fusedUntil) : undefined,
            reason: typeof value.reason === 'string' ? value.reason.slice(0, 240) : undefined,
        };
    }
    return out;
}

function normalizeRuntimeSandbox(input: any): RuntimeConfig['sandbox'] {
    const base = isRecordLike(input) ? input : {};
    const fallback = defaultConfig.runtime.sandbox.limits!;
    const limitsInput = isRecordLike(base.limits) ? base.limits : {};
    return {
        enabled: typeof base.enabled === 'boolean' ? base.enabled : false,
        grants: normalizeSandboxGrantMap(base.grants),
        revoked: normalizeSandboxGrantMap(base.revoked),
        crashes: normalizeSandboxCrashMap(base.crashes),
        limits: {
            maxActiveInstances: clampInt(limitsInput.maxActiveInstances, 1, 24, fallback.maxActiveInstances),
            maxStorageBytes: clampInt(limitsInput.maxStorageBytes, 4_096, 1_048_576, fallback.maxStorageBytes),
            maxRequestsPerMinute: clampInt(limitsInput.maxRequestsPerMinute, 5, 240, fallback.maxRequestsPerMinute),
            maxNetworkBytesPerRequest: clampInt(limitsInput.maxNetworkBytesPerRequest, 16_384, 1_048_576, fallback.maxNetworkBytesPerRequest),
            maxCrashCount: clampInt(limitsInput.maxCrashCount, 1, 20, fallback.maxCrashCount),
            crashWindowMs: clampInt(limitsInput.crashWindowMs, 60_000, 86_400_000, fallback.crashWindowMs),
            fuseDurationMs: clampInt(limitsInput.fuseDurationMs, 60_000, 86_400_000, fallback.fuseDurationMs),
        },
    };
}

function normalizeRuntimeSiteList(input: any): RuntimeConfig['siteList'] {
    const base = isRecordLike(input) ? input : {};
    const groups = isRecordLike(base.groups) ? base.groups : {};
    const widgets = isRecordLike(base.widgets) ? base.widgets : {};

    if (Object.keys(groups).length === 0) {
        groups.default_group = {id: 'default_group', name: '默认清单', items: []};
    }

    return {groups, widgets};
}

function normalizeItem(rawItem: any): SiteItem {
    const kind = (rawItem?.kind === 'widget' || rawItem?.kind === 'site') ? rawItem.kind : 'site';
    const defaultW = kind === 'widget' ? 2 : 1;
    const defaultH = kind === 'widget' ? 2 : 1;
    const w = clamp(rawItem?.w, 1, MAX_TILE_SPAN, defaultW);
    const h = clamp(rawItem?.h, 1, MAX_TILE_SPAN, defaultH);

    const item: SiteItem = {
        id: String(rawItem?.id ?? Date.now()),
        title: String(rawItem?.title ?? ''),
        url: String(rawItem?.url ?? ''),
        iconType: rawItem?.iconType,
        iconValue: rawItem?.iconValue,
        bgColor: rawItem?.bgColor,
        icon: rawItem?.icon,

        kind,
        w,
        h,

        remark: typeof rawItem?.remark === 'string' ? rawItem.remark : '',
        createdAt: typeof rawItem?.createdAt === 'number' ? rawItem.createdAt : undefined,
    };

    if (kind === 'widget') {
        if (rawItem?.widgetType) item.widgetType = rawItem.widgetType as WidgetType;
        if (!item.widgetType && item.title === 'clock') item.widgetType = 'clock';
        if (rawItem?.widgetConfig) item.widgetConfig = rawItem.widgetConfig;

        delete item.remark;
        delete item.createdAt;
    }

    const layouts = normalizeTileLayouts(rawItem?.layouts, w, h);
    if (layouts) item.layouts = layouts;

    if (!item.iconType) item.iconType = 'auto';
    if (item.iconType !== 'auto' && item.iconType !== 'text' && item.iconType !== 'icon') {
        item.iconType = 'auto';
    }

    const internal = isInternalUrl(item.url);
    if (internal && item.iconType !== 'text') item.iconType = 'text';

    if (item.iconType === 'text' || internal) {
        const isDefaultColor = !item.bgColor || item.bgColor === '#3b82f6' || item.bgColor === '#ffffff';
        if (isDefaultColor) item.bgColor = generateColor(item.title || '');

        if (!item.iconValue || item.iconValue.length < 2) {
            item.iconValue = getSmartInitials(item.title || 'A');
            if (!item.iconValue) item.iconValue = (item.title || 'A').substring(0, 2);
        }
    }

    return item;
}

function normalizeGroup(rawGroup: any): Group {
    const group: Group = {
        id: String(rawGroup?.id ?? Date.now()),
        title: String(rawGroup?.title ?? '未命名'),
        icon: String(rawGroup?.icon ?? 'Folder'),

        sortKey: rawGroup?.sortKey || 'custom',

        iconColor: rawGroup?.iconColor || undefined,
        iconBgColor: rawGroup?.iconBgColor || undefined,

        items: Array.isArray(rawGroup?.items) ? rawGroup.items.map(normalizeItem) : [],
        ...(isRecordLike(rawGroup?.workspaceLayout)
            ? {workspaceLayout: normalizeWorkspaceLayout(rawGroup.workspaceLayout)}
            : {}),
    };
    return group;
}

function normalizeRuntime(input: any): RuntimeConfig {
    const base = isRecordLike(input) ? input : {};
    const def = defaultConfig.runtime;
    const rawSiteIcons = (base.siteIcons && typeof base.siteIcons === 'object') ? base.siteIcons : {};
    const rawRecords = (rawSiteIcons.records && typeof rawSiteIcons.records === 'object') ? rawSiteIcons.records : {};
    const siteIconRecords: Record<string, SiteIconCacheRecord> = {};
    for (const [domain, value] of Object.entries(rawRecords)) {
        const rec = value as any;
        if (!rec || typeof rec !== 'object') continue;
        const cacheMode = (rec.cacheMode === 'blob' || rec.cacheMode === 'url' || rec.cacheMode === 'miss')
            ? rec.cacheMode
            : ((typeof rec.blobKey === 'string' && rec.blobKey) ? 'blob' : 'miss');
        const source = typeof rec.source === 'string' ? rec.source : 'unknown';
        const provider = normalizeSiteIconProvider(rec.provider, source.toLowerCase());

        const normalized: SiteIconCacheRecord = {
            cacheMode,
            updatedAt: Number.isFinite(Number(rec.updatedAt)) ? Number(rec.updatedAt) : 0,
            source,
            provider,
            dprAtFetch: Number.isFinite(Number(rec.dprAtFetch)) ? Number(rec.dprAtFetch) : undefined,
            qualityScore: Number.isFinite(Number(rec.qualityScore)) ? Number(rec.qualityScore) : undefined,
            width: Number.isFinite(Number(rec.width)) ? Number(rec.width) : undefined,
            height: Number.isFinite(Number(rec.height)) ? Number(rec.height) : undefined,
            blobKey: (typeof rec.blobKey === 'string' && rec.blobKey) ? rec.blobKey : undefined,
            fallbackUrl: typeof rec.fallbackUrl === 'string' ? rec.fallbackUrl : undefined,
            retryAfter: Number.isFinite(Number(rec.retryAfter)) ? Number(rec.retryAfter) : undefined,
            lastError: typeof rec.lastError === 'string' ? rec.lastError : undefined,
            providerBackoffUntil: normalizeProviderBackoffUntil(rec.providerBackoffUntil),
            lastTriedProvider: normalizeOptionalSiteIconProvider(rec.lastTriedProvider, source.toLowerCase()),
            lastSuccessProvider: normalizeOptionalSiteIconProvider(rec.lastSuccessProvider, source.toLowerCase()),
        };

        if (normalized.cacheMode === 'blob' && !normalized.blobKey) {
            normalized.cacheMode = 'miss';
        }
        if (normalized.cacheMode === 'url' && !normalized.fallbackUrl) {
            normalized.cacheMode = normalized.blobKey ? 'blob' : 'miss';
        }
        siteIconRecords[String(domain)] = normalized;
    }

    const siteIcons = {
        version: Number.isFinite(Number(rawSiteIcons.version)) ? Number(rawSiteIcons.version) : 1,
        records: siteIconRecords,
        pathMisses: normalizePathMisses(rawSiteIcons.pathMisses),
        providerStats: normalizeProviderStats(rawSiteIcons.providerStats),
        lastBatchRefreshAt: Number.isFinite(Number(rawSiteIcons.lastBatchRefreshAt))
            ? Number(rawSiteIcons.lastBatchRefreshAt)
            : 0,
    };

    return {
        cron: normalizeRuntimeCron(base.cron, def.cron),
        auth: normalizeRuntimeAuth(base.auth, def.auth),
        terminal_buffer: normalizeTerminalBuffer(base.terminal_buffer, def.terminal_buffer),

        siteState: isRecordLike(base.siteState) ? base.siteState : {},
        siteIcons,
        terminal: normalizeRuntimeTerminal(base.terminal, def.terminal),
        widgets: normalizeRuntimeWidgets(base.widgets, def.widgets),
        widgetState: isRecordLike(base.widgetState) ? base.widgetState : {},

        photo: normalizeRuntimePhoto(base.photo),
        musicEmbed: normalizeRuntimeMusicEmbed(base.musicEmbed),
        sandbox: normalizeRuntimeSandbox(base.sandbox),
        tileGrants: normalizeRuntimeTileGrants(base.tileGrants),

        siteList: normalizeRuntimeSiteList(base.siteList)
    };
}

export function normalizeConfig(raw: any): ConfigV5 {
    const base = deepClone(defaultConfig);

    const input = (raw && typeof raw === 'object') ? raw : {};
    const out: any = base;

    out.version = LEGACY_CONFIG_VERSION;

    out.sync = normalizeSync(input.sync, base.sync);

    const theme = isRecordLike(input.theme) ? input.theme : {};
    out.theme = {
        ...base.theme,
        ...theme,
        ...normalizeThemeFields(theme),
        mode: ['light','dark','system'].includes(theme.mode) ? theme.mode : base.theme.mode,
        density: ['compact','normal','comfortable'].includes(theme.density) ? theme.density : base.theme.density,
        flowGrid: normalizeFlowGrid(input.theme?.flowGrid),
        // Older profiles keep their original navigation and wallpaper until they opt in.
        homeStyle: input.theme?.homeStyle === 'modern' ? 'modern' : 'classic',
        folderOpacity: clampInt(theme.folderOpacity ?? DEFAULT_FOLDER_OPACITY, 0, 100, DEFAULT_FOLDER_OPACITY),
        folderGrid: ['2x2', '3x3'].includes(input.theme?.folderGrid) ? input.theme.folderGrid : 'auto',
        folderLabel: input.theme?.folderLabel === 'right' ? 'right' : 'bottom',
        homeBackground: ['lake', 'mist', 'ink'].includes(input.theme?.homeBackground)
            ? input.theme.homeBackground : 'lake',
        maxTileSpan: clampInt(input.theme?.maxTileSpan, 1, MAX_TILE_SPAN, base.theme.maxTileSpan),
        sidebarWidth: clampInt(input.theme?.sidebarWidth, 44, 100, 54),
        sidebarOpacity: clampInt(input.theme?.sidebarOpacity, 0, 100, 40),
        sidebarPos: normalizeSidebarPosition(input.theme?.sidebarPos, base.theme.sidebarPos),
        siteLayoutMode: (input.theme?.siteLayoutMode === 'card' ? 'card' : 'icon'),
        siteCard: normalizeSiteCard(input.theme?.siteCard, base.theme.siteCard),
        readability: normalizeReadability(
            (input.theme as any)?.readability,
            (base.theme as any)?.readability ?? {
                enabled: true,
                mode: 'auto',
                strength: 22,
                blur: 0,
                desaturate: 0,
            }
        ),
        activeThemePack: (() => {
            const v = (input.theme as any)?.activeThemePack;
            const valid = ['clean', 'glass', 'office', 'void-cyber'];
            return valid.includes(v) ? v : null;
        })(),
    };


    out.focusMode = typeof input.focusMode === 'boolean'
        ? input.focusMode
        : base.focusMode;

    out.privacy = normalizePrivacy(input.privacy, base.privacy);

    out.audio = normalizeAudio(input.audio, base.audio);

    out.ai = normalizeAi(input.ai, base.ai);

    out.searchEngines = Array.isArray(input.searchEngines) && input.searchEngines.length > 0
        ? input.searchEngines.map((e: any) => ({
            id: String(e?.id ?? Date.now()),
            name: String(e?.name ?? 'Engine'),
            url: String(e?.url ?? ''),
            icon: String(e?.icon ?? 'Globe')
        }))
        : deepClone(base.searchEngines);

    const curId = String(input.currentEngineId ?? base.currentEngineId);
    const exists = out.searchEngines.some((e: any) => e.id === curId);
    out.currentEngineId = exists ? curId : out.searchEngines[0]?.id ?? base.currentEngineId;


    out.layout = Array.isArray(input.layout) ? input.layout.map(normalizeGroup) : deepClone(base.layout);

    out.runtime = normalizeRuntime(input.runtime);

    return out as ConfigV5;
}
