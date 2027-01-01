import assert from 'node:assert/strict';
import {readFile, mkdir, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';

const root = process.cwd();
const read = (file) => readFile(path.join(root, file), 'utf8');
const tmpRoot = path.join(root, '.tmp-build', 'tests');

const checks = [];
const test = (name, fn) => checks.push({name, fn});

async function runBundledTypeScript(name, source, loader = {}) {
  const dir = path.join(tmpRoot, name.replace(/[^a-z0-9]+/gi, '-').toLowerCase());
  const entry = path.join(dir, 'entry.ts');
  const outfile = path.join(dir, 'entry.mjs');

  await rm(dir, {recursive: true, force: true});
  await mkdir(dir, {recursive: true});
  await writeFile(entry, source, 'utf8');

  await build({
    entryPoints: [entry],
    outfile,
    loader,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
  });

  await import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
  await rm(dir, {recursive: true, force: true});
}

test('manifest enables favicon fallbacks without broad host permissions', async () => {
  const manifest = JSON.parse(await read('public/manifest.json'));
  assert.ok(manifest.permissions.includes('favicon'));
  assert.ok(!manifest.host_permissions.includes('<all_urls>'));
  assert.ok(manifest.host_permissions.includes('https://api.open-meteo.com/*'));
  assert.ok(manifest.host_permissions.includes('https://query1.finance.yahoo.com/*'));
  assert.ok(manifest.host_permissions.includes('https://api.iowen.cn/*'));
  assert.ok(manifest.host_permissions.includes('https://t2.gstatic.com/*'));
  assert.ok(manifest.host_permissions.includes('https://icons.duckduckgo.com/*'));
  assert.ok(manifest.host_permissions.includes('https://favicon.im/*'));
  assert.ok(manifest.host_permissions.includes('https://unavatar.io/*'));
  assert.ok(manifest.optional_host_permissions.includes('https://*/*'));
});

test('favicon probing avoids extension fetch false negatives', async () => {
  const icon = await read('src/shared/utils/icon.ts');
  const cache = await read('src/shared/utils/siteIconCache.ts');

  assert.match(icon, /canUseBrowserFaviconApi/);
  assert.match(icon, /permissions\.includes\('favicon'\)/);
  assert.doesNotMatch(icon, /if\s*\(\s*isExtensionContext\(\)\s*\)\s*return true/);
  assert.match(icon, /PERSISTENT_FAIL_STORAGE_KEY\s*=\s*'voidtab:icon_candidate_fail:v4'/);
  assert.match(icon, /createProbeImageObjectUrl/);
  assert.match(icon, /FETCHABLE_ICON_PROBE_HOSTS/);
  assert.match(icon, /probeIconCandidateBatch/);
  assert.match(icon, /parallelism: options\?\.parallelism/);
  assert.match(cache, /SITE_ICON_CACHE_VERSION\s*=\s*17/);
  assert.match(icon, /'google\.com': 'https:\/\/www\.google\.com\/favicon\.ico'/);
  assert.match(icon, /'notion\.so': 'https:\/\/www\.notion\.so\/images\/favicon\.ico'/);
  assert.doesNotMatch(cache, /if\s*\(\s*isExtensionContext\(\)\s*\)\s*return true/);
});

test('auto site icons preserve legacy direct icon sources', async () => {
  const icon = await read('src/shared/utils/icon.ts');
  const card = await read('src/features/home/components/GlassCard.vue');

  assert.match(icon, /resolveDirectIconUrl/);
  assert.match(icon, /getInstantAutoIconUrl/);
  assert.match(icon, /canUseDirectIconInstantly/);
  assert.match(icon, /parsed\.protocol === 'chrome-extension:'/);
  assert.match(icon, /parsed\.pathname\.startsWith\('\/_favicon\/'\)/);
  assert.match(icon, /if \(raw\.startsWith\('blob:'\)\) return ''/);
  assert.match(card, /getDirectIconFallbackUrl\(props\.item\.icon,\s*props\.item\.iconValue,\s*props\.item\.url\)/);
  assert.match(card, /getInstantAutoIconUrl\(props\.item\.url,\s*props\.item\.icon,\s*props\.item\.iconValue\)/);
  assert.match(card, /directIconErrorUrl/);
  assert.match(card, /canUseDirectIconUrl\(\)/);
});

test('web auto icons avoid CORP-blocked direct site favicons', async () => {
  const icon = await read('src/shared/utils/icon.ts');
  const preloader = await read('src/shared/utils/iconPreloader.ts');
  const cache = await read('src/shared/utils/siteIconCache.ts');
  const siteIcon = await read('src/features/home/components/SiteIcon.vue');

  assert.match(icon, /provider === 'browser_favicon'/);
  assert.doesNotMatch(icon, /return getFastIconCandidates\(url\)\[0\] \|\| ''/);
  assert.doesNotMatch(icon, /buildExternalCandidates\(thirdPartyDomains,\s*\{webSafeOnly:\s*true\}\)/);
  assert.match(icon, /first_party_proxy/);
  assert.match(icon, /buildFirstPartyProxyCandidates/);
  assert.match(icon, /candidate\.provider === 'browser_favicon'\s*\|\|\s*candidate\.provider === 'preset'\s*\|\|\s*candidate\.provider === 'first_party_proxy'/);
  assert.match(siteIcon, /url\.includes\('\/api\/favicon'\) \? 5200 : 1600/);
  assert.match(icon, /if \(privateOrLocal\) \{\s*candidates\.push\(\.\.\.buildSiteOriginCandidates\(origin\)\);/);
  assert.doesNotMatch(preloader, /if \(isExtensionContext\(\)\) return true/);
  assert.match(preloader, /return false/);
  assert.match(cache, /staleDisplayOnlyDirectSite/);
  assert.match(cache, /!isThirdPartyFaviconSource\(source\)/);
});

test('favicon proxy is available in web and dev builds', async () => {
  const icon = await read('src/shared/utils/icon.ts');
  const vite = await read('vite.config.ts');
  const handler = await read('api/favicon.js');
  const core = await read('api/favicon-core.js');

  assert.match(icon, /new URL\('\/api\/favicon',\s*window\.location\.origin\)/);
  assert.match(vite, /createFaviconApiDevPlugin/);
  assert.match(vite, /fetchFaviconProxyPayload\(url\.searchParams\.get\('url'\)\)/);
  assert.match(handler, /fetchFaviconProxyPayload\(rawUrl\)/);
  assert.match(core, /getDeclaredCandidates/);
  assert.match(core, /buildProviderCandidates/);
  assert.match(core, /assertPublicHttpUrl/);
});

test('side rails reserve whole rows, the group picker and pinned actions on short and tall screens', async () => {
  await runBundledTypeScript('rail-layout', `
    import assert from 'node:assert/strict';
    import {railLayout} from '../../../src/features/navigation/components/sidebar/railLayout.ts';
    for (const height of [260,280,319,320,390,480,539,540,600,720,768,900,1080,1244,1258,1440]) {
      for (const count of [0,1,4,6,8,9,14,24,35,60]) {
        for (const modern of [false,true]) for (const editing of [false,true]) {
          for (const branded of [false,true]) for (const icons of [false,true]) {
            const {row, slots, top, overflow, action, gap, inset, picker, add} =
              railLayout(height, count, modern, branded, editing, icons);
            assert.ok(slots >= 1);
            assert.equal(overflow, count > slots);
            assert.ok(row >= (icons ? 42 : 50));
            if (height >= 320 && (modern || branded)) assert.ok(top >= 78);
            const chrome = inset + (add ? action + gap : 0) + (modern ? 0 : action + gap);
            const used = top + Math.min(count, slots) * row + (overflow ? picker : 0) + chrome;
            assert.ok(used <= height);
            if (overflow) assert.ok(used + row > height);
          }
        }
      }
    }
    const tall = railLayout(1244, 14, false, false, false);
    assert.ok(tall.top <= 42 && tall.row >= 68 && !tall.overflow);
    assert.equal(railLayout(900, 14, false, false, false).overflow, false);
    assert.equal(railLayout(768, 14, false, false, false).overflow, true);
  `);
});

test('side rails fit four-character names and retain custom title choices across upgrades', async () => {
  await runBundledTypeScript('rail-appearance', `
    import assert from 'node:assert/strict';
    import {railWidth} from '../../../src/features/navigation/components/sidebar/railLayout.ts';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {validateConfigForSave} from '../../../src/core/config/validate.ts';
    const settings = {showLogoText:true, customLogoText:'VoidTab', sidebarWidth:54};
    assert.equal(railWidth(settings), 64);
    assert.equal(railWidth({...settings,sidebarWidth:80}), 80);
    assert.equal(railWidth({...settings,sidebarWidth:44,sidebarIconsOnly:true}), 44);
    assert.equal(normalizeConfig({theme:settings}).theme.showSidebarTitle, false);
    assert.equal(normalizeConfig({theme:{...settings,customLogoText:'常用'}}).theme.showSidebarTitle, true);
    assert.equal(normalizeConfig({theme:{...settings,customLogoText:'常用',showLogoText:false}}).theme.showSidebarTitle, false);
    for (const showSidebarTitle of [true, false, undefined]) {
      const config = normalizeConfig({...defaultConfig,theme:{...defaultConfig.theme,...settings,showSidebarTitle}});
      assert.equal(config.theme.showSidebarTitle, showSidebarTitle === true);
      assert.equal(validateConfigForSave(config).ok, true);
    }
  `);
});

test('legacy and malformed sidebar flags round-trip through v6 saves and concurrent tab merges', async () => {
  await runBundledTypeScript('sidebar-title-persistence', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {configRepository} from '../../../src/core/config/repository.ts';

    const previous = globalThis.localStorage;
    const values = new Map();
    globalThis.localStorage = {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, String(value)),
      removeItem: key => values.delete(key),
    };
    try {
      const seed = migrateV5ToV6(structuredClone(defaultConfig), {deviceId:'side', migratedAt:1}).config;
      const legacy = structuredClone(seed);
      delete legacy.theme.showSidebarTitle;
      const old = await configRepository.save(legacy, {replace:true});
      assert.equal(old.theme.showSidebarTitle, false, 'legacy saves must materialize the boolean');
      assert.equal(defaultConfig.theme.showSidebarTitle, false);
      for (const [input, expected] of [
        [{customLogoText:'工作台'}, true],
        [{customLogoText:'工作台',showLogoText:false}, false],
        [{customLogoText:'工作台',showSidebarTitle:false}, false],
        [{showSidebarTitle:null}, false],
        [{showSidebarTitle:'true'}, true],
        [{showSidebarTitle:'false',customLogoText:'工作台'}, false],
        [{showSidebarTitle:1}, true],
        [{showSidebarTitle:0}, false],
        [{showSidebarTitle:{}}, false],
        [{showSidebarTitle:true,showLogoText:false}, true],
      ]) {
        const theme = {...legacy.theme,...input};
        assert.equal(normalizeConfig({theme}).theme.showSidebarTitle, expected);
        const saved = await configRepository.save({...legacy,theme}, {replace:true});
        const loaded = await configRepository.load();
        assert.equal(saved.theme.showSidebarTitle, expected);
        assert.equal(loaded.theme.showSidebarTitle, expected);
        assert.equal(validateConfigForSaveV6(loaded).ok, true);
        assert.deepEqual(loaded.layout, old.layout);
      }
      const {unwrapLegacyGroups,validateImportedConfig} = await import('../../../src/core/config/validate.ts');
      const groups = [{id:'group-1',title:'开发',items:[]}];
      assert.deepEqual(unwrapLegacyGroups(groups),{layout:groups});
      assert.ok(validateImportedConfig(unwrapLegacyGroups(groups)).ok);
      assert.ok(!validateImportedConfig(unwrapLegacyGroups([])).ok);
      assert.ok(!validateImportedConfig(unwrapLegacyGroups([{url:'https://example.org'}])).ok);
      const legacyNumbers = structuredClone(legacy);
      Object.assign(legacyNumbers.theme, {
        gridMaxWidth:'1800', blur:'0', opacity:'.8', iconSize:'57', radius:null, gap:'', iconTextSize:'15',
        breathingDuration:'abc', accent:false, icon:null, techFontFamily:{}, mode:'old', density:'large',
        flowGrid:{columnGap:0,rowGap:45,columns:10,width:1570,align:'right'},
      });
      await configRepository.save(legacyNumbers, {replace:true});
      const roundTrip = await configRepository.load();
      assert.equal(validateConfigForSaveV6(roundTrip).ok, true);
      for (const [key, value] of Object.entries({gridMaxWidth:1800,blur:0,opacity:.8,iconSize:57,iconTextSize:15})) {
        assert.equal(roundTrip.theme[key], value);
      }
      for (const key of ['radius','gap','breathingDuration','accent','icon','techFontFamily','mode','density']) {
        assert.equal(roundTrip.theme[key], defaultConfig.theme[key]);
      }
      assert.deepEqual(roundTrip.theme.flowGrid,legacyNumbers.theme.flowGrid);
      const bad = structuredClone(legacy);
      Object.assign(bad.theme, {showSidebarTitle:'false',showSidebar:'false',showTime:null,showLogoText:0,showGroupCount:'1',customLogoText:null});
      assert.ok(validateConfigForSaveV6(bad).errors.includes('theme.showSidebarTitle 必须是布尔值'));
      const repaired = normalizeConfigV6(bad);
      assert.equal(repaired.theme.showSidebar, false);
      assert.equal(repaired.theme.showLogoText, false);
      assert.equal(repaired.theme.showGroupCount, true);
      assert.equal(validateConfigForSaveV6(repaired).ok, true);
      const base = await configRepository.save(bad, {replace:true});
      const a = structuredClone(base), b = structuredClone(base);
      a.theme.showSidebarTitle = true;
      await configRepository.save(a, {base});
      b.theme.sidebarPos = 'right';
      await configRepository.save(b, {base});
      const merged = await configRepository.load();
      assert.equal(merged.theme.showSidebarTitle, true);
      assert.equal(merged.theme.sidebarPos, 'right');
      assert.deepEqual(merged.layout, old.layout);
    } finally {
      globalThis.localStorage = previous;
    }
  `, {'.vue':'empty'});
});

test('automatic site marks reject empty sheets while keeping monochrome logos and custom text', async () => {
  await runBundledTypeScript('placeholder-icon', `
    import assert from 'node:assert/strict';
    import {isPlaceholderSample} from '../../../src/shared/utils/iconPlaceholder.ts';
    import {siteInitials, siteGradient, iconForeground} from '../../../src/shared/utils/brandIcons.ts';
    const sample = new Uint8ClampedArray(32 * 32 * 4);
    assert.equal(isPlaceholderSample(sample), true);
    function box(x,y,w,h) {
      for (let j=y;j<y+h;j++) for (let i=x;i<x+w;i++) sample[(j*32+i)*4+3]=255;
    }
    box(5,1,2,30);
    box(5,29,22,2);
    box(25,11,2,19);
    box(5,1,13,2);
    box(16,1,2,11);
    box(16,10,10,2);
    for (let i=0;i<10;i++) box(16+i,1+i,2,2);
    assert.equal(isPlaceholderSample(sample), true);
    box(11,17,10,3);
    assert.equal(isPlaceholderSample(sample), false);
    sample.fill(255);
    assert.equal(isPlaceholderSample(sample), false);
    assert.equal(siteInitials('文档中心'), '文档');
    assert.equal(siteInitials('OpenRouter'), 'OR');
    assert.equal(siteInitials('Web Lab'), 'WL');
    assert.equal(siteInitials('Alpha'), 'A');
    assert.equal(iconForeground('#ffffff'),'#101827');
    assert.equal(iconForeground('#354056'),'#ffffff');
    assert.equal(siteGradient('A','https://demo.example/a'), siteGradient('B','https://demo.example/b'));
  `);
});

test('sidebar active group has stable scroll target', async () => {
  const sidebar = await read('src/features/navigation/components/SideBar.vue');
  const button = await read('src/features/navigation/components/sidebar/SidebarGroupButton.vue');

  assert.match(sidebar, /scrollActiveGroupIntoView/);
  assert.match(sidebar, /\[data-group-id\]/);
  assert.match(sidebar, /host\.scrollTo\(\{top: targetTop,\s*behavior\}\)/);
  assert.match(sidebar, /host\.scrollTo\(\{left: targetLeft,\s*behavior\}\)/);
  assert.match(button, /:data-group-id="group\.id"/);
});

test('AI markdown rendering is sanitized before v-html', async () => {
  const panel = await read('src/features/ai/components/AiChatPanel.vue');
  const highlight = await read('src/features/ai/utils/highlightLanguages.ts');
  const stream = await read('src/shared/utils/aiStream.ts');

  assert.match(panel, /import DOMPurify from 'dompurify'/);
  assert.match(panel, /html:\s*false/);
  assert.match(panel, /DOMPurify\.sanitize/);
  assert.match(panel, /ALLOWED_URI_REGEXP/);
  assert.match(panel, /readChatCompletionStream/);
  assert.doesNotMatch(panel, /highlight\.js\/lib\/languages\/bash/);
  assert.match(highlight, /import\('highlight\.js\/lib\/languages\/bash'\)/);
  assert.match(highlight, /loadHighlightLanguage/);
  assert.match(stream, /decoder\.decode\(value,\s*\{stream:\s*true\}\)/);
  assert.match(stream, /trimmed\.startsWith\('data:'\)/);
});

test('AI prompt templates are user-managed config data', async () => {
  const panel = await read('src/features/ai/components/AiChatPanel.vue');
  const types = await read('src/core/config/types.ts');
  const defaults = await read('src/core/config/default.ts');
  const validate = await read('src/core/config/validate.ts');

  assert.match(types, /interface AiPromptTemplate/);
  assert.match(defaults, /cloneDefaultAiPromptTemplates/);
  assert.match(validate, /ai\.templates/);
  assert.match(panel, /promptTemplates/);
  assert.match(panel, /configStore\.config\.ai\.templates/);
  assert.match(panel, /showTemplateLibrary/);
  assert.match(panel, /aria-controls="ai-template-library"/);
  assert.match(panel, /openTemplateEditor/);
  assert.match(panel, /restoreDefaultPromptTemplates/);
  assert.match(panel, /selectedTemplateId/);

  await runBundledTypeScript('ai-prompt-template-normalization', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';

    const migrated = normalizeConfig({
      ai: {
        baseUrl: 'https://example.com/v1',
        model: 'custom-model',
        temperature: 9,
        maxHistory: 0,
      },
    });
    assert.equal(migrated.ai.baseUrl, 'https://example.com/v1');
    assert.equal(migrated.ai.model, 'custom-model');
    assert.equal(migrated.ai.temperature, 2);
    assert.equal(migrated.ai.maxHistory, 1);
    assert.ok(migrated.ai.templates.length >= 3);

    const cleared = normalizeConfig({
      ai: {
        templates: [],
        systemPrompt: 'Be direct.',
      },
    });
    assert.deepEqual(cleared.ai.templates, []);
    assert.equal(cleared.ai.systemPrompt, 'Be direct.');

    const repaired = normalizeConfig({
      ai: {
        templates: [
          { title: '', content: 'drop me', category: 'bad' },
          { title: 'Keep', content: 'Hello {{name}}', category: 'work' },
        ],
      },
    });
    assert.equal(repaired.ai.templates.length, 1);
    assert.equal(repaired.ai.templates[0].title, 'Keep');
    assert.equal(repaired.ai.templates[0].category, 'work');
  `);
});

test('config storage encrypts sensitive local fields and strips sync payload', async () => {
  const sensitive = await read('src/core/config/sensitive.ts');
  const repository = await read('src/core/config/repository.ts');
  const syncActions = await read('src/stores/config/syncActions.ts');
  const v6Channel = await read('src/core/sync/v6Channel.ts');
  const validate = await read('src/core/config/validate.ts');

  assert.match(sensitive, /sync\.password/);
  assert.match(sensitive, /ai\.apiKey/);
  assert.match(sensitive, /runtime\.auth\.jwtToken/);
  assert.match(sensitive, /ENCRYPTED_VALUE_PREFIX\s*=\s*'enc:v1:'/);
  assert.match(repository, /sealSensitiveConfigForStorage/);
  assert.match(repository, /assertConfigValidForSave/);
  assert.match(repository, /openSensitiveConfigFromStorage/);
  assert.match(repository, /loadForBoot/);
  assert.match(repository, /completeBootLoad/);
  assert.match(repository, /restoreWallpaper:\s*false/);
  assert.match(repository, /saveLegacyMigration:\s*false/);
  assert.match(v6Channel, /stripSensitiveConfigForSync/);
  assert.match(syncActions, /mergeLocalSensitiveFields/);
  assert.match(syncActions, /buildSyncPayload/);
  assert.match(validate, /validateConfigForSave/);
  assert.match(validate, /ConfigSchemaValidationError/);

  await runBundledTypeScript('config-schema-normalized-optionals', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {validateConfigForSave} from '../../../src/core/config/validate.ts';

    const normalized = normalizeConfig({
      theme: {
        readability: {
          enabled: true,
          mode: 'auto',
          strength: 22,
          blur: 0,
          desaturate: 0,
          tint: undefined,
        },
      },
      layout: [{
        id: 'g1',
        title: '默认',
        icon: 'Folder',
        items: [{
          id: 's1',
          title: 'Render',
          url: 'https://render.com/docs',
          iconType: 'auto',
          iconValue: undefined,
          bgColor: undefined,
          createdAt: undefined,
        }],
      }],
    });

    const result = validateConfigForSave(normalized);
    assert.equal(result.ok, true, result.errors.join('; '));
    assert.equal('tint' in normalized.theme.readability, false);
  `);
});

test('config store delegates major action groups to focused modules', async () => {
  const store = await read('src/stores/useConfigStore.ts');

  assert.match(store, /createLayoutActions/);
  assert.match(store, /createSiteActions/);
  assert.match(store, /createIconActions/);
  assert.match(store, /createSyncActions/);
  assert.match(store, /createLifecycleActions/);
});

test('root app is wrapped by ErrorBoundary and still mounts Toast', async () => {
  const app = await read('src/App.vue');
  assert.match(app, /import ErrorBoundary/);
  assert.match(app, /<ErrorBoundary>/);
  assert.match(app, /<Toast \/>/);
});

test('interval widgets pause while document is hidden', async () => {
  const composable = await read('src/shared/composables/useVisibilityInterval.ts');
  const clock = await read('src/features/widgets/builtins/clock/ClockWidget.vue');
  const calendar = await read('src/features/widgets/builtins/calendar/CalendarWidget.vue');
  const cron = await read('src/features/widgets/builtins/cron/CronWidget.vue');

  assert.match(composable, /useDocumentVisibility/);
  assert.match(composable, /visibility\.value === 'hidden'/);
  assert.match(clock, /useVisibilityInterval\(updateClock,\s*1000/);
  assert.match(calendar, /useVisibilityInterval\(updateTime,\s*60000/);
  assert.match(cron, /useVisibilityInterval\(calculateNextRun,\s*1000/);
});

test('MainGrid measures focus/sidebar container changes before paint', async () => {
  const grid = await read('src/features/home/components/MainGrid.vue');
  const home = await read('src/features/home/components/HomeMain.vue');
  assert.match(grid, /useDebounceFn/);
  assert.match(grid, /const flowMetrics = computed/);
  assert.match(grid, /ui\.gridPreview \?\? theme\.flowGrid/);
  assert.match(grid, /scheduleImmediateGridMeasure/);
  assert.match(grid, /new ResizeObserver\(\(\[entry\]\) =>/);
  assert.match(grid, /Math\.floor\(entry\.contentRect\.width\)/);
  assert.match(grid, /if \(width > 0\) hostWidth\.value = width/);
  assert.match(home, /<MainGrid\s+v-show="!isFocusMode"/);
});

test('TileHost routes canonical tiles through one legacy-prop adapter', async () => {
  const grid = await read('src/features/home/components/MainGrid.vue');
  const host = await read('src/features/home/components/TileHost.vue');
  const widgetCard = await read('src/features/widgets/components/WidgetCard.vue');
  const context = await read('src/core/tiles/context.ts');
  const registry = await read('src/core/tiles/registry.ts');

  assert.match(grid, /import TileHost/);
  assert.match(grid, /<TileHost/);
  assert.doesNotMatch(grid, /v-if="item\.kind === 'widget'"/);
  assert.match(host, /resolveTileDefinition/);
  assert.match(host, /tile: TileInstance/);
  assert.match(host, /toLegacyTileHostItem/);
  assert.match(host, /provideTileRuntimeContext/);
  assert.match(host, /tileSizeContext/);
  assert.match(host, /w: tilePlacement\.value\.w/);
  assert.match(host, /<WidgetCard/);
  assert.match(host, /<GlassCard/);
  assert.match(context, /useTileRuntimeContext/);
  assert.match(context, /useTileSizeContext/);
  assert.match(context, /tileRuntimeContextKey/);
  assert.match(widgetCard, /useTileSizeContext/);
  assert.match(widgetCard, /data-tile-size-breakpoint/);
  assert.match(widgetCard, /container-type:\s*size/);
  assert.match(registry, /registerBuiltinTileType/);
  assert.doesNotMatch(registry, /SiteItem/);

  assert.match(registry, /id: SITE_TILE_TYPE/);
  assert.match(registry, /id: toBuiltinTileType\(widget\.type\)/);
  assert.match(registry, /renderer: \{kind: 'site'\}/);
  assert.match(registry, /createUnsupportedExternalTileDefinition/);
  assert.match(registry, /builtinTileTypes\.get\(tileType\) \|\| createUnsupportedExternalTileDefinition\(tileType\)/);
  assert.match(registry, /renderer: \{kind: 'widget', widgetType/);

  const sizeAwareWidgets = [
    'src/features/widgets/builtins/clock/ClockWidget.vue',
    'src/features/widgets/builtins/calendar/CalendarWidget.vue',
    'src/features/widgets/builtins/weather/WeatherWidget.vue',
    'src/features/widgets/builtins/system-monitor/SystemMonitorWidget.vue',
    'src/features/widgets/builtins/github-trending/GitHubTrendingWidget.vue',
    'src/features/widgets/builtins/salary/SalaryWidget.vue',
    'src/features/widgets/builtins/holiday/HolidayWidget.vue',
    'src/features/widgets/builtins/wooden-fish/WoodenFishWidget.vue',
    'src/features/widgets/builtins/terminal-buffer/TerminalWidget.vue',
    'src/features/widgets/builtins/jwt-sentry/JWTSentryWidget.vue',
    'src/features/widgets/builtins/stock-ticker/StockTickerWidget.vue',
    'src/features/widgets/builtins/novel-reader/NovelReaderWidget.vue',
    'src/features/widgets/builtins/code-lookup/CodeLookupWidget.vue',
    'src/features/widgets/builtins/ip-info/IpInfoWidget.vue',
    'src/features/widgets/builtins/cron/CronWidget.vue',
    'src/features/widgets/builtins/photo-wall/PhotoWallWidget.vue',
    'src/features/widgets/builtins/music-embed/MusicEmbedWidget.vue',
    'src/features/widgets/builtins/site/SiteListWidget.vue',
  ];
  for (const file of sizeAwareWidgets) {
    assert.match(await read(file), /useTileSizeContext/, file);
  }
});

test('P3.1 keeps v5 data at one pure canonical tile boundary', async () => {
  const contracts = await read('src/core/tiles/contracts.ts');
  const adapter = await read('src/core/tiles/legacyV5Adapter.ts');
  const tileTypes = await read('src/core/tiles/tileType.ts');

  assert.match(contracts, /interface SiteTile extends TileBase/);
  assert.match(contracts, /interface ComponentTile extends TileBase/);
  assert.match(contracts, /type TileInstance = SiteTile \| ComponentTile/);
  assert.match(contracts, /type BuiltinTileType = `builtin:\$\{string\}`/);
  assert.match(contracts, /type ExternalTileType = `external:\$\{string\}`/);
  assert.match(adapter, /export function adaptLegacySiteItem/);
  assert.doesNotMatch(adapter, /from ['"]vue['"]/);
  assert.match(tileTypes, /export const SITE_TILE_TYPE = 'site'/);

  await runBundledTypeScript('p3-1-legacy-tile-adapter', `
    import assert from 'node:assert/strict';
    import {
      adaptLegacySiteItem,
      cloneLegacyWidgetSettings,
      getLegacySiteItemTileType,
    } from '../../../src/core/tiles/legacyV5Adapter.ts';
    import {
      getLegacyBuiltinWidgetType,
      isTileType,
      toBuiltinTileType,
      toExternalTileType,
    } from '../../../src/core/tiles/tileType.ts';

    const context = {
      placement: {x: 3, y: 4, w: 2, h: 1},
      revision: {updatedAt: 100, deviceId: 'migration-device', sequence: 1},
      fallbackCreatedAt: 90,
    };

    const settings = {timezone: 'Asia/Shanghai', nested: {showSeconds: true}, ignored: Infinity};
    settings.self = settings;
    const legacyWidget = {
      id: 'clock-1',
      kind: 'widget',
      title: '时钟',
      widgetType: 'clock',
      widgetConfig: settings,
      createdAt: 12,
      layouts: {desktop: {x: 1, y: 2, w: 2, h: 2}},
    };
    const settingsBefore = JSON.stringify({timezone: settings.timezone, nested: settings.nested});
    const widget = adaptLegacySiteItem(legacyWidget, context);
    assert.equal(widget.tileType, 'builtin:clock');
    assert.equal(getLegacySiteItemTileType(legacyWidget), 'builtin:clock');
    assert.equal(widget.title, '时钟');
    assert.deepEqual(widget.layouts.desktop, {x: 1, y: 2, w: 2, h: 2});
    assert.equal(widget.createdAt, 12);
    assert.equal(widget.revision.deviceId, 'migration-device');
    assert.ok('settings' in widget);
    assert.deepEqual(widget.settings, {timezone: 'Asia/Shanghai', nested: {showSeconds: true}});
    widget.settings.nested.showSeconds = false;
    assert.equal(settings.nested.showSeconds, true);
    assert.equal(JSON.stringify({timezone: settings.timezone, nested: settings.nested}), settingsBefore);

    const legacySite = {
      id: 'site-1',
      title: '示例站点',
      url: 'https://example.com',
      iconType: 'auto',
      tags: ['work', 123],
    };
    const site = adaptLegacySiteItem(legacySite, context);
    assert.equal(site.tileType, 'site');
    assert.equal(getLegacySiteItemTileType(legacySite), 'site');
    assert.equal(site.url, 'https://example.com');
    assert.deepEqual(site.layouts.desktop, context.placement);
    assert.deepEqual(site.tags, ['work']);
    assert.equal('settings' in site, false);

    assert.deepEqual(cloneLegacyWidgetSettings(['not-an-object']), {});
    assert.equal(toBuiltinTileType('builtin:clock'), 'builtin:clock');
    assert.equal(toBuiltinTileType(''), 'builtin:missing');
    assert.equal(toExternalTileType('vendor/tile'), 'external:vendor/tile');
    assert.equal(getLegacyBuiltinWidgetType('builtin:clock'), 'clock');
    assert.equal(getLegacyBuiltinWidgetType('site'), undefined);
    assert.equal(isTileType('external:vendor/tile'), true);
    assert.equal(isTileType('clock'), false);
  `);
});

test('P3.2 exposes a v6 config model and renders canonical tiles without package execution', async () => {
  const configTypes = await read('src/core/config/types.ts');
  const configV6 = await read('src/core/config/v6.ts');
  const host = await read('src/features/home/components/TileHost.vue');
  const registry = await read('src/core/tiles/registry.ts');
  const adapter = await read('src/core/tiles/tileHostAdapter.ts');
  const externalDefinition = await read('src/core/tiles/externalDefinition.ts');

  assert.match(configTypes, /interface ConfigV6 extends ConfigBase/);
  assert.match(configTypes, /layout: Workspace\[\]/);
  assert.match(configTypes, /tileInstalls: Record<string, TileInstallRecord>/);
  assert.match(configV6, /export function isConfigV6/);
  assert.match(host, /tile: TileInstance/);
  assert.match(host, /toLegacyTileHostItem/);
  assert.match(host, /isUnsupported/);
  assert.match(host, /TileRuntimeContext/);
  assert.match(registry, /resolveTileDefinition/);
  assert.match(externalDefinition, /external-runtime-disabled/);
  assert.match(adapter, /widgetConfig: tile\.settings/);

  await runBundledTypeScript('p3-2-canonical-tile-host-boundary', `
    import assert from 'node:assert/strict';
    import {isConfigV6} from '../../../src/core/config/v6.ts';
    import {createUnsupportedExternalTileDefinition} from '../../../src/core/tiles/externalDefinition.ts';
    import {toLegacyTileHostItem} from '../../../src/core/tiles/tileHostAdapter.ts';

    const revision = {updatedAt: 1, deviceId: 'device-a', sequence: 1};
    const layouts = {desktop: {x: 2, y: 3, w: 2, h: 1}};
    const site = {
      id: 'site-1', tileType: 'site', title: 'Example', url: 'https://example.com',
      tags: ['work'], layouts, createdAt: 1, revision,
    };
    const siteView = toLegacyTileHostItem(site);
    assert.equal(siteView.kind, 'site');
    assert.equal(siteView.url, 'https://example.com');
    assert.equal(siteView.w, 2);

    const settings = {timezone: 'Asia/Shanghai'};
    const clock = {
      id: 'clock-1', tileType: 'builtin:clock', title: 'Clock', settings,
      layouts, createdAt: 1, revision,
    };
    const clockView = toLegacyTileHostItem(clock);
    assert.equal(clockView.kind, 'widget');
    assert.equal(clockView.widgetType, 'clock');
    assert.equal(clockView.widgetConfig, settings);
    clockView.widgetConfig.timezone = 'UTC';
    assert.equal(settings.timezone, 'UTC');

    const external = createUnsupportedExternalTileDefinition('external:acme/weather');
    assert.equal(external.renderer.kind, 'unsupported');
    assert.equal(external.id, 'external:acme/weather');

    assert.equal(isConfigV6({version: 6, layout: [], tileInstalls: {}}), true);
    assert.equal(isConfigV6({version: 5, layout: [], tileInstalls: {}}), false);
    assert.equal(isConfigV6({version: 6, layout: []}), false);
  `);
});

test('P3.3 migrates v5 layout data deterministically without writing configuration state', async () => {
  const migration = await read('src/core/config/migrateV5ToV6.ts');
  const legacyMigration = await read('src/core/config/migrate.ts');
  const versioning = await read('src/core/config/versioning.ts');

  assert.match(migration, /export function migrateV5ToV6/);
  assert.match(migration, /FLOW_MIGRATION_COLUMNS = 14/);
  assert.match(migration, /solveCanvasLayout/);
  assert.doesNotMatch(migration, /from ['"]vue['"]/);
  assert.doesNotMatch(migration, /localStorage|indexedDB|fetch\(/);
  assert.match(legacyMigration, /new ConfigVersionTooNew/);
  assert.match(versioning, /class ConfigVersionTooNew/);

  await runBundledTypeScript('p3-3-v5-to-v6-migration', `
    import assert from 'node:assert/strict';
    import {migrateConfig} from '../../../src/core/config/migrate.ts';
    import {
      ConfigV5MigrationPreflightError,
      migrateV5ToV6,
    } from '../../../src/core/config/migrateV5ToV6.ts';
    import {ConfigVersionTooNew} from '../../../src/core/config/versioning.ts';

    const source = {
      version: 5,
      focusMode: true,
      layout: [
        {
          id: 'canvas', title: '画布', icon: 'Folder',
          workspaceLayout: {mode: 'canvas', profiles: {desktop: {unit: 96, gap: 16, minCols: 4, maxCols: 4}}},
          items: [
            {id: 'site-a', kind: 'site', title: 'A', url: 'https://a.example', layouts: {desktop: {x: 0, y: 0, w: 2, h: 1}}},
            {id: 'clock-a', kind: 'widget', title: 'Clock', widgetType: 'clock', widgetConfig: {timezone: 'Asia/Shanghai'}, layouts: {desktop: {x: 0, y: 0, w: 2, h: 1}}},
            null,
          ],
        },
        {
          id: 'flow', title: '流式', icon: 'Folder',
          items: [
            {id: 'legacy-widget', kind: 'widget', widgetType: 'legacy/widget', widgetConfig: {value: 1}, w: 2, h: 1},
            {id: 'duplicate', kind: 'site', title: 'First', url: 'https://one.example'},
            {id: 'duplicate', kind: 'site', title: 'Second', url: 'https://two.example'},
          ],
        },
      ],
    };
    const before = JSON.parse(JSON.stringify(source));
    const options = {deviceId: 'device-migration', migratedAt: 123456};
    const first = migrateV5ToV6(source, options);
    const second = migrateV5ToV6(source, options);

    assert.deepEqual(source, before);
    assert.equal(first.migrated, true);
    assert.deepEqual(first, second);
    assert.equal(first.config.version, 6);
    assert.deepEqual(first.config.tileInstalls, {});
    assert.equal(first.config.focusMode, true);
    assert.equal(first.config.layout[0].tiles[0].tileType, 'site');
    assert.equal(first.config.layout[0].tiles[1].tileType, 'builtin:clock');
    assert.equal(first.config.layout[0].tiles[1].settings.timezone, 'Asia/Shanghai');
    assert.equal(first.config.layout[0].tiles[2].tileType, 'builtin:missing');
    assert.deepEqual(first.config.layout[0].tiles[2].settings.legacy, {raw: null});
    assert.ok(first.warnings.some((warning) => warning.code === 'canvas-placement-repaired'));

    const [canvasSite, canvasClock] = first.config.layout[0].tiles;
    const overlaps = canvasSite.layouts.desktop.x < canvasClock.layouts.desktop.x + canvasClock.layouts.desktop.w
      && canvasSite.layouts.desktop.x + canvasSite.layouts.desktop.w > canvasClock.layouts.desktop.x
      && canvasSite.layouts.desktop.y < canvasClock.layouts.desktop.y + canvasClock.layouts.desktop.h
      && canvasSite.layouts.desktop.y + canvasSite.layouts.desktop.h > canvasClock.layouts.desktop.y;
    assert.equal(overlaps, false);

    const flowTiles = first.config.layout[1].tiles;
    assert.equal(flowTiles[0].tileType, 'builtin:legacy/widget');
    assert.deepEqual(flowTiles[0].layouts.desktop, {x: 0, y: 0, w: 2, h: 1});
    assert.deepEqual(flowTiles[1].layouts.desktop, {x: 2, y: 0, w: 1, h: 1});
    assert.equal(flowTiles[2].id, 'duplicate~2');
    assert.ok(first.warnings.some((warning) => warning.code === 'duplicate-tile-id'));

    const idempotent = migrateV5ToV6(first.config, options);
    assert.equal(idempotent.migrated, false);
    assert.deepEqual(idempotent.config, first.config);
    assert.notEqual(idempotent.config, first.config);

    assert.throws(() => migrateV5ToV6({version: 5, layout: null}, options), ConfigV5MigrationPreflightError);
    assert.throws(() => migrateV5ToV6({version: 7, layout: []}, options), ConfigVersionTooNew);
    assert.equal(migrateConfig({version: 6, layout: [], tileInstalls: {}}).version, 6);
    assert.throws(() => migrateConfig({version: 7}), ConfigVersionTooNew);
  `);
});

test('P3.4 commits v6 only after an encrypted v5 backup and validation succeed', async () => {
  const transaction = await read('src/core/config/v6MigrationTransaction.ts');
  const v6 = await read('src/core/config/v6.ts');
  const keys = await read('src/core/config/keys.ts');
  const repository = await read('src/core/config/repository.ts');

  assert.match(transaction, /commitConfigV5ToV6Migration/);
  assert.match(transaction, /await deps\.storage\.set\(backupKey, backup, 'local'\)/);
  assert.match(transaction, /await deps\.storage\.set\(CONFIG_KEY, sealedV6, 'local'\)/);
  assert.match(transaction, /restoreConfigV5Backup/);
  assert.match(v6, /export function normalizeConfigV6/);
  assert.match(v6, /export function validateConfigForSaveV6/);
  assert.match(keys, /CONFIG_V5_BACKUP_PREFIX/);
  assert.match(repository, /commitConfigV5ToV6Migration/);

  await runBundledTypeScript('p3-4-v6-migration-transaction', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {CONFIG_KEY} from '../../../src/core/config/keys.ts';
    import {
      ConfigV6MigrationTransactionError,
      commitConfigV5ToV6Migration,
      restoreConfigV5Backup,
    } from '../../../src/core/config/v6MigrationTransaction.ts';

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const source = clone(defaultConfig);
    source.sync.password = 'webdav-secret';
    source.ai.apiKey = 'api-secret';
    const values = new Map([[CONFIG_KEY, clone(source)]]);
    const writes = [];
    const fakeStorage = {
      async get(key, fallback) { return values.has(key) ? values.get(key) : fallback; },
      async set(key, value) { writes.push({key, value: clone(value)}); values.set(key, clone(value)); },
    };
    const seal = async (config) => {
      const copy = clone(config);
      copy.sync.password = copy.sync.password ? 'sealed:' + copy.sync.password : '';
      copy.ai.apiKey = copy.ai.apiKey ? 'sealed:' + copy.ai.apiKey : '';
      return copy;
    };
    const options = {deviceId: 'transaction-device', migratedAt: 222222};
    const committed = await commitConfigV5ToV6Migration(source, options, {storage: fakeStorage, seal});
    assert.equal(committed.config.version, 6);
    assert.equal(values.get(CONFIG_KEY).version, 6);
    const backup = values.get(committed.backupKey);
    assert.equal(backup.format, 1);
    assert.equal(backup.config.version, 5);
    assert.equal(backup.config.sync.password, 'sealed:webdav-secret');
    assert.ok(writes.findIndex((write) => write.key === committed.backupKey) < writes.findIndex((write) => write.key === CONFIG_KEY));

    await restoreConfigV5Backup(committed.backupKey, {storage: fakeStorage});
    assert.equal(values.get(CONFIG_KEY).version, 5);
    assert.equal(values.get(CONFIG_KEY).sync.password, 'sealed:webdav-secret');

    const failureValues = new Map([[CONFIG_KEY, clone(source)]]);
    const failureStorage = {
      async get(key, fallback) { return failureValues.has(key) ? failureValues.get(key) : fallback; },
      async set(key, value) { failureValues.set(key, clone(value)); },
    };
    await assert.rejects(
      () => commitConfigV5ToV6Migration(source, options, {
        storage: failureStorage,
        seal,
        validate: () => ({ok: false, errors: ['fixture validation failure'], warnings: []}),
      }),
      (error) => error instanceof ConfigV6MigrationTransactionError && error.phase === 'migrate',
    );
    assert.equal(failureValues.get(CONFIG_KEY).version, 5);
    assert.ok([...failureValues.keys()].some((key) => key.includes('config-backup:v5:')));

    const commitFailureValues = new Map([[CONFIG_KEY, clone(source)]])
    const commitFailureStorage = {
      async get(key, fallback) { return commitFailureValues.has(key) ? commitFailureValues.get(key) : fallback; },
      async set(key, value) {
        if (key === CONFIG_KEY && value.version === 6) throw new Error('simulated main write failure');
        commitFailureValues.set(key, clone(value));
      },
    };
    await assert.rejects(
      () => commitConfigV5ToV6Migration(source, options, {storage: commitFailureStorage, seal}),
      (error) => error instanceof ConfigV6MigrationTransactionError && error.phase === 'commit',
    );
    assert.equal(commitFailureValues.get(CONFIG_KEY).version, 5);
    assert.equal(commitFailureValues.get(CONFIG_KEY).sync.password, 'sealed:webdav-secret');
  `);
});

test('P3.5 migrates privacy payloads only after unlock and renders the canonical v2 payload', async () => {
  const types = await read('src/core/config/types.ts');
  const payloadMigration = await read('src/core/privacy/payloadMigration.ts');
  const crypto = await read('src/core/privacy/vaultCrypto.ts');
  const actions = await read('src/stores/config/privacyActions.ts');
  const modal = await read('src/features/privacy/components/PrivacyVaultModal.vue');
  const normalize = await read('src/core/config/normalize.ts');

  assert.match(types, /interface PrivacyVaultPayloadV1/);
  assert.match(types, /interface PrivacyVaultPayloadV2/);
  assert.match(types, /type PrivacyVaultPayload = PrivacyVaultPayloadV1 \| PrivacyVaultPayloadV2/);
  assert.match(payloadMigration, /export function migratePrivacyVaultPayloadV1ToV2/);
  assert.match(payloadMigration, /projectPrivacyVaultPayloadV2ToV1/);
  assert.match(crypto, /payload\.version === 2/);
  assert.match(actions, /if \(opened\.version === 1\)/);
  assert.match(actions, /await saveConfig\(\)/);
  assert.doesNotMatch(actions, /privacyLegacyView/);
  assert.match(modal, /store\.privacyPayload/);
  assert.match(modal, /entry\.workspace\.tiles\.length/);
  assert.doesNotMatch(modal, /store\.privacyLegacyView/);
  assert.doesNotMatch(normalize, /openPrivacyVaultEnvelope/);

  await runBundledTypeScript('p3-5-privacy-payload-migration', `
    import assert from 'node:assert/strict';
    import {
      migratePrivacyVaultPayloadV1ToV2,
      projectPrivacyVaultPayloadV2ToV1,
    } from '../../../src/core/privacy/payloadMigration.ts';

    const source = {
      version: 1,
      groups: [{
        group: {
          id: 'private-group', title: '私密分组', icon: 'Folder',
          workspaceLayout: {mode: 'canvas', profiles: {desktop: {unit: 96, gap: 16, minCols: 4, maxCols: 6}}},
          items: [
            {id: 'private-site', kind: 'site', title: 'Secret', url: 'https://secret.example', tags: ['private']},
            {id: 'private-clock', kind: 'widget', widgetType: 'clock', widgetConfig: {timezone: 'Asia/Shanghai'}},
          ],
        },
        originalIndex: 2,
        movedAt: 100,
      }],
      sites: [{
        site: {id: 'standalone-site', kind: 'site', title: 'Standalone', url: 'https://one.example'},
        originalGroupId: 'restored-group',
        originalGroupTitle: '恢复位置',
        originalIndex: 1,
        movedAt: 101,
      }],
    };
    const before = JSON.parse(JSON.stringify(source));
    const options = {deviceId: 'privacy-device', migratedAt: 333333};
    const first = migratePrivacyVaultPayloadV1ToV2(source, options);
    const second = migratePrivacyVaultPayloadV1ToV2(source, options);

    assert.deepEqual(source, before);
    assert.deepEqual(first, second);
    assert.equal(first.payload.version, 2);
    assert.equal(first.payload.workspaces.length, 1);
    assert.equal(first.payload.workspaces[0].workspace.tiles[0].tileType, 'site');
    assert.equal(first.payload.workspaces[0].workspace.tiles[1].tileType, 'builtin:clock');
    assert.equal(first.payload.tiles[0].tile.tileType, 'site');

    const legacyView = projectPrivacyVaultPayloadV2ToV1(first.payload);
    assert.equal(legacyView.version, 1);
    assert.equal(legacyView.groups[0].group.items[1].widgetType, 'clock');
    assert.equal(legacyView.sites[0].site.url, 'https://one.example');
    legacyView.groups[0].group.items[1].widgetConfig.timezone = 'UTC';
    assert.equal(first.payload.workspaces[0].workspace.tiles[1].settings.timezone, 'Asia/Shanghai');
  `);
});

test('P3.6 isolates v6 sync files and rejects future configuration before normalization', async () => {
  const preflight = await read('src/core/config/preflight.ts');
  const upgrade = await read('src/core/config/syncSchemaUpgrade.ts');
  const channel = await read('src/core/sync/v6Channel.ts');
  const syncTypes = await read('src/core/sync/types.ts');
  const webdav = await read('src/core/sync/providers/webdav.ts');
  const syncActions = await read('src/stores/config/syncActions.ts');
  const dataTab = await read('src/features/settings/components/tabs/DataTab.vue');
  const syncTab = await read('src/features/settings/components/tabs/SyncTab.vue');
  const transaction = await read('src/core/config/v6MigrationTransaction.ts');

  assert.match(preflight, /export function preflightConfigForReader/);
  assert.match(preflight, /ConfigVersionTooNew/);
  assert.match(upgrade, /markConfigV6SyncSchemaUpgradePending/);
  assert.match(upgrade, /confirmV6SyncSchemaUpgrade/);
  assert.match(channel, /getV6SiblingFilename/);
  assert.match(channel, /minReaderVersion: V6_MIN_READER_VERSION/);
  assert.match(channel, /createRestoredTileInstallsFromIntents/);
  assert.match(channel, /tileInstalls: restoredInstalls/);
  assert.match(syncTypes, /syncSchemaUpgradePending/);
  assert.match(syncTypes, /SyncFileOptions/);
  assert.match(webdav, /options\?\.filename \|\| p\.filename/);
  assert.match(syncActions, /preflightConfigForReader\(raw\)/);
  assert.match(syncActions, /syncSchemaUpgradePending/);
  assert.match(channel, /omitDeviceLocalSyncMetadata/);
  assert.match(channel, /stripSensitiveConfigForSync/);
  assert.match(syncActions, /uploadConfigV6ToSibling/);
  assert.match(syncActions, /getV6SiblingFileOptions/);
  assert.match(syncActions, /restoreConfigV6FromSyncExport/);
  assert.match(syncActions, /isV6SyncWriteAuthorized/);
  assert.match(syncActions, /v6WriteAuthorized\s*\?\s*getV6SiblingFileOptions\(config\.value\.sync\)\s*:\s*undefined/);
  assert.match(syncActions, /旧 WebDAV 文件.*只读恢复/);
  assert.match(dataTab, /preflightConfigForReader\(raw\)/);
  assert.match(dataTab, /createConfigV6SyncExport/);
  assert.match(dataTab, /restoreConfigV6FromSyncExport/);
  assert.match(syncTab, /v6SyncConfirmationPending/);
  assert.match(syncTab, /syncSchemaChannel !== 'v6'/);
  assert.match(syncTab, /confirmV6SyncUpgrade/);
  assert.match(syncTab, /原有备份文件保持为只读恢复源/);
  assert.match(transaction, /markConfigV6SyncSchemaUpgradePending/);

  await runBundledTypeScript('p3-6-v6-sync-isolation', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {ConfigVersionTooNew} from '../../../src/core/config/versioning.ts';
    import {preflightConfigForReader} from '../../../src/core/config/preflight.ts';
    import {
      confirmV6SyncSchemaUpgrade,
      isV6SyncWriteAuthorized,
      markSyncSchemaUpgradePending,
    } from '../../../src/core/config/syncSchemaUpgrade.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {
      buildConfigV6SyncPayload,
      createConfigV6SyncExport,
      getV6SiblingFilename,
      restoreConfigV6FromSyncExport,
      uploadConfigV6ToSibling,
    } from '../../../src/core/sync/v6Channel.ts';

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const legacy = clone(defaultConfig);
    legacy.sync.enabled = true;
    legacy.sync.autoSync = true;
    legacy.sync.password = 'webdav-secret';
    legacy.ai.apiKey = 'api-secret';
    legacy.runtime.auth.jwtToken = 'runtime-secret';
    const config = normalizeConfigV6(migrateV5ToV6(legacy, {
      deviceId: 'p3-6-device',
      migratedAt: 444444,
    }).config);

    const portable = createConfigV6SyncExport(config);
    assert.equal(portable.version, 6);
    assert.equal(portable.minReaderVersion, 6);
    assert.equal(portable.sync.password, '');
    assert.equal(portable.ai.apiKey, '');
    assert.equal('runtime' in portable, false);
    assert.equal('tileInstalls' in portable, false);
    assert.equal('syncSchemaUpgradePending' in portable.sync, false);
    assert.equal('syncSchemaChannel' in portable.sync, false);
    assert.equal(JSON.parse(buildConfigV6SyncPayload(config)).version, 6);

    const restored = restoreConfigV6FromSyncExport(portable);
    assert.equal(restored.version, 6);
    assert.deepEqual(restored.tileInstalls, {});
    assert.equal(restored.layout[0].tiles.length, config.layout[0].tiles.length);

    assert.equal(getV6SiblingFilename('voidtab-backup.json'), 'voidtab-backup.v6.json');
    assert.equal(getV6SiblingFilename('custom'), 'custom.v6.json');
    assert.equal(getV6SiblingFilename('already.v6.json'), 'already.v6.json');

    assert.throws(() => preflightConfigForReader({version: 7}), ConfigVersionTooNew);
    assert.doesNotThrow(() => preflightConfigForReader({version: 6}));
    assert.throws(() => preflightConfigForReader({version: 6, minReaderVersion: 7}, 6), ConfigVersionTooNew);

    const pending = markSyncSchemaUpgradePending(config.sync);
    assert.equal(pending.syncSchemaUpgradePending, true);
    assert.equal(pending.syncSchemaChannel, 'legacy-v5');
    assert.equal(isV6SyncWriteAuthorized(pending), false);
    const confirmed = confirmV6SyncSchemaUpgrade(pending);
    assert.equal(isV6SyncWriteAuthorized(confirmed), true);

    const calls = [];
    const fakeService = {
      async upload(profile, payload, options) {
        calls.push({profile, payload, options});
        return {ok: true, message: 'uploaded'};
      },
    };
    const blocked = await uploadConfigV6ToSibling(fakeService, pending, config);
    assert.equal(blocked.ok, false);
    const uploaded = await uploadConfigV6ToSibling(fakeService, confirmed, config);
    assert.equal(uploaded.ok, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].options.filename, 'voidtab-backup.v6.json');
    assert.equal(JSON.parse(calls[0].payload).minReaderVersion, 6);
  `);
});

test('P3.7 runs runtime consumers on canonical Workspace.tiles only', async () => {
  const types = await read('src/core/config/types.ts');
  const repository = await read('src/core/config/repository.ts');
  const tileAccess = await read('src/core/tiles/tileAccess.ts');
  const siteActions = await read('src/stores/config/siteActions.ts');
  const layoutActions = await read('src/stores/config/layoutActions.ts');
  const iconActions = await read('src/stores/config/iconActions.ts');
  const mainGrid = await read('src/features/home/components/MainGrid.vue');
  const mobileNav = await read('src/features/navigation/components/MobileGroupNav.vue');
  const sidebarButton = await read('src/features/navigation/components/sidebar/SidebarGroupButton.vue');
  const privacyActions = await read('src/stores/config/privacyActions.ts');
  const terminal = await read('src/features/terminal/components/TerminalPanel.vue');
  const searchUtils = await read('src/core/search/searchUtils.ts');
  const searchBar = await read('src/features/widgets/builtins/search/SearchBar.vue');
  const bookmarkExport = await read('src/core/bookmarks/export.ts');
  const contextMenu = await read('src/features/context-menu/components/ContextMenu.vue');

  assert.match(types, /export type Config = ConfigV5 \| ConfigV6/);
  assert.match(repository, /normalizeConfigForRuntime/);
  assert.match(repository, /validateConfigForSaveV6/);
  assert.match(tileAccess, /export function getWorkspaceTiles/);
  assert.match(tileAccess, /export function createSiteTile/);
  assert.match(tileAccess, /export function createComponentTile/);
  assert.match(tileAccess, /export function updateTile/);
  assert.match(tileAccess, /export function removeTile/);
  assert.match(siteActions, /createSiteTile: addSite/);
  assert.match(siteActions, /removeTile: removeSite/);
  assert.match(layoutActions, /createComponentTile: addWidget/);
  assert.match(iconActions, /getWorkspaceTiles/);
  assert.match(mainGrid, /getWorkspaceTiles/);
  assert.match(mainGrid, /:tile="item"/);
  assert.match(mobileNav, /getWorkspaceTileCount/);
  assert.match(sidebarButton, /getWorkspaceTileCount/);
  assert.match(privacyActions, /privacyTileToRuntimeTile/);
  assert.match(terminal, /getRuntimeWorkspaces/);
  assert.match(terminal, /getWorkspaceTiles/);
  assert.doesNotMatch(terminal, /getLegacyLayoutGroups/);
  assert.match(searchUtils, /group\.tiles/);
  assert.match(searchBar, /findLocalResults/);
  assert.match(bookmarkExport, /g\.tiles/);
  const deletion = await read('src/features/confirm-delete/composables/useDeleteConfirm.ts');
  assert.match(deletion, /getLegacyWidgetType/);
  assert.doesNotMatch(deletion, /item\?\.widgetType/);
  assert.doesNotMatch(contextMenu, /item\?\.widgetType/);

  await runBundledTypeScript('p3-7-runtime-consumer-tile-access', `
    import assert from 'node:assert/strict';
    import {exportBookmarksToHtml} from '../../../src/core/bookmarks/export.ts';
    import {migrateConfig} from '../../../src/core/config/migrate.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {findLocalResults} from '../../../src/core/search/searchUtils.ts';
    import {
      createComponentTile,
      createSiteTile,
      createWorkspace,
      findTile,
      findWorkspace,
      getWorkspaceTileCount,
      getWorkspaceTiles,
      removeTile,
      setWorkspaceTiles,
      updateTile,
    } from '../../../src/core/tiles/tileAccess.ts';

    const legacy = {
      version: 5,
      sync: {provider: 'webdav', enabled: false, autoSync: false},
      layout: [{
        id: 'work',
        title: 'Work',
        icon: 'Folder',
        items: [
          {id: 'site-1', kind: 'site', title: 'One', url: 'https://one.example', tags: ['a']},
          {id: 'clock-1', kind: 'widget', widgetType: 'clock', widgetConfig: {timezone: 'Asia/Shanghai'}, w: 2, h: 2},
        ],
      }],
    };
    const migrated = normalizeConfigV6(migrateV5ToV6(legacy, {
      deviceId: 'p3-7-device',
      migratedAt: 555555,
    }).config);

    assert.equal(migrateConfig(migrated).version, 6);
    assert.equal(validateConfigForSaveV6(migrated).ok, true);
    const workspace = findWorkspace(migrated, 'work');
    assert.ok(workspace);
    assert.equal(getWorkspaceTileCount(workspace), 2);
    assert.equal(getWorkspaceTiles(workspace)[0].tileType, 'site');

    const site = createSiteTile({
      id: 'site-2', title: 'Two', url: 'https://two.example',
      layouts: {desktop: {x: 2, y: 0, w: 3, h: 1}},
    });
    getWorkspaceTiles(workspace).push(site);
    assert.equal(findTile(workspace, 'site-2').tileType, 'site');
    updateTile(site, {title: 'Two Updated', tags: ['x', 1]});
    assert.equal(site.title, 'Two Updated');
    assert.deepEqual(site.tags, ['x']);

    const widget = createComponentTile('weather', {
      id: 'weather-1', settings: {city: 'Shanghai'},
      layouts: {desktop: {x: 5, y: 0, w: 2, h: 2}},
    });
    getWorkspaceTiles(workspace).push(widget);
    assert.equal(widget.tileType, 'builtin:weather');
    assert.equal(widget.settings.city, 'Shanghai');

    const removed = removeTile(workspace, 'clock-1');
    assert.equal(removed.tileType, 'builtin:clock');
    setWorkspaceTiles(workspace, [widget, site, getWorkspaceTiles(workspace)[0]]);
    assert.deepEqual(getWorkspaceTiles(workspace).map((tile) => tile.id), ['weather-1', 'site-2', 'site-1']);

    const localResults = findLocalResults(migrated.layout, 'two', 10);
    assert.equal(localResults.length, 1);
    assert.equal(localResults[0].id, 'site-2');

    const html = exportBookmarksToHtml(migrated);
    assert.match(html, /https:\\/\\/two\\.example/);
    assert.doesNotMatch(html, /weather-1/);

    const restoredWorkspace = createWorkspace({
      id: 'restored', title: 'Restored', icon: 'Folder',
      tiles: getWorkspaceTiles(workspace),
    });
    assert.equal(restoredWorkspace.tiles.length, 3);
  `);
});

test('P3.8 migration fixtures preserve recoverable data and isolate v6 writes', async () => {
  const fixtureSource = await read('scripts/fixtures/p3MigrationFixtures.ts');
  const migration = await read('src/core/config/migrateV5ToV6.ts');
  const privacyActions = await read('src/stores/config/privacyActions.ts');
  const syncActions = await read('src/stores/config/syncActions.ts');
  const registry = await read('src/core/tiles/registry.ts');

  assert.match(fixtureSource, /LEGACY_BUILTIN_WIDGET_TYPES/);
  assert.match(fixtureSource, /createPureBookmarkFlowFixture/);
  assert.match(fixtureSource, /createCanvasPlacementFixture/);
  assert.match(fixtureSource, /createMalformedItemFixture/);
  assert.match(migration, /hasMalformedWidgetSettings/);
  assert.match(privacyActions, /resealPrivacyVaultEnvelope/);
  assert.match(syncActions, /isV6SyncWriteAuthorized/);
  assert.match(registry, /createUnsupportedExternalTileDefinition/);

  await runBundledTypeScript('p3-8-migration-fixtures', `
    import assert from 'node:assert/strict';
    import {ref} from 'vue';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {ConfigVersionTooNew} from '../../../src/core/config/versioning.ts';
    import {commitConfigV5ToV6Migration} from '../../../src/core/config/v6MigrationTransaction.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {createPrivacyVaultEnvelope, openPrivacyVaultEnvelope} from '../../../src/core/privacy/vaultCrypto.ts';
    import {createPrivacyActions} from '../../../src/stores/config/privacyActions.ts';
    import {getLegacyBuiltinWidgetType} from '../../../src/core/tiles/tileType.ts';
    import {confirmV6SyncSchemaUpgrade, markSyncSchemaUpgradePending} from '../../../src/core/config/syncSchemaUpgrade.ts';
    import {uploadConfigV6ToSibling} from '../../../src/core/sync/v6Channel.ts';
    import {
      LEGACY_BUILTIN_WIDGET_TYPES,
      P3_FIXTURE_MIGRATION_OPTIONS,
      createBuiltinWidgetFixture,
      createCanvasPlacementFixture,
      createMalformedItemFixture,
      createPrivacyVaultV1Fixture,
      createPureBookmarkFlowFixture,
      createUnregisteredWidgetFixture,
    } from '../../../scripts/fixtures/p3MigrationFixtures.ts';

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const migrate = (source) => migrateV5ToV6(source, P3_FIXTURE_MIGRATION_OPTIONS);
    const overlaps = (left, right) => left.x < right.x + right.w
      && left.x + left.w > right.x
      && left.y < right.y + right.h
      && left.y + left.h > right.y;

    // v5 flow: order and all bookmark fields survive the canonical conversion.
    const pureSource = createPureBookmarkFlowFixture();
    const pureBefore = clone(pureSource);
    const pure = migrate(pureSource);
    assert.deepEqual(pureSource, pureBefore);
    const pureTiles = pure.config.layout[0].tiles;
    assert.deepEqual(pureTiles.map((tile) => tile.id), ['alpha', 'beta', 'gamma']);
    assert.deepEqual(pureTiles.map((tile) => tile.tileType), ['site', 'site', 'site']);
    assert.equal(pureTiles[0].url, pureSource.layout[0].items[0].url);
    assert.equal(pureTiles[0].icon, pureSource.layout[0].items[0].icon);
    assert.deepEqual(pureTiles[0].tags, pureSource.layout[0].items[0].tags);
    assert.equal(pureTiles[1].iconType, 'text');
    assert.equal(pureTiles[2].iconType, 'icon');

    // Every legacy built-in name maps to a namespaced tile and retains JSON settings.
    const builtinsSource = createBuiltinWidgetFixture();
    const builtinResult = migrate(builtinsSource);
    const builtinTiles = builtinResult.config.layout[0].tiles;
    assert.equal(LEGACY_BUILTIN_WIDGET_TYPES.length, 26);
    assert.equal(builtinTiles.length, LEGACY_BUILTIN_WIDGET_TYPES.length);
    for (const [index, widgetType] of LEGACY_BUILTIN_WIDGET_TYPES.entries()) {
      const tile = builtinTiles[index];
      const source = builtinsSource.layout[0].items[index];
      assert.equal(tile.tileType, \`builtin:\${widgetType}\`);
      assert.deepEqual(tile.settings, source.widgetConfig);
      assert.equal(tile.layouts.desktop.w, source.w);
      assert.equal(tile.layouts.desktop.h, source.h);
    }

    // Explicit P1 profile placements are copied without a hidden projection write.
    const canvasSource = createCanvasPlacementFixture();
    const canvasResult = migrate(canvasSource);
    const canvasTiles = canvasResult.config.layout[0].tiles;
    for (const [index, tile] of canvasTiles.entries()) {
      const expected = canvasSource.layout[0].items[index].layouts;
      assert.deepEqual(tile.layouts, expected);
    }
    for (const profile of ['desktop', 'tablet', 'mobile']) {
      assert.equal(overlaps(canvasTiles[0].layouts[profile], canvasTiles[1].layouts[profile]), false);
    }

    // An uninstalled legacy widget remains a namespaced recoverable record.
    const unregisteredSource = createUnregisteredWidgetFixture();
    const unregistered = migrate(unregisteredSource).config.layout[0].tiles[0];
    assert.equal(unregistered.tileType, 'builtin:retired/acme-weather');
    assert.deepEqual(unregistered.settings, unregisteredSource.layout[0].items[0].widgetConfig);
    assert.deepEqual(unregistered.layouts, unregisteredSource.layout[0].items[0].layouts);
    assert.equal(getLegacyBuiltinWidgetType(unregistered.tileType), 'retired/acme-weather');

    // Bad settings and malformed items degrade independently; healthy siblings stay intact.
    const malformedSource = createMalformedItemFixture();
    const malformed = migrate(malformedSource);
    const malformedTiles = malformed.config.layout[0].tiles;
    assert.equal(malformedTiles[0].tileType, 'site');
    assert.equal(malformedTiles[0].url, 'https://healthy.example');
    assert.deepEqual(malformedTiles.slice(1).map((tile) => tile.tileType), [
      'builtin:missing', 'builtin:missing', 'builtin:missing',
    ]);
    assert.deepEqual(malformedTiles[1].settings.legacy, {
      raw: malformedSource.layout[0].items[1],
    });
    assert.equal(malformed.warnings.filter((warning) => warning.code === 'invalid-item').length, 3);

    // A v1 envelope is re-sealed as v2 after unlock, then restores at originalIndex.
    const privacyLegacyConfig = clone(defaultConfig);
    privacyLegacyConfig.layout = [{
      id: 'restore-target', title: 'Restore target', icon: 'Folder',
      items: [{id: 'existing', kind: 'site', title: 'Existing', url: 'https://existing.example'}],
    }];
    const privacyConfig = normalizeConfigV6(migrateV5ToV6(privacyLegacyConfig, P3_FIXTURE_MIGRATION_OPTIONS).config);
    privacyConfig.privacy.enabled = true;
    privacyConfig.privacy.vault = await createPrivacyVaultEnvelope('fixture-password', createPrivacyVaultV1Fixture());
    const privacyConfigRef = ref(privacyConfig);
    const ciphertextBeforeUnlock = privacyConfigRef.value.privacy.vault.ciphertext;
    let saveCount = 0;
    const privacy = createPrivacyActions(privacyConfigRef, async () => { saveCount += 1; });
    const unlocked = await privacy.unlockPrivacyVault('fixture-password');
    assert.equal(unlocked.version, 2);
    assert.ok(saveCount >= 1);
    assert.notEqual(privacyConfigRef.value.privacy.vault.ciphertext, ciphertextBeforeUnlock);
    const resealed = await openPrivacyVaultEnvelope(privacyConfigRef.value.privacy.vault, 'fixture-password');
    assert.equal(resealed.version, 2);
    const restored = await privacy.restorePrivacySite('restore-at-one');
    assert.equal(restored.success, true);
    assert.deepEqual(privacyConfigRef.value.layout[0].tiles.map((tile) => tile.id), ['existing', 'restore-at-one']);
    privacy.lockPrivacyVault();

    // Pending v6 profiles cannot overwrite v5; confirmation writes only the sibling.
    const syncSource = createPureBookmarkFlowFixture();
    syncSource.sync = {
      provider: 'webdav', enabled: true, autoSync: true,
      url: 'https://dav.example', username: 'fixture', password: 'secret',
      folder: 'voidtab', filename: 'voidtab-backup.json', lastSyncTime: 0,
    };
    const syncConfig = migrate(syncSource).config;
    const pendingProfile = markSyncSchemaUpgradePending(syncConfig.sync);
    const writes = [];
    const service = {
      async upload(profile, payload, options) {
        writes.push({profile, payload, options});
        return {ok: true, message: 'uploaded'};
      },
    };
    const blocked = await uploadConfigV6ToSibling(service, pendingProfile, syncConfig);
    assert.equal(blocked.ok, false);
    assert.equal(writes.length, 0);
    const confirmed = await uploadConfigV6ToSibling(service, confirmV6SyncSchemaUpgrade(pendingProfile), syncConfig);
    assert.equal(confirmed.ok, true);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].options.filename, 'voidtab-backup.v6.json');

    // Future data is rejected before the transaction can write either backup or main config.
    const storageWrites = [];
    const storage = {
      async get(_key, fallback) { return fallback; },
      async set(key, value) { storageWrites.push({key, value}); },
    };
    const future = {version: 7, layout: []};
    await assert.rejects(
      () => commitConfigV5ToV6Migration(future, P3_FIXTURE_MIGRATION_OPTIONS, {storage}),
      (error) => error instanceof ConfigVersionTooNew || /只接受已解密/.test(String(error?.message)),
    );
    assert.equal(storageWrites.length, 0);
  `);
});

test('P3.8 canonical consumers do not directly read legacy tile discriminators', async () => {
  const files = [
    'src/features/home/components/MainGrid.vue',
    'src/features/privacy/components/PrivacyVaultModal.vue',
    'src/features/terminal/components/TerminalPanel.vue',
    'src/features/context-menu/components/ContextMenu.vue',
    'src/core/search/searchUtils.ts',
    'src/core/bookmarks/export.ts',
  ];
  const directLegacyRead = /\b(?:item|site|tile)\.(?:kind|widgetType|widgetConfig)\b/;
  for (const file of files) {
    const source = await read(file);
    assert.doesNotMatch(source, directLegacyRead, file);
  }
});

test('P4 controls tile appearance and shares sanitized instances', async () => {
  const contracts = await read('src/core/tiles/contracts.ts');
  const style = await read('src/core/tiles/style.ts');
  const sharing = await read('src/core/tiles/instanceSharing.ts');
  const host = await read('src/features/home/components/TileHost.vue');
  const transfer = await read('src/features/context-menu/components/TileTransfer.vue');
  const advanced = await read('src/features/settings/components/tabs/AdvancedTab.vue');
  const panel = await read('src/features/context-menu/components/ContextMenuPanel.vue');
  const registry = await read('src/core/tiles/registry.ts');
  const external = await read('src/core/tiles/externalDefinition.ts');

  assert.match(contracts, /styleOverride\?: TileStyleOverride/);
  assert.match(contracts, /export type TileStyleableToken = keyof TileStyleOverride/);
  assert.match(style, /normalizeTileStyleOverride/);
  assert.match(style, /tileStyleOverrideToCssVars/);
  assert.match(sharing, /exportTileInstance/);
  assert.match(sharing, /formatVersion/);
  assert.match(sharing, /requiredVersion/);
  assert.match(sharing, /SENSITIVE_KEY_RE/);
  assert.match(host, /tileStyleOverrideToCssVars/);
  assert.match(host, /:style="tileStyleVars"/);
  assert.match(host, /recover-tile/);
  assert.match(transfer, /exportTileInstanceForShare/);
  assert.match(transfer, /importTileInstanceToGroup/);
  assert.match(transfer, /\.voidtile-instance/);
  assert.match(advanced, /<TileTransfer/);
  assert.doesNotMatch(panel, /实例|导出|导入|展开更多|更多选项|PhDotsThree/);
  assert.match(panel, /网站外观/);
  assert.match(panel, /卡片外观/);
  assert.match(panel, /移出文件夹/);
  assert.match(panel, /stylePreset/);
  assert.doesNotMatch(panel, /重置外观/);
  assert.match(registry, /styleable: DEFAULT_TILE_STYLEABLE/);
  assert.match(external, /missing-builtin/);

  await runBundledTypeScript('p4-tile-style-and-sharing', `
    import assert from 'node:assert/strict';
    import {normalizeTileStyleOverride, tileStyleOverrideToCssVars} from '../../../src/core/tiles/style.ts';
    import {exportTileInstance, importTileInstance} from '../../../src/core/tiles/instanceSharing.ts';
    import {createUnsupportedExternalTileDefinition} from '../../../src/core/tiles/externalDefinition.ts';

    const normalized = normalizeTileStyleOverride({
      radius: 999,
      accent: 'javascript:alert(1)',
      surface: '#112233',
      iconScale: 9,
      density: 'huge',
      elevation: 7,
      position: 'fixed',
    });
    assert.deepEqual(normalized, {radius: 36, surface: '#112233', iconScale: 1.45, elevation: 3});
    const vars = tileStyleOverrideToCssVars(normalized);
    assert.equal(vars['--tile-radius'], '36px');
    assert.equal(vars['--tile-surface'], '#112233');
    assert.equal(vars['--tile-icon-scale'], '1.45');
    assert.equal(vars.position, undefined);

    const tile = {
      id: 'jwt-1',
      tileType: 'builtin:jwt_sentry',
      title: 'JWT',
      settings: {
        apiKey: 'sk-live',
        nested: {refreshToken: 'secret', safe: 'keep'},
        url: 'https://user:pass@example.com/a?token=abc&ok=1',
      },
      layouts: {desktop: {x: 0, y: 0, w: 2, h: 2}},
      styleOverride: {radius: 22, accent: '#ff6600', unknown: true},
      createdAt: 1,
      revision: {updatedAt: 1, deviceId: 'dev', sequence: 1},
    };
    const exported = exportTileInstance(tile, 123);
    assert.equal(exported.kind, 'voidtab.tile-instance');
    assert.equal(exported.formatVersion, 1);
    assert.equal(exported.requiredVersion, '*');
    assert.equal(exported.tileType, 'builtin:jwt_sentry');
    assert.deepEqual(exported.layouts.desktop, {x: 0, y: 0, w: 2, h: 2});
    assert.equal(exported.tile.id, 'jwt-1');
    assert.equal(exported.tile.settings.apiKey, undefined);
    assert.equal(exported.tile.settings.nested.refreshToken, undefined);
    assert.equal(exported.tile.settings.nested.safe, 'keep');
    assert.equal(exported.tile.settings.url, 'https://example.com/a?ok=1');
    assert.ok(exported.sanitized.sensitiveFieldsRemoved.includes('tile.settings.apiKey'));
    assert.ok(!JSON.stringify(exported).includes('sk-live'));
    assert.ok(!JSON.stringify(exported).includes('secret'));

    const imported = importTileInstance(exported, {id: 'imported-1', now: 456, deviceId: 'import-test'});
    assert.equal(imported.id, 'imported-1');
    assert.equal(imported.tileType, 'builtin:jwt_sentry');
    assert.equal(imported.createdAt, 456);
    assert.equal(imported.revision.deviceId, 'import-test');
    assert.equal(imported.styleOverride.radius, 22);

    const missing = createUnsupportedExternalTileDefinition('builtin:not_installed');
    assert.equal(missing.renderer.kind, 'unsupported');
    assert.equal(missing.renderer.reason, 'missing-builtin');
  `);
});

test('P5 imports declarative tile packages and renders inert JSON views', async () => {
  const contracts = await read('src/core/tiles/contracts.ts');
  const parser = await read('src/core/tiles/declarativePackage.ts');
  const dataProvider = await read('src/core/tiles/declarativeData.ts');
  const settingsSchema = await read('src/core/tiles/settingsSchema.ts');
  const registry = await read('src/core/tiles/registry.ts');
  const host = await read('src/features/home/components/TileHost.vue');
  const declarativeHost = await read('src/features/home/components/DeclarativeTileHost.vue');
  const declarativeNode = await read('src/features/home/components/DeclarativeViewNode.vue');
  const widgetPanel = await read('src/features/widgets/components/WidgetPanel.vue');
  const siteActions = await read('src/stores/config/siteActions.ts');
  const v6 = await read('src/core/config/v6.ts');
  const syncChannel = await read('src/core/sync/v6Channel.ts');

  assert.match(contracts, /type DeclarativeViewNode/);
  assert.match(contracts, /interface DeclarativeTilePackageWire/);
  assert.match(contracts, /interface DeclarativeTileDefinition/);
  assert.match(parser, /parseDeclarativeTilePackage/);
  assert.match(parser, /P5 MVP 仅允许导入 declarative 组件/);
  assert.match(parser, /type === 'refresh'/);
  assert.match(parser, /type === 'copyText'/);
  assert.match(parser, /type === 'toggleSetting'/);
  assert.match(dataProvider, /createDeclarativeDataContext/);
  assert.match(dataProvider, /normalizeDeclarativeUrl/);
  assert.match(dataProvider, /toggleDeclarativeSettingPath/);
  assert.match(settingsSchema, /normalizeTileSettingsWithSchema/);
  assert.match(settingsSchema, /listSettingsSchemaFields/);
  assert.match(registry, /listDeclarativeTileDefinitions/);
  assert.match(registry, /createDeclarativeTileDefinitionFromInstall/);
  assert.match(host, /DeclarativeTileHost/);
  assert.match(host, /store\.config\.tileInstalls/);
  assert.match(declarativeHost, /window\.open\(url,\s*'_blank',\s*'noopener,noreferrer'\)/);
  assert.match(declarativeHost, /updateComponentTileSettings/);
  assert.match(declarativeHost, /mobileSupport === 'desktop-only'/);
  assert.match(declarativeHost, /decl-loading/);
  assert.match(declarativeNode, /node\.type === 'text'/);
  assert.match(declarativeNode, /node\.type === 'image'/);
  assert.match(declarativeNode, /node\.type === 'icon'/);
  assert.match(declarativeNode, /node\.type === 'button'/);
  assert.match(declarativeNode, /node\.type === 'stack' \|\| node\.type === 'grid'/);
  assert.match(declarativeNode, /node\.type === 'dialog'/);
  assert.match(widgetPanel, /导入 \.voidtile/);
  assert.match(widgetPanel, /compatibilityStateLabel/);
  assert.match(widgetPanel, /supported/);
  assert.match(widgetPanel, /degraded/);
  assert.match(widgetPanel, /unsupported/);
  assert.match(widgetPanel, /blocked/);
  assert.match(siteActions, /importDeclarativeTilePackage/);
  assert.match(siteActions, /exportDeclarativeTilePackage/);
  assert.match(siteActions, /addDeclarativeTile/);
  assert.match(siteActions, /updateComponentTileSettings/);
  assert.match(v6, /normalizeDeclarativeTileInstallRecord/);
  assert.match(syncChannel, /tileInstalls: _tileInstalls/);

  await runBundledTypeScript('p5-declarative-tile-package', `
    import assert from 'node:assert/strict';
    import {
      parseDeclarativeTilePackage,
      createDeclarativeTileDefinitionFromInstall,
      createDeclarativeTilePackageExport,
    } from '../../../src/core/tiles/declarativePackage.ts';
    import {createDeclarativeDataContext, normalizeDeclarativeUrl, resolveDeclarativeText, toggleDeclarativeSettingPath} from '../../../src/core/tiles/declarativeData.ts';
    import {listSettingsSchemaFields, normalizeTileSettingsWithSchema} from '../../../src/core/tiles/settingsSchema.ts';
    import {evaluateTileCompatibility} from '../../../src/core/tiles/compatibility.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {createConfigV6SyncExport} from '../../../src/core/sync/v6Channel.ts';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';

    const pack = {
      kind: 'voidtab.tile-package',
      packageVersion: 1,
      manifest: {
        manifestVersion: 1,
        id: 'demo/market-card',
        version: '1.0.0',
        apiVersion: 1,
        source: 'declarative',
        metadata: {
          label: 'Market Card',
          description: 'A safe declarative tile',
          icon: 'ChartLine',
          category: 'finance',
        },
        sizes: {
          default: {w: 3, h: 2},
          min: {w: 1, h: 1},
          max: {w: 6, h: 4},
          mobileFallback: {w: 2, h: 2},
        },
        renderer: {kind: 'declarative', coverView: 'cover', dialogView: 'detail'},
        settingsSchema: {
          type: 'object',
          properties: {
            symbol: {type: 'string', default: 'BTC'},
            link: {type: 'string', default: 'https://example.com/?token=not-secret'},
            enabled: {type: 'boolean', default: false},
          },
        },
        styleable: ['radius', 'accent', 'position'],
        compatibility: {
          targets: ['web', 'extension'],
          minHostVersion: '1.0.0',
          mobileSupport: 'full',
          capabilities: [{feature: 'clipboardWrite', level: 'optional'}],
        },
        integrity: {sha256: 'sha256-demo', assets: {}},
      },
      views: {
        cover: {
          type: 'stack',
          gap: 8,
          children: [
            {type: 'icon', name: 'ChartLine', tone: 'accent'},
            {type: 'text', variant: 'title', text: '{{settings.symbol}} spot'},
            {type: 'text', variant: 'metric', text: {from: 'data', path: 'price', fallback: '--'}},
            {type: 'button', label: 'Open', action: {type: 'openUrl', url: {from: 'settings', path: 'link'}}},
            {type: 'button', label: 'Copy', action: {type: 'copyText', text: '{{settings.symbol}}'}},
            {type: 'button', label: 'Toggle', action: {type: 'toggleSetting', path: 'enabled'}},
            {type: 'button', label: 'Refresh', action: {type: 'refresh'}},
          ],
        },
        detail: {
          type: 'dialog',
          title: 'Details',
          children: [{type: 'grid', columns: 2, children: [{type: 'text', text: 'A'}, {type: 'image', src: '/icon-192.png'}]}],
        },
      },
    };

    const parsed = parseDeclarativeTilePackage(pack, 123);
    assert.equal(parsed.tileType, 'external:demo/market-card');
    assert.equal(parsed.install.runtime, 'declarative');
    assert.equal(parsed.install.sha256, 'sha256-demo');
    assert.equal(parsed.install.defaultSettings.symbol, 'BTC');
    assert.equal(parsed.install.defaultSettings.link, 'https://example.com/');
    assert.equal(parsed.install.defaultSettings.enabled, false);
    assert.deepEqual(parsed.install.manifest.styleable, ['radius', 'accent']);
    assert.equal(parsed.install.views.cover.type, 'stack');
    const cover = parsed.install.views.cover;
    if (cover.type !== 'stack') throw new Error('expected stack cover');
    if (cover.children[5].type !== 'button') throw new Error('expected toggle button');
    assert.equal(cover.children[5].action.type, 'toggleSetting');
    if (cover.children[6].type !== 'button') throw new Error('expected refresh button');
    assert.equal(cover.children[6].action.type, 'refresh');

    const fields = listSettingsSchemaFields(parsed.install.manifest.settingsSchema);
    assert.ok(fields.some((field) => field.key === 'symbol' && field.type === 'string'));
    const settingsResult = normalizeTileSettingsWithSchema({symbol: 42, enabled: 'true'}, parsed.install.manifest.settingsSchema, {
      defaults: parsed.install.defaultSettings,
    });
    assert.equal(settingsResult.settings.symbol, '42');
    assert.equal(settingsResult.settings.enabled, true);
    assert.equal(toggleDeclarativeSettingPath(settingsResult.settings, 'enabled').enabled, false);

    const definition = createDeclarativeTileDefinitionFromInstall(parsed.install);
    assert.equal(definition.renderer.kind, 'declarative');
    assert.equal(definition.label, 'Market Card');
    assert.equal(definition.views.detail.type, 'dialog');

    const tile = {
      id: 'tile-1',
      tileType: parsed.tileType,
      settings: {symbol: 'ETH', link: 'javascript:alert(1)'},
      layouts: {desktop: {x: 0, y: 0, w: 3, h: 2}},
      createdAt: 1,
      revision: {updatedAt: 1, deviceId: 'test', sequence: 1},
    };
    const context = createDeclarativeDataContext(tile, {price: '4200'}, 456);
    assert.equal(resolveDeclarativeText('{{settings.symbol}} @ {{data.price}} / {{host.target}}', context), 'ETH @ 4200 / web');
    assert.equal(normalizeDeclarativeUrl('javascript:alert(1)'), '');
    assert.equal(normalizeDeclarativeUrl('https://example.com/path'), 'https://example.com/path');

    const host = {
      target: 'web',
      hostVersion: '1.0.5',
      browser: {family: 'chrome', version: 120},
      features: {
        indexedStorage: true,
        syncStorage: false,
        networkProxy: true,
        clipboardWrite: false,
        notifications: false,
        openExternal: true,
        contextMenus: false,
        localFileImport: true,
        sandboxRuntime: false,
      },
    };
    assert.equal(evaluateTileCompatibility({compatibility: parsed.install.manifest.compatibility, host}).state, 'degraded');

    assert.throws(() => parseDeclarativeTilePackage({
      ...pack,
      manifest: {...pack.manifest, source: 'sandbox', renderer: {kind: 'sandbox', entry: 'index.js'}},
    }), /declarative/);

    const exported = createDeclarativeTilePackageExport(parsed.install);
    assert.equal(exported.kind, 'voidtab.tile-package');
    assert.equal(exported.manifest.id, 'demo/market-card');
    assert.ok(!JSON.stringify(exported).includes('not-secret'));

    const migrated = normalizeConfigV6(migrateV5ToV6(defaultConfig, {deviceId: 'p5-test', migratedAt: 1}).config);
    migrated.tileInstalls[parsed.tileType] = parsed.install;
    const normalized = normalizeConfigV6(migrated);
    assert.equal(normalized.tileInstalls[parsed.tileType].views.cover.type, 'stack');
    const syncExport = createConfigV6SyncExport(normalized);
    assert.equal('tileInstalls' in syncExport, false);
  `);
});

test('P6 audits package repository installs and preserves sync restore intent', async () => {
  const contracts = await read('src/core/tiles/contracts.ts');
  const packageStore = await read('src/core/tiles/packageStore.ts');
  const packageRepository = await read('src/core/tiles/packageRepository.ts');
  const packageReleaseGate = await read('src/core/tiles/packageReleaseGate.ts');
  const v6Channel = await read('src/core/sync/v6Channel.ts');
  const recovery = await read('src/core/sync/recovery.ts');
  const revisionMerge = await read('src/core/sync/revisionMerge.ts');
  const scheduler = await read('src/core/sync/scheduler.ts');
  const syncTypes = await read('src/core/sync/types.ts');
  const syncActions = await read('src/stores/config/syncActions.ts');
  const siteActions = await read('src/stores/config/siteActions.ts');
  const dataTab = await read('src/features/settings/components/tabs/DataTab.vue');
  const syncTab = await read('src/features/settings/components/tabs/SyncTab.vue');
  const widgetPanel = await read('src/features/widgets/components/WidgetPanel.vue');
  const v6 = await read('src/core/config/v6.ts');

  assert.match(contracts, /interface PackageTrustIndex/);
  assert.match(contracts, /packageUrl\?: string/);
  assert.match(contracts, /interface TileInstallIntent/);
  assert.match(contracts, /interface PackageAuditRecord/);
  assert.match(packageStore, /installDeclarativePackageAtomically/);
  assert.match(packageStore, /rollbackTilePackageInstall/);
  assert.match(packageStore, /revokedPackages/);
  assert.match(packageStore, /hash-mismatch/);
  assert.match(packageStore, /createTileInstallStubFromIntent/);
  assert.match(packageStore, /fetchPackageTrustIndex/);
  assert.match(packageStore, /recoverMissingTilePackagesFromTrustIndex/);
  assert.match(packageStore, /verifyEd25519PackageSignature/);
  assert.match(packageRepository, /TILE_PACKAGE_REPOSITORY_KEY/);
  assert.match(packageRepository, /hydrateTileInstallsFromRepository/);
  assert.match(packageReleaseGate, /evaluatePackageReleaseGate/);
  assert.match(packageReleaseGate, /evaluateTileInstallReleaseGate/);
  assert.match(packageReleaseGate, /permissionMode/);
  assert.match(v6Channel, /tileInstallIntents/);
  assert.match(v6Channel, /restoreConfigV6FromSyncExportWithReport/);
  assert.match(v6Channel, /mergeConfigV6SyncExportWithLocal/);
  assert.match(recovery, /createSyncRecoveryRecords/);
  assert.match(recovery, /resolveSyncRecoveryRecord/);
  assert.match(recovery, /ignoreSyncRecoveryRecord/);
  assert.match(revisionMerge, /mergeTilesByRevision/);
  assert.match(revisionMerge, /classifyRevisionConflict/);
  assert.match(scheduler, /Return true when the caller merged it automatically/);
  assert.match(syncTypes, /recoveryRecords/);
  assert.match(syncActions, /existingInstalls/);
  assert.match(syncActions, /tryApplyRevisionMerge/);
  assert.match(syncActions, /ignoreSyncRecoveryRecord/);
  assert.match(siteActions, /recoverOfficialTilePackages/);
  assert.match(dataTab, /restoreConfigV6FromSyncExportWithReport/);
  assert.match(dataTab, /hydrateTileInstallsFromRepository/);
  assert.match(syncTab, /recoveryRecords/);
  assert.match(syncTab, /clearRecoveryRecords/);
  assert.match(syncTab, /fixRecoveryRecord/);
  assert.match(widgetPanel, /auditStateText/);
  assert.match(v6, /normalizePackageAuditRecord/);

  await runBundledTypeScript('p6-package-audit-and-sync-restore', `
    import assert from 'node:assert/strict';
    import {
      createPackageSignaturePayload,
      createTileInstallIntents,
      installDeclarativePackageAtomically,
      installTilePackageAtomically,
      normalizePackageTrustIndex,
      recoverMissingTilePackagesFromTrustIndex,
      rollbackTilePackageInstall,
    } from '../../../src/core/tiles/packageStore.ts';
    import {evaluatePackageReleaseGate, evaluateTileInstallReleaseGate} from '../../../src/core/tiles/packageReleaseGate.ts';
    import {createTilePackageRepositoryRecord, normalizeTilePackageRepository} from '../../../src/core/tiles/packageRepository.ts';
    import {createConfigV6SyncExport, mergeConfigV6SyncExportWithLocal, restoreConfigV6FromSyncExportWithReport} from '../../../src/core/sync/v6Channel.ts';
    import {createSyncRecoveryRecords, ignoreSyncRecoveryRecord, resolveSyncRecoveryRecord, takeMissingPackageRecords, restoreMissingPackageRecords} from '../../../src/core/sync/recovery.ts';
    import {classifyRevisionConflict, mergeTilesByRevision} from '../../../src/core/sync/revisionMerge.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';

    const signature = {algorithm: 'ed25519', keyId: 'voidtab-demo', value: 'signed-demo'};
    const pack = {
      kind: 'voidtab.tile-package',
      packageVersion: 1,
      manifest: {
        manifestVersion: 1,
        id: 'demo/audit-card',
        version: '1.0.0',
        apiVersion: 1,
        source: 'declarative',
        metadata: {
          label: 'Audit Card',
          description: 'Repository audit sample',
          icon: 'ShieldCheck',
          category: 'audit',
        },
        sizes: {
          default: {w: 2, h: 2},
          min: {w: 1, h: 1},
          max: {w: 4, h: 4},
          mobileFallback: {w: 2, h: 1},
        },
        renderer: {kind: 'declarative', coverView: 'cover'},
        compatibility: {targets: ['web', 'extension'], minHostVersion: '1.0.0', mobileSupport: 'full'},
        integrity: {sha256: 'sha256-audit-card', assets: {}, signature},
      },
      views: {
        cover: {type: 'stack', children: [{type: 'text', text: 'Audit'}]},
      },
    };

    const trustIndex = {
      version: 1,
      trustedPackages: [{
        packageId: 'demo/audit-card',
        version: '1.0.0',
        sha256: 'sha256-audit-card',
        trustedBy: 'VoidTab Local Index',
        packageUrl: 'https://packages.example.test/demo/audit-card.voidtile#ignored',
        signature,
      }],
      revokedPackages: [],
    };
    const normalizedIndex = normalizePackageTrustIndex({
      ...trustIndex,
      trustedPackages: [{...trustIndex.trustedPackages[0], publicKey: {algorithm: 'ed25519', keyId: 'voidtab-demo', spki: 'c3BraQ=='}}],
    });
    if (!normalizedIndex.trustedPackages[0].publicKey) throw new Error('missing normalized public key');
    assert.equal(normalizedIndex.trustedPackages[0].publicKey.keyId, 'voidtab-demo');
    assert.equal(normalizedIndex.trustedPackages[0].packageUrl, 'https://packages.example.test/demo/audit-card.voidtile');
    const tx = installDeclarativePackageAtomically({}, pack, {trustIndex, now: 100});
    assert.equal(tx.ok, true);
    assert.equal(tx.audit.status, 'trusted');
    assert.equal(tx.install.audit.status, 'trusted');
    assert.equal(tx.install.installIntent.packageId, 'demo/audit-card');
    assert.equal(createPackageSignaturePayload(tx.install).includes('"manifest"'), true);
    assert.equal(createTileInstallIntents(tx.nextInstalls)['external:demo/audit-card'].sha256, 'sha256-audit-card');
    const repositoryRecord = createTilePackageRepositoryRecord(tx.install);
    if (!repositoryRecord) throw new Error('missing repository record');
    assert.equal(repositoryRecord.tileType, 'external:demo/audit-card');
    assert.equal(normalizeTilePackageRepository({version: 1, packages: {'external:demo/audit-card': repositoryRecord}}).packages['external:demo/audit-card'].install.audit.status, 'trusted');
    assert.deepEqual(rollbackTilePackageInstall(tx.nextInstalls, tx.rollback), {});

    const mismatch = installDeclarativePackageAtomically({}, pack, {
      trustIndex: {
        version: 1,
        trustedPackages: [{packageId: 'demo/audit-card', sha256: 'different', trustedBy: 'VoidTab Local Index'}],
        revokedPackages: [],
      },
      now: 101,
    });
    assert.equal(mismatch.ok, false);
    assert.equal(mismatch.audit.status, 'hash-mismatch');
    assert.deepEqual(mismatch.nextInstalls, {});

    const revoked = installDeclarativePackageAtomically({}, pack, {
      trustIndex: {
        version: 1,
        trustedPackages: [],
        revokedPackages: [{packageId: 'demo/audit-card', reason: 'test revoke', revokedAt: 1}],
      },
      now: 102,
    });
    assert.equal(revoked.ok, false);
    assert.equal(revoked.audit.status, 'revoked');

    const localOnly = installDeclarativePackageAtomically({}, pack, {now: 103});
    assert.equal(localOnly.ok, true);
    assert.equal(localOnly.audit.status, 'untrusted');

    const releaseGate = evaluatePackageReleaseGate({
      targets: ['web', 'extension'],
      minHostVersion: '1.2.0',
      mobileSupport: 'fallback-layout',
      capabilities: [{feature: 'networkProxy', level: 'required'}],
    });
    assert.equal(releaseGate.ok, true);
    assert.ok(releaseGate.cases.some((item) => item.target === 'web' && item.permissionMode === 'denied' && item.compatibilityState === 'blocked'));
    assert.ok(releaseGate.cases.some((item) => item.profile === 'mobile' && item.mobileState === 'fallback-layout'));
    assert.ok(releaseGate.cases.some((item) => item.hostVersion === '1.1.0' && item.compatibilityState === 'unsupported'));
    assert.equal(evaluateTileInstallReleaseGate(tx.install).ok, true);

    const config = normalizeConfigV6(migrateV5ToV6(defaultConfig, {deviceId: 'p6', migratedAt: 1}).config);
    const officialTx = installTilePackageAtomically({}, pack, {trustIndex, now: 104, source: 'official'});
    assert.equal(officialTx.ok, true);
    assert.equal(officialTx.install.source, 'official');
    assert.equal(officialTx.install.installIntent.source, 'official');
    config.tileInstalls = officialTx.nextInstalls;
    config.layout[0].tiles.push({
      id: 'external-tile-1',
      tileType: 'external:demo/audit-card',
      title: 'Audit Card',
      settings: {},
      layouts: {desktop: {x: 0, y: 0, w: 2, h: 2}},
      createdAt: 10,
      revision: {updatedAt: 10, deviceId: 'a', sequence: 1},
    });

    const exported = createConfigV6SyncExport(config);
    assert.equal('tileInstalls' in exported, false);
    assert.equal(exported.tileInstallIntents['external:demo/audit-card'].packageId, 'demo/audit-card');
    assert.equal(JSON.stringify(exported).includes('"views"'), false);

    const restoredMissing = restoreConfigV6FromSyncExportWithReport(exported, {now: 200});
    assert.equal(restoredMissing.config.tileInstalls['external:demo/audit-card'].enabled, false);
    assert.equal(restoredMissing.config.tileInstalls['external:demo/audit-card'].audit.status, 'missing-package');
    assert.equal(restoredMissing.config.tileInstalls['external:demo/audit-card'].installIntent.source, 'official');
    assert.ok(restoredMissing.recoveryRecords.some((record) => record.kind === 'missing-package'));
    assert.equal(restoredMissing.config.layout[0].tiles.at(-1).layouts.desktop.w, 2);

    const pendingConfig = structuredClone(restoredMissing.config);
    const missing = restoredMissing.recoveryRecords.find(record => record.kind === 'missing-package');
    const other = {...missing, id: 'other-record', workspaceId: 'other-workspace'};
    pendingConfig.sync.recoveryRecords = [...restoredMissing.recoveryRecords, other];
    const removed = takeMissingPackageRecords(pendingConfig, missing.workspaceId, missing.tileId);
    assert.deepEqual(removed, [missing]);
    assert.ok(pendingConfig.sync.recoveryRecords.includes(other));
    assert.ok(pendingConfig.sync.recoveryRecords.some(record => record.kind === 'install-intent-restored'));
    restoreMissingPackageRecords(pendingConfig, removed);
    restoreMissingPackageRecords(pendingConfig, removed);
    assert.deepEqual(takeMissingPackageRecords(pendingConfig, missing.workspaceId), [missing]);

    const recoveredFromTrust = await recoverMissingTilePackagesFromTrustIndex(
      restoredMissing.config.tileInstalls,
      exported.tileInstallIntents,
      {
        trustIndex,
        now: 205,
        fetchPackage: async (url) => {
          assert.equal(url, 'https://packages.example.test/demo/audit-card.voidtile');
          return pack;
        },
      },
    );
    assert.equal(recoveredFromTrust.attempts[0].status, 'recovered');
    assert.equal(recoveredFromTrust.nextInstalls['external:demo/audit-card'].source, 'official');
    assert.equal(recoveredFromTrust.nextInstalls['external:demo/audit-card'].audit.status, 'trusted');
    assert.equal(recoveredFromTrust.nextInstalls['external:demo/audit-card'].views.cover.type, 'stack');
    pendingConfig.tileInstalls = recoveredFromTrust.nextInstalls;
    restoreMissingPackageRecords(pendingConfig, removed);
    assert.ok(!pendingConfig.sync.recoveryRecords.some(record => record.id === missing.id));
    assert.equal(createSyncRecoveryRecords({...restoredMissing.config, tileInstalls: recoveredFromTrust.nextInstalls}, {now: 206}).some((record) => record.kind === 'missing-package'), false);

    const restoredWithLocalPackage = restoreConfigV6FromSyncExportWithReport(exported, {
      existingInstalls: officialTx.nextInstalls,
      now: 201,
    });
    assert.equal(restoredWithLocalPackage.config.tileInstalls['external:demo/audit-card'].views.cover.type, 'stack');
    assert.equal(restoredWithLocalPackage.recoveryRecords.some((record) => record.kind === 'missing-package'), false);
    assert.equal(createSyncRecoveryRecords(restoredWithLocalPackage.config, {now: 202}).some((record) => record.kind === 'missing-package'), false);

    const localTile = {
      id: 'tile-a',
      tileType: 'builtin:clock',
      settings: {},
      layouts: {desktop: {x: 0, y: 0, w: 2, h: 2}},
      createdAt: 1,
      revision: {updatedAt: 20, deviceId: 'local', sequence: 2},
    };
    const remoteTile = {
      ...localTile,
      title: 'Remote Clock',
      revision: {updatedAt: 25, deviceId: 'remote', sequence: 2},
    };
    assert.equal(classifyRevisionConflict(localTile.revision, remoteTile.revision), 'diverged');

    const merge = mergeTilesByRevision(
      [
        localTile,
        {
          id: 'tile-b',
          tileType: 'builtin:calendar',
          settings: {},
          layouts: {desktop: {x: 1, y: 1, w: 2, h: 2}},
          createdAt: 1,
          revision: {updatedAt: 15, deviceId: 'local', sequence: 1},
        },
      ],
      [remoteTile],
      {workspaceId: 'workspace-1', now: 300},
    );
    assert.ok(merge.records.some((record) => record.kind === 'revision-conflict'));
    assert.ok(merge.records.some((record) => record.kind === 'layout-overlap'));

    const localMergeBase = normalizeConfigV6(migrateV5ToV6(defaultConfig, {deviceId: 'local-merge', migratedAt: 1}).config);
    const remoteMergeBase = normalizeConfigV6(migrateV5ToV6(defaultConfig, {deviceId: 'remote-merge', migratedAt: 2}).config);
    localMergeBase.layout = [{
      id: 'workspace-merge',
      title: 'Merge',
      icon: 'SquaresFour',
      workspaceLayout: {mode: 'canvas', profiles: {desktop: {unit: 96, gap: 12, minCols: 4}}},
      revision: {updatedAt: 1, deviceId: 'local', sequence: 1},
      tiles: [{
        id: 'tile-shared',
        tileType: 'site',
        title: 'Local',
        url: 'https://local.example',
        layouts: {desktop: {x: 0, y: 0, w: 1, h: 1}},
        createdAt: 1,
        revision: {updatedAt: 10, deviceId: 'local', sequence: 1},
      }],
    }];
    remoteMergeBase.layout = [{
      ...localMergeBase.layout[0],
      tiles: [{
        ...localMergeBase.layout[0].tiles[0],
        title: 'Remote',
        revision: {updatedAt: 20, deviceId: 'remote', sequence: 2},
      }],
    }];
    remoteMergeBase.tileInstalls = tx.nextInstalls;
    const remoteExport = createConfigV6SyncExport(remoteMergeBase);
    const mergedConfig = mergeConfigV6SyncExportWithLocal(localMergeBase, remoteExport, {existingInstalls: tx.nextInstalls, now: 900}).config;
    assert.equal(mergedConfig.layout[0].tiles[0].title, 'Remote');
    assert.equal(mergedConfig.tileInstalls['external:demo/audit-card'].views.cover.type, 'stack');

    const overlapConfig = normalizeConfigV6({
      ...localMergeBase,
      sync: {...localMergeBase.sync, recoveryRecords: []},
      layout: [{
        ...localMergeBase.layout[0],
        tiles: [
          localMergeBase.layout[0].tiles[0],
          {
            ...localMergeBase.layout[0].tiles[0],
            id: 'tile-overlap',
            title: 'Overlap',
            revision: {updatedAt: 11, deviceId: 'local', sequence: 1},
          },
        ],
      }],
    });
    const automatic = structuredClone(overlapConfig);
    automatic.layout[0].workspaceLayout.mode = 'flow';
    assert.equal(createSyncRecoveryRecords(automatic).some(r=>r.kind === 'layout-overlap'), false);
    automatic.layout[0].workspaceLayout.mode = 'canvas';
    automatic.layout[0].folders = [{id:'one',title:'常用'}];
    automatic.layout[0].tiles[1].folderId = 'one';
    assert.equal(createSyncRecoveryRecords(automatic).some(r=>r.kind === 'layout-overlap'), false);
    const overlapRecords = createSyncRecoveryRecords(overlapConfig, {now: 901});
    assert.equal(overlapRecords.some((record) => record.kind === 'layout-overlap'), true);
    const ignoredRecords = ignoreSyncRecoveryRecord(overlapRecords, overlapRecords[0].id);
    assert.equal(ignoredRecords.length, overlapRecords.length - 1);
    const overlapRecord = overlapRecords.find((record) => record.kind === 'layout-overlap');
    if (!overlapRecord) throw new Error('missing overlap record');
    overlapConfig.sync.recoveryRecords = overlapRecords;
    const resolvedOverlap = resolveSyncRecoveryRecord(overlapConfig, overlapRecord.id, {now: 902});
    assert.equal(resolvedOverlap.resolved, true);
    assert.equal((resolvedOverlap.config.sync.recoveryRecords || []).some((record) => record.kind === 'layout-overlap'), false);
  `);
});

test('P7 imports and renders local sandbox JS packages behind an explicit host switch', async () => {
  const contracts = await read('src/core/tiles/contracts.ts');
  const sandboxPackage = await read('src/core/tiles/sandboxPackage.ts');
  const sandboxBridge = await read('src/core/tiles/sandboxBridge.ts');
  const sandboxPage = await read('src/sandbox-page.ts');
  const sandboxHtml = await read('public/sandbox.html');
  const manifest = await read('public/manifest.json');
  const vite = await read('vite.config.ts');
  const sandboxRuntime = await read('src/core/tiles/sandboxRuntime.ts');
  const sandboxHost = await read('src/features/home/components/SandboxTileHost.vue');
  const designerTab = await read('src/features/settings/components/tabs/DesignerTab.vue');
  const designerPackage = await read('src/core/tiles/designerPackage.ts');
  const tileHost = await read('src/features/home/components/TileHost.vue');
  const widgetPanel = await read('src/features/widgets/components/WidgetPanel.vue');
  const advancedTab = await read('src/features/settings/components/tabs/AdvancedTab.vue');
  const settingsModal = await read('src/features/settings/components/SettingsModal.vue');
  const packageStore = await read('src/core/tiles/packageStore.ts');
  const hostCapabilities = await read('src/core/tiles/hostCapabilities.ts');
  const siteActions = await read('src/stores/config/siteActions.ts');

  assert.match(contracts, /interface SandboxTilePackageWire/);
  assert.match(contracts, /interface SandboxTileDefinition/);
  assert.match(sandboxPackage, /parseSandboxTilePackage/);
  assert.match(sandboxPackage, /sandboxRuntime/);
  assert.match(sandboxPackage, /MAX_SCRIPT_BYTES/);
  assert.match(sandboxBridge, /SANDBOX_BRIDGE_CHANNEL/);
  assert.match(sandboxBridge, /createSandboxBootPayload/);
  assert.match(sandboxBridge, /createSandboxModalBootPayload/);
  assert.match(sandboxBridge, /parseSandboxFrameMessage/);
  assert.doesNotMatch(sandboxBridge, /buildSandboxSrcDoc/);
  assert.match(sandboxHtml, /Content-Security-Policy/);
  assert.match(sandboxHtml, /connect-src 'none'/);
  assert.match(sandboxHtml, /script-src 'self' 'unsafe-eval'/);
  assert.match(sandboxHtml, /assets\/sandbox-page\.js/);
  assert.match(manifest, /"sandbox"/);
  assert.match(manifest, /"sandbox\.html"/);
  assert.match(vite, /createSandboxRuntimeDevPlugin/);
  assert.match(vite, /'sandbox-page': resolve\(__dirname, 'src\/sandbox-page\.ts'\)/);
  assert.match(sandboxPage, /new Function/);
  assert.match(sandboxPage, /canEvaluatePackageScripts/);
  assert.match(sandboxPage, /Sandbox CSP 阻止了组件脚本执行/);
  assert.match(sandboxPage, /!scriptEvaluationBlocked/);
  assert.match(sandboxPage, /network\.fetch/);
  assert.match(sandboxPage, /notification\.show/);
  assert.match(sandboxPage, /modal\.update/);
  assert.match(sandboxPage, /data\.kind === 'pause'/);
  assert.match(sandboxPage, /data\.kind === 'modal\.event'/);
  assert.match(sandboxPage, /data-vt-action/);
  assert.match(sandboxPage, /readSourcePayload/);
  assert.match(sandboxPage, /dataset/);
  assert.match(sandboxPage, /window\.scrollY/);
  assert.match(sandboxPage, /window\.scrollTo/);
  assert.match(sandboxRuntime, /listMissingSandboxPermissions/);
  assert.match(sandboxRuntime, /recordSandboxCrash/);
  assert.match(sandboxRuntime, /evaluateSandboxMarketReview/);
  assert.match(sandboxHost, /event\.source !== iframeRef\.value\?\.contentWindow/);
  assert.match(sandboxHost, /getExtensionRuntime/);
  assert.match(sandboxHost, /runtime\.getURL\('sandbox\.html'\)/);
  assert.match(sandboxHost, /frameSandboxPolicy/);
  assert.match(sandboxHost, /:sandbox="frameSandboxPolicy"/);
  assert.match(sandboxHost, /modalFrameSandboxPolicy/);
  assert.match(sandboxHost, /grantSandboxPermissions/);
  assert.match(sandboxHost, /network\.fetch/);
  assert.match(sandboxHost, /notification\.show/);
  assert.match(sandboxHost, /IntersectionObserver/);
  assert.match(sandboxHost, /visibilitychange/);
  assert.match(sandboxHost, /recordSandboxCrash/);
  assert.match(sandboxHost, /registerSandboxInstance/);
  assert.match(sandboxHost, /previewMode\?: boolean/);
  assert.match(sandboxHost, /sandbox-preview-storage:v1/);
  assert.match(sandboxHost, /isPreviewAutoGrantedPermission/);
  assert.match(sandboxHost, /requiredPermissions\.value\.includes\(permission\)/);
  assert.match(sandboxHost, /props\.previewMode === true\s*\?\s*\[\]/);
  assert.match(sandboxHost, /forwardModalEvent/);
  assert.match(sandboxHost, /updateSandboxModal/);
  assert.doesNotMatch(sandboxHost, /permission === 'storage'/);
  assert.match(designerTab, /:preview-mode="true"/);
  assert.match(designerPackage, /updateModal\(ctx, overrides\)/);
  assert.match(designerPackage, /updateOnly \? VoidTabDesigner\.updateModal/);
  assert.match(designerPackage, /time-board-plan-v2/);
  assert.match(designerPackage, /data-vt-action="save-time-plan"/);
  assert.match(designerPackage, /data-vt-action="add-time-plan"/);
  assert.match(designerPackage, /data-vt-action="delete-time-plan"/);
  assert.match(designerPackage, /permissions: \['storage', 'notifications'\]/);
  assert.match(designerPackage, /counterSettingsSchema/);
  assert.match(designerPackage, /data-vt-action="add-habit-record"/);
  assert.match(designerPackage, /data-vt-action="delete-habit-record"/);
  assert.match(designerPackage, /data-vt-action="refresh-network"/);
  assert.match(designerPackage, /data-vt-action="pin-network"/);
  assert.match(designerPackage, /data-vt-action="delete-network-pin"/);
  assert.match(designerPackage, /data-vt-action="save-network-note"/);
  assert.match(designerPackage, /permissions: \['storage', 'network'\]/);
  assert.doesNotMatch(sandboxHost, /allow-same-origin/);
  assert.match(tileHost, /SandboxTileHost/);
  assert.match(widgetPanel, /listSandboxTileDefinitions/);
  assert.match(widgetPanel, /sandboxRuntimeEnabled/);
  assert.match(advancedTab, /setSandboxRuntimeEnabled/);
  assert.match(advancedTab, /revokeSandboxPermissions/);
  assert.match(advancedTab, /clearSandboxCrash/);
  assert.match(advancedTab, /maxActiveInstances/);
  assert.match(settingsModal, /advanced/);
  assert.match(packageStore, /installTilePackageAtomically/);
  assert.match(packageStore, /parseSandboxTilePackage/);
  assert.match(hostCapabilities, /sandboxRuntime: options\.sandboxRuntime === true/);
  assert.match(siteActions, /grantSandboxPermissions/);
  assert.match(siteActions, /revokeSandboxPermissions/);
  assert.match(siteActions, /updateSandboxRuntimeLimits/);

  await runBundledTypeScript('p7-sandbox-js-local-experiment', `
    import assert from 'node:assert/strict';
    import type {HostCapabilities} from '../../../src/core/tiles/contracts.ts';
    import {
      createSandboxTileDefinitionFromInstall,
      parseSandboxTilePackage,
    } from '../../../src/core/tiles/sandboxPackage.ts';
    import {
      createSandboxBootPayload,
      createSandboxModalBootPayload,
      parseSandboxFrameMessage,
      SANDBOX_BRIDGE_CHANNEL,
    } from '../../../src/core/tiles/sandboxBridge.ts';
    import {
      clearSandboxCrash,
      createSandboxGrantRecord,
      DEFAULT_SANDBOX_LIMITS,
      evaluateSandboxMarketReview,
      getActiveSandboxInstanceCount,
      getSandboxFuseState,
      getSandboxGrantKey,
      hasSandboxPermission,
      isSandboxNetworkUrlAllowed,
      listMissingSandboxPermissions,
      listSandboxRequiredPermissions,
      recordSandboxCrash,
      registerSandboxInstance,
      unregisterSandboxInstance,
    } from '../../../src/core/tiles/sandboxRuntime.ts';
    import {installTilePackageAtomically, exportInstalledPackageForAudit} from '../../../src/core/tiles/packageStore.ts';
    import {evaluateTileCompatibility} from '../../../src/core/tiles/compatibility.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {STARTER_TEMPLATES, compileDraft, createBlankDraft} from '../../../src/core/tiles/designerPackage.ts';

    const starterBuilds = STARTER_TEMPLATES.map((template) => ({id: template.id, draft: template.draft(123)}));
    for (const starter of starterBuilds) {
      const compiled = compileDraft(starter.draft, 123);
      assert.equal(compiled.ok, true, starter.id + ' starter should compile: ' + (compiled.error || ''));
    }
    assert.deepEqual(starterBuilds.find((item) => item.id === 'clock').draft.permissions, ['storage', 'notifications']);
    assert.deepEqual(starterBuilds.find((item) => item.id === 'fetch').draft.permissions, ['storage', 'network']);
    assert.equal(compileDraft(createBlankDraft(123), 123).ok, true);

    const pack = {
      kind: 'voidtab.tile-package',
      packageVersion: 1,
      manifest: {
        manifestVersion: 1,
        id: 'local/sandbox-quote',
        version: '0.1.0',
        apiVersion: 1,
        source: 'sandbox',
        metadata: {
          label: 'Sandbox Quote',
          description: 'Local iframe sandbox sample',
          icon: 'Code',
          category: 'local',
        },
        sizes: {
          default: {w: 2, h: 2},
          min: {w: 1, h: 1},
          max: {w: 4, h: 4},
          mobileFallback: {w: 2, h: 1},
        },
        renderer: {kind: 'sandbox', entry: 'index.js'},
        settingsSchema: {
          type: 'object',
          properties: {
            title: {type: 'string', default: 'Hello sandbox'},
            token: {type: 'string', default: 'sk-secret'},
          },
        },
        capabilities: [
          {type: 'storage', scope: 'instance'},
          {type: 'network', hosts: ['api.example.com', '*.void.test']},
          {type: 'openExternal'},
          {type: 'notifications'},
        ],
        compatibility: {targets: ['web'], minHostVersion: '1.0.0', mobileSupport: 'full'},
        integrity: {sha256: 'sha256-sandbox-quote', assets: {}},
      },
      sandbox: {
        entry: 'index.js',
        html: '<section id="quote"></section>',
        styles: '#quote{font-weight:800;}',
        scripts: {
          'index.js': 'VoidWidget.define({ mount(ctx) { ctx.root.textContent = ctx.settings.title + "</script><img src=x>"; } });',
        },
      },
      defaultSettings: {
        title: 'Local quote',
        apiKey: 'not-exported',
      },
    };

    const parsed = parseSandboxTilePackage(pack, 100);
    assert.equal(parsed.tileType, 'external:local/sandbox-quote');
    assert.equal(parsed.install.runtime, 'sandbox');
    assert.equal(parsed.install.sandbox.entry, 'index.js');
    assert.equal(parsed.install.defaultSettings.title, 'Local quote');
    assert.equal('apiKey' in parsed.install.defaultSettings, false);
    assert.equal('token' in parsed.install.defaultSettings, false);
    assert.ok(parsed.install.manifest.compatibility.capabilities.some((entry) => entry.feature === 'sandboxRuntime' && entry.level === 'required'));

    const definition = createSandboxTileDefinitionFromInstall(parsed.install);
    if (!definition) throw new Error('missing sandbox definition');
    assert.equal(definition.renderer.kind, 'sandbox');
    assert.equal(definition.capabilities.length, 4);

    const disabledHost: HostCapabilities = {
      target: 'web',
      hostVersion: '1.0.5',
      browser: {family: 'chrome', version: 122},
      features: {
        indexedStorage: true,
        syncStorage: false,
        networkProxy: false,
        clipboardWrite: true,
        notifications: false,
        openExternal: true,
        contextMenus: false,
        localFileImport: true,
        sandboxRuntime: false,
      },
    };
    assert.equal(evaluateTileCompatibility({compatibility: definition.compatibility, host: disabledHost}).state, 'unsupported');
    const enabledHost = {...disabledHost, features: {...disabledHost.features, sandboxRuntime: true}};
    assert.equal(evaluateTileCompatibility({compatibility: definition.compatibility, host: enabledHost}).state, 'blocked');
    assert.equal(evaluateTileCompatibility({compatibility: definition.compatibility, host: enabledHost, grantedRequiredFeatures: ['sandboxRuntime']}).state, 'supported');

    const tx = installTilePackageAtomically({}, pack, {now: 101});
    if (!tx.ok) throw new Error(tx.message);
    assert.equal(tx.install.runtime, 'sandbox');
    assert.equal(tx.audit.status, 'untrusted');
    const auditedExport = exportInstalledPackageForAudit(tx.install);
    assert.equal(auditedExport.package.sandbox.scripts['index.js'].includes('VoidWidget.define'), true);

    const config = normalizeConfigV6(migrateV5ToV6(defaultConfig, {deviceId: 'p7', migratedAt: 1}).config);
    config.tileInstalls = tx.nextInstalls;
    const normalized = normalizeConfigV6(config);
    assert.equal(normalized.tileInstalls['external:local/sandbox-quote'].sandbox.entry, 'index.js');
    const normalizedDefinition = createSandboxTileDefinitionFromInstall(normalized.tileInstalls['external:local/sandbox-quote']);
    assert.equal(normalizedDefinition.renderer.kind, 'sandbox');
    assert.equal(normalizedDefinition.label, 'Sandbox Quote');

    const tile = {
      id: 'sandbox-tile-1',
      tileType: parsed.tileType,
      title: 'Sandbox Quote',
      settings: parsed.install.defaultSettings,
      layouts: {desktop: {x: 0, y: 0, w: 2, h: 2}},
      createdAt: 1,
      revision: {updatedAt: 1, deviceId: 'p7', sequence: 1},
    };
    const bootPayload = createSandboxBootPayload({definition, tile, nonce: 'nonce-1', host: enabledHost});
    assert.equal(bootPayload.channel, SANDBOX_BRIDGE_CHANNEL);
    assert.equal(bootPayload.nonce, 'nonce-1');
    assert.equal(bootPayload.package.id, definition.id);
    assert.equal(bootPayload.package.entry, 'index.js');
    assert.equal(bootPayload.package.html, '<section id="quote"></section>');
    assert.equal(bootPayload.package.styles, '#quote{font-weight:800;}');
    assert.equal(bootPayload.package.scripts['index.js'].includes('</script><img src=x>'), true);
    assert.equal(bootPayload.tile.id, tile.id);
    assert.equal(bootPayload.tile.settings.title, 'Local quote');
    assert.equal(bootPayload.host.features.sandboxRuntime, true);

    const modalBoot = createSandboxModalBootPayload({
      title: '详情',
      html: '<button type="button" data-vt-action="save">保存</button>',
      styles: '.btn{font-weight:800;}',
      nonce: 'nonce-1',
    });
    assert.equal(modalBoot.channel, SANDBOX_BRIDGE_CHANNEL);
    assert.equal(modalBoot.nonce, 'nonce-1');
    assert.match(modalBoot.html, /data-vt-action/);
    assert.match(modalBoot.styles, /font-weight/);

    const permissions = listSandboxRequiredPermissions(definition);
    assert.deepEqual(permissions, ['storage', 'network', 'openExternal', 'notifications']);
    assert.deepEqual(listMissingSandboxPermissions(definition, undefined, tile.id), permissions);
    const grant = createSandboxGrantRecord(tile, definition, permissions, 200);
    const grants = {[getSandboxGrantKey(tile.id)]: grant};
    assert.equal(hasSandboxPermission(definition, grants, tile.id, 'network'), true);
    assert.deepEqual(listMissingSandboxPermissions(definition, grants, tile.id), []);
    assert.equal(isSandboxNetworkUrlAllowed(definition, 'https://api.example.com/v1/quote'), true);
    assert.equal(isSandboxNetworkUrlAllowed(definition, 'https://cdn.void.test/data.json'), true);
    assert.equal(isSandboxNetworkUrlAllowed(definition, 'https://evil.example.net/data.json'), false);

    const crashLimits = {...DEFAULT_SANDBOX_LIMITS, maxCrashCount: 2, crashWindowMs: 1000, fuseDurationMs: 5000};
    let crashes = recordSandboxCrash(undefined, tile, definition, 'first crash', crashLimits, 1000);
    assert.equal(getSandboxFuseState(crashes, tile.id, 1000).fused, false);
    crashes = recordSandboxCrash(crashes, tile, definition, 'second crash', crashLimits, 1100);
    assert.equal(getSandboxFuseState(crashes, tile.id, 1100).fused, true);
    assert.equal(clearSandboxCrash(crashes, tile.id)[getSandboxGrantKey(tile.id)], undefined);
    assert.equal(evaluateSandboxMarketReview(definition).allowed, false);

    const activeBefore = getActiveSandboxInstanceCount();
    const registration = registerSandboxInstance(tile.id, {maxActiveInstances: activeBefore + 1});
    assert.equal(registration.ok, true);
    unregisterSandboxInstance(tile.id);

    const message = parseSandboxFrameMessage({
      channel: SANDBOX_BRIDGE_CHANNEL,
      nonce: 'nonce-1',
      kind: 'request',
      requestId: 'r1',
      request: {type: 'openUrl', payload: {url: 'https://example.com'}},
    }, 'nonce-1');
    if (!message) throw new Error('missing sandbox request message');
    assert.equal(message.kind, 'request');
    const networkMessage = parseSandboxFrameMessage({
      channel: SANDBOX_BRIDGE_CHANNEL,
      nonce: 'nonce-1',
      kind: 'request',
      requestId: 'r2',
      request: {type: 'network.fetch', payload: {url: 'https://api.example.com/v1'}},
    }, 'nonce-1');
    assert.equal(networkMessage?.kind, 'request');
    assert.equal(networkMessage?.request.type, 'network.fetch');
    const notificationMessage = parseSandboxFrameMessage({
      channel: SANDBOX_BRIDGE_CHANNEL,
      nonce: 'nonce-1',
      kind: 'request',
      requestId: 'r3',
      request: {type: 'notification.show', payload: {title: 'Hello'}},
    }, 'nonce-1');
    assert.equal(notificationMessage?.kind, 'request');
    assert.equal(notificationMessage?.request.type, 'notification.show');
    assert.equal(parseSandboxFrameMessage({...message, nonce: 'bad'}, 'nonce-1'), null);
  `);
});

test('delete snapshots clone serializable config data without structuredClone', async () => {
  const contextMenu = await read('src/features/context-menu/components/ContextMenu.vue');
  const grid = await read('src/features/home/components/MainGrid.vue');

  const deletion = await read('src/features/confirm-delete/composables/useDeleteConfirm.ts');
  const folder = await read('src/features/home/components/FolderDialog.vue');
  for (const source of [contextMenu, grid, folder]) assert.match(source, /useDeleteConfirm\(\)/);
  assert.match(deletion, /cloneConfigSnapshot\(item\)/);
  assert.match(deletion, /cloneConfigSnapshot\(parent\)/);
  assert.doesNotMatch(deletion, /structuredClone/);
  assert.doesNotMatch(contextMenu, /structuredClone/);
  assert.doesNotMatch(grid, /structuredClone/);

  await runBundledTypeScript('config-snapshot', `
    import assert from 'node:assert/strict';
    import {reactive} from 'vue';
    import {cloneConfigSnapshot} from '../../../src/shared/utils/configSnapshot.ts';

    class RuntimeOnly {
      value = 'skip me';
    }

    const item = reactive({
      id: 'widget-1',
      kind: 'widget',
      widgetType: 'clock',
      title: 'Clock',
      w: 2,
      h: 1,
      widgetConfig: {
        enabled: true,
        nested: { label: 'keep' },
        runtimeOnly: new RuntimeOnly(),
        onClick() {},
      },
    });
    item.widgetConfig.self = item.widgetConfig;

    const snapshot = cloneConfigSnapshot(item);

    assert.deepEqual(snapshot, {
      id: 'widget-1',
      kind: 'widget',
      widgetType: 'clock',
      title: 'Clock',
      w: 2,
      h: 1,
      widgetConfig: {
        enabled: true,
        nested: { label: 'keep' },
      },
    });
    assert.notEqual(snapshot, item);
    assert.notEqual(snapshot.widgetConfig, item.widgetConfig);
  `);
});

test('primary dialogs provide focus traps and dialog semantics', async () => {
  const focusTrap = await read('src/shared/composables/useFocusTrap.ts');
  const confirm = await read('src/shared/ui/dialogs/ConfirmDialog.vue');
  const settings = await read('src/features/settings/components/SettingsModal.vue');
  const site = await read('src/shared/ui/dialogs/SiteDialogForm.vue');
  const group = await read('src/shared/ui/dialogs/GroupDialogForm.vue');

  assert.match(focusTrap, /event\.key !== 'Tab'/);
  for (const source of [confirm, settings, site, group]) {
    assert.match(source, /useFocusTrap/);
    assert.match(source, /role="dialog"|:role="danger \? 'alertdialog' : 'dialog'"/);
    assert.match(source, /aria-modal="true"/);
    assert.match(source, /data-modal="1"/);
  }
});

test('edit dialogs hydrate form data on first v-if mount', async () => {
  const siteDialog = await read('src/shared/ui/dialogs/SiteDialog.vue');
  const groupDialog = await read('src/shared/ui/dialogs/GroupDialog.vue');

  for (const source of [siteDialog, groupDialog]) {
    assert.match(source, /initializeForm/);
    assert.match(source, /watch\(\s*\(\)\s*=>\s*\[props\.show,\s*props\.isEdit,\s*props\.initialData\][\s\S]*?\{\s*immediate:\s*true\s*\}\s*\)/);
  }
});

test('app exposes semantic landmarks and skip navigation', async () => {
  const app = await read('src/App.vue');
  const home = await read('src/features/home/components/HomeMain.vue');
  const sidebar = await read('src/features/navigation/components/SideBar.vue');
  const styles = await read('src/style.css');

  assert.match(app, /class="skip-link"/);
  assert.match(app, /<header[^>]+aria-label="全局操作"/);
  assert.match(home, /id="main-content"/);
  assert.match(home, /aria-label="主内容"/);
  assert.match(sidebar, /role="navigation"/);
  assert.match(sidebar, /aria-label="分组导航"/);
  assert.match(styles, /\.skip-link:focus/);
  assert.match(styles, /\.sr-only/);
});

test('boot loading is fast-path with post-boot recovery', async () => {
  const lifecycle = await read('src/stores/config/lifecycleActions.ts');
  const repository = await read('src/core/config/repository.ts');
  const main = await read('src/main.ts');
  const performance = await read('src/shared/utils/performance.ts');
  const systemStats = await read('src/core/system/systemStats.ts');

  assert.match(lifecycle, /BOOT_SOFT_TIMEOUT_MS/);
  assert.match(lifecycle, /loadConfigPromise/);
  assert.match(lifecycle, /config\.load\.boot/);
  assert.match(lifecycle, /fallback-timeout/);
  assert.match(lifecycle, /config\.postBoot/);
  assert.match(lifecycle, /localRevision\.value !== fallbackRevision/);
  assert.match(main, /const configReady = store\.loadConfig\(\)/);
  assert.match(main, /app\.mount\('#app'\)/);
  assert.doesNotMatch(main, /await store\.loadConfig\(\)/);
  assert.match(performance, /DEFAULT_PERFORMANCE_BUDGETS/);
  assert.match(performance, /getPerformanceBudgetReport/);
  assert.match(systemStats, /budgets: VoidTabPerformanceBudgetReport/);
  assert.match(repository, /ConfigBootDeferredWork/);
  assert.match(repository, /deferred\.wallpaper/);
  assert.match(repository, /deferred\.legacySave/);
});

test('network widgets defer first external request until visible idle time', async () => {
  const deferred = await read('src/shared/composables/useDeferredWidgetLoad.ts');
  const weather = await read('src/features/widgets/builtins/weather/WeatherWidget.vue');
  const github = await read('src/features/widgets/builtins/github-trending/GitHubTrendingWidget.vue');
  const stock = await read('src/features/widgets/builtins/stock-ticker/StockTickerWidget.vue');
  const ip = await read('src/features/widgets/builtins/ip-info/IpInfoWidget.vue');
  const holiday = await read('src/features/widgets/builtins/holiday/HolidayWidget.vue');

  assert.match(deferred, /IntersectionObserver/);
  assert.match(deferred, /document\.visibilityState === 'hidden'/);
  assert.match(deferred, /requestIdleCallback/);
  assert.match(deferred, /widget\.load\.deferred/);

  for (const source of [weather, github, stock, ip, holiday]) {
    assert.match(source, /useDeferredWidgetLoad/);
    assert.match(source, /ref="rootEl"/);
  }

  assert.doesNotMatch(weather, /useGeolocation/);
  assert.doesNotMatch(weather, /onMounted\(fetchData\)/);
  assert.doesNotMatch(github, /onMounted\(\(\) => fetchTrends\(\)\)/);
  assert.match(stock, /useIntervalFn\(fetchData,\s*config\.value\.refreshRate \* 1000,\s*\{immediate:\s*false\}\)/);
  assert.match(ip, /readCachedIpInfo/);
});

test('site icon work is throttled during the startup window', async () => {
  const grid = await read('src/features/home/components/MainGrid.vue');
  const card = await read('src/features/home/components/GlassCard.vue');

  assert.match(grid, /PRELOAD_STARTUP_CURRENT_GROUP_LIMIT\s*=\s*18/);
  assert.match(grid, /isStartupPreloadWindow/);
  assert.match(grid, /idleTimeoutMs: startup \? 1200 : 250/);
  assert.match(grid, /const neighborUrls = startup \? \[\] : collectAutoIconUrls/);
  assert.match(grid, /steadyIconPreloadTimer/);

  assert.match(card, /CARD_ICON_STARTUP_WINDOW_MS/);
  assert.match(card, /scheduleAutoIconResolve/);
  assert.match(card, /requestIdleCallback/);
  assert.match(card, /props\.priority === "low"/);
});

test('main wheel navigation switches groups only at scroll boundaries', async () => {
  const app = await read('src/App.vue');
  const groupNav = await read('src/app/composables/useAppGroupNavigation.ts');
  const iconRefresh = await read('src/app/composables/useBackgroundIconRefresh.ts');
  const home = await read('src/features/home/components/HomeMain.vue');
  const wheel = await read('src/shared/composables/useBoundaryGroupWheel.ts');

  assert.match(app, /useAppGroupNavigation/);
  assert.match(app, /groupNavigation\.mount\(\)/);
  assert.match(app, /groupNavigation\.unmount\(\)/);
  assert.match(groupNav, /useBoundaryGroupWheel/);
  assert.match(groupNav, /groupWheel\.mount\(\)/);
  assert.match(groupNav, /groupWheel\.unmount\(\)/);
  assert.match(groupNav, /resetMainScroll/);
  assert.match(iconRefresh, /if \(!isExtensionContext\(\)\) return/);
  assert.match(iconRefresh, /refreshAutoSiteIconsBatch\(\{maxDomains:\s*48\}\)/);
  assert.match(home, /data-wheel-boundary-switch/);
  assert.match(home, /data-wheel-lock/);
  assert.match(wheel, /canScrollInDirection/);
  assert.match(wheel, /scrollable && scrollable !== boundaryHost/);
  assert.match(wheel, /data-wheel-boundary-switch="true"/);
  assert.match(wheel, /data-wheel-lock="true"/);
});

test('continuous navigation restores the masthead only for the first group', async () => {
  await runBundledTypeScript('rail-first-group', `
    import assert from 'node:assert/strict';
    import {useAppGroupNavigation} from '../../../src/app/composables/useAppGroupNavigation.ts';
    const globals = ['window','document','requestAnimationFrame'];
    const defaults = globals.map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
    const groups = [{id:'one'},{id:'two'}];
    const main = {
      scrollTop:100,
      scrollTo({top}) { this.scrollTop = top; },
      getBoundingClientRect:()=>({top:0}),
      querySelectorAll:()=>groups.map(({id},i)=>({
        dataset:{groupSectionId:id},
        getBoundingClientRect:()=>({top:300+i*500-main.scrollTop})
      }))
    };
    try {
      globalThis.document = {querySelector:()=>main};
      globalThis.window = {setTimeout, clearTimeout, getComputedStyle:()=>({scrollMarginTop:'96px'})};
      globalThis.requestAnimationFrame = fn=>fn();
      const navigation = useAppGroupNavigation({
        getGroups:()=>groups, getGroupTitle:()=>'', announce:()=>{},
        shouldUseContinuousScroll:()=>true,isWheelDisabled:()=>false
      });
      try {
        navigation.selectGroupId('two');
        assert.equal(main.scrollTop,704);
        navigation.selectGroupId('one');
        assert.equal(main.scrollTop,0);
        assert.equal(navigation.activeGroupId.value,'one');
      } finally { navigation.unmount(); }
    } finally {
      globals.forEach((key,i)=>defaults[i] ? Object.defineProperty(globalThis,key,defaults[i]) : delete globalThis[key]);
    }
  `);
});

test('group wheel responds on the strip, preserves long pages, locked controls and horizontal gestures', async () => {
  const navigation = await read('src/features/navigation/components/GroupMenu.vue');
  assert.match(navigation, /<nav[^>]*data-group-strip/);
  assert.doesNotMatch(navigation, /<nav[^>]*data-wheel-lock/);
  await runBundledTypeScript('group-wheel-gestures', `
    import assert from 'node:assert/strict';
    import {useBoundaryGroupWheel} from '../../../src/shared/composables/useBoundaryGroupWheel.ts';
    const globals = ['window','document','WheelEvent','HTMLInputElement'];
    const defaults = globals.map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
    let listener, selected, disabled = false;
    const main = {scrollTop:0, scrollHeight:1000, clientHeight:480, overflowY:'auto'};
    const pointer = {tagName:'SPAN', parentElement:main, locked:false, strip:false, closest(selector) {
      if(selector.includes('data-wheel-lock')) return this.locked ? pointer : null;
      if(selector.includes('data-group-strip')) return this.strip ? pointer : null;
      if(selector.includes('data-wheel-boundary-switch')) return main;
      return null;
    }};
    try {
    globalThis.window = {
      addEventListener(type,callback){listener=callback;},
      removeEventListener(){listener=undefined;}, getComputedStyle:el=>el, innerHeight:800
    };
    globalThis.document = {elementFromPoint:()=>pointer, querySelector:()=>null};
    globalThis.WheelEvent = {DOM_DELTA_LINE:1, DOM_DELTA_PAGE:2};
    globalThis.HTMLInputElement = class {};
    const nav = useBoundaryGroupWheel({
      getGroups:()=>[{id:'a'},{id:'b'},{id:'c'}],getActiveGroupId:()=> 'a',
      isDisabled:()=>disabled,setActiveGroupId:id=>selected=id
    });
    const roll = (options={}) => {
      let consumed = false;
      listener({target:pointer,deltaY:100,deltaX:0,deltaMode:0,cancelable:true,preventDefault(){consumed=true;},...options});
      return consumed;
    };
    nav.mount();
    assert.equal(roll(),false);
    pointer.strip=true;
    assert.equal(roll({ctrlKey:true}),false);
    assert.equal(roll({deltaX:120}),false);
    pointer.locked=true;
    assert.equal(roll(),false);
    pointer.locked=false;
    disabled=true;
    assert.equal(roll(),false);
    disabled=false;
    assert.equal(roll(),true);
    assert.equal(selected,'b');
    selected='';
    roll();
    assert.equal(selected,'');
    nav.unmount();nav.mount();
    pointer.strip=false;
    assert.equal(roll({deltaY:-100}),true);
    assert.equal(selected,'c');
    nav.unmount();nav.mount();
    main.scrollTop=520;
    selected='';
    pointer.overflowY='auto';pointer.scrollHeight=100;pointer.clientHeight=50;pointer.scrollTop=50;
    assert.equal(roll(),false);
    assert.equal(selected,'');
    pointer.overflowY='visible';
    roll({deltaY:24});assert.equal(selected,'');
    roll({deltaY:25,cancelable:false});assert.equal(selected,'b');
    nav.unmount();
    assert.equal(listener,undefined);
    } finally {
      globals.forEach((key,i)=>{
        if(defaults[i]) Object.defineProperty(globalThis,key,defaults[i]);
        else delete globalThis[key];
      });
    }
  `);
});

test('normalizeConfig preserves and repairs core config shape', async () => {
  await runBundledTypeScript('normalize-config', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {LEGACY_CONFIG_VERSION} from '../../../src/core/config/types.ts';

    const normalized = normalizeConfig({
      version: 0,
      sync: { provider: 'webdav', password: 'secret' },
      ai: { apiKey: 'api-secret', maxHistory: 6 },
      theme: { showSidebar: false, sidebarPos: 'top' },
      layout: [{
        id: 'g1',
        title: 'Group',
        icon: 'Folder',
        items: [
          { id: 'local', title: 'Localhost', url: 'http://localhost:3000', iconType: 'auto' },
          { id: 'widget', kind: 'widget', widgetType: 'clock', w: 99, h: -1 }
        ]
      }],
      runtime: {
        siteIcons: {
          version: 1,
          records: {
            'example.com': { source: 'https://www.google.com/s2/favicons?domain=example.com' }
          }
        }
      }
    });

    assert.equal(normalized.version, LEGACY_CONFIG_VERSION);
    assert.equal(normalized.sync.provider, 'webdav');
    assert.equal(normalized.sync.password, 'secret');
    assert.equal(normalized.ai.apiKey, 'api-secret');
    assert.equal(normalized.ai.maxHistory, 6);
    assert.equal(normalized.theme.showSidebar, false);
    assert.equal(normalized.theme.sidebarPos, 'top');
    assert.equal(normalized.layout[0].items[0].iconType, 'text');
    assert.equal(normalized.layout[0].items[1].kind, 'widget');
    assert.equal(normalized.layout[0].items[1].w, 16);
    assert.equal(normalized.layout[0].items[1].h, 1);
    assert.equal(normalized.runtime.siteIcons.records['example.com'].cacheMode, 'miss');
    assert.equal(normalized.runtime.siteIcons.records['example.com'].provider, 'google_s2');

    const repairedSync = normalizeConfig({ sync: { provider: 'invalid', intervalMinutes: 0 } });
    assert.equal(repairedSync.sync.provider, 'webdav');
    assert.equal(repairedSync.sync.intervalMinutes, 1);
  `);
});

test('P1 supports fixed-unit grids and persists canvas layout bridge fields', async () => {
  const grid = await read('src/features/home/components/MainGrid.vue');
  const normalize = await read('src/core/config/normalize.ts');
  const metrics = await read('src/core/tiles/gridMetrics.ts');
  const menu = await read('src/features/context-menu/components/ContextMenu.vue');
  const menuPanel = await read('src/features/context-menu/components/ContextMenuPanel.vue');
  const layoutActions = await read('src/stores/config/layoutActions.ts');

  assert.match(grid, /mixedColumns\(sizes, metrics\.cols\)/);
  assert.match(grid, /startFlowResize/);
  assert.doesNotMatch(grid, /v-for="lane in lanes/);
  assert.match(grid, /gridTemplateColumns: `repeat\(\$\{cols\}, \$\{metrics\.unit\}px\)`/);
  assert.match(grid, /gridColumnStart: placement\.x \+ 1/);
  assert.match(grid, /startCanvasGesture/);
  assert.match(grid, /toggleCanvasLayout/);
  assert.match(grid, /recordCanvasHistory/);
  assert.match(grid, /undoCanvasLayout/);
  assert.match(grid, /handleCanvasTileKeydown/);
  assert.match(grid, /canvas-mobile-toolbar/);
  assert.match(grid, /getCanvasSizeRules/);
  assert.match(grid, /sizeRules: getCanvasSizeRules/);
  assert.match(grid, /:placement="getTileRenderPlacement\(group, item\)"/);
  assert.match(grid, /resolveTileDefinition/);
  assert.match(grid, /canvas-profile-manager/);
  assert.match(grid, /setCanvasProfileOverride/);
  assert.match(grid, /copyDesktopToCanvasProfile/);
  assert.match(grid, /resetCanvasProfile/);
  assert.match(grid, /getCanvasProfileDiffCount/);
  assert.match(menu, /sizeEditor/);
  assert.match(menu, /resolveTileDefinition/);
  assert.match(menuPanel, /sizeEditor/);
  assert.match(layoutActions, /normalizeRequestedTileSize/);
  assert.doesNotMatch(menuPanel, /emit\('resize', 4, 2\)/);
  assert.match(normalize, /normalizeTileLayouts/);
  assert.match(normalize, /normalizeWorkspaceLayout/);
  assert.match(metrics, /MAX_TILE_SPAN = 16/);

  await runBundledTypeScript('p1-fixed-grid-and-canvas-layout', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {getGridMetrics, measureTilePixels} from '../../../src/core/tiles/gridMetrics.ts';

    const config = normalizeConfig({
      layout: [{
        id: 'canvas-group',
        title: 'Canvas',
        icon: 'SquaresFour',
        workspaceLayout: {
          mode: 'canvas',
          profiles: {
            desktop: {unit: 100, gap: 12, minCols: 4, maxCols: 12},
          },
        },
        items: [{
          id: 'large-site',
          kind: 'site',
          title: 'Large',
          url: 'https://example.com',
          w: 9,
          h: 9,
          layouts: {
            desktop: {x: 1, y: 2, w: 9, h: 9},
            mobile: {x: 0, y: 0, w: 3, h: 6},
          },
        }],
      }],
    });

    const group = config.layout[0];
    assert.equal(group.workspaceLayout?.mode, 'canvas');
    assert.equal(group.items[0].w, 9);
    assert.deepEqual(group.items[0].layouts?.desktop, {x: 1, y: 2, w: 9, h: 9});
    assert.deepEqual(group.items[0].layouts?.mobile, {x: 0, y: 0, w: 3, h: 6});

    const desktop = getGridMetrics(1300, 'desktop', group.workspaceLayout);
    assert.deepEqual(desktop, {profile: 'desktop', unit: 100, gap: 12, cols: 11});
    assert.deepEqual(measureTilePixels(3, 4, desktop), {width: 324, height: 436});

    const mobile = getGridMetrics(360, 'mobile', group.workspaceLayout, 4);
    assert.equal(mobile.cols, 4);
  `);
});

test('config import validation rejects non-config JSON before normalize', async () => {
  await runBundledTypeScript('config-import-validation', `
    import assert from 'node:assert/strict';
    import {
      createImportValidationMessages,
      validateImportedConfig,
    } from '../../../src/core/config/validate.ts';

    const invalid = validateImportedConfig({ random: true });
    assert.equal(invalid.ok, false);
    assert.match(invalid.errors[0], /未检测到 VoidTab 配置字段/);

    const valid = validateImportedConfig({
      version: 'legacy',
      sync: { provider: 'bad', password: 'secret' },
      ai: { apiKey: 'ai-key' },
      runtime: { auth: { jwtToken: 'jwt-token' } },
      layout: [{
        id: 'g1',
        title: 'Group',
        icon: 'Folder',
        items: [
          { id: 's1', title: 'Site', url: 'https://example.com' },
          { id: 'w1', kind: 'widget', widgetType: 'clock' }
        ]
      }]
    });

    assert.equal(valid.ok, true);
    assert.equal(valid.summary.groupCount, 1);
    assert.equal(valid.summary.siteCount, 1);
    assert.equal(valid.summary.widgetCount, 1);
    assert.deepEqual(valid.summary.sensitiveFields, ['WebDAV 密码', 'AI Key', '临时 Token']);
    assert.ok(valid.warnings.some((item) => item.includes('sync.provider')));
    assert.ok(createImportValidationMessages(valid).some((item) => item.includes('schema 检查')));

    const malformed = validateImportedConfig({
      sync: { provider: 'webdav', url: 42, intervalMinutes: 'soon' },
      theme: { siteCard: [] },
      ai: { temperature: 'hot' },
      runtime: { auth: [] },
      searchEngines: [{ id: 1, name: 'Broken', url: 2, icon: 'Globe' }],
      layout: [{
        id: 1,
        title: 2,
        icon: 'Folder',
        items: [
          { id: 'bad-site', kind: 'site', url: 42 },
          { id: 'bad-widget', kind: 'widget', widgetType: 7, w: 'wide' }
        ]
      }]
    });

    assert.equal(malformed.ok, true);
    assert.ok(malformed.warnings.some((item) => item.includes('sync.url')));
    assert.ok(malformed.warnings.some((item) => item.includes('theme.siteCard')));
    assert.ok(malformed.warnings.some((item) => item.includes('runtime.auth')));
    assert.ok(malformed.warnings.some((item) => item.includes('searchEngines[0].url')));
    assert.ok(malformed.warnings.some((item) => item.includes('layout[0].items[1].widgetType')));

    const hardInvalid = validateImportedConfig({ layout: [{ items: {} }] });
    assert.equal(hardInvalid.ok, false);
    assert.ok(hardInvalid.errors.some((item) => item.includes('layout[0].items')));
  `);
});

test('bookmark folders round-trip through HTML and the browser API without duplicating sites', async () => {
  await runBundledTypeScript('bookmark-folder-roundtrip', `
    import assert from 'node:assert/strict';
    import {parse} from 'parse5';

    // Use the HTML5 parser bundled with web-ext for the DOM operations used by the importer.
    const textOf = node => node.value || (node.childNodes || []).map(textOf).join('');
    const element = node => ({
      tagName: (node.tagName || '').toUpperCase(),
      children: (node.childNodes || []).filter(child => child.tagName).map(element),
      get textContent() {return textOf(node)},
      hasAttribute: name => node.attrs.some(attr => attr.name === name.toLowerCase()),
      getAttribute: name => node.attrs.find(attr => attr.name === name)?.value,
    });
    const bar = {id: '1', title: '书签栏', children: []};
    const nodes = new Map([[bar.id, bar]]);
    const previous = {chrome: globalThis.chrome, DOMParser: globalThis.DOMParser};
    globalThis.DOMParser = class {
      parseFromString(html) {return {body: element(parse(html))}}
    };
    globalThis.chrome = {
      runtime: {},
      bookmarks: {
        getTree: cb => cb([{id: '0', children: [structuredClone(bar)]}]),
        getChildren: (id, cb) => cb(structuredClone(nodes.get(id).children)),
        create(details, cb) {
          const node = {id: String(nodes.size + 1), ...details};
          if (!details.url) node.children = [];
          nodes.get(details.parentId).children.push(node);
          nodes.set(node.id, node);
          cb({...node});
        },
      },
    };
    try {
      const {createBookmarkActions} = await import('../../../src/stores/config/bookmarkActions.ts');
      const {exportBookmarksToHtml} = await import('../../../src/core/bookmarks/export.ts');
      const {readBrowserBookmarkGroups, writeGroupsToBrowser} =
        await import('../../../src/core/bookmarks/browserBookmarks.ts');
      const {parseBookmarkContent} = await import('../../../src/shared/utils/bookmarkImporter.ts');
      const {createWorkspace, createSiteTile} = await import('../../../src/core/tiles/tileAccess.ts');
      const layout = [createWorkspace({
        id: 'main', title: '常用',
        folders: [{id: 'a', title: '日常 & 邮件'}, {id: 'b', title: '工作'}, {id: 'c', title: '空文件夹'}],
        tiles: [
          createSiteTile({id: 'home', title: '首页', url: 'https://home.test'}),
          createSiteTile({id: 'mail', folderId: 'a', title: '<邮件>', url: 'https://mail.test/?a=1&b=2', remark: '备注 & 说明'}),
          createSiteTile({id: 'work', folderId: 'b', title: '工作站点', url: 'https://work.test'}),
        ],
      })];
      const actions = layout => createBookmarkActions({value: {layout}}, async () => {});
      const verify = restored => {
        assert.equal(restored.length, 1);
        const [group] = restored;
        assert.equal(group.title, '常用');
        assert.deepEqual(group.folders.map(f => f.title), ['日常 & 邮件', '工作', '空文件夹']);
        assert.equal(group.tiles.length, 3);
        assert.equal(group.tiles[0].folderId, undefined);
        assert.equal(group.tiles[1].folderId, group.folders[0].id);
        assert.equal(group.tiles[1].title, '<邮件>');
        assert.equal(group.tiles[1].url, 'https://mail.test/?a=1&b=2');
        assert.equal(group.tiles[2].folderId, group.folders[1].id);
      };

      const html = exportBookmarksToHtml({layout});
      assert.match(html, /&lt;邮件&gt;/);
      assert.equal(parseBookmarkContent(html).totalCount, 3);
      const fromHtml = [];
      const importer = actions(fromHtml);
      assert.equal(importer.importBookmarks(html).count, 3);
      verify(fromHtml);
      assert.equal(fromHtml[0].tiles[1].remark, '备注 & 说明');
      assert.equal(importer.importBookmarks(html).skippedExisting, 3);
      assert.equal(fromHtml.length, 1);
      const original = '<DL><DT><H3>平铺</H3><DL><DT><A HREF="https://old.test">旧站</A></DL></DL>';
      assert.equal(importer.importBookmarks(original).count, 1);
      assert.equal(fromHtml[1].folders, undefined);
      const deep = '<DL><DT><H3 PERSONAL_TOOLBAR_FOLDER="true">栏</H3><DL><DT><H3>开发</H3><DL>' +
        '<DT><H3>库</H3><DL><DT><H3>文档</H3><DL><DT><A HREF="https://doc.test">文档</A></DL></DL></DL></DL></DL>';
      assert.equal(importer.importBookmarks(deep).count, 1);
      assert.equal(fromHtml[2].title, '开发');
      assert.equal(fromHtml[2].folders[0].title, '库 / 文档');

      const snapshot = actions(layout).collectBookmarkGroupsForBrowser();
      assert.deepEqual(await writeGroupsToBrowser(snapshot), {addedBookmarks: 3, createdFolders: 5, skipped: 0});
      assert.deepEqual(await writeGroupsToBrowser(snapshot), {addedBookmarks: 0, createdFolders: 0, skipped: 3});
      const browserGroups = await readBrowserBookmarkGroups();
      const fromBrowser = [];
      const merger = actions(fromBrowser);
      assert.equal(merger.mergeBrowserBookmarkGroups(browserGroups).added, 3);
      verify(fromBrowser);
      assert.equal(merger.mergeBrowserBookmarkGroups(await readBrowserBookmarkGroups()).skipped, 3);
      const extra = {title: '补充', url: 'https://extra.test', folderId: 'new-id'};
      const update = [{title: '常用', items: [extra], folders: [{id: 'new-id', title: '工作'}]}];
      assert.equal(merger.mergeBrowserBookmarkGroups(update).mergedGroups, 1);
      assert.equal(fromBrowser[0].folders.length, 3);
      assert.equal(fromBrowser[0].tiles.at(-1).folderId, fromBrowser[0].folders[1].id);
    } finally {
      Object.assign(globalThis, previous);
    }
  `);
});

test('bookmark HTML import dedupe skips existing and in-file duplicate URLs', async () => {
  await runBundledTypeScript('bookmark-import-dedup', `
    import assert from 'node:assert/strict';
    import {
      createBookmarkUrlKey,
      dedupeImportedBookmarkGroups,
    } from '../../../src/shared/utils/bookmarkImportDedup.ts';

    assert.equal(createBookmarkUrlKey('https://EXAMPLE.com/path/#hash'), 'https://example.com/path');

    const existing = [{
      id: 'existing-group',
      title: 'Existing',
      icon: 'Folder',
      tiles: [{ id: 'existing-site', tileType: 'site', title: 'Example', url: 'https://example.com/path' }]
    }];

    const incoming = [{
      id: 'import-group',
      title: 'Import',
      icon: 'Folder',
      items: [
        { id: 'same-existing', title: 'Same existing', url: 'https://example.com/path#other' },
        { id: 'fresh', title: 'Fresh', url: 'https://fresh.example.com/' },
        { id: 'same-file', title: 'Same file', url: 'https://fresh.example.com/#again' },
        { id: 'empty', title: 'Empty', url: '' }
      ]
    }];

    const result = dedupeImportedBookmarkGroups(incoming, existing);
    assert.equal(result.importedCount, 1);
    assert.equal(result.groups.length, 1);
    assert.equal(result.groups[0].items[0].id, 'fresh');
    assert.equal(result.duplicateStats.skippedExisting, 1);
    assert.equal(result.duplicateStats.skippedWithinFile, 1);
    assert.equal(result.duplicateStats.skippedInvalid, 1);
  `);
});

test('sidebar visibility setting is normalized and wired through layout components', async () => {
  const types = await read('src/core/config/types.ts');
  const defaults = await read('src/core/config/default.ts');
  const app = await read('src/App.vue');
  const home = await read('src/features/home/components/HomeMain.vue');
  const sidebar = await read('src/features/navigation/components/SideBar.vue');
  const actions = await read('src/features/navigation/components/TopActions.vue');
  const layoutTab = await read('src/features/settings/components/tabs/LayoutTab.vue');

  assert.match(types, /showSidebar: boolean/);
  assert.match(defaults, /showSidebar:\s*true/);
  assert.match(defaults, /version:\s*15/);
  await runBundledTypeScript('sidebar-visibility', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    for (const flag of [true, false, 'true', 'false', undefined, null]) {
      assert.equal(normalizeConfig({theme:{showSidebar:flag}}).theme.showSidebar, flag !== false && flag !== 'false');
    }
  `);
  assert.match(app, /showSidebarNav/);
  assert.match(app, /:show="!isFocusMode && showSidebarNav"/);
  assert.match(home, /showSidebar: boolean/);
  assert.match(home, /props\.showSidebar/);
  assert.match(sidebar, /shouldRenderSidebar/);
  assert.match(actions, /showSidebar: boolean/);
  assert.match(layoutTab, /显示分组栏/);
  assert.match(layoutTab, /v-model="store\.config\.theme\.showSidebar"/);
});

test('site entry normalizes bare hosts, flags invalid lines and keeps one occurrence per URL', async () => {
  await runBundledTypeScript('site-entry', `
    import assert from 'node:assert/strict';
    import {normalizeShortcutUrl,parseShortcutList} from '../../../src/shared/ui/dialogs/siteDraft.ts';
    assert.equal(normalizeShortcutUrl('localhost:3333/path'),'https://localhost:3333/path');
    assert.equal(normalizeShortcutUrl('http://intranet:80/'),'http://intranet/');
    assert.equal(normalizeShortcutUrl('javascript:alert(1)'),'');
    assert.equal(normalizeShortcutUrl('chrome://extensions/'),'chrome://extensions/');
    const result=parseShortcutList(['github.com My Projects','https://github.com/ duplicate','', '192.168.0.3', 'bad://url','www.example.com'].join(String.fromCharCode(10)));
    assert.deepEqual(result.errors,[5]);
    assert.deepEqual(result.sites.map(s=>s.title),['My Projects','192.168.0.3','Example']);
  `);
});

test('home grid applies live spacing across new, classic and canvas profiles', async () => {
  await runBundledTypeScript('modern-grid', `
    import assert from 'node:assert/strict';
    import {getFlowGridMetrics, getGridMetrics, cloneDefaultWorkspaceLayout, measureTilePixels} from '../../../src/core/tiles/gridMetrics.ts';
    import {iconDensityPresets as appearanceDensities} from '../../../src/core/theme/densityPresets.ts';
    const modern = {homeStyle:'modern',...appearanceDensities.normal};
    const pitch = x => x.unit + x.gap;
    for(const [width,cols,step] of [[1100,11,96],[1240,12,99],[1328,13,101],[1880,16,115],[2000,16,118]]) {
      const m = getFlowGridMetrics(width, 'desktop', modern);
      assert.equal(m.cols, cols);
      assert.equal(pitch(m), step);
    }
    assert.equal(getFlowGridMetrics(358,'mobile',modern).cols,4);
    assert.equal(pitch(getFlowGridMetrics(1184,'desktop',{...modern,...appearanceDensities.compact,density:'compact'})),83);
    for (const w of [260,300,358,684,728,983,984,1184,1890]) {
      for(const gap of [0,12,14,16,24,30,48]) {
        const m = getFlowGridMetrics(w,'desktop',{...modern,gap});
        assert.ok(m.gap >= gap && m.gap <= 60);
        if (w < 560) assert.equal(m.gap, gap);
        else assert.equal(pitch(m)-gap, pitch(getFlowGridMetrics(w,'desktop',{...modern,gap:0})));
        assert.ok(measureTilePixels(m.cols,1,m).width <= w);
        assert.deepEqual(getFlowGridMetrics(w,'desktop',{...modern,homeStyle:'classic',gap}),m);
      }
    }
    const canvas = cloneDefaultWorkspaceLayout();
    canvas.mode = 'canvas';
    canvas.profiles.desktop.gap = 35;
    assert.equal(getGridMetrics(1184,'desktop',canvas).gap,35);
  `);
});

test('wide flow grids use space for names, widgets and up to 16 stable columns', async () => {
  await runBundledTypeScript('responsive-grid', `
    import assert from 'node:assert/strict';
    import {getFlowGridMetrics, measureTilePixels, resolveLayoutProfileId} from '../../../src/core/tiles/gridMetrics.ts';
    for (const homeStyle of ['modern', 'classic']) {
      const theme = {homeStyle, iconSize:50, iconTextSize:13, gap:10};
      const wide = getFlowGridMetrics(2000, 'desktop', theme);
      assert.deepEqual(wide, {cols:16, unit:92, gap:20, profile:'desktop'});
      assert.ok(wide.unit > getFlowGridMetrics(1050, 'tablet', theme).unit);
      assert.equal((wide.cols-1)*(wide.unit+wide.gap)+theme.iconSize,1730);
      for (const density of ['compact','normal']) {
        let last = 0;
        for (let width=720; width<=2200; width++) {
          const m = getFlowGridMetrics(width, 'desktop', {...theme,density});
          assert.ok(m.cols >= last && measureTilePixels(m.cols,1,m).width <= width);
          last = m.cols;
        }
      }
      for (const width of [190,222,270,288,358,488,559,560,768,832,1050,1174,1330,1728,2000]) {
        for (const iconSize of [44,50,60,96]) for (const gap of [6,10,16,48,60]) {
          const m = getFlowGridMetrics(width, resolveLayoutProfileId(width, width < 768), {...theme,iconSize,gap});
          assert.ok(m.gap >= gap && m.gap <= 60);
          assert.ok(m.unit >= iconSize);
          assert.ok(m.cols >= 1 && m.cols <= (width < 560 ? 4 : 16));
          assert.ok(measureTilePixels(m.cols,1,m).width <= width);
        }
      }
    }
  `);
});

test('independent flow controls preserve automatic values, widget dimensions and narrow window fallback', async () => {
  await runBundledTypeScript('flow-controls', `
    import assert from 'node:assert/strict';
    import {getFlowGridMetrics, normalizeFlowGrid, measureTilePixels} from '../../../src/core/tiles/gridMetrics.ts';
    const theme = {iconSize:50, iconTextSize:13, gap:10, gridMaxWidth:2000};
    const layout = (options, w=1920) => getFlowGridMetrics(w, 'desktop', theme, options);
    const auto = layout({});
    assert.deepEqual(layout(undefined), auto);
    const x = layout({columnGap:32});
    assert.equal(x.gap,32);
    assert.equal(x.rowGap,auto.gap);
    const y = layout({rowGap:0});
    assert.deepEqual(y,{...auto,rowGap:0});
    const custom = layout({columnGap:36,rowGap:12,columns:9});
    assert.equal(custom.cols,9);
    assert.deepEqual(measureTilePixels(2,3,custom),{width:custom.unit*2+36,height:custom.unit*3+24});
    const fit = layout({columns:10,width:1100});
    assert.equal(fit.cols,10);
    assert.equal(Math.round(measureTilePixels(fit.cols,1,fit).width),1100);
    assert.equal(layout({columns:20},2560).cols,20);
    assert.deepEqual(normalizeFlowGrid({columns:50,rowGap:-5,columnGap:0,width:Infinity,other:2}), {columns:24,rowGap:0,columnGap:0});
    for (const n of [1,4,10,16,24]) for (const gap of [undefined,0,12,96]) {
      const prefs = {columns:n, columnGap:gap, rowGap:28, width:1800};
      for (const width of [190,240,320,360,550,820,1400,1920,2560]) {
        const m = layout(prefs,width);
        assert.ok(m.cols >= 1 && m.cols <= n);
        assert.ok(m.unit >= theme.iconSize && m.gap >= 0);
        assert.equal(m.rowGap ?? m.gap,28);
        if(gap!=null) assert.equal(m.gap,gap);
        assert.ok(measureTilePixels(m.cols,1,m).width <= Math.min(width,1800)+1e-6);
      }
      assert.equal(prefs.columns,n);
    }
  `);
});

test('flow layout settings round trip without changing stored canvas coordinates or legacy sync state', async () => {
  await runBundledTypeScript('flow-config', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {hashConfig} from '../../../src/core/sync/hash.ts';
    const base = normalizeConfigV6(migrateV5ToV6(normalizeConfig(defaultConfig),{deviceId:'grid',migratedAt:1}).config);
    base.layout[0].workspaceLayout.mode = 'canvas';
    const next = structuredClone(base);
    delete base.theme.flowGrid;
    assert.equal(hashConfig(base),hashConfig(next));
    const prefs = {columnGap:0,rowGap:42,columns:9,width:1160,align:'right'};
    next.theme.flowGrid = prefs;
    const saved = normalizeConfigV6(JSON.parse(JSON.stringify(next)));
    assert.deepEqual(saved.theme.flowGrid,prefs);
    assert.deepEqual(saved.layout, base.layout);
    assert.notEqual(hashConfig(base),hashConfig(saved));
    saved.theme.flowGrid = {};
    assert.equal(hashConfig(saved),hashConfig(base));
  `);
});

test('new installs start with six brands and legacy users keep their layout and preferences', async () => {
  await runBundledTypeScript('modern-defaults', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {getSiteBrandPreset} from '../../../src/shared/utils/brandIcons.ts';
    import {hashConfig} from '../../../src/core/sync/hash.ts';
    const migrate = v => normalizeConfigV6(migrateV5ToV6(normalizeConfig(v),{deviceId:'home',migratedAt:1}).config);
    const home = migrate(defaultConfig);
    assert.equal(home.theme.homeStyle,'modern');
    assert.equal(home.theme.sidebarWidth,54);
    assert.equal(home.theme.wheelSwitch,true);
    const adjusted = migrate({...defaultConfig,theme:{...defaultConfig.theme,sidebarWidth:66,sidebarOpacity:65,wheelSwitch:false,sidebarAutoHide:true,sidebarIconsOnly:true,rememberGroup:true}});
    for(const key of ['sidebarAutoHide','sidebarIconsOnly','rememberGroup']) assert.equal(adjusted.theme[key],true);
    assert.equal(adjusted.theme.sidebarWidth,66);
    assert.equal(adjusted.theme.sidebarOpacity,65);
    assert.equal(adjusted.theme.wheelSwitch,false);
    assert.equal(home.theme.centerNav,true);
    assert.equal(home.layout.length,1);
    assert.equal(home.layout[0].tiles.length,6);
    for (const t of home.layout[0].tiles) {
      assert.equal(t.tileType,'site');
      assert.equal(t.iconType,'auto');
      assert.ok(getSiteBrandPreset(t)?.svg,t.title);
    }
    const old = structuredClone(defaultConfig);
    delete old.theme.homeStyle;
    delete old.theme.centerNav;
    delete old.theme.homeBackground;
    Object.assign(old.theme,{sidebarPos:'right',showWidgetName:false,showIconName:false,techFont:false,accent:'#5D4A63'});
    Object.assign(old.layout[0].items[0], {iconType:'text',iconValue:'自选'});
    const previous = migrate(old);
    assert.equal(previous.theme.homeStyle,'classic');
    assert.equal(previous.layout[0].tiles[0].iconValue,'自选');
    assert.equal(getSiteBrandPreset(previous.layout[0].tiles[0]),null);
    const canonical = structuredClone(previous);
    delete canonical.theme.homeStyle;
    assert.equal(normalizeConfigV6(canonical).theme.homeStyle,'classic');
    for(const position of ['center','left','right','top','bottom']) {
      const snapshot = structuredClone(previous);
      Object.assign(snapshot.theme,{homeStyle:'modern',centerNav:position==='center',homeBackground:'mist'});
      if(position!=='center')snapshot.theme.sidebarPos=position;
      const saved=normalizeConfigV6(snapshot);
      assert.equal(saved.theme.centerNav ? 'center' : saved.theme.sidebarPos, position);
      assert.equal(saved.theme.homeBackground,'mist');
      assert.equal(saved.theme.showWidgetName,false);
      assert.equal(saved.theme.showIconName,false);
      assert.equal(saved.theme.accent,'#5D4A63');
      assert.deepEqual(saved.layout,previous.layout);
      assert.notEqual(hashConfig(saved),hashConfig(previous));
    }
  `);
});

test('short rows follow the group header or the user alignment and square shortcuts scale down together', async () => {
  await runBundledTypeScript('align-shortcuts', `
    import assert from 'node:assert/strict';
    import {normalizeFlowGrid,resolveGridAlignment,shortcutSize} from '../../../src/core/tiles/gridMetrics.ts';
    import {fitSize} from '../../../src/core/tiles/mixedGrid.ts';
    assert.equal(resolveGridAlignment(undefined,true),'left');
    assert.equal(resolveGridAlignment({},false),'center');
    assert.deepEqual(normalizeFlowGrid({columnGap:'0',rowGap:'27',columns:'11',width:' '}),{columnGap:0,rowGap:27,columns:11});
    assert.deepEqual(normalizeFlowGrid({align:'invalid',columns:7}),{columns:7});
    for(const align of ['left','right','center']){
      for(const grouped of [true,false]) assert.equal(resolveGridAlignment(normalizeFlowGrid({align}),grouped),align);
    }
    assert.deepEqual(shortcutSize({w:99,h:99}),{w:4,h:3});
    assert.equal(shortcutSize({w:NaN,h:2}),undefined);
    const size = shortcutSize({w:3,h:3});
    for (const cols of [1,2,3,8,16]){
      assert.deepEqual(fitSize(size,cols),{w:Math.min(3,cols),h:Math.min(3,cols)});
    }
    assert.deepEqual(fitSize({w:1,h:2},1),{w:1,h:2});
    assert.deepEqual(fitSize({w:4,h:2},3),{w:3,h:2});
  `,{'.vue':'empty'});
});

test('icon density settings update concrete layout parameters', async () => {
  const iconTab = await read('src/features/settings/components/tabs/IconTab.vue');
  const appearance = await read('src/features/settings/components/tabs/AppearanceTab.vue');
  for (const source of [iconTab,appearance]) assert.match(source, /<DensityPicker/);
  assert.doesNotMatch(iconTab, /store\.config\.theme\.density\s*=\s*val/);

  await runBundledTypeScript('icon-density-presets', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {applyIconDensityPreset} from '../../../src/core/theme/densityPresets.ts';

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const config = clone(defaultConfig);

    const theme = config.theme;
    assert.equal(theme.iconSize,60);
    theme.flowGrid={columns:8,width:1060,columnGap:25,rowGap:30,align:'right'};
    theme.showWidgetName=false;
    for (const [density,size,radius,gap,text] of [['compact',50,14,12,12],['normal',60,17,16,13],['comfortable',72,20,22,14]]) {
      applyIconDensityPreset(theme,density);
      assert.equal(theme.density,density);
      assert.deepEqual([theme.iconSize,theme.radius,theme.gap,theme.iconTextSize],[size,radius,gap,text]);
      assert.equal(theme.showIconName,true);
      assert.equal(theme.showWidgetName,false);
      assert.deepEqual(theme.flowGrid,{columns:8,width:1060,align:'right'});
    }
  `);
});

test('view templates never replace user groups or sites', async () => {
  const templates = await read('src/core/templates/presets.ts');
  const tab = await read('src/features/settings/components/tabs/TemplateTab.vue');

  assert.doesNotMatch(templates, /applyTemplateStarterLayout/);
  assert.doesNotMatch(templates, /starterLayoutId/);
  assert.match(tab, /applyTemplatePreset/);
  assert.doesNotMatch(tab, /使用初始布局|替换并应用|会被替换|初始布局/);
  assert.doesNotMatch(templates, /历史常规|旧版默认|旧默认/);
  assert.match(templates, /单组浏览/);

  await runBundledTypeScript('view-template-preserves-layout', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {phosphorIconMap} from '../../../src/shared/icons/phosphorIconMap.ts';
    import {applyTemplatePreset, buildTemplateLayout, templatePresets} from '../../../src/core/templates/presets.ts';

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const config = clone(defaultConfig);
    config.layout.push({
      id: 'user-group',
      title: '用户自己的分组',
      icon: 'Folder',
      items: [{
        id: 'user-site',
        kind: 'site',
        title: '用户网站',
        url: 'https://example.com',
        iconType: 'auto',
        remark: '不要被模板覆盖',
      }],
    });

    const layoutRef = config.layout;
    const beforeLayout = clone(config.layout);

    const ids = templatePresets.map((item) => item.id);
    assert.ok(ids.includes('regular'));
    assert.ok(ids.includes('compact'));
    assert.ok(ids.includes('classic'));
    assert.ok(templatePresets.every((item) => !('groups' in item)));
    assert.ok(templatePresets.every((item) => !('starterLayoutId' in item)));
    const registeredGroupIcons = new Set(Object.keys(phosphorIconMap));
    for (const starterId of ['minimal', 'clean', 'office', 'developer', 'legacy']) {
      for (const group of buildTemplateLayout(starterId)) {
        assert.ok(registeredGroupIcons.has(group.icon), starterId + ' uses unregistered icon ' + group.icon);
      }
    }

    for (const id of ids) {
      applyTemplatePreset(config, id);
      assert.equal(config.layout, layoutRef);
      assert.deepEqual(config.layout, beforeLayout);
    }

    const legacyLayout = buildTemplateLayout('legacy');
    assert.deepEqual(legacyLayout.map((group) => group.title), ['常用工具', '游戏', 'AI']);
    assert.equal(legacyLayout[1].items.length, 8);
    assert.equal(legacyLayout[2].items.length, 15);

    applyTemplatePreset(config, 'firefox');
    assert.equal(config.theme.siteLayoutMode, 'card');
    assert.equal(config.theme.showSidebar, false);
    assert.equal(config.theme.siteCard.w, 1);
    assert.equal(config.theme.siteCard.h, 1);

    applyTemplatePreset(config, 'compact');
    assert.equal(config.layout, layoutRef);
    assert.deepEqual(config.layout, beforeLayout);
    assert.equal(config.theme.density, 'compact');
    assert.equal(config.theme.iconSize, 50);

    applyTemplatePreset(config, 'regular');
    assert.equal(config.layout, layoutRef);
    assert.deepEqual(config.layout, beforeLayout);
    assert.equal(config.theme.density, 'normal');
    assert.equal(config.theme.iconSize, 60);
  `);
});

test('template cards and wallpaper media keep resource use bounded', async () => {
  const tab = await read('src/features/settings/components/tabs/TemplateTab.vue');
  const layer = await read('src/app/shell/WallpaperLayer.vue');
  const storage = await read('src/core/wallpaper/storage.ts');

  assert.match(tab, /class="template-grid"/);
  assert.match(tab, /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(tab, /'--preview-accent': 'var\(--accent-color\)'/);
  assert.match(tab, /'--preview-accent-rgb': 'var\(--accent-color-rgb\)'/);

  assert.match(storage, /REMOTE_IMAGE_MAX_BYTES/);
  assert.match(storage, /REMOTE_IMAGE_MAX_ENTRIES/);
  assert.match(storage, /getCachedRemoteImage/);
  assert.match(storage, /cacheRemoteImage/);
  assert.doesNotMatch(storage, /cacheRemoteVideo/);
  assert.match(layer, /isRemoteHttpImage/);
  assert.match(layer, /fetchRemoteImageToCache/);
  assert.match(layer, /document\.addEventListener\('visibilitychange', syncVideoPlayback\)/);
  assert.match(layer, /document\.hidden/);
  assert.match(layer, /preload="metadata"/);
});

test('memo notes normalize legacy data and preserve an explicit empty list', async () => {
  const widget = await read('src/features/widgets/builtins/terminal-buffer/TerminalWidget.vue');
  const modal = await read('src/features/widgets/builtins/terminal-buffer/TerminalModal.vue');
  const registry = await read('src/core/registry/widgets.ts');

  assert.match(registry, /label:\s*'备忘录'/);
  assert.match(widget, /getMemoExcerpt/);
  assert.match(modal, /saveMemoNote/);
  assert.match(modal, /filteredNotes/);
  assert.match(modal, /@contextmenu\.prevent="openNoteContextMenu/);
  assert.match(modal, /startRenameCategory/);
  assert.match(modal, /deleteConfirmedCategory/);

  await runBundledTypeScript('memo-note-normalization', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';

    const cleared = normalizeConfig({
      runtime: {
        terminal_buffer: {
          buffer: 'stale legacy buffer',
          theme: 'retro',
          notes: [],
        },
      },
    });
    assert.deepEqual(cleared.runtime.terminal_buffer.notes, []);

    const migratedCommands = normalizeConfig({
      runtime: {
        terminal_buffer: {
          buffer: '',
          theme: 'standard',
          commands: [{
            id: 'legacy-build',
            title: 'Build',
            command: 'npm run build',
            description: 'legacy command memo',
            category: 'dev',
            createdAt: 1,
            updatedAt: 2,
          }],
        },
      },
    });
    assert.equal(migratedCommands.runtime.terminal_buffer.notes.length, 1);
    assert.equal(migratedCommands.runtime.terminal_buffer.notes[0].content, 'npm run build');
    assert.equal(migratedCommands.runtime.terminal_buffer.notes[0].summary, 'legacy command memo');
    assert.equal(migratedCommands.runtime.terminal_buffer.notes[0].category, 'work');

    const migratedBuffer = normalizeConfig({
      runtime: {terminal_buffer: {buffer: '# old note', theme: 'retro'}},
    });
    assert.equal(migratedBuffer.runtime.terminal_buffer.notes.length, 1);
    assert.equal(migratedBuffer.runtime.terminal_buffer.notes[0].content, '# old note');

    const customTags = normalizeConfig({
      runtime: {
        terminal_buffer: {
          buffer: '',
          theme: 'standard',
          categories: [{id: 'client', label: '客户'}],
          notes: [{
            id: 'client-note',
            title: '回访',
            content: '确认需求',
            category: 'client',
            createdAt: 1,
            updatedAt: 1,
          }],
        },
      },
    });
    assert.deepEqual(customTags.runtime.terminal_buffer.categories, [{id: 'client', label: '客户'}]);
    assert.equal(customTags.runtime.terminal_buffer.notes[0].category, 'client');
  `);
});

test('runtime config normalizes dirty extension storage before schema validation', async () => {
  await runBundledTypeScript('runtime-dirty-extension-storage', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {validateConfigForSave} from '../../../src/core/config/validate.ts';

    const normalized = normalizeConfig({
      runtime: {
        cron: 'legacy-bad-cron',
        auth: {jwtToken: 123},
        terminal: {
          history: 'npm run build',
          theme: 'retro',
          isOpen: 'yes',
        },
        siteState: [],
        widgets: [],
        widgetState: [],
        photo: [],
        siteList: {groups: null, widgets: null},
      },
    });

    const result = validateConfigForSave(normalized);
    assert.equal(result.ok, true, result.errors.join('; '));
    assert.deepEqual(normalized.runtime.terminal.history, []);
    assert.equal(normalized.runtime.terminal.theme, 'dark');
    assert.equal(normalized.runtime.terminal.isOpen, false);
    assert.equal(normalized.runtime.auth.jwtToken, '');
    assert.ok(normalized.runtime.cron.expr);
    assert.ok(normalized.runtime.siteList.groups.default_group);
    assert.deepEqual(normalized.runtime.photo.widgets, {});
    assert.deepEqual(normalized.runtime.widgetState, {});
    if (!normalized.runtime.tileGrants) throw new Error('missing tileGrants');
    assert.deepEqual(normalized.runtime.tileGrants.grants, {});
    assert.deepEqual(normalized.runtime.tileGrants.revoked, {});
  `);
});

test('sensitive config helpers encrypt local secrets and keep sync payload clean', async () => {
  await runBundledTypeScript('sensitive-config', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {
      ENCRYPTED_VALUE_PREFIX,
      mergeLocalSensitiveFields,
      openSensitiveConfigFromStorage,
      sealSensitiveConfigForStorage,
      stripSensitiveConfigForSync,
    } from '../../../src/core/config/sensitive.ts';

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const config = clone(defaultConfig);
    config.sync.password = 'webdav-pass';
    config.ai.apiKey = 'ai-key';
    config.runtime.auth.jwtToken = 'jwt-token';

    const sealed = await sealSensitiveConfigForStorage(config);
    assert.ok(sealed.sync.password.startsWith(ENCRYPTED_VALUE_PREFIX));
    assert.ok(sealed.ai.apiKey.startsWith(ENCRYPTED_VALUE_PREFIX));
    assert.ok(sealed.runtime.auth.jwtToken.startsWith(ENCRYPTED_VALUE_PREFIX));
    assert.notEqual(sealed.sync.password, config.sync.password);

    const sealedAgain = await sealSensitiveConfigForStorage(sealed);
    assert.equal(sealedAgain.sync.password, sealed.sync.password);
    assert.equal(sealedAgain.ai.apiKey, sealed.ai.apiKey);

    const opened = await openSensitiveConfigFromStorage(sealed);
    assert.equal(opened.sync.password, 'webdav-pass');
    assert.equal(opened.ai.apiKey, 'ai-key');
    assert.equal(opened.runtime.auth.jwtToken, 'jwt-token');

    const syncPayload = stripSensitiveConfigForSync(config);
    assert.equal(syncPayload.sync.password, '');
    assert.equal(syncPayload.ai.apiKey, '');
    assert.equal(syncPayload.runtime.auth.jwtToken, '');

    const remote = clone(defaultConfig);
    const merged = mergeLocalSensitiveFields(remote, config);
    assert.equal(merged.sync.password, 'webdav-pass');
    assert.equal(merged.ai.apiKey, 'ai-key');
    assert.equal(merged.runtime.auth.jwtToken, 'jwt-token');
  `);
});

test('P0 tile contracts freeze schemas, deterministic layout behavior, and compatibility gates', async () => {
  const manifestSchema = JSON.parse(await read('docs/schemas/tile-manifest.v1.schema.json'));
  const configSchema = JSON.parse(await read('docs/schemas/config-v6-tile-layout.schema.json'));
  const contracts = await read('src/core/tiles/contracts.ts');
  const solver = await read('src/core/tiles/layoutSolver.ts');
  const compatibility = await read('src/core/tiles/compatibility.ts');
  const capabilityGrants = await read('src/core/tiles/capabilityGrants.ts');
  const tileHost = await read('src/features/home/components/TileHost.vue');
  const advanced = await read('src/features/settings/components/tabs/AdvancedTab.vue');

  assert.equal(manifestSchema.properties.manifestVersion.const, 1);
  assert.ok(manifestSchema.properties.id.pattern.includes('/'));
  assert.equal(configSchema.properties.version.const, 6);
  assert.ok(configSchema.$defs.workspace);
  assert.match(contracts, /interface TileManifestWire/);
  assert.match(contracts, /interface BuiltinTileRegistration/);
  assert.match(contracts, /interface TileConfigV6Draft/);
  assert.match(solver, /export function solveCanvasLayout/);
  assert.match(compatibility, /export function evaluateTileCompatibility/);
  assert.match(capabilityGrants, /createTileCapabilityGrantRecord/);
  assert.match(capabilityGrants, /describeExpandedHostCapabilities/);
  assert.match(capabilityGrants, /requestOptionalExtensionHostPermission/);
  assert.match(tileHost, /compatibilityStatus/);
  assert.match(tileHost, /compatibilityBlocksRender/);
  assert.match(tileHost, /restoreAuthorization/);
  assert.match(tileHost, /requestOptionalHostPermission/);
  assert.match(advanced, /组件能力授权/);
  assert.match(advanced, /revokeTileCapabilities/);

  await runBundledTypeScript('p0-tile-contracts', `
    import assert from 'node:assert/strict';
    import {findFirstAvailablePlacement, solveCanvasLayout} from '../../../src/core/tiles/layoutSolver.ts';
    import {compareVersions, evaluateTileCompatibility} from '../../../src/core/tiles/compatibility.ts';
    import {
      createTileCapabilityGrantRecord,
      describeExpandedHostCapabilities,
      getGrantedTileHostFeatures,
      listMissingTileCapabilityGrants,
      requestOptionalExtensionHostPermission,
    } from '../../../src/core/tiles/capabilityGrants.ts';
    import type {HostCapabilities, TileCompatibility} from '../../../src/core/tiles/contracts.ts';

    const base = {
      cols: 4,
      placements: {
        alpha: {x: 0, y: 0, w: 2, h: 2},
        beta: {x: 2, y: 0, w: 2, h: 2},
        gamma: {x: 0, y: 2, w: 2, h: 1},
      },
      sizeRules: {
        alpha: {default: {w: 2, h: 2}, min: {w: 1, h: 1}, max: {w: 3, h: 3}},
      },
    };

    const moved = solveCanvasLayout(base, {type: 'move', profile: 'desktop', tileId: 'alpha', x: 0, y: 1});
    assert.equal(moved.rejected, undefined);
    assert.deepEqual(moved.placements.alpha, {x: 0, y: 1, w: 2, h: 2});
    assert.deepEqual(moved.placements.gamma, {x: 0, y: 3, w: 2, h: 1});
    assert.deepEqual(base.placements.gamma, {x: 0, y: 2, w: 2, h: 1});
    assert.deepEqual(
      solveCanvasLayout(base, {type: 'move', profile: 'desktop', tileId: 'alpha', x: 0, y: 1}),
      moved,
    );

    const locked = solveCanvasLayout({...base, lockedTileIds: ['beta']}, {type: 'move', profile: 'desktop', tileId: 'alpha', x: 2, y: 0});
    assert.equal(locked.rejected?.code, 'locked');

    const invalidSize = solveCanvasLayout(base, {type: 'resize', profile: 'desktop', tileId: 'alpha', w: 4, h: 2, anchor: 'nw'});
    assert.equal(invalidSize.rejected?.code, 'invalid-size');

    const compacted = solveCanvasLayout({
      cols: 4,
      placements: {
        alpha: {x: 0, y: 3, w: 2, h: 1},
        beta: {x: 2, y: 3, w: 2, h: 1},
      },
    }, {type: 'compact', profile: 'desktop'});
    assert.deepEqual(compacted.placements.alpha, {x: 0, y: 0, w: 2, h: 1});
    assert.deepEqual(compacted.placements.beta, {x: 2, y: 0, w: 2, h: 1});

    const firstFit = findFirstAvailablePlacement(
      {alpha: {x: 0, y: 0, w: 2, h: 1}},
      4,
      {w: 1, h: 1},
    );
    assert.deepEqual(firstFit, {x: 2, y: 0, w: 1, h: 1});

    const host: HostCapabilities = {
      target: 'web',
      hostVersion: '1.2.0',
      browser: {family: 'chrome', version: 120},
      features: {
        indexedStorage: true,
        syncStorage: false,
        networkProxy: false,
        clipboardWrite: false,
        notifications: false,
        openExternal: true,
        contextMenus: false,
        localFileImport: true,
        sandboxRuntime: false,
      },
    };
    const requiredNetwork: TileCompatibility = {
      targets: ['web'],
      minHostVersion: '1.2.0',
      mobileSupport: 'full',
      capabilities: [{feature: 'networkProxy', level: 'required'}],
    };
    assert.equal(evaluateTileCompatibility({compatibility: requiredNetwork, host}).state, 'unsupported');
    const enabledHost = {...host, features: {...host.features, networkProxy: true}};
    assert.equal(evaluateTileCompatibility({compatibility: requiredNetwork, host: enabledHost}).state, 'blocked');
    assert.equal(evaluateTileCompatibility({compatibility: requiredNetwork, host: enabledHost, grantedRequiredFeatures: ['networkProxy']}).state, 'supported');
    const grantDefinition = {
      id: 'external:demo/card',
      compatibility: requiredNetwork,
    };
    const grant = createTileCapabilityGrantRecord(
      {id:'tile-1', tileType:'external:demo/card'},
      grantDefinition,
      ['networkProxy'],
      123,
    );
    assert.deepEqual(grant.features, ['networkProxy']);
    assert.deepEqual(getGrantedTileHostFeatures({'tile:tile-1': grant}, 'tile-1'), ['networkProxy']);
    assert.deepEqual(listMissingTileCapabilityGrants(grantDefinition, {'tile:tile-1': grant}, 'tile-1'), []);
    assert.equal(
      evaluateTileCompatibility({
        compatibility: requiredNetwork,
        host: enabledHost,
        grantedRequiredFeatures: getGrantedTileHostFeatures({'tile:tile-1': grant}, 'tile-1'),
      }).state,
      'supported',
    );
    const expanded = describeExpandedHostCapabilities(
      {manifest: {compatibility: requiredNetwork, capabilities: [{type:'network', hosts:['https://api.old.test']}]} as any},
      {manifest: {compatibility: requiredNetwork, capabilities: [{type:'network', hosts:['https://api.old.test'],}, {type:'network', hosts:['https://api.new.test']}]} as any},
    );
    assert.equal(expanded.needsReauthorization, true);
    assert.deepEqual(expanded.expandedHosts, ['https://api.new.test/*']);
    const optional = await requestOptionalExtensionHostPermission('https://api.example.test');
    assert.equal(optional.ok, false);
    const optionalClipboard: TileCompatibility = {
      ...requiredNetwork,
      capabilities: [{feature: 'clipboardWrite', level: 'optional'}],
    };
    assert.equal(evaluateTileCompatibility({compatibility: optionalClipboard, host}).state, 'degraded');
    assert.equal(compareVersions('1.10.0', '1.2.0'), 1);
  `);
});

test('declarative data providers, layout nodes, formatters, and v6 schema save validation', async () => {
  const contracts = await read('src/core/tiles/contracts.ts');
  const parser = await read('src/core/tiles/declarativePackage.ts');
  const dataProvider = await read('src/core/tiles/declarativeData.ts');
  const declarativeHost = await read('src/features/home/components/DeclarativeTileHost.vue');
  const declarativeNode = await read('src/features/home/components/DeclarativeViewNode.vue');
  const widgetPanel = await read('src/features/widgets/components/WidgetPanel.vue');
  const adaptationMatrix = await read('src/core/tiles/adaptationMatrix.ts');
  const performancePolicy = await read('src/core/tiles/performancePolicy.ts');
  const officialSource = await read('src/core/tiles/officialSource.ts');
  const sandboxRuntime = await read('src/core/tiles/sandboxRuntime.ts');
  const settingsSchema = await read('src/core/tiles/settingsSchema.ts');
  const packageStore = await read('src/core/tiles/packageStore.ts');
  const v6 = await read('src/core/config/v6.ts');

  assert.match(contracts, /type DeclarativeProvider/);
  assert.match(contracts, /type: 'countdown'/);
  assert.match(contracts, /type: 'fetch'/);
  assert.match(contracts, /interface TilePackageResources/);
  assert.match(contracts, /type: 'relative-time'/);
  assert.match(parser, /normalizeProviders/);
  assert.match(parser, /TILE_PACKAGE_DIRECTORY_KIND/);
  assert.match(dataProvider, /evaluateDeclarativeProviders/);
  assert.match(dataProvider, /evaluateDeclarativeNetworkProviders/);
  assert.match(dataProvider, /hasDeclarativeNetworkProviders/);
  assert.match(dataProvider, /declarativeProvidersRefreshMs/);
  assert.match(dataProvider, /formatDeclarativeRelativeTime/);
  assert.match(declarativeHost, /declarativeProvidersRefreshMs/);
  assert.match(declarativeHost, /evaluateDeclarativeNetworkProviders/);
  assert.match(declarativeHost, /useDocumentVisibility/);
  assert.match(declarativeHost, /IntersectionObserver/);
  assert.match(declarativeHost, /isIntersecting/);
  assert.match(declarativeHost, /intersectionObserver\.observe\(rootRef\.value\)/);
  assert.match(declarativeHost, /visibility\.value === 'hidden' \|\| !isIntersecting\.value/);
  assert.match(declarativeHost, /repairSettings/);
  assert.match(declarativeHost, /migrateComponentTileSettings/);
  assert.match(declarativeNode, /node\.type === 'spacer'/);
  assert.match(declarativeNode, /node\.type === 'divider'/);
  assert.match(declarativeNode, /formattedValue/);
  assert.match(widgetPanel, /reauthorization/);
  assert.match(widgetPanel, /disableTilePackage/);
  assert.match(widgetPanel, /uninstallTilePackage/);
  assert.match(adaptationMatrix, /evaluateTileAdaptationMatrix/);
  assert.match(performancePolicy, /DEFAULT_TILE_PERFORMANCE_POLICY/);
  assert.match(performancePolicy, /scheduleDeclarativeDataRequest/);
  assert.match(officialSource, /fetchOfficialTileTrustIndex/);
  assert.match(sandboxRuntime, /getSandboxResourceIsolationReport/);
  assert.match(sandboxRuntime, /evaluateSandboxMarketReview/);
  assert.match(settingsSchema, /migrateTileSettingsAcrossSchemaVersions/);
  assert.match(packageStore, /disableTilePackageInstall/);
  assert.match(packageStore, /uninstallTilePackageInstall/);
  assert.match(v6, /validateComponentSettingsAgainstSchema/);

  await runBundledTypeScript('declarative-providers-nodes', `
    import assert from 'node:assert/strict';
    import {parseDeclarativeTilePackage, createDeclarativeTileDefinitionFromInstall} from '../../../src/core/tiles/declarativePackage.ts';
    import {createSandboxTileDefinitionFromInstall} from '../../../src/core/tiles/sandboxPackage.ts';
    import {
      createDeclarativeDataContext,
      evaluateDeclarativeProviders,
      declarativeProvidersRefreshMs,
      evaluateDeclarativeNetworkProviders,
      formatDeclarativeNumber,
      formatDeclarativeDate,
      formatDeclarativeRelativeTime,
      hasDeclarativeNetworkProviders,
    } from '../../../src/core/tiles/declarativeData.ts';
    import {evaluateTileAdaptationMatrix} from '../../../src/core/tiles/adaptationMatrix.ts';
    import {getOfficialTileTrustIndexUrl, fetchOfficialTileTrustIndex} from '../../../src/core/tiles/officialSource.ts';
    import {assertTileImageAssetBudget, resetTilePerformanceSchedulersForTest, scheduleDeclarativeDataRequest, shouldThrottleTileDragFrame} from '../../../src/core/tiles/performancePolicy.ts';
    import {evaluateSandboxMarketReview, getSandboxResourceIsolationReport} from '../../../src/core/tiles/sandboxRuntime.ts';
    import {disableTilePackageInstall, enableTilePackageInstall, uninstallTilePackageInstall} from '../../../src/core/tiles/packageStore.ts';
    import {migrateTileSettingsAcrossSchemaVersions} from '../../../src/core/tiles/settingsSchema.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';

    const pack = { kind:'voidtab.tile-package', packageVersion:1,
      manifest: { manifestVersion:1, id:'demo/countdown', version:'1.0.0', apiVersion:1, source:'declarative',
        metadata:{label:'Countdown', icon:'Clock', category:'time'},
        sizes:{default:{w:2,h:2}, min:{w:1,h:1}, max:{w:4,h:4}},
        renderer:{kind:'declarative', coverView:'cover'},
        settingsSchema:{type:'object', required:['targetAt'], properties:{ targetAt:{type:'string', default:'2030-01-01T00:00:00Z'}, count:{type:'number', default:0}, enabled:{type:'boolean', default:false} }},
        capabilities:[{type:'network', hosts:['https://api.example.test']}],
        compatibility:{targets:['web','extension'], minHostVersion:'1.0.0', mobileSupport:'full', capabilities:[{feature:'networkProxy', level:'required'}]},
        integrity:{sha256:'sha256-cd', assets:{}} },
      providers: { now:{type:'clock', granularity:'second'}, deadline:{type:'countdown', target:{from:'settings', path:'targetAt'}, granularity:'minute'}, label:{type:'static', value:'hi'}, remote:{type:'fetch', url:'https://api.example.test/quote', responseType:'json', refreshMs:60000, cacheTtlMs:60000} },
      views: { cover: { type:'column', gap:6, children:[
        {type:'row', children:[{type:'icon', name:'Clock'}, {type:'spacer', size:6}, {type:'text', text:'t'}]},
        {type:'divider'},
        {type:'number', value:{from:'settings', path:'count'}, numberStyle:'decimal'},
        {type:'date', value:{from:'data', path:'now.epoch'}},
        {type:'relative-time', value:{from:'data', path:'deadline'}},
      ]}},
    };
    const parsed = parseDeclarativeTilePackage(pack, 1000);
    assert.ok(parsed.install.providers);
    assert.equal(parsed.install.providers.now.type, 'clock');
    assert.equal(parsed.install.providers.deadline.type, 'countdown');
    assert.equal(parsed.install.providers.label.value, 'hi');
    assert.equal(parsed.install.providers.remote.type, 'fetch');
    assert.equal(hasDeclarativeNetworkProviders(parsed.install.providers), true);
    const cover = parsed.install.views.cover;
    assert.equal(cover.type, 'column');
    assert.equal(cover.children[0].type, 'row');
    assert.equal(cover.children[0].children[1].type, 'spacer');
    assert.equal(cover.children[1].type, 'divider');
    assert.equal(cover.children[2].type, 'number');
    assert.equal(cover.children[3].type, 'date');
    assert.equal(cover.children[4].type, 'relative-time');
    assert.ok(createDeclarativeTileDefinitionFromInstall(parsed.install).providers);

    const settings = {targetAt: '2020-01-01T00:10:00Z'};
    const fixedNow = Date.parse('2020-01-01T00:00:30Z');
    const data = evaluateDeclarativeProviders(parsed.install.providers, {settings, now: fixedNow});
    assert.equal(data.label, 'hi');
    assert.equal(data.now.second, 30);
    assert.equal(typeof data.now.epoch, 'number');
    assert.equal(data.deadline.totalSeconds, 600);
    assert.equal(data.deadline.minutes, 10);
    assert.equal(data.deadline.done, false);
    assert.deepEqual(evaluateDeclarativeProviders(parsed.install.providers, {settings, now: fixedNow}), data);
    assert.equal(declarativeProvidersRefreshMs(parsed.install.providers), 1000);
    assert.equal(declarativeProvidersRefreshMs({a:{type:'static', value:1}}), 0);
    assert.equal(declarativeProvidersRefreshMs({remote:{type:'fetch', url:'https://api.example.test', refreshMs:60000}}), 60000);
    resetTilePerformanceSchedulersForTest();
    let fetchCount = 0;
    const remoteData = await evaluateDeclarativeNetworkProviders(parsed.install.providers, {
      settings,
      now: fixedNow,
      cacheKeyPrefix: 'network-provider-test',
      networkAllowed: true,
      allowedOrigins: ['https://api.example.test'],
      fetcher: (async () => {
        fetchCount += 1;
        return {ok:true, status:200, url:'https://api.example.test/quote', text: async () => '{"quote":"ok"}'} as any;
      }) as any,
    });
    const remote = remoteData.remote as any;
    assert.equal(fetchCount, 1);
    assert.equal(remote.ok, true);
    assert.deepEqual(remote.body, {quote:'ok'});
    const blockedRemote = await evaluateDeclarativeNetworkProviders(parsed.install.providers, {networkAllowed:false});
    assert.equal((blockedRemote.remote as any).status, 'error');

    const dataPng = 'data:image/png;base64,aGVsbG8=';
    const directoryPack = {
      kind:'voidtab.tile-package-directory', packageVersion:1,
      files:{
        'manifest.json': {...pack.manifest, id:'demo/resource-card', integrity:{sha256:'sha256-resource', assets:{'assets/icon.png':'hash'}}},
        'views.json': {cover:{type:'column', children:[{type:'image', src:'assets/icon.png', alt:'icon'}]}},
        'providers.json': {label:{type:'static', value:'resource'}},
        'theme.css': ':root { --tile-accent-color: #0ea5e9; }',
        'README.md': '# Resource Card',
        'assets/icon.png': dataPng,
      },
    };
    const resourceParsed = parseDeclarativeTilePackage(directoryPack, 1001);
    if (!resourceParsed.install.resources) throw new Error('missing resources');
    assert.equal(resourceParsed.install.resources.readme, '# Resource Card');
    if (!resourceParsed.install.resources.assets) throw new Error('missing resource assets');
    assert.equal(resourceParsed.install.resources.assets['assets/icon.png'], dataPng);
    assert.equal((resourceParsed.install.views.cover as any).children[0].src, dataPng);

    const resourceDefinition = createDeclarativeTileDefinitionFromInstall(resourceParsed.install);
    if (!resourceDefinition) throw new Error('missing resource definition');
    const adaptation = evaluateTileAdaptationMatrix([resourceDefinition]);
    assert.equal(adaptation.ok, true);
    assert.equal(adaptation.checks.length, 4);
    assert.equal(getOfficialTileTrustIndexUrl('https://packages.example.test/index.json#hash'), 'https://packages.example.test/index.json');
    const fallbackIndex = await fetchOfficialTileTrustIndex({fallbackIndex:{version:1, trustedPackages:[], revokedPackages:[]}});
    assert.equal(fallbackIndex.version, 1);
    assert.equal(assertTileImageAssetBudget(dataPng).ok, true);
    assert.equal(shouldThrottleTileDragFrame(100, {now: 110}), true);
    resetTilePerformanceSchedulersForTest();
    assert.equal(await scheduleDeclarativeDataRequest('unit-request', async () => 'ok'), 'ok');
    await assert.rejects(() => scheduleDeclarativeDataRequest('unit-request', async () => 'blocked'), /throttled/);
    const isolation = getSandboxResourceIsolationReport();
    assert.equal(isolation.hardCpuLimit, false);
    assert.equal(isolation.hardMemoryLimit, false);
    const sandboxReview = evaluateSandboxMarketReview({source:'sandbox', capabilities:[{type:'network', hosts:['https://api.example.test']}]} as any);
    assert.equal(sandboxReview.allowed, false);

    const ctx = createDeclarativeDataContext({settings:{}}, {}, fixedNow);
    ctx.host.locale = 'en-US';
    assert.equal(formatDeclarativeNumber(1234.5, ctx, {maximumFractionDigits:1}), '1,234.5');
    assert.equal(formatDeclarativeNumber('x', ctx), '');
    assert.match(formatDeclarativeDate('2020-01-01T00:00:00Z', ctx, {dateStyle:'short', timeStyle:'none'}), /20/);
    assert.equal(typeof formatDeclarativeRelativeTime(fixedNow + 3600000, ctx), 'string');

    const migrated = migrateTileSettingsAcrossSchemaVersions(
      {oldName:'Ada', stale:true},
      {type:'object', properties:{oldName:{type:'string'}}},
      {type:'object', additionalProperties:false, properties:{name:{type:'string', default:'Guest', 'x-voidtab-from':'oldName'}, enabled:{type:'boolean', default:true}}},
    );
    assert.equal(migrated.migrated, true);
    assert.equal(migrated.settings.name, 'Ada');
    assert.equal(migrated.settings.enabled, true);
    assert.deepEqual(migrated.renamed, [{from:'oldName', to:'name'}]);

    const base = normalizeConfigV6(migrateV5ToV6(defaultConfig, {deviceId:'t', migratedAt:1}).config);
    assert.ok(base.layout.length > 0);
    base.tileInstalls[parsed.tileType] = parsed.install;
    base.layout[0].tiles.push({
      id:'tile-cd', tileType: parsed.tileType,
      settings:{ targetAt:'2030-01-01T00:00:00Z', enabled:'maybe' },
      layouts:{desktop:{x:0,y:0,w:2,h:2}}, createdAt:1,
      revision:{updatedAt:1, deviceId:'t', sequence:1},
    });
    const okResult = validateConfigForSaveV6(base);
    assert.equal(okResult.ok, true);
    assert.ok(okResult.warnings.some((w) => w.includes('enabled')));

    const disabledInstalls = disableTilePackageInstall(base.tileInstalls, parsed.tileType, 2000);
    assert.equal(disabledInstalls[parsed.tileType].enabled, false);
    assert.equal(disabledInstalls[parsed.tileType].updatedAt, 2000);
    assert.equal(createDeclarativeTileDefinitionFromInstall(disabledInstalls[parsed.tileType]), null);
    assert.ok(createDeclarativeTileDefinitionFromInstall(disabledInstalls[parsed.tileType], {includeDisabled:true}));
    const enabledInstalls = enableTilePackageInstall(disabledInstalls, parsed.tileType, 3000);
    assert.equal(enabledInstalls[parsed.tileType].enabled, true);
    const removedInstalls = uninstallTilePackageInstall(enabledInstalls, parsed.tileType);
    assert.equal(removedInstalls[parsed.tileType], undefined);

    const sandboxInstall = {
      tileType:'external:demo/sandbox', runtime:'sandbox', source:'local', version:'1.0.0', sha256:'hash-sandbox',
      enabled:false, installedAt:1, updatedAt:1, defaultSettings:{},
      manifest:{...pack.manifest, id:'demo/sandbox', source:'sandbox', renderer:{kind:'sandbox', entry:'main.js'}},
      sandbox:{entry:'main.js', scripts:{'main.js':'console.log(1);'}},
    };
    assert.equal(createSandboxTileDefinitionFromInstall(sandboxInstall as any), null);
    assert.ok(createSandboxTileDefinitionFromInstall(sandboxInstall as any, {includeDisabled:true}));

    const bad = JSON.parse(JSON.stringify(base));
    bad.tileInstalls[parsed.tileType].defaultSettings = {count:0};
    bad.tileInstalls[parsed.tileType].manifest.settingsSchema.properties.targetAt = {type:'string'};
    const badTile = bad.layout[0].tiles.find((t) => t.id === 'tile-cd');
    badTile.settings = {count:1};
    const badResult = validateConfigForSaveV6(bad);
    assert.equal(badResult.ok, false);
    assert.ok(badResult.errors.some((e) => e.includes('targetAt')));
  `);
});

test('cross-tab config merges independent site changes without stale overwrite', async () => {
  const persistence = await read('src/stores/config/persistence.ts');
  const repository = await read('src/core/config/repository.ts');
  const localMerge = await read('src/core/config/localMerge.ts');
  const webdav = await read('src/shared/utils/webdav.ts');
  const webdavProvider = await read('src/core/sync/providers/webdav.ts');

  assert.match(persistence, /watchConfigChanges/);
  assert.match(persistence, /mergeConfigV6ThreeWay/);
  assert.match(persistence, /committedSnapshot/);
  assert.match(repository, /withConfigWriteLock/);
  assert.match(repository, /mergeConfigV6WithPersisted/);
  assert.match(webdav, /remoteEtag/);
  assert.match(webdavProvider, /remoteMtime/);

  await runBundledTypeScript('cross-tab-config-merge', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {mergeConfigV6ThreeWay, mergeConfigV6WithPersisted} from '../../../src/core/config/localMerge.ts';

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const base = normalizeConfigV6(migrateV5ToV6(clone(defaultConfig), {deviceId:'merge-test', migratedAt:1}).config);
    base.layout[0].tiles = [];
    const local = clone(base);
    const remote = clone(base);
    const tile = (id, url, title, updatedAt, sequence = 1) => ({
      id, tileType:'site', title, url, bgColor:'#3b82f6', iconType:'auto', iconValue:'', icon:'', remark:'',
      createdAt:1, layouts:{desktop:{x:0,y:0,w:1,h:1}},
      revision:{updatedAt, deviceId:'tab', sequence},
    });

    local.layout[0].tiles.push(tile('local-site', 'https://local.example', 'Local', 10));
    remote.layout[0].tiles.push(tile('remote-site', 'https://remote.example', 'Remote', 11));
    const merged = mergeConfigV6ThreeWay(base, local, remote);
    assert.deepEqual(merged.layout[0].tiles.map((item) => item.id).sort(), ['local-site', 'remote-site']);

    const editedLocal = clone(base);
    const editedRemote = clone(base);
    const original = tile('shared-site', 'https://before.example', 'Before', 1);
    base.layout[0].tiles = [clone(original)];
    editedLocal.layout[0].tiles = [clone(original)];
    editedRemote.layout[0].tiles = [clone(original)];
    editedLocal.layout[0].tiles[0].title = 'Title from A';
    editedLocal.layout[0].tiles[0].revision = {updatedAt:20, deviceId:'tab-a', sequence:2};
    editedRemote.layout[0].tiles[0].url = 'https://url-from-b.example';
    editedRemote.layout[0].tiles[0].revision = {updatedAt:21, deviceId:'tab-b', sequence:2};
    const independent = mergeConfigV6ThreeWay(base, editedLocal, editedRemote).layout[0].tiles[0];
    assert.equal(independent.title, 'Title from A');
    assert.equal(independent.url, 'https://url-from-b.example');

    const staleCandidate = clone(base);
    staleCandidate.layout[0].tiles = [];
    staleCandidate.layout[0].tiles.push(tile('stale-tab-site', 'https://stale.example', 'Stale', 30));
    const latest = clone(base);
    latest.layout[0].tiles = [];
    latest.layout[0].tiles.push(tile('latest-tab-site', 'https://latest.example', 'Latest', 31));
    const saveMerge = mergeConfigV6WithPersisted(latest, staleCandidate);
    assert.deepEqual(saveMerge.layout[0].tiles.map((item) => item.id).sort(), ['latest-tab-site', 'stale-tab-site']);
  `);
});

test('cross-tab persistence keeps concurrent additions in the real repository path', async () => {
  await runBundledTypeScript('cross-tab-persistence-integration', `
    import assert from 'node:assert/strict';

    const listeners = new Set();
    const values = new Map();
    globalThis.window = {
      addEventListener(type, listener) {
        if (type === 'storage') listeners.add(listener);
      },
      removeEventListener(type, listener) {
        if (type === 'storage') listeners.delete(listener);
      },
    };
    globalThis.localStorage = {
      getItem(key) { return values.has(key) ? values.get(key) : null; },
      setItem(key, value) { values.set(key, String(value)); },
      removeItem(key) { values.delete(key); },
    };

    const {ref} = await import('vue');
    const {defaultConfig} = await import('../../../src/core/config/default.ts');
    const {migrateV5ToV6} = await import('../../../src/core/config/migrateV5ToV6.ts');
    const {normalizeConfigV6} = await import('../../../src/core/config/v6.ts');
    const {createConfigPersistence} = await import('../../../src/stores/config/persistence.ts');
    const {configRepository} = await import('../../../src/core/config/repository.ts');

    const clone = (value) => JSON.parse(JSON.stringify(value));
    const base = normalizeConfigV6(migrateV5ToV6(clone(defaultConfig), {
      deviceId: 'integration-test', migratedAt: 1,
    }).config);
    base.layout[0].tiles = [];
    const createTile = (id, url) => ({
      id, tileType: 'site', title: id, url, bgColor: '#3b82f6', iconType: 'auto',
      iconValue: '', icon: '', remark: '', createdAt: 1,
      layouts: {desktop: {x: 0, y: 0, w: 1, h: 1}},
      revision: {updatedAt: Date.now(), deviceId: id, sequence: 1},
    });
    const makeTab = () => {
      const config = ref(clone(base));
      const persistence = createConfigPersistence({
        config, isLoaded: ref(true), applyingExternal: ref(false), localRevision: ref(0),
      });
      persistence.markCommittedConfig(config.value);
      return {config, persistence};
    };

    const tabA = makeTab();
    const tabB = makeTab();
    tabA.config.value.layout[0].tiles.push(createTile('site-a', 'https://a.example'));
    tabB.config.value.layout[0].tiles.push(createTile('site-b', 'https://b.example'));

    await Promise.all([tabA.persistence.flushConfig(), tabB.persistence.flushConfig()]);
    const persisted = await configRepository.load();
    assert.deepEqual(
      persisted.layout[0].tiles.map((item) => item.id).sort(),
      ['site-a', 'site-b'],
    );

    for (const listener of listeners) {
      listener({key: 'voidtab-core-config', oldValue: null, newValue: persisted});
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.deepEqual(
      tabA.config.value.layout[0].tiles.map((item) => item.id).sort(),
      ['site-a', 'site-b'],
    );
    assert.deepEqual(
      tabB.config.value.layout[0].tiles.map((item) => item.id).sort(),
      ['site-a', 'site-b'],
    );

    // A confirmed JSON import replaces groups and preserves device-only runtime state.
    const replacement = clone(base);
    replacement.layout[0].id = 'restored';
    replacement.layout[0].tiles.push(createTile('backup', 'https://backup.example'));
    replacement.runtime.sandbox.enabled = true;
    tabA.config.value.runtime.terminal_buffer.buffer = 'local memo';
    assert.equal(await tabA.persistence.replaceFromBackup(replacement),true);
    const restored = await configRepository.load();
    assert.deepEqual(restored.layout.map(g=>g.id),['restored']);
    assert.equal(restored.runtime.terminal_buffer.buffer,'local memo');
    assert.equal(restored.runtime.sandbox.enabled,false);
    await tabB.persistence.refreshConfig();
    assert.deepEqual(tabB.config.value.layout.map(g=>g.id), ['restored']);
    tabA.config.value.layout[0].title = 'edited';
    await tabA.persistence.flushConfig();
    assert.deepEqual((await configRepository.load()).layout.map(g=>g.title),['edited']);
    const broken = clone(replacement);
    broken.layout.push(clone(broken.layout[0]));
    assert.equal(await tabA.persistence.replaceFromBackup(broken), false);
    assert.equal(tabA.config.value.layout[0].title,'edited');

    tabA.persistence.destroy();
    tabB.persistence.destroy();
  `);
});

test('search resolves web, local folders and explicit tools without leaking private commands', async () => {
  await runBundledTypeScript('search-actions', `
    import assert from 'node:assert/strict';
    import {findLocalResults} from '../../../src/core/search/searchUtils.ts';
    import {resolveSearch} from '../../../src/core/search/searchActions.ts';
    import {availableTools} from '../../../src/core/search/toolCatalog.ts';

    const engines = [
      {id: 'bing', name: 'Bing', url: 'https://bing.com/?q='},
      {id: 'google', name: 'Google', url: 'https://google.com/search?q={query}&hl=zh'},
      {id: 'custom', name: 'Custom', url: 'https://example.com/find/%s'},
    ];
    const site = {id:'site', tileType:'site', title:'Vue', url:'https://vuejs.org', tags:['框架'], remark:'前端'};
    const layout = [
      {id:'a', title:'常用', tiles:[site, {tileType:'builtin:calendar', title:'日历'}]},
      {id:'b', title:'开发', folders:[{id:'docs', title:'文档'}], tiles:[
        {...site, id:'linked', folderId:'docs'},
        {...site, id:'api', title:'参考手册', url:'https://example.org', folderId:'docs'},
        {...site, id:'invalid', title:'Invalid', url:'javascript:alert(1)'},
      ]},
    ];
    const context = {
      engines, currentEngineId:'bing', preferences:{enableHistory:true, enableTerminal:true},
      isPrivate: value => value.toLowerCase() === ':void',
      findSites: term => findLocalResults(layout, term, 6, 'b'),
    };
    const query = term => resolveSearch(term, context);
    assert.deepEqual(query('   '), []);
    assert.deepEqual(query(' :VOID '), []);
    assert.equal(query('中文 & 空格')[0].url, engines[0].url + encodeURIComponent('中文 & 空格'));
    assert.equal(query('!g head & tail')[0].url, 'https://google.com/search?q=head%20%26%20tail&hl=zh');
    assert.equal(query('!custom a/b')[0].url, 'https://example.com/find/a%2Fb');
    assert.equal(query('github.com?tab=stars')[0].url, 'https://github.com?tab=stars');
    assert.equal(query('localhost:3000/docs')[0].url, 'http://localhost:3000/docs');
    assert.equal(query('https://example.net/a')[0].kind, 'goto');
    assert.equal(query('github')[0].kind, 'search');
    assert.equal(query('github')[1].url, 'https://github.com');
    assert.equal(query('Invalid').some(result => result.kind === 'goto'), false);
    assert.equal(query('constructor').length, 1);
    assert.equal(query('Vue').length, 2);
    assert.equal(query('Vue')[1].site.id, 'linked');
    assert.deepEqual(query('文档').slice(1).map(action => action.site.groupName), ['开发 / 文档', '开发 / 文档']);
    assert.equal(query('前端')[1].kind, 'goto');
    assert.equal(query('框架')[1].kind, 'goto');
    assert.equal(query('日历').some(action => action.kind === 'goto'), false);
    assert.equal(query('Base64')[0].kind, 'search');
    assert.equal(query('Base64')[1].id, 'base64');
    assert.equal(query('@AI 解释计时器')[0].query, '解释计时器');
    assert.equal(query('@ai')[0].query, '');
    assert.equal(query('@air')[0].kind, 'search');
    assert.equal(query('普通搜索').some(action => action.kind === 'ai'), false);
    assert.equal(resolveSearch('test', {...context, engines:[]})[0].kind, 'settings');
    const localOnly = {...context, findSites: () => assert.fail('工具和隐私指令不查询站点')};
    for (const tool of availableTools(context.preferences)) {
      const hits = resolveSearch('> ' + tool.id, localOnly);
      assert.equal(hits[0].id, tool.id);
      assert.ok(hits.every(item => item.kind === 'tool' && !item.url));
    }
    assert.equal(resolveSearch('>工具', localOnly)[0].id, 'tools');
    assert.equal(resolveSearch('>未收录的工具', localOnly)[0].id, 'tools');
    assert.deepEqual(resolveSearch('>cron', {...localOnly, isPrivate: () => true}), []);
    const noHistory = {...localOnly, preferences:{enableHistory:false, enableTerminal:false}};
    assert.equal(resolveSearch('>', noHistory).some(item => ['history', 'terminal'].includes(item.id)), false);
  `);
});

test('search keyboard selection wraps and accepts Enter only after IME composition', async () => {
  assert.match(await read('src/App.vue'), /shouldExitHomeMode\(event\)/);
  assert.match(await read('src/features/widgets/builtins/search/SearchBar.vue'), /data-home-search/);
  await runBundledTypeScript('search-keyboard', `
    import assert from 'node:assert/strict';
    import {shouldExitHomeMode} from '../../../src/app/shell/homeModeEscape.ts';
    import {searchKeyAction} from '../../../src/core/search/searchActions.ts';
    const key = (name, selected = 0, extra = {}) => searchKeyAction({key:name, ...extra}, false, 3, selected);
    assert.equal(key('ArrowDown', null), 0);
    assert.equal(key('ArrowUp', null), 2);
    assert.equal(key('ArrowDown', 2), 0);
    assert.equal(key('ArrowUp', 0), 2);
    assert.equal(key('ArrowDown', 0), 1);
    assert.equal(key('Enter', 1), 'run');
    assert.equal(key('Enter', 1, {isComposing:true}), undefined);
    assert.equal(key('Enter', 1, {keyCode:229}), undefined);
    assert.equal(key('Enter', 1, {repeat:true}), undefined);
    assert.equal(searchKeyAction({key:'Enter'}, true, 4, 2), undefined);
    assert.equal(key('ArrowUp', 0, {isComposing:true}), undefined);
    assert.equal(searchKeyAction({key:'ArrowDown'}, false, 0, null), undefined);

    const html = globalThis.HTMLElement, input = globalThis.HTMLInputElement;
    try {
      globalThis.HTMLElement = class {closest() {return this;}};
      globalThis.HTMLInputElement = class extends HTMLElement {
        value = '';
        hasAttribute(name) {return name === 'data-home-search';}
        getAttribute() {return 'false';}
      };
      const target = new HTMLInputElement();
      const escape = (extra = {}) => shouldExitHomeMode({key:'Escape', target, ...extra});
      assert.equal(escape(), true);
      assert.equal(escape({defaultPrevented:true}), false);
      assert.equal(escape({isComposing:true}), false);
      assert.equal(escape({keyCode:229}), false);
      assert.equal(escape({repeat:true}), false);
      assert.equal(escape({target:new HTMLElement()}), false);
      target.value = '保留搜索内容';
      assert.equal(escape(), false);
      target.value = '';
      target.getAttribute = () => 'true';
      assert.equal(escape(), false);
      target.getAttribute = () => 'false';
      target.hasAttribute = () => false;
      assert.equal(escape(), false);
    } finally {
      if (html) globalThis.HTMLElement = html;
      else delete globalThis.HTMLElement;
      if (input) globalThis.HTMLInputElement = input;
      else delete globalThis.HTMLInputElement;
    }
  `);
});

test('automatic icons use website identity and refresh saved browser favicon targets', async () => {
  await runBundledTypeScript('icon-identity', `
    import assert from 'node:assert/strict';
    import {matchBrandPreset, getSiteBrandPreset} from '../../../src/shared/utils/brandIcons.ts';
    import {resolveDirectIconUrl} from '../../../src/shared/utils/icon.ts';
    import {getIconCandidatesWithProviders} from '../../../src/shared/utils/icon.ts';
    import {ensureSiteIconRuntime} from '../../../src/shared/utils/siteIconCache.ts';
    assert.equal(matchBrandPreset('https://example.com', 'GitHub 教程'), null);
    assert.equal(matchBrandPreset('https://github.com.example.com', 'GitHub'), null);
    assert.equal(matchBrandPreset('https://custom.notion.so', 'Notion'), null);
    assert.equal(matchBrandPreset('javascript:github.com'), null);
    assert.equal(matchBrandPreset('https://www.github.com/repo')?.name, 'GitHub');
    assert.equal(getSiteBrandPreset({url:'https://github.com',iconType:'text'}), null);
    assert.equal(getSiteBrandPreset({url:'https://github.com',icon:'data:image/png;base64,test'}), null);
    assert.equal(getSiteBrandPreset({url:'https://github.com',iconValue:'https://example.com/custom.png'}), null);
    const previousWindow = globalThis.window, previousChrome = globalThis.chrome;
    globalThis.window = {location:{protocol:'chrome-extension:',href:'chrome-extension://test/index.html',origin:'chrome-extension://test'}};
    globalThis.chrome = {runtime:{id:'test',getURL:(path)=>'chrome-extension://test/'+path,getManifest:()=>({permissions:['favicon']})}};
    const old = 'chrome-extension://previous/_favicon/?pageUrl='+encodeURIComponent('https://old.example')+'&size=128';
    const fresh = new URL(resolveDirectIconUrl(old, 'https://new.example/path'));
    assert.equal(fresh.searchParams.get('pageUrl'), 'https://new.example/path');
    const candidates = getIconCandidatesWithProviders('https://foo.google.com');
    assert.equal(candidates.some(c => c.provider === 'preset'), false);
    assert.ok(candidates.filter(c => c.provider === 'google_s2').every(c => decodeURIComponent(c.url).includes('foo.google.com')));
    const runtime = {siteIcons:{version:16,records:{'custom.example.com':{cacheMode:'url',fallbackUrl:'https://icons.example.com/parent.png',provider:'google_s2',updatedAt:1}},lastBatchRefreshAt:0}};
    ensureSiteIconRuntime(runtime);
    assert.equal(runtime.siteIcons.records['custom.example.com'], undefined);
    globalThis.window = previousWindow;
    globalThis.chrome = previousChrome;
  `);
});

test('site folders preserve non-site slots, concurrent additions, move targets and revisions', async () => {
  await runBundledTypeScript('site-folder-actions', `
    import assert from 'node:assert/strict';
    import {createWorkspace, createSiteTile, createComponentTile} from '../../../src/core/tiles/tileAccess.ts';
    import {
      dissolveFolder, moveIntoGroup, normalizeSiteFolders, reorderFolderSites, saveFolder, setFolder, sitesIn,
    } from '../../../src/core/tiles/siteFolders.ts';

    const site = id => createSiteTile({id, title:id, url:'https://' + id + '.test/'});
    const group = createWorkspace({id:'a', tiles:[site('first'), createComponentTile('calendar', {id:'cal'}), site('second'), site('third')]});
    const destination = createWorkspace({id:'b', folders:[{id:'docs', title:'文档'}]});
    const tools = {id:'tools', title:' 工具 '};
    const ids = list => list.map(item => item.id);
    const [first, calendar, second, third] = group.tiles;
    const revision = first.revision.sequence;
    assert.equal(saveFolder(group, tools, ['first', 'cal', 'third'], [], true), true);
    assert.deepEqual(group.folders, [{id:'tools', title:'工具'}]);
    assert.deepEqual(ids(sitesIn(group)), ['second']);
    assert.deepEqual(ids(sitesIn(group, tools.id)), ['first', 'third']);
    assert.equal(first.revision.sequence, revision + 1);
    assert.equal(calendar.folderId, undefined);
    assert.equal(saveFolder(group, tools, [], [], true), false);
    assert.equal(saveFolder(group, {id:'x', title:'工具'}, [], [], true), false);
    assert.equal(saveFolder(group, {id:'x', title:'  '}, [], [], true), false);
    assert.equal(saveFolder(group, {id:'missing', title:'更多'}, [], [], false), false);
    assert.equal(reorderFolderSites(group, tools.id, ['first', 'first']), false);
    assert.equal(reorderFolderSites(group, tools.id, ['second', 'first']), false);
    assert.equal(reorderFolderSites(group, tools.id, ['third']), false);
    assert.equal(reorderFolderSites(group, tools.id, ['third', 'first']), true);
    assert.deepEqual(ids(group.tiles), ['third', 'cal', 'second', 'first']);
    assert.equal(group.tiles[1], calendar);

    // The editing dialog was opened before another tab added "second".
    setFolder(second, tools.id);
    assert.equal(saveFolder(group, {id:tools.id, title:'开发工具'}, ['third'], ['first','third'], false), true);
    assert.deepEqual(ids(sitesIn(group, tools.id)), ['third', 'second']);
    assert.deepEqual(ids(sitesIn(group)), ['first']);
    assert.equal(moveIntoGroup(group, destination, 'third', 'unknown'), false);
    assert.equal(moveIntoGroup(group, destination, 'cal', 'docs'), false);
    assert.equal(moveIntoGroup(group, createWorkspace({id:'c', tiles:[site('third')]}), 'third'), false);
    assert.deepEqual(ids(group.tiles), ['third', 'cal', 'second', 'first']);
    assert.equal(moveIntoGroup(group, destination, 'third', 'docs'), true);
    assert.equal(destination.tiles[0], third);
    assert.equal(third.folderId, 'docs');
    assert.ok(destination.revision.sequence > 1);
    assert.equal(moveIntoGroup(destination, group, 'third', tools.id, 0), true);
    assert.deepEqual(ids(group.tiles), ['third', 'cal', 'second', 'first']);
    assert.equal(moveIntoGroup(group, group, 'third'), true);
    assert.equal(third.folderId, undefined);
    assert.equal(dissolveFolder(group, tools.id), true);
    assert.equal(dissolveFolder(group, tools.id), false);
    assert.deepEqual(ids(sitesIn(group)), ['third', 'second', 'first']);
    assert.deepEqual(ids(group.tiles), ['third', 'cal', 'second', 'first']);
    setFolder(first, 'missing');
    setFolder(third, 'docs');
    const valid = normalizeSiteFolders([null, {}, {id:'docs', title:' 资料 '}, {id:'docs', title:'重复'}, {id:'x',title:''}], group.tiles);
    assert.deepEqual(valid, [{id:'docs', title:'资料'}]);
    assert.equal(first.folderId, undefined);
    assert.equal(third.folderId, 'docs');
  `);
});

test('folder previews, two-site merge eligibility and display preferences survive a sync round trip', async () => {
  await runBundledTypeScript('site-folder-merge-display', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {buildConfigV6SyncPayload, restoreConfigV6FromSyncExport} from '../../../src/core/sync/v6Channel.ts';
    import {createWorkspace, createSiteTile, createComponentTile} from '../../../src/core/tiles/tileAccess.ts';
    import {canMergeSites, insertSiteAtEdge, folderPreviewColumns, suggestFolderName, saveFolder, sitesIn, dissolveFolder} from '../../../src/core/tiles/siteFolders.ts';
    import {hashConfig} from '../../../src/core/sync/hash.ts';
    const site=id=>createSiteTile({id,title:id,url:'https://'+id+'.test/'});
    const cfg = normalizeConfigV6(migrateV5ToV6(JSON.parse(JSON.stringify(defaultConfig)),{deviceId:'test',migratedAt:1}).config);
    const group = createWorkspace({id:'home', title:'常用', tiles:[site('a'), createComponentTile('calendar',{id:'c'}), site('b'),site('d')]});
    cfg.layout=[group];
    assert.ok(insertSiteAtEdge(group,'a','b','after'));
    assert.deepEqual(group.tiles.map(t=>t.id),['b','c','a','d']);
    assert.ok(insertSiteAtEdge(group,'a','b','before'));
    assert.equal(insertSiteAtEdge(group,'a','c','before'),false);
    assert.equal(canMergeSites(group,'a','b'),true);
    for(const id of ['a','c','unknown','']) assert.equal(canMergeSites(group,'a',id),false);
    assert.ok(saveFolder(group,{id:'f',title:suggestFolderName(group)},['a','b'],[],true));
    group.folders[0].preview='2x2';
    const desktop = {...group.tiles[0].layouts.desktop};
    group.tiles[0].flowSize={w:2,h:1};
    assert.equal(suggestFolderName(group),'新建文件夹 2');
    assert.equal(canMergeSites(group,'d','a'),false);
    assert.equal(insertSiteAtEdge(group,'d','b','after'),false);
    assert.deepEqual(sitesIn(group,'f').map(x=>x.id),['a','b']);
    assert.deepEqual([0,1,2,4,5,9,12].map(n=>folderPreviewColumns(n,'auto')),[2,2,2,2,3,3,3]);
    assert.equal(folderPreviewColumns(12,'2x2'),2);
    assert.equal(folderPreviewColumns(2,'3x3'),3);
    const prev=hashConfig(cfg);
    cfg.theme.folderGrid='3x3';assert.notEqual(hashConfig(cfg),prev);
    const next=hashConfig(cfg);
    cfg.theme.folderLabel='right';assert.notEqual(hashConfig(cfg),next);
    const restored=restoreConfigV6FromSyncExport(JSON.parse(buildConfigV6SyncPayload(cfg)));
    assert.equal(restored.layout[0].folders[0].preview,'2x2');
    assert.deepEqual(restored.layout[0].tiles[0].flowSize,{w:2,h:1});
    assert.deepEqual(restored.layout[0].tiles[0].layouts.desktop,desktop);
    assert.equal(restored.theme.folderGrid,'3x3');
    assert.equal(restored.theme.folderLabel,'right');
    restored.theme.folderGrid='bad';delete restored.theme.folderLabel;
    const normalized=normalizeConfigV6(restored);
    assert.equal(normalized.theme.folderGrid,'auto');
    assert.equal(normalized.theme.folderLabel,'bottom');
    assert.ok(dissolveFolder(group,'f'));
    assert.equal(canMergeSites(group,'d','a'),true);
    assert.deepEqual(group.tiles.map(x=>x.id),['a','c','b','d']);
  `);
});

test('V6 folders round-trip through backups, repair invalid references and merge tab edits', async () => {
  await runBundledTypeScript('site-folder-backup-merge', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {mergeConfigV6ThreeWay, mergeConfigV6WithPersisted} from '../../../src/core/config/localMerge.ts';
    import {buildConfigV6SyncPayload, mergeConfigV6SyncExportWithLocal, restoreConfigV6FromSyncExport} from '../../../src/core/sync/v6Channel.ts';
    import {createWorkspace, createSiteTile, createComponentTile} from '../../../src/core/tiles/tileAccess.ts';
    import {dissolveFolder, moveIntoGroup, saveFolder, sitesIn} from '../../../src/core/tiles/siteFolders.ts';
    import {hashConfig} from '../../../src/core/sync/hash.ts';

    const clone = value => JSON.parse(JSON.stringify(value));
    const group = config => config.layout[0];
    const ids = (config, folder) => sitesIn(group(config), folder).map(site => site.id);
    const newSite = id => createSiteTile({id, title:id, url:'https://' + id + '.test/'});
    const base = normalizeConfigV6(migrateV5ToV6(clone(defaultConfig), {deviceId:'folder', migratedAt:1}).config);
    const folder = {id:'docs', title:'文档'};
    base.layout = [createWorkspace({id:'home', title:'常用', tiles:[newSite('aa'), createComponentTile('calendar',{id:'cal'}), newSite('bb')]})];
    assert.equal('folders' in group(normalizeConfigV6(base)), false);
    const stored = clone(base);
    assert.ok(saveFolder(group(stored), folder, ['aa'], [], true));
    assert.ok(saveFolder(group(stored), {id:'empty', title:'空文件夹'}, [], [], true));
    assert.notEqual(hashConfig(base), hashConfig(stored));
    const normalized = normalizeConfigV6(stored);
    assert.equal(validateConfigForSaveV6(normalized).ok, true);
    const restored = restoreConfigV6FromSyncExport(JSON.parse(buildConfigV6SyncPayload(normalized)));
    assert.deepEqual(restored.layout, normalized.layout);
    assert.deepEqual(ids(restored, 'docs'), ['aa']);
    assert.deepEqual(ids(restored), ['bb']);
    assert.equal(group(restored).folders[1].id, 'empty');

    const invalid = clone(stored);
    group(invalid).folders.push(folder);
    group(invalid).tiles[0].folderId = 'missing';
    const errors = validateConfigForSaveV6(invalid).errors;
    assert.ok(errors.some(message => message.includes('.folders')));
    assert.ok(errors.some(message => message.includes('.folderId')));
    const repaired = normalizeConfigV6(invalid);
    assert.deepEqual(ids(repaired), ['aa','bb']);
    assert.deepEqual(group(repaired).folders, group(stored).folders);
    assert.equal(validateConfigForSaveV6(repaired).ok, true);

    const local = clone(stored), remote = clone(stored);
    assert.ok(saveFolder(group(local), {...folder, title:'开发文档'}, ['aa','bb'], ['aa'], false));
    group(remote).tiles[2].title = '新标题';
    assert.ok(saveFolder(group(remote), {id:'personal', title:'个人'}, [], [], true));
    const merged = mergeConfigV6ThreeWay(stored, local, remote);
    assert.equal(group(merged).folders.find(item => item.id === 'docs').title, '开发文档');
    assert.ok(group(merged).folders.some(item => item.id === 'personal'));
    assert.deepEqual(ids(merged, 'docs'), ['aa','bb']);
    assert.equal(group(merged).tiles[2].title, '新标题');
    const removed = clone(stored);
    assert.ok(dissolveFolder(group(removed), 'docs'));
    const adding = clone(stored);
    group(adding).tiles.push(createSiteTile({...newSite('cc'), folderId:'docs'}));
    for (const [left, right] of [[removed, adding], [adding, removed]]) {
      const after = mergeConfigV6ThreeWay(stored, left, right);
      assert.equal(validateConfigForSaveV6(after).ok, true);
      assert.deepEqual(ids(after), ['aa','bb','cc']);
      assert.deepEqual(group(after).folders, [{id:'empty', title:'空文件夹'}]);
    }
    assert.deepEqual(ids(adding, 'docs'), ['aa','cc']);

    // A boot-time save from a stale snapshot has no baseline and cannot imply a deletion.
    const stale = clone(base);
    group(stale).tiles[0].title = '修改后的站点';
    assert.ok(saveFolder(group(stale), {id:'work', title:'工作'}, ['bb'], [], true));
    const fallback = mergeConfigV6WithPersisted(adding, stale);
    assert.equal(validateConfigForSaveV6(fallback).ok, true);
    assert.deepEqual(ids(fallback,'docs'), ['aa','cc']);
    assert.deepEqual(ids(fallback,'work'), ['bb']);
    assert.equal(group(fallback).tiles[0].title, '修改后的站点');
    assert.equal(group(fallback).folders.length, 3);

    // Each device created a folder with different members. Keep both referenced
    // folders without resurrecting an empty folder removed by the newer device.
    const deviceA = clone(stored), deviceB = clone(base);
    assert.ok(saveFolder(group(deviceB), {id:'work', title:'工作'}, ['bb'], [], true));
    group(deviceB).revision.sequence = group(deviceA).revision.sequence + 1;
    for (const [left, right] of [[deviceA, deviceB], [deviceB, deviceA]]) {
      const after = mergeConfigV6SyncExportWithLocal(left, JSON.parse(buildConfigV6SyncPayload(right))).config;
      assert.deepEqual(ids(after, 'docs'), ['aa']);
      assert.deepEqual(ids(after, 'work'), ['bb']);
      assert.deepEqual(group(after).folders.map(item => item.id), ['work', 'docs']);
    }

    const original = clone(stored);
    original.layout.push(createWorkspace({id:'other', title:'开发', folders:[{id:'dev', title:'工具'}]}));
    const moving = clone(original), renaming = clone(original);
    assert.ok(moveIntoGroup(group(moving), moving.layout[1], 'aa', 'dev'));
    group(renaming).tiles[0].title = '并发改名';
    for (const [left, right] of [[moving, renaming], [renaming, moving]]) {
      const after = mergeConfigV6ThreeWay(original, left, right);
      assert.equal(validateConfigForSaveV6(after).ok, true);
      assert.deepEqual(ids(after, 'docs'), []);
      assert.deepEqual(sitesIn(after.layout[1], 'dev').map(site => site.title), ['并发改名']);
      assert.equal(after.layout.flatMap(g => g.tiles).filter(site => site.id === 'aa').length, 1);
    }
    assert.equal(group(moving).tiles.length, 2);
    assert.equal(moving.layout[1].tiles[0].title, 'aa');
    const legacy = clone(original);
    legacy.layout[1].tiles.push({...newSite('aa'), url:'https://another.test/'});
    const preserved = mergeConfigV6ThreeWay(legacy, clone(legacy), clone(legacy));
    assert.deepEqual(preserved.layout.map(g => g.tiles[0].url), ['https://aa.test/', 'https://another.test/']);
  `);
});

test('mixed desktop accepts empty middle cells and predicts the saved folder and card positions', async () => {
  await runBundledTypeScript('flow-drop-holes', `
    import assert from 'node:assert/strict';
    import {planFlowDrop} from '../../../src/core/tiles/flowDrop.ts';
    import {createWorkspace,createSiteTile,createComponentTile} from '../../../src/core/tiles/tileAccess.ts';
    import {desktopEntries,insertDesktopEntry} from '../../../src/core/tiles/mixedGrid.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    const options = {cols:16,unit:90,rowHeight:90,gap:28,rowGap:24,inset:0,trailing:0,align:'center'};
    const site = id => createSiteTile({id,title:id,url:'https://'+id+'.test/'});
    for (const useCard of [false,true]) {
      const tiles = Array.from({length:26},(_,i)=>site('s'+i));
      const folders = [0,1,2,18,30,31,32].map((flowIndex,i)=>({id:'f'+i,title:'group'+i,flowIndex,flowSize:{w:2,h:2}}));
      const id = useCard ? 'calendar' : 'folder:f3';
      if (useCard) {
        folders.splice(3,1);
        tiles.splice(15,0,createComponentTile('calendar',{id}));
      }
      tiles.push({...site('hidden'),folderId:'f4'});
      const group = createWorkspace({id:'qa',title:'desktop',tiles,folders});
      const entries = desktopEntries(group).map(t=>({id:t.id,...(t.tileType==='folder'?t.folder.flowSize:t.layouts.desktop)}));
      const plan = planFlowDrop(entries,id,options);
      assert.equal(entries[18].id,id);
      assert.equal(plan.onItem(id,.3,1860),undefined);
      assert.equal(plan.onItem('hidden',0,1860),undefined);
      assert.deepEqual(plan.inSpace(1220,275,1860).bounds,{left:1062,top:114,width:208,height:204});
      const blank = plan.inSpace(699,385,1860);
      assert.deepEqual(blank.bounds,{left:590,top:228,width:208,height:204});
      assert.deepEqual(blank.edge,{id:'s25',side:'before'});
      assert.equal(insertDesktopEntry(group,id,blank.edge.id,blank.edge.side),true);
      const cfg = migrateV5ToV6(structuredClone(defaultConfig),{deviceId:'flow-drop-test',migratedAt:1}).config;
      cfg.layout = [group];
      const saved = normalizeConfigV6(JSON.parse(JSON.stringify(cfg))).layout[0];
      assert.equal(desktopEntries(saved)[28].id,id);
      assert.equal(saved.tiles.find(t=>t.id==='hidden').folderId,'f4');
      assert.equal(desktopEntries(saved).length,entries.length);
    }
  `, {'.vue':'empty'});
});

test('flow drop handles adjacent targets, alignment, edit padding, gaps and short groups', async () => {
  await runBundledTypeScript('flow-drop-neighbors', `
    import assert from 'node:assert/strict';
    import {planFlowDrop} from '../../../src/core/tiles/flowDrop.ts';
    const m = {cols:10,unit:60,rowHeight:76,gap:12,rowGap:30,inset:16,trailing:0,align:'center'};
    const items = ['a','b','c'].map(id=>({id,w:1,h:1}));
    assert.equal(planFlowDrop(items,'missing',m),undefined);
    assert.equal(planFlowDrop(items.slice(0,1),'a',m),undefined);
    const plan = planFlowDrop(items,'b',m);
    assert.equal(plan.inSpace(250,54,500),undefined);
    assert.deepEqual(plan.onItem('a',.34,500),{edge:{id:'a',side:'before'},bounds:{left:148,top:16,width:60,height:76}});
    assert.deepEqual(plan.onItem('c',-.38,500),{edge:{id:'c',side:'after'},bounds:{left:292,top:16,width:60,height:76}});
    assert.deepEqual(plan.inSpace(482,54,500).edge,{id:'c',side:'after'});
    const big = {id:'large',w:2,h:2};
    const narrow = planFlowDrop([...items,big],'large',{...m,cols:2,align:'left'});
    assert.deepEqual(narrow.onItem('a',0,164).bounds,{left:16,top:16,width:132,height:182});
    assert.deepEqual(narrow.onItem('b',0,164).bounds,{left:16,top:122,width:132,height:182});
    const short = planFlowDrop([big,...items],'large',{...m,align:'right',trailing:1});
    assert.deepEqual(short.onItem('c',0,500).bounds,{left:352,top:16,width:132,height:182});
    assert.deepEqual(short.onItem('a',0,500).bounds,{left:280,top:16,width:132,height:182});
  `);
});

test('desktop folders start empty or with one site and survive moving the last member out', async () => {
  await runBundledTypeScript('empty-desktop-folders', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {buildConfigV6SyncPayload,restoreConfigV6FromSyncExport} from '../../../src/core/sync/v6Channel.ts';
    import {createWorkspace,createSiteTile,createComponentTile,getWorkspaceTileCount} from '../../../src/core/tiles/tileAccess.ts';
    import {moveIntoGroup,saveFolder,sitesIn,suggestFolderName} from '../../../src/core/tiles/siteFolders.ts';
    import {desktopEntries,createDesktopFolder,insertDesktopEntry} from '../../../src/core/tiles/mixedGrid.ts';
    const site = id => createSiteTile({id,title:id,url:'https://'+id+'.test/'});
    const ids = group => desktopEntries(group).map(e=>e.id);
    const cfg = normalizeConfigV6(migrateV5ToV6(JSON.parse(JSON.stringify(defaultConfig)),{deviceId:'test',migratedAt:1}).config);
    const roundTrip = g => {
      cfg.layout=[g];
      const normalized = normalizeConfigV6(JSON.parse(JSON.stringify(cfg)));
      assert.ok(validateConfigForSaveV6(normalized).ok);
      const saved = restoreConfigV6FromSyncExport(JSON.parse(buildConfigV6SyncPayload(normalized))).layout[0];
      assert.deepEqual(ids(saved),ids(g));
      assert.equal(getWorkspaceTileCount(saved,'desktop'),ids(g).length);
      return saved;
    };
    const blank = createWorkspace({id:'blank',title:'空白',tiles:[]});
    assert.ok(createDesktopFolder(blank,{id:'empty', title:suggestFolderName(blank)},[]));
    assert.deepEqual(ids(roundTrip(blank)),['folder:empty']);
    assert.equal(suggestFolderName(blank),'新建文件夹 2');

    const g = createWorkspace({id:'home',title:'常用',tiles:[site('a'),site('b'),createComponentTile('calendar',{id:'cal'}),site('c')]});
    assert.ok(createDesktopFolder(g,{id:'empty', title:'待整理'},[]));
    assert.deepEqual(ids(g),['a','b','cal','c','folder:empty']);
    assert.ok(insertDesktopEntry(g,'folder:empty','c','before'));
    assert.ok(createDesktopFolder(g,{id:'solo',title:'单个'},['b'],'b'));
    assert.deepEqual(ids(g),['a','folder:solo','cal','folder:empty','c']);
    assert.deepEqual(sitesIn(roundTrip(g),'solo').map(s=>s.id),['b']);
    assert.equal(createDesktopFolder(g,{id:'duplicate',title:'待整理'},['a']),false);
    assert.ok(moveIntoGroup(g,g,'a','empty'));
    assert.deepEqual(ids(g),['folder:solo','cal','folder:empty','c']);
    assert.ok(moveIntoGroup(g,g,'a'));
    assert.deepEqual(ids(g),['folder:solo','a','cal','folder:empty','c']);
    assert.ok(moveIntoGroup(g,g,'b','empty'));
    assert.deepEqual(sitesIn(g,'solo'),[]);
    assert.ok(saveFolder(g,{id:'solo',title:'组合'},['a','b'],[],false));
    assert.deepEqual(sitesIn(g,'empty'),[]);
    assert.deepEqual(sitesIn(g,'solo').map(s=>s.id),['a','b']);
    assert.deepEqual(ids(g),['folder:solo','cal','folder:empty','c']);
    assert.ok(saveFolder(g,{id:'solo',title:'组合'},[],['a','b'],false));
    assert.ok(moveIntoGroup(g,g,'c','empty'));
    assert.ok(moveIntoGroup(g,g,'c'));
    const restored = roundTrip(g);
    assert.deepEqual(ids(restored),['folder:solo','a','b','cal','folder:empty','c']);
    assert.deepEqual(restored.folders.map(f=>f.title),['待整理','组合']);
    assert.deepEqual(sitesIn(restored).map(s=>s.id),['a','b','c']);
    const canvas = createWorkspace({id:'canvas',title:'画布',tiles:[site('p')]});
    canvas.workspaceLayout.mode='canvas';
    canvas.tiles[0].layouts={desktop:{x:3,y:2,w:2,h:2},mobile:{x:1,y:0,w:1,h:1}};
    assert.ok(createDesktopFolder(canvas,{id:'pin',title:'位置'},['p']));
    assert.deepEqual(canvas.folders[0].layouts,canvas.tiles[0].layouts);
    assert.notEqual(canvas.folders[0].layouts.desktop,canvas.tiles[0].layouts.desktop);
  `,{'.vue':'empty'});
});

test('mixed grid keeps folder members hidden and preserves manual order, spans and canvas profiles', async () => {
  await runBundledTypeScript('mixed-grid', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {buildConfigV6SyncPayload,restoreConfigV6FromSyncExport} from '../../../src/core/sync/v6Channel.ts';
    import {createWorkspace,createSiteTile,createComponentTile} from '../../../src/core/tiles/tileAccess.ts';
    import {sitesIn} from '../../../src/core/tiles/siteFolders.ts';
    import {desktopEntries,insertDesktopEntry,createDesktopFolder,fitSize,mixedColumns} from '../../../src/core/tiles/mixedGrid.ts';
    const site = id => createSiteTile({id,title:id,url:'https://'+id+'.test/'});
    const group = createWorkspace({id:'home',title:'常用',tiles:[site('a'),createComponentTile('calendar',{id:'c'}),site('b'),site('d'),site('e')]});
    const ids = group => desktopEntries(group).map(e=>e.id);
    const legacy = createWorkspace({id:'old',title:'旧分组',tiles:[site('1'),site('2'),site('3'),createComponentTile('calendar',{id:'cal'})]});
    assert.deepEqual(ids(legacy),['1','2','3','cal']);
    assert.ok(insertDesktopEntry(legacy,'cal','1','before'));
    assert.deepEqual(ids(legacy),['cal','1','2','3']);
    assert.equal(legacy.tiles[0].id,'cal');
    assert.ok(insertDesktopEntry(legacy,'cal','3','after'));
    assert.deepEqual(ids(legacy),['1','2','3','cal']);
    assert.ok(createDesktopFolder(group,{id:'one',title:'日常'},['a','d'],'d'));
    assert.deepEqual(ids(group),['c','b','folder:one','e']);
    assert.ok(insertDesktopEntry(group,'folder:one','c','before'));
    assert.ok(insertDesktopEntry(group,'c','b','after'));
    assert.ok(insertDesktopEntry(group,'e','folder:one','before'));
    assert.deepEqual(ids(group),['e','folder:one','b','c']);
    assert.deepEqual(sitesIn(group,'one').map(t=>t.id),['a','d']);
    assert.equal(insertDesktopEntry(group,'a','c','after'),false);
    assert.equal(insertDesktopEntry(group,'e','bad','before'),false);
    group.folders[0].flowSize={w:3,h:3};
    group.tiles.find(tile=>tile.id==='e').flowSize={w:3,h:3};
    group.folders[0].layouts={desktop:{x:2,y:3,w:2,h:2},mobile:{x:0,y:0,w:1,h:1}};
    const cfg = normalizeConfigV6(migrateV5ToV6(JSON.parse(JSON.stringify(defaultConfig)),{deviceId:'test',migratedAt:1}).config);
    cfg.layout=[group];
    const normalized = normalizeConfigV6(cfg);
    assert.equal(validateConfigForSaveV6(normalized).ok,true);
    const restored = restoreConfigV6FromSyncExport(JSON.parse(buildConfigV6SyncPayload(normalized))).layout[0];
    assert.deepEqual(ids(restored),ids(group));
    assert.deepEqual(restored.folders,group.folders);
    assert.equal(restored.workspaceLayout.manualOrder,true);
    assert.deepEqual(fitSize(restored.folders[0].flowSize,2),{w:2,h:2});
    assert.deepEqual(fitSize(restored.folders[0].flowSize,16),{w:3,h:3});
    assert.deepEqual(restored.tiles.find(tile=>tile.id==='e').flowSize,{w:3,h:3});
    const small = {w:1,h:1}, big = {w:2,h:2};
    assert.equal(mixedColumns([big,small,small,small,small],18),4);
    assert.equal(mixedColumns([big,small,small],2),2);
    assert.equal(mixedColumns([small,big,small,big,small,big,small,small],14),9);
    assert.equal(mixedColumns([small,small,big],12),4);
    group.tiles.push(site('folder:one'));
    assert.equal(new Set(ids(group)).size,5);
    group.sortKey='name';
    assert.equal(insertDesktopEntry(group,'e','c','after'),false);
  `,{'.vue':'empty'});
});

test('day cards use local dates, validate imports and handle polar days and nights', async () => {
  await runBundledTypeScript('day-cards', `
    import assert from 'node:assert/strict';
    import {solarDay,defaultCity,readSolarCity,localDate,daysUntil,periodProgress} from '../../../src/features/widgets/builtins/day-cards/calendarMath.ts';
    const now = new Date(2024,1,29,23,59);
    assert.deepEqual(periodProgress(new Date(2024,0,1)).map(p=>p.fraction),[0,0,0,0]);
    assert.equal(periodProgress(new Date(2024,1,15,12))[2].fraction,0.5);
    assert.equal(periodProgress(new Date(2024,6,2))[3].fraction,0.5);
    assert.equal(localDate(now),'2024-02-29');
    assert.equal(daysUntil('2024-03-01',now),1);
    assert.equal(daysUntil('2024-02-28',now),-1);
    assert.equal(daysUntil('2024-02-29',now),0);
    assert.equal(daysUntil('2025-02-29',now),null);
    assert.equal(readSolarCity({...defaultCity,timezone:'invalid'}),null);
    assert.equal(readSolarCity({...defaultCity,latitude:120}),null);
    const summer = new Date('2026-06-21T04:00:00Z');
    const bj = solarDay(defaultCity,summer);
    assert.ok(bj.light && bj.rise.startsWith('04:') && bj.set.startsWith('19:') && bj.minutes > 880);
    assert.equal(solarDay(defaultCity,new Date('2026-06-20T17:00:00Z')).rise, bj.rise);
    const north = {...defaultCity,latitude:80,longitude:15,timezone:'Europe/Oslo'};
    assert.equal(solarDay(north,summer).phase,'极昼');
    assert.equal(solarDay(north,new Date('2026-12-21T12:00:00Z')).phase,'极夜');
  `);
});

test('IP cards share pending requests, preserve usable cache and report failed refresh', async () => {
  await runBundledTypeScript('ip-cards', `
    import assert from 'node:assert/strict';
    import {fetchIpInfo} from '../../../src/features/widgets/builtins/ip-info/ipInfoData.ts';
    const data = new Map();
    globalThis.localStorage = {getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return Response.json({ip:'203.0.113.8',connection:{isp:'Example',asn:65538}});
    };
    const items = await Promise.all([fetchIpInfo(true),fetchIpInfo(true),fetchIpInfo(false)]);
    assert.equal(calls,1);
    assert.equal(items[0].isp,'Example');
    assert.equal(items[1].asn,'65538');
    assert.equal((await fetchIpInfo()).ip,'203.0.113.8');
    assert.equal(calls,1);
    globalThis.fetch = async () => {calls++;return Response.json({success:false})};
    await assert.rejects(fetchIpInfo(true));
    assert.equal(calls,4);
    assert.equal((await fetchIpInfo()).ip,'203.0.113.8');
  `);
});

test('card picker searches all builtins, separates advanced recovery and persists per-instance choices', async () => {
  await runBundledTypeScript('card-catalog', `
    import assert from 'node:assert/strict';
    import {widgetRegistry} from '../../../src/core/registry/widgets.ts';
    import {filterCards, missingPackages, pickerTabs, resolvePickerGroup} from '../../../src/features/widgets/components/widget-panel/cardCatalog.ts';
    import {readWeatherCity, locationKey} from '../../../src/features/widgets/builtins/weather/weatherCity.ts';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {createSiteActions} from '../../../src/stores/config/siteActions.ts';
    import {createLayoutActions} from '../../../src/stores/config/layoutActions.ts';
    const byType = (tab, query='') => filterCards(widgetRegistry, tab, query).map(item => item.type);
    assert.deepEqual(byType('featured'), ['calendar','terminal_buffer','weather','photo_wall','daylight','ip_info','milestone','time_progress']);
    assert.equal(byType('more').length, 5);
    assert.equal(byType('game').length, 4);
    assert.equal(byType('tools').length, 6);
    assert.equal(byType('legacy').length, 3);
    assert.deepEqual(pickerTabs, ['featured','more','tools','game']);
    for (const tab of pickerTabs) {
      assert.deepEqual(byType(tab,' 照片墙 '), ['photo_wall']);
      assert.deepEqual(byType(tab,'BaSe64'), ['base64_codec']);
      assert.deepEqual(byType(tab,'便签'), ['terminal_buffer']);
      for (const widget of widgetRegistry) assert.ok(byType(tab,widget.label).includes(widget.type));
    }
    const oldGroups = [{id:'first'},{id:'current'}];
    assert.equal(resolvePickerGroup(oldGroups,'current'), 'current');
    assert.equal(resolvePickerGroup(oldGroups,'deleted'), 'first');
    assert.equal(resolvePickerGroup([],'deleted'), '');
    const groups = [{id:'home',title:'常用',tiles:[
      {id:'installed',tileType:'external:installed'},
      {id:'a',tileType:'external:missing',title:'纪念日'},
      {id:'b',tileType:'builtin:clock'},
      {id:'c',tileType:'site'},
    ]}];
    assert.deepEqual(missingPackages(groups,[{id:'external:installed'}]),[
      {id:'a',type:'external:missing',group:'常用',groupId:'home',name:'纪念日'},
    ]);
    assert.equal(missingPackages(groups,[{id:'external:installed'},{id:'external:missing'}]).length,0);

    const config = {value: normalizeConfigV6(migrateV5ToV6(structuredClone(defaultConfig),{deviceId:'cards',migratedAt:1}).config)};
    const {addWidget} = createLayoutActions(config, async () => {});
    const {updateComponentTileSettings} = createSiteActions(config, async () => {});
    const group = config.value.layout[0].id;
    const initialOrder = config.value.layout[0].tiles.map(t=>t.id);
    const cities = [{name:'A',latitude:5,longitude:10},{name:'B',latitude:5,longitude:11}];
    const ids = cities.map(weatherCity => {
      const widget = addWidget(group,'weather');
      assert.equal(updateComponentTileSettings(widget.id,{weatherCity}).success,true);
      return widget.id;
    });
    assert.notEqual(locationKey(cities[0]),locationKey(cities[1]));
    assert.equal(locationKey(readWeatherCity({name:'A',latitude:120,longitude:0})), 'auto');
    const dayCards = [
      ['daylight',{solarCity:{name:'A',latitude:15,longitude:10,timezone:'UTC'}}],
      ['milestone',{targetDate:'2028-02-29'}],
      ['milestone',{targetDate:'2025-03-01'}],
    ].map(([type,settings])=>{
      const card = addWidget(group,type);
      assert.equal(updateComponentTileSettings(card.id, settings).success,true);
      return {id:card.id,type,settings};
    });
    const photos = ['first','second'].map(id => {
      const widget = addWidget(group,'photo_wall');
      config.value.runtime.photo.widgets[widget.id] = {defaultId:id,items:[{source:'idb',blobKey:id,id,createdAt:1}]};
      return widget.id;
    });
    const restored = normalizeConfigV6(JSON.parse(JSON.stringify(config.value)));
    assert.equal(validateConfigForSaveV6(restored).ok,true);
    assert.deepEqual(ids.map(id => readWeatherCity(restored.layout[0].tiles.find(item => item.id === id).settings.weatherCity)),cities);
    for(const {id,type,settings} of dayCards) {
      const card = restored.layout[0].tiles.find(t=>t.id===id);
      assert.equal(card.tileType,'builtin:'+type);
      assert.deepEqual(card.settings,settings);
    }
    assert.deepEqual(photos.map(id => restored.runtime.photo.widgets[id].defaultId),['first','second']);
    const {desktopEntries} = await import('../../../src/core/tiles/mixedGrid.ts');
    assert.deepEqual(desktopEntries(restored.layout[0]).map(t=>t.id),[...initialOrder,...ids,...dayCards.map(c=>c.id),...photos]);
    const second = structuredClone(restored.layout[0]);
    second.id='canvas';
    second.tiles = [structuredClone(second.tiles[0])];
    second.tiles[0].id='canvas-site';
    second.tiles[0].layouts={desktop:{x:1,y:7,w:1,h:1},mobile:{x:0,y:9,w:2,h:2}};
    second.workspaceLayout.mode='canvas';
    config.value.layout.push(second);
    const last = addWidget('canvas','calendar');
    assert.equal(last.layouts.desktop.y,8);
    assert.equal(last.layouts.mobile.y,11);
    assert.equal(second.tiles.at(-1).id,last.id);
  `, {'.vue':'empty'});
});

test('V6 WebDAV honors site moves and the newer workspace order without merging unrelated sites', async () => {
  await runBundledTypeScript('webdav-moves', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6, validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {buildConfigV6SyncPayload, mergeConfigV6SyncExportWithLocal} from '../../../src/core/sync/v6Channel.ts';
    import {createWorkspace, createSiteTile, touchRevision} from '../../../src/core/tiles/tileAccess.ts';
    import {moveIntoGroup, touchWorkspace} from '../../../src/core/tiles/siteFolders.ts';

    const clone = value => JSON.parse(JSON.stringify(value));
    const base = normalizeConfigV6(migrateV5ToV6(clone(defaultConfig), {deviceId:'move', migratedAt:1}).config);
    const site = id => createSiteTile({id, title:id, url:'https://' + id + '.test/', createdAt:100});
    base.layout = [
      createWorkspace({id:'home', tiles:[site('aa'), site('bb'), site('cc')]}),
      createWorkspace({id:'other', folders:[{id:'dest',title:'目标'}], tiles:[site('xx')]}),
    ];
    const ids = config => config.layout.map(group => group.tiles.map(tile => tile.id));
    const bothDirections = (a, b, check) => {
      const unchanged = JSON.stringify([a,b]);
      for (const [left, right] of [[a,b], [b,a]]) {
        const after = mergeConfigV6SyncExportWithLocal(left, JSON.parse(buildConfigV6SyncPayload(right))).config;
        assert.ok(validateConfigForSaveV6(after).ok);
        check(after);
      }
      assert.equal(JSON.stringify([a,b]), unchanged);
    };
    const moved = clone(base);
    assert.ok(moveIntoGroup(moved.layout[0], moved.layout[1], 'aa', undefined, 0));
    assert.ok(moved.layout[1].tiles[0].revision.sequence > base.layout[0].tiles[0].revision.sequence);
    bothDirections(moved, base, after => assert.deepEqual(ids(after), [['bb','cc'],['aa','xx']]));

    const newDestination = clone(base);
    newDestination.layout.push(createWorkspace({id:'new'}));
    assert.ok(moveIntoGroup(newDestination.layout[0], newDestination.layout[2], 'bb'));
    bothDirections(base, newDestination, after => assert.deepEqual(ids(after), [['aa','cc'],['xx'],['bb']]));

    const filed = clone(base), renamed = clone(base);
    assert.ok(moveIntoGroup(filed.layout[0], filed.layout[1], 'aa', 'dest', 0));
    renamed.layout[0].tiles[0].title = '并发改名';
    touchRevision(renamed.layout[0].tiles[0], filed.layout[1].tiles[0].revision.updatedAt + 1);
    bothDirections(filed, renamed, after => {
      assert.deepEqual(ids(after), [['bb','cc'],['aa','xx']]);
      assert.equal(after.layout[1].tiles[0].folderId, 'dest');
      assert.equal(after.layout[1].tiles[0].title, '并发改名');
    });

    const sorted = clone(base), edited = clone(base);
    sorted.layout[0].tiles.reverse();
    touchWorkspace(sorted.layout[0]);
    edited.layout[0].tiles[0].title = '独立编辑';
    touchRevision(edited.layout[0].tiles[0]);
    edited.layout[0].tiles.push(site('dd'));
    bothDirections(edited, sorted, after => {
      assert.deepEqual(ids(after), [['cc','bb','aa','dd'],['xx']]);
      assert.equal(after.layout[0].tiles[2].title, '独立编辑');
    });

    for (const patch of [{url:'https://different.test/'}, {createdAt:200}, {id:'different'}]) {
      const distinct = clone(moved);
      Object.assign(distinct.layout[1].tiles[0], patch);
      bothDirections(distinct, base, after => {
        assert.deepEqual(ids(after), [['bb','cc','aa'],[patch.id || 'aa','xx']]);
        assert.equal(after.layout[1].tiles[0].url, patch.url || 'https://aa.test/');
      });
    }
    const legacy = clone(base);
    legacy.layout.push(createWorkspace({id:'legacy',tiles:[site('aa')]}));
    bothDirections(legacy, moved, after => {
      assert.deepEqual(ids(after), [['bb','cc','aa'],['aa','xx'],['aa']]);
    });
  `);
});

test('cold boot preserves revisions and commits the first missing-card deletion without losing a concurrent edit', async () => {
  await runBundledTypeScript('cold-boot-first-delete', `
    import assert from 'node:assert/strict';
    import {ref} from 'vue';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {configRepository} from '../../../src/core/config/repository.ts';
    import {createConfigPersistence} from '../../../src/stores/config/persistence.ts';
    import {createLifecycleActions} from '../../../src/stores/config/lifecycleActions.ts';
    import {createLayoutActions} from '../../../src/stores/config/layoutActions.ts';
    import {createSiteActions} from '../../../src/stores/config/siteActions.ts';
    import {createWorkspace, createSiteTile, createExternalComponentTile, setTileTitle} from '../../../src/core/tiles/tileAccess.ts';
    import {touchWorkspace} from '../../../src/core/tiles/siteFolders.ts';

    const previousWindow = globalThis.window;
    const previousStorage = globalThis.localStorage;
    const values = new Map();
    globalThis.window = {addEventListener() {}, removeEventListener() {}};
    globalThis.localStorage = {
      getItem(key) {return values.get(key) ?? null;},
      setItem(key, value) {values.set(key, String(value));},
      removeItem(key) {values.delete(key);},
    };
    const clone = value => JSON.parse(JSON.stringify(value));
    const initial = normalizeConfigV6(migrateV5ToV6(clone(defaultConfig), {deviceId:'cold', migratedAt:1}).config);
    initial.layout = [createWorkspace({id:'archive', title:'归档', tiles:[
      createExternalComponentTile('external:demo/missing', {id:'missing', title:'归档', createdAt:1}),
      createSiteTile({id:'keep', title:'常用', url:'https://example.test/', createdAt:1}),
    ]})];
    const tiles = cfg => cfg.layout[0].tiles;

    async function checkFirstDelete({untitled = false, concurrent = false} = {}) {
      const seed = clone(initial);
      if (untitled) delete tiles(seed)[0].title;
      await configRepository.save(seed, {replace:true});
      const config = ref(clone(initial));
      const deps = {config, isLoaded:ref(false), applyingExternal:ref(false), localRevision:ref(0)};
      const persistence = createConfigPersistence(deps);
      let save;
      const saveConfig = () => save = persistence.flushConfig();
      const {normalizeLayoutItems} = createLayoutActions(config, saveConfig);
      const {removeSite} = createSiteActions(config, saveConfig);
      const {loadConfig} = createLifecycleActions({
        ...deps, rssCache:ref({}), normalizeLayoutItems, saveConfig,
        markCommittedConfig:persistence.markCommittedConfig, startScheduler() {},
        onLoadWarning:message => assert.fail(message),
      });
      try {
        await loadConfig();
        const boot = clone(tiles(config.value));
        assert.equal(boot[0].tileType, 'external:demo/missing');
        if (concurrent) {
          const base = await configRepository.load();
          const other = clone(base);
          setTileTitle(tiles(other)[0], '另一页修改');
          await configRepository.save(other, {base});
        }

        // Observe exactly the save triggered by removal. A second save masked this regression.
        touchWorkspace(config.value.layout[0]);
        removeSite('archive', 'missing');
        assert.equal(await save, true);
        const persisted = await configRepository.load();
        const expected = concurrent ? ['keep','missing'] : ['keep'];
        for (const snapshot of [persisted, config.value]) {
          assert.deepEqual(tiles(snapshot).map(tile => tile.id).sort(), expected);
          if (concurrent) assert.equal(tiles(snapshot).find(tile => tile.id === 'missing').title, '另一页修改');
        }
        if (!untitled) assert.deepEqual(boot.map(t => t.revision), tiles(seed).map(t => t.revision));
        const before = clone(tiles(config.value));
        normalizeLayoutItems();
        normalizeLayoutItems();
        assert.deepEqual(clone(tiles(config.value)), before);
      } finally {
        persistence.destroy();
      }
    }
    try {
      await checkFirstDelete();
      // Legacy title repair can legitimately mutate the in-memory copy during boot.
      await checkFirstDelete({untitled:true});
      await checkFirstDelete({concurrent:true});
    } finally {
      globalThis.window = previousWindow;
      globalThis.localStorage = previousStorage;
    }
  `, {'.vue':'empty'});
});

test('a delayed storage refresh cannot roll back a newly saved appearance', async () => {
  await runBundledTypeScript('persistence-refresh-race', `
    import assert from 'node:assert/strict';
    import {ref, nextTick} from 'vue';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {normalizeConfigV6} from '../../../src/core/config/v6.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {configRepository} from '../../../src/core/config/repository.ts';
    import {createConfigPersistence} from '../../../src/stores/config/persistence.ts';
    const clone = value => JSON.parse(JSON.stringify(value));
    const initial = normalizeConfigV6(migrateV5ToV6(clone(defaultConfig), {deviceId:'race',migratedAt:1}).config);
    let persisted = clone(initial);
    let beginRead, finishRead;
    const started = new Promise(resolve => beginRead = resolve);
    const release = new Promise(resolve => finishRead = resolve);
    configRepository.load = async () => {const snapshot=clone(persisted);beginRead();await release;return snapshot;};
    configRepository.save = async candidate => {persisted=clone(candidate);return clone(persisted);};
    globalThis.window = {addEventListener(){},removeEventListener(){}};
    const config = ref(clone(initial));
    const persistence = createConfigPersistence({config,isLoaded:ref(true),applyingExternal:ref(false),localRevision:ref(0)});
    persistence.markCommittedConfig(config.value);
    try {
      const refreshing = persistence.refreshConfig();
      await started;
      config.value.layout[0].tiles[0].styleOverride = {radius:18,elevation:3};
      await nextTick();
      const saving = persistence.flushConfig();
      await Promise.race([saving,new Promise(resolve=>setTimeout(resolve,30))]);
      finishRead();
      await Promise.all([saving,refreshing]);
      assert.equal(config.value.layout[0].tiles[0].styleOverride?.elevation,3);
      assert.equal(persisted.layout[0].tiles[0].styleOverride?.elevation,3);
    } finally {persistence.destroy();}
  `);
});

test('folder previews fit actual sites, preserve desktop-independent limits and center sparse rows', async () => {
  await runBundledTypeScript('folder-previews', `
    import assert from 'node:assert/strict';
    import {folderPreviewLayout as plan} from '../../../src/core/tiles/siteFolders.ts';
    assert.deepEqual(plan(0), {cols:1,rows:1,visible:0,remaining:0});
    assert.deepEqual(plan(1,'3x3'), {cols:1,rows:1,visible:1,remaining:0});
    assert.deepEqual(plan(2,'2x2',218,192), {cols:2,rows:1,visible:2,remaining:0});
    assert.deepEqual(plan(2,'3x3',62,170), {cols:1,rows:2,visible:2,remaining:0});
    assert.deepEqual(plan(3,'auto',190,190), {cols:2,rows:2,visible:3,remaining:0});
    assert.deepEqual(plan(5,'auto',190,190), {cols:3,rows:2,visible:5,remaining:0});
    assert.deepEqual(plan(12,'2x2',260,58), {cols:4,rows:1,visible:4,remaining:8});
    assert.deepEqual(plan(12,'3x3',210,210), {cols:3,rows:3,visible:9,remaining:3});
    for (const [w,h] of [[52,52],[224,55],[60,224],[362,158],[0,0]]) {
      for (let n=0;n<=30;n++) {
        const {cols,rows,visible,remaining}=plan(n,'auto',w,h);
        assert.equal(visible,Math.min(n,9));
        assert.equal(visible+remaining,n);
        assert.ok(cols*rows>=visible && rows>=1 && cols>=1);
        if (visible) assert.ok((rows-1)*cols<visible);
      }
    }
  `);
});

test('account vault preserves legacy notes and isolates multiple logins per tile', async () => {
  await runBundledTypeScript('private-account-notes', `
    import assert from 'node:assert/strict';
    import {newAccount, unlockNotes, sealNotes, updateAccounts} from '../../../src/core/privacy/accountNotes.ts';
    import {newNotesSalt, deriveNotesKey, encryptString} from '../../../src/core/privacy/vaultCrypto.ts';
    const master = crypto.randomUUID();
    const first = {id:'tile-test-001',title:'test-site-01',account:'tester@invalid.example',note:'已有的私密备注'};
    const other = {id:'tile-test-002',title:'test-site-02',account:'',note:'仅有备注的旧记录'};
    const salt = newNotesSalt();
    const key = await deriveNotesKey(master,salt);
    const legacy = {version:1, salt, ciphertext:await encryptString(JSON.stringify({version:1,entries:[first,other]}),key)};
    const before = JSON.stringify(legacy);
    const session = await unlockNotes(master,legacy);
    assert.equal(JSON.stringify(legacy),before);
    assert.equal(session.key.extractable,false);
    assert.deepEqual(session.entries.map(e=>[e.tileId,e.account,e.password,e.note]),[
      [first.id,first.account,'',first.note],[other.id,'','',other.note],
    ]);
    const second = {...newAccount(first),label:'工作账号',account:'another@invalid.example',password:' '+crypto.randomUUID()+' '};
    const list = updateAccounts(session.entries,second);
    assert.equal(session.entries.length,2);
    assert.equal(list.filter(e=>e.tileId===first.id).length,2);
    assert.notEqual(second.id,session.entries[0].id);
    const envelope = await sealNotes(session,list);
    assert.equal(envelope.version,2);
    const encoded = JSON.stringify(envelope);
    for (const value of [master, first.account, first.note, second.id, second.title, second.tileId, second.label, second.account, second.password.trim()]) {
      assert.equal(encoded.includes(value), false);
    }
    const reopened = await unlockNotes(master, JSON.parse(encoded));
    assert.deepEqual(reopened.entries,list);
    const edited = {...reopened.entries[0],password:crypto.randomUUID(),label:'个人'};
    const afterEdit = updateAccounts(reopened.entries,edited);
    assert.deepEqual(afterEdit,[edited,session.entries[1],second]);
    const deleted = updateAccounts(afterEdit,edited,true);
    assert.deepEqual(deleted,[session.entries[1],second]);
    const afterDelete = await unlockNotes(master,await sealNotes(reopened,deleted));
    assert.deepEqual(afterDelete.entries,deleted);
    assert.equal(afterDelete.entries[1].password,second.password);
    assert.throws(()=>updateAccounts(list,{...second,tileId:other.id},true));
    assert.throws(()=>updateAccounts(list,newAccount(first)));
    assert.throws(()=>updateAccounts(list,{...newAccount(first),password:second.password}));
    const updated = await sealNotes(reopened,[]);
    assert.deepEqual((await unlockNotes(master,updated)).entries,[]);
  `);
});

test('changing the account master password reseals all records and rejects incorrect unlocks', async () => {
  await runBundledTypeScript('account-master-change', `
    import assert from 'node:assert/strict';
    import {newAccount, unlockNotes, sealNotes} from '../../../src/core/privacy/accountNotes.ts';
    const oldMaster = crypto.randomUUID(), newMaster = crypto.randomUUID();
    await assert.rejects(unlockNotes('abc'));
    const list = ['first','second'].map(account=>({...newAccount({id:'id',title:'site'}),account,password:crypto.randomUUID()}));
    const initial = await unlockNotes(oldMaster);
    const old = await sealNotes(initial,list);
    const session = await unlockNotes(oldMaster,old);
    assert.notEqual((await sealNotes(session,list)).ciphertext,old.ciphertext);
    const next = await sealNotes(await unlockNotes(newMaster),session.entries);
    assert.notEqual(next.salt,old.salt);
    assert.deepEqual((await unlockNotes(newMaster,next)).entries,list);
    await assert.rejects(unlockNotes(oldMaster,next));
    await assert.rejects(unlockNotes(newMaster,{...next,ciphertext:next.ciphertext.slice(4)}));
    await assert.rejects(unlockNotes(newMaster,{...next,version:1}));
    await assert.rejects(unlockNotes(newMaster,{...next,version:3}));
    const duplicate = await sealNotes(initial,[list[0],list[0]]);
    await assert.rejects(unlockNotes(oldMaster,duplicate));
  `);
});

test('encrypted account backups restore, reject damaged files and merge without losing conflicting edits', async () => {
  await runBundledTypeScript('account-transfers', `
    import assert from 'node:assert/strict';
    import {newAccount, unlockNotes, sealNotes} from '../../../src/core/privacy/accountNotes.ts';
    import {encodeBackup, decodeBackup, prepareRestore} from '../../../src/core/privacy/accountBackup.ts';
    const pass = crypto.randomUUID(), other = crypto.randomUUID();
    const record = {...newAccount({id:'tile-backup',title:'Sample site'}),account:'qa@invalid.example',password:crypto.randomUUID(),note:'私密备注'};
    const backup = await sealNotes(await unlockNotes(pass),[record]);
    const text = encodeBackup({...backup, entries:[record], password:pass});
    for (const value of [record.tileId, record.account, record.title, record.password, record.note, pass]) {
      assert.equal(text.includes(value),false);
    }
    const source = decodeBackup(text);
    assert.deepEqual(source,backup);
    assert.throws(()=>decodeBackup(JSON.stringify({version:6,workspaces:[]})));
    assert.throws(()=>decodeBackup(text.slice(1)));
    assert.throws(()=>decodeBackup(encodeBackup({...source,salt:''})));
    await assert.rejects(prepareRestore({...source,ciphertext:source.ciphertext.slice(4)},pass));
    await assert.rejects(prepareRestore(source,other));
    assert.deepEqual(await prepareRestore(source,pass),{next:source,count:1});
    const changed = {...record,password:crypto.randomUUID()};
    const local = await sealNotes(await unlockNotes(other),[changed]);
    await assert.rejects(prepareRestore(source,pass,local,'','replace'));
    const merged = await prepareRestore(source,pass,local,other);
    assert.equal(merged.count,1);
    const result = await unlockNotes(other,merged.next);
    assert.deepEqual(result.entries.map(e=>e.password),[changed.password,record.password]);
    assert.notEqual(result.entries[0].id,result.entries[1].id);
    assert.deepEqual(await prepareRestore(source,pass,merged.next,other),{next:merged.next,count:0});
    assert.deepEqual(await prepareRestore(source,pass,local,other,'replace'),{next:source,count:1});
  `);
});

test('WebDAV account sync requires destination-specific opt-in and protects concurrent updates', async () => {
  await runBundledTypeScript('account-dav', `
    import assert from 'node:assert/strict';
    import {getAccountLink, setAccountSync, syncAccounts, syncDecision} from '../../../src/core/privacy/accountSync.ts';
    import {newAccount, unlockNotes, sealNotes} from '../../../src/core/privacy/accountNotes.ts';
    import {accountFile, encodeBackup} from '../../../src/core/privacy/accountBackup.ts';
    import {uploadToWebDavDetailed} from '../../../src/shared/utils/webdav.ts';
    assert.equal(syncDecision(),'empty');
    assert.equal(syncDecision('a'),'upload');
    assert.equal(syncDecision(undefined,'b'),'download');
    assert.equal(syncDecision('a','b'),'conflict');
    assert.equal(syncDecision('a','b','b'),'upload');
    assert.equal(syncDecision('a','b','a'),'download');
    assert.equal(syncDecision('a','b','c'),'conflict');
    assert.equal(syncDecision('a',undefined,'a'),'conflict');
    assert.equal(syncDecision('a','a','b'),'same');
    const realStorage = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
    const realDB = globalThis.indexedDB, realFetch = globalThis.fetch;
    const items = new Map();
    const profile = {provider:'webdav',url:'https://dav.example.invalid/',folder:'voidtab',filename:'backup.json',username:'qa',password:crypto.randomUUID(),enabled:true,autoSync:true};
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:k=>items.get(k),setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)
    }});
    const session = await unlockNotes(crypto.randomUUID());
    const record = {...newAccount({id:'tile',title:'site'}),account:'test@invalid.example',password:crypto.randomUUID()};
    let local = await sealNotes(session,[record]);
    let remote, race = false, etag = '"1"', offline = false;
    const calls = [];
    // Serve one readonly local snapshot, as a tab would see it before a conditional PUT.
    globalThis.indexedDB = {open(){
      const request = {result:{close(){},transaction(){
        const tx = {objectStore(){return {get(){
          const result={result:local};
          queueMicrotask(()=>{result.onsuccess();tx.oncomplete()});
          return result;
        }}}};
        return tx;
      }}};
      queueMicrotask(()=>request.onsuccess());
      return request;
    }};
    globalThis.fetch = async (url, options) => {
      calls.push({url,method:options.method,headers:options.headers});
      if(offline) throw new Error('offline');
      if(options.method==='MKCOL') return new Response('',{status:405});
      if(options.method==='GET') return remote ? new Response(remote,{headers:{etag}}) : new Response('',{status:404});
      if(race) return new Response('',{status:412});
      remote=options.body;
      return new Response('',{status:201});
    };
    try {
      assert.equal((await uploadToWebDavDetailed(profile,{},'dir/%76oidtab-accounts.json')).ok,false);
      await syncAccounts(profile);
      assert.equal(calls.length,0);
      await assert.rejects(setAccountSync({...profile,url:'http://dav.example.invalid'},true));
      await assert.rejects(setAccountSync({...profile,filename:accountFile},true));
      await setAccountSync(profile,true);
      assert.equal(JSON.stringify([...items]).includes(profile.password),false);
      for(const diff of [{username:'other'},{url:'https://changed.invalid/'},{folder:'other'}]) {
        await syncAccounts({...profile,...diff});
      }
      assert.equal(calls.length,0);
      await syncAccounts(profile);
      assert.deepEqual(calls.map(c=>c.method),['GET','MKCOL','PUT']);
      assert.equal(calls.at(-1).url,profile.url+'voidtab/'+accountFile);
      assert.equal(calls.at(-1).headers.get('If-None-Match'),'*');
      assert.equal(remote,encodeBackup(local));
      assert.equal(remote.includes(record.password),false);
      const original = remote, base = (await getAccountLink(profile)).base;
      local=await sealNotes(session,[]);
      race=true;
      await assert.rejects(syncAccounts(profile),/已变更/);
      assert.equal(calls.at(-1).headers.get('If-Match'),etag);
      assert.equal(remote,original);
      assert.equal((await getAccountLink(profile)).base,base);
      race=false;
      etag='W/"1"';
      await assert.rejects(syncAccounts(profile),/ETag/);
      assert.equal(calls.at(-1).method,'GET');
      offline=true;
      await assert.rejects(syncAccounts(profile));
      offline=false;
      assert.equal((await getAccountLink(profile)).base,base);
      remote=encodeBackup(await sealNotes(session,[{...record,note:'other edit'}]));
      assert.match((await syncAccounts(profile)).message,/暂停覆盖/);
      assert.equal(calls.at(-1).method,'GET');
      await setAccountSync(profile,false);
      const previous = calls.length;
      await syncAccounts(profile);
      assert.equal(calls.length,previous);
      assert.equal(items.size,0);
    } finally {
      globalThis.fetch=realFetch;
      if(realDB) globalThis.indexedDB=realDB;
      else delete globalThis.indexedDB;
      if(realStorage) Object.defineProperty(globalThis,'localStorage',realStorage);
      else delete globalThis.localStorage;
    }
  `);
});

test('password expiry checks the latest copy twice and leaves later or unreadable contents untouched', async () => {
  await runBundledTypeScript('clipboard-expiry', `
    import assert from 'node:assert/strict';
    import {makeTicket,clearIfOwned,expiryMs} from '../../../src/core/privacy/passwordClipboard.ts';
    const text=crypto.randomUUID(),html='voidtab-'+crypto.randomUUID(),before=Date.now();
    const ticket=await makeTicket(text,html);
    assert.equal(expiryMs,30000);
    assert.ok(ticket.expires>=before+expiryMs && ticket.expires<=Date.now()+expiryMs);
    assert.equal(JSON.stringify(ticket).includes(text),false);
    let clears=0;
    const attempt=(read,active=()=>true)=>clearIfOwned(ticket,read,()=>{clears++},active);
    assert.equal(await attempt(()=>({text,html:''})),false);
    assert.equal(await attempt(()=>({text,html:'voidtab-'+crypto.randomUUID()})),false);
    assert.equal(await attempt(()=>({text:'new',html})),false);
    assert.equal(await attempt(()=>{throw new Error('permission denied')}),false);
    assert.equal(await attempt(()=>({text,html}),()=>false),false);
    let reads=0;
    assert.equal(await attempt(()=>++reads===1 ? {text,html} : {text:'new',html:''}),false);
    assert.equal(clears,0);
    assert.equal(await attempt(()=>({text,html})),true);
    assert.equal(clears,1);
  `);
});

test('wallpaper appearance follows the photo, respects original colours and leaves folder opacity independent', async () => {
  await runBundledTypeScript('wallpaper-appearance', `
    import assert from 'node:assert/strict';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    import {wallpaperAppearance,restoreOriginalWallpaper} from '../../../src/core/wallpaper/appearance.ts';
    import {setMediaWallpaper} from '../../../src/core/wallpaper/catalog.ts';
    import {applyThemePackToTheme} from '../../../src/core/theme/applyThemePack.ts';
    import {themePackPresets} from '../../../src/core/theme/themePackPresets.ts';
    const {theme} = normalizeConfig({});
    setMediaWallpaper(theme,'./wallpapers/lantern.webp','image');
    theme.mode='light';
    const night=wallpaperAppearance(theme,.18);
    assert.equal(night.tone,'dark');
    assert.ok(night.mask.startsWith('rgba(0,0,0,'));
    theme.mode='dark';
    assert.deepEqual(wallpaperAppearance(theme,.18),night);
    assert.equal(wallpaperAppearance(theme,.85).tone,'light');
    assert.equal(wallpaperAppearance(theme).tone,'dark');
    theme.readability.strength=0;
    assert.equal(wallpaperAppearance(theme,.18).mask,'transparent');
    Object.assign(theme.readability,{mode:'lighten',strength:100,blur:7,desaturate:20});
    assert.equal(wallpaperAppearance(theme,.44).mask,'rgba(255,255,255, 0.35)');
    assert.equal(wallpaperAppearance(theme,.44).tone,'light');
    theme.readability.mode='darken';
    assert.equal(wallpaperAppearance(theme,.8).tone,'dark');
    theme.readability.tint='#8AF';
    assert.equal(wallpaperAppearance(theme,.24).mask,'rgba(136,170,255, 0.35)');
    theme.opacity=.5;
    theme.blur=10;
    theme.folderOpacity=0;
    assert.equal(wallpaperAppearance(theme,.85).tone,'dark');
    restoreOriginalWallpaper(theme);
    assert.deepEqual(wallpaperAppearance(theme,.18),{tone:'dark',mask:'transparent',brightness:1,blur:0,desaturate:0});
    assert.equal(theme.blur,0);
    assert.equal(theme.wallpaper,'./wallpapers/lantern.webp');
    for (const preset of themePackPresets) {
      applyThemePackToTheme(theme,preset);
      assert.equal(theme.opacity,1);
      assert.equal(theme.blur,0);
      assert.equal(theme.readability.enabled,false);
      assert.equal(theme.folderOpacity,0);
    }
    const fresh=normalizeConfig({}).theme;
    setMediaWallpaper(fresh,'idb:demo','video');
    assert.equal(fresh.blur,0);
    assert.equal(fresh.opacity,1);
    assert.equal(fresh.wallpaperType,'video');
  `);
});

test('folder background intensity validates, syncs and retains zero across V6 reload', async () => {
  await runBundledTypeScript('folder-background', `
    import assert from 'node:assert/strict';
    import {defaultConfig} from '../../../src/core/config/default.ts';
    import {migrateV5ToV6} from '../../../src/core/config/migrateV5ToV6.ts';
    import {normalizeConfigV6,validateConfigForSaveV6} from '../../../src/core/config/v6.ts';
    import {hashConfig} from '../../../src/core/sync/hash.ts';
    import {buildConfigV6SyncPayload,restoreConfigV6FromSyncExport} from '../../../src/core/sync/v6Channel.ts';
    const legacy = migrateV5ToV6(JSON.parse(JSON.stringify(defaultConfig)),{deviceId:'test',migratedAt:1}).config;
    delete legacy.theme.folderOpacity;
    const original=normalizeConfigV6(legacy);
    const hash=hashConfig(original);
    assert.equal(original.theme.folderOpacity,32);
    for(const [input,expected] of [[-1,0],[0,0],['22',22],[100,100],[110,100],['bad',32]]) {
      const cfg=normalizeConfigV6({...original,theme:{...original.theme,folderOpacity:input}});
      assert.equal(cfg.theme.folderOpacity,expected);
      assert.ok(validateConfigForSaveV6(cfg).ok);
      assert.equal(hashConfig(cfg)===hash, expected===32);
      const restored=restoreConfigV6FromSyncExport(JSON.parse(buildConfigV6SyncPayload(cfg)));
      assert.equal(restored.theme.folderOpacity,expected);
    }
  `,{'.vue':'empty'});
});

test('bundled wallpaper choices survive reload and work in both photo pickers', async () => {
  await runBundledTypeScript('wallpaper-library', `
    import assert from 'node:assert/strict';
    import {readFile} from 'node:fs/promises';
    import {wallpapers,wallpaperFor,setImageWallpaper} from '../../../src/core/wallpaper/catalog.ts';
    import {normalizeConfig} from '../../../src/core/config/normalize.ts';
    const theme = normalizeConfig({}).theme;
    assert.ok(wallpapers.length > 0 && wallpapers.length + 3 <= 10);
    for(const item of wallpapers) {
      for(const path of [item.url,item.thumbnail]) {
        const data=await readFile('public/'+path);
        assert.equal(data.toString('ascii',8,12),'WEBP');
      }
      const photo = {source:'url',url:item.url,id:item.title,createdAt:1};
      const url = await wallpaperFor({source:'photo',photo});
      assert.equal(url,await wallpaperFor({source:'builtin',url:item.url}));
      setImageWallpaper(theme,url);
      assert.equal(normalizeConfig({theme}).theme.wallpaper,url);
      assert.equal(theme.wallpaperType,'image');
    }
    assert.equal(theme.blur,0);
    theme.blur=4;
    setImageWallpaper(theme,await wallpaperFor({source:'upload',key:'demo'}));
    assert.equal(theme.wallpaper,'idb:demo');
    assert.equal(theme.blur,4);
    await assert.rejects(wallpaperFor({source:'photo',photo:{source:'url',url:'file:///bad'}}));
  `);
});

test('leaving a tab flushes a pending gap edit once before debounce expires', async () => {
  await runBundledTypeScript('pending-tab-edit', `
    import assert from 'node:assert/strict';
    import {ref,nextTick} from 'vue';
    import {createConfigPersistence} from '../../../src/stores/config/persistence.ts';
    import {configRepository} from '../../../src/core/config/repository.ts';
    globalThis.window = new EventTarget();
    globalThis.document = Object.assign(new EventTarget(),{hidden:true});
    const config = ref({theme:{flowGrid:{rowGap:11}}});
    const saved = [];
    configRepository.save = async snapshot => {saved.push(snapshot.theme.flowGrid.rowGap);return snapshot;};
    const persistence = createConfigPersistence({config,isLoaded:ref(true),applyingExternal:ref(false),localRevision:ref(0)});
    try {
      config.value.theme.flowGrid.rowGap = 28;
      await nextTick();
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(saved,[28]);
    } finally {persistence.destroy();delete globalThis.window;delete globalThis.document;}
  `);
});

let failed = 0;
for (const check of checks) {
  try {
    await check.fn();
    console.log(`ok - ${check.name}`);
  } catch (error) {
    failed += 1;
    console.error(`not ok - ${check.name}`);
    console.error(error);
  }
}

if (failed > 0) {
  console.error(`${failed} test(s) failed`);
  await rm(tmpRoot, {recursive: true, force: true});
  process.exit(1);
}

await rm(tmpRoot, {recursive: true, force: true});
console.log(`${checks.length} test(s) passed`);
