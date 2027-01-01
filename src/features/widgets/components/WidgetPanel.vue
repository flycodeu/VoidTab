<script setup lang="ts">
import {computed, defineAsyncComponent, ref, watch} from 'vue';
import {
  PhToolbox, PhArrowLeft, PhCaretDown, PhCheck, PhCloud, PhCode, PhDownloadSimple, PhFlask, PhFolderSimple,
  PhGameController, PhMagnifyingGlass, PhPackage, PhPlus, PhPower, PhPuzzlePiece, PhSquaresFour,
  PhStar, PhTrash, PhUploadSimple, PhX
} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {setTileTitle,getTileDesktopSize} from '../../../core/tiles/tileAccess';
import {getWidgetMeta,widgetRegistry, type WidgetMeta} from '../../../core/registry/widgets';
import type {PhotoRef} from '../../../core/config/types';
import type {DeclarativeTileDefinition, SandboxTileDefinition} from '../../../core/tiles/contracts.ts';
import {evaluateTileCompatibility, type CompatibilityStatus} from '../../../core/tiles/compatibility.ts';
import {getCurrentHostCapabilities} from '../../../core/tiles/hostCapabilities.ts';
import {listDeclarativeTileDefinitions, listSandboxTileDefinitions} from '../../../core/tiles/registry.ts';
import {toBuiltinTileType} from '../../../core/tiles/tileType';
import {listRequiredTileHostFeatures} from '../../../core/tiles/capabilityGrants';
import {useEscapeClose} from '../../../shared/composables/useEscapeClose';
import {useFocusTrap} from '../../../shared/composables/useFocusTrap';
import {useToast} from '../../../shared/composables/useToast';
import {useDeleteConfirm} from '../../confirm-delete/composables/useDeleteConfirm';
import CardPreview from './widget-panel/CardPreview.vue';
import {collections, filterCards, missingPackages, pickerTabs, resolvePickerGroup, type Collection} from './widget-panel/cardCatalog';
import {defaultCity, daysUntil, readSolarCity, localDate} from '../builtins/day-cards/calendarMath';
import type {WeatherCity} from '../builtins/weather/weatherCity';

const PhotoWallModal = defineAsyncComponent(()=>import('../builtins/photo-wall/PhotoWallModal.vue'));
const WeatherLocationPicker = defineAsyncComponent(() => import('../builtins/weather/WeatherLocationPicker.vue'));
const PhotoSources = defineAsyncComponent(() => import('../builtins/photo-wall/PhotoSources.vue'));
const PackageInstances = defineAsyncComponent(() => import('./widget-panel/PackageInstances.vue'));
const props = defineProps<{isOpen: boolean; activeGroupId?: string; editId?:string; advanced?: boolean}>();
const emit = defineEmits<{close: []}>();
const store = useConfigStore();
const toast = useToast();

const dialog = ref<HTMLElement | null>(null);
const activeCategory = ref<Collection>('featured');
const searchQuery = ref('');
const selectedGroupId = ref('');
const configuring = ref<WidgetMeta>();
const pendingUninstall = ref('');
const cardName=ref('');
const size=ref({w:2,h:2});
const solarCity = ref(defaultCity);
const targetDate = ref('');
const searchCity = ref(false);
function pickCity(input: unknown) {
  const city = readSolarCity(input);
  if (!city) { toast.warning('未找到该城市的时区，请换一个搜索结果'); return; }
  solarCity.value = city;
  searchCity.value = false;
}
const editing=computed(()=>group.value?.tiles.find(t=>t.id===props.editId && t.tileType.startsWith('builtin:')));
const sizes=computed(()=>{
  const card=configuring.value;
  if(!card)return [];
  const cap=store.config.theme.maxTileSpan || 6;
  const result=[{w:card.defaultW,h:card.defaultH},{w:1,h:1},{w:2,h:1},{w:2,h:2},{w:3,h:3},{w:4,h:2},{w:4,h:4}];
  if(editing.value)result.unshift(getTileDesktopSize(editing.value));
  return result.filter((s,i)=>(i===0 || (s.w<=cap && s.h<=cap)) && result.findIndex(b=>b.w===s.w && b.h===s.h)===i);
});
const groups = computed(() => store.config.layout);
const group = computed(() => groups.value.find(item => item.id === selectedGroupId.value));
const title = computed(() => props.advanced ? '自定义组件' : configuring.value?.label || '添加卡片');

const deletion = useDeleteConfirm();
const panelActive = computed(() => props.isOpen && !deletion.show.value);
useFocusTrap(dialog, panelActive);
useEscapeClose(panelActive, () => {
  if (pendingUninstall.value) pendingUninstall.value = '';
  else if (configuring.value && !props.editId) configuring.value = undefined;
  else emit('close');
});

watch([() => props.isOpen, () => props.activeGroupId, () => props.advanced], () => {
  if (!props.isOpen) return;
  selectedGroupId.value = resolvePickerGroup(groups.value, props.activeGroupId);
  searchQuery.value = '';
  activeCategory.value = 'featured';
  configuring.value = undefined;
  pendingUninstall.value = '';
  if(editing.value){
    const meta=getWidgetMeta(editing.value.tileType.slice(8));
    if(meta)chooseCard(meta);
  }
}, {immediate: true});

watch(() => groups.value.map(item => item.id), () => {
  if (!group.value) selectedGroupId.value = resolvePickerGroup(groups.value, props.activeGroupId);
});

const tabIcons = {featured: PhStar, tools:PhToolbox, more: PhSquaresFour, game: PhGameController};
const cards = computed(() => {
  const results = filterCards(widgetRegistry, activeCategory.value, searchQuery.value);
  if (activeCategory.value === 'more' && !searchQuery.value.trim()) {
    results.push(...filterCards(widgetRegistry, 'legacy', ''));
  }
  return results;
});
const counts = computed(() => {
  const byType = new Map<string, number>();
  for (const tile of group.value?.tiles ?? []) {
    byType.set(tile.tileType, (byType.get(tile.tileType) ?? 0) + 1);
  }
  return byType;
});
const placedCount = (card: WidgetMeta) => counts.value.get(toBuiltinTileType(card.type)) ?? 0;

function chooseCard(card: WidgetMeta, quick=false) {
  cardName.value=editing.value?.title || card.label;
  size.value=editing.value ? getTileDesktopSize(editing.value) : {w:card.defaultW,h:card.defaultH};
  const tile = editing.value;
  const settings = tile && tile.tileType !== 'site' ? tile.settings : {};
  if (card.type === 'daylight') {
    solarCity.value = readSolarCity(settings.solarCity) || defaultCity;
    searchCity.value = false;
  }
  if (card.type === 'milestone') {
    targetDate.value = typeof settings.targetDate === 'string' ? settings.targetDate : localDate(new Date());
  }
  if (quick && !['photo_wall','weather','daylight','milestone'].includes(card.type)) addCard(card);
  else configuring.value=card;
}
function addCard(card: WidgetMeta, city?: WeatherCity | null, photos?: PhotoRef[]) {
  const target = group.value;
  if(props.editId && !editing.value){toast.warning('卡片已移动或删除');emit('close');return;}
  if (card.type === 'milestone' && daysUntil(targetDate.value,new Date()) === null) {
    toast.warning('请选择有效日期');
    return;
  }
  const tile = editing.value || (target && store.addWidget(target.id, card.type));
  if (!tile || !target) {
    toast.warning('请先选择分组');
    return;
  }
  setTileTitle(tile,cardName.value.trim() || card.label);
  if (tile.tileType !== 'site') {
    const settings = {...tile.settings};
    if (city !== undefined) settings.weatherCity = city;
    if (card.type === 'daylight') settings.solarCity = {...solarCity.value};
    if (card.type === 'milestone') settings.targetDate = targetDate.value;
    if ((city !== undefined || card.type === 'daylight' || card.type === 'milestone')
        && !store.updateComponentTileSettings(tile.id,settings).success) {
      toast.warning('保存卡片设置失败');
      return;
    }
  }
  if(tile.layouts.desktop.w!==size.value.w || tile.layouts.desktop.h!==size.value.h){
    store.updateItemSize(target.id,tile.id,size.value.w,size.value.h);
  }else void store.saveConfig();
  if (photos?.length) {
    store.config.runtime.photo.widgets[tile.id] = {items: photos, defaultId: photos[0].id};
    void store.saveConfig();
  }
  if(!props.editId)toast.success(`已添加「${card.label}」到「${target.title}」`);
  emit('close');
}

// 包管理只在高级设置中渲染。普通卡片搜索不解析或执行用户组件。
type ExternalDefinition = DeclarativeTileDefinition | SandboxTileDefinition;
const declarativeImportInput = ref<HTMLInputElement | null>(null);
const sandboxRuntimeEnabled = computed({
  get: () => store.config.runtime.sandbox.enabled === true,
  set: (value: boolean) => store.setSandboxRuntimeEnabled(value),
});
const host = computed(() => getCurrentHostCapabilities({sandboxRuntime: sandboxRuntimeEnabled.value}));
const definitions = computed<ExternalDefinition[]>(() => [
  ...listDeclarativeTileDefinitions(store.config.tileInstalls),
  ...listSandboxTileDefinitions(store.config.tileInstalls),
]);
const matches = (...values: Array<string | undefined>) =>
    values.some(text => text?.toLowerCase().includes(searchQuery.value.trim().toLowerCase()));
const installed = computed(() => definitions.value
    .filter(def => matches(def.label, def.id, def.description, externalRuntimeText(def)))
    .map(def => ({
      def,
      status: evaluateTileCompatibility({
        compatibility: def.compatibility,
        host: host.value,
        // JS 沙箱的实际权限由每个实例单独确认，和桌面宿主保持一致。
        grantedRequiredFeatures: def.source === 'sandbox' ? listRequiredTileHostFeatures(def) : [],
      }),
    })));
const missing = computed(() => missingPackages(groups.value, definitions.value)
    .filter(item => matches(item.name, item.type, item.group)));
const compatibilityStateLabel = (status: CompatibilityStatus) => ({
  supported: '可用', degraded: '部分功能受限', unsupported: '暂不可用', blocked: '添加后需授权',
})[status.state];
const auditStateText = (definition: ExternalDefinition) => {
  const status = definition.audit?.status;
  if (status === 'trusted') return '已信任';
  if (status === 'revoked') return '已撤销';
  if (status === 'hash-mismatch') return '校验失败';
  if (status === 'missing-package') return '缺包';
  return '本地未信任';
};
const externalRuntimeText = (definition: ExternalDefinition) => definition.source === 'sandbox' ? '沙箱 JS' : '声明式';

function addExternalToGroup(definition: ExternalDefinition) {
  if (!group.value) return;
  const result = store.addExternalTile(group.value.id, definition.id);
  if (result.success) toast.success(`已添加「${definition.label}」到「${group.value.title}」`);
  else toast.error(result.message || '添加外部组件失败');
}

const openDesigner = () => {
  emit('close');
  window.dispatchEvent(new CustomEvent('voidtab:open-designer'));
};

const triggerDeclarativeImport = () => {
  declarativeImportInput.value && (declarativeImportInput.value.value = '');
  declarativeImportInput.value?.click();
};

const handleDeclarativeImport = async (event: Event) => {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return;

  try {
    const raw = JSON.parse(await file.text());
    const result = store.importTilePackage(raw);
    if (result.success) {
      searchQuery.value = '';
      toast.success(`已导入${result.runtime === 'sandbox' ? '沙箱 JS' : '声明式'}组件「${result.label}」`);
      if (result.reauthorization?.needsReauthorization) {
        const hostText = result.reauthorization.expandedHosts.length
            ? `新增域名：${result.reauthorization.expandedHosts.join('、')}`
            : '';
        const featureText = result.reauthorization.expandedFeatures.length
            ? `新增能力：${result.reauthorization.expandedFeatures.join('、')}`
            : '';
        toast.warning([featureText, hostText].filter(Boolean).join('；') || '组件包新增能力，已要求重新授权');
      }
      if ((result.migratedSettingsCount || 0) > 0) toast.success(`已迁移 ${result.migratedSettingsCount} 个实例设置`);
      return;
    }
    toast.error(result.message || '组件导入失败');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '组件导入失败');
  } finally {
    if (input) input.value = '';
  }
};

const exportExternalPackage = (definition: ExternalDefinition) => {
  const payload = store.exportTilePackage(definition.id);
  if (!payload) {
    toast.warning('组件包不存在，无法导出');
    return;
  }
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${definition.id.replace(/^external:/, '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')}.voidtile`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  toast.success(`已导出${externalRuntimeText(definition)}组件「${definition.label}」`);
};

const packageEnabled = (definition: ExternalDefinition) =>
    store.config.tileInstalls[definition.id]?.enabled !== false;

const toggleExternalPackage = (definition: ExternalDefinition) => {
  const ok = packageEnabled(definition)
      ? store.disableTilePackage(definition.id)
      : store.enableTilePackage(definition.id);
  if (!ok) {
    toast.error('组件包状态更新失败');
    return;
  }
  toast.success(packageEnabled(definition) ? '组件包已启用' : '组件包已禁用');
};

function uninstallExternalPackage(definition: ExternalDefinition) {
  const ok = store.uninstallTilePackage(definition.id);
  pendingUninstall.value = '';
  if (ok) toast.success(`已卸载组件包「${definition.label}」`);
  else toast.error('卸载失败，请刷新后重试');
}
</script>

<template>
  <PhotoWallModal v-if="isOpen && editId && configuring?.type==='photo_wall'" :widget-id="editId" @close="emit('close')"/>
  <div v-else-if="isOpen" class="card-backdrop" data-modal="1" @click.self="emit('close')">
    <section ref="dialog" role="dialog" aria-modal="true" aria-labelledby="widget-panel-title" tabindex="-1"
             class="card-picker" :class="{'picker-detail': configuring}" data-wheel-allow="true">
      <header>
        <button v-if="configuring && !editId" type="button" class="icon-action" aria-label="返回卡片列表" @click="configuring = undefined">
          <PhArrowLeft :size="19"/>
        </button>
        <h2 id="widget-panel-title">{{ title }}</h2>
        <label v-if="!editId" class="target" :title="group?.title">
          <PhFolderSimple :size="17" weight="duotone"/>
          <span aria-hidden="true">{{ group?.title || '暂无分组' }}</span>
          <PhCaretDown :size="13" weight="bold"/>
          <select v-model="selectedGroupId" :disabled="!groups.length" aria-label="选择目标分组">
            <option v-for="item in groups" :key="item.id" :value="item.id">{{ item.title }}</option>
            <option v-if="!groups.length" value="">暂无分组</option>
          </select>
        </label>
        <button type="button" class="icon-action" :aria-label="'关闭' + title" @click="emit('close')"><PhX :size="18"/></button>
      </header>
      <p v-if="!group" class="empty">请先新建分组，再添加卡片。</p>
      <template v-if="configuring && !advanced">
        <div class="card-options">
          <CardPreview :card="configuring" :city="solarCity" :date="targetDate" :title-text="cardName" :style="{width:Math.min(100,46*size.w/size.h)+'%'}"/>
          <p>{{configuring.description}}</p>
          <label>名称<input v-model="cardName" maxlength="36" :placeholder="configuring.label"/></label>
          <label v-if="configuring.type==='milestone'">日期<input v-model="targetDate" type="date" min="0001-01-01" max="9999-12-31" required/></label>
          <template v-if="configuring.type==='daylight'">
            <div class="place-row">城市 <strong>{{solarCity.name}}</strong>
              <button class="action" :aria-expanded="searchCity" @click="searchCity=!searchCity">{{searchCity?'收起':'更换城市'}}</button>
            </div>
            <WeatherLocationPicker v-if="searchCity" search-only @place="pickCity"/>
          </template>
          <div v-if="store.config.theme.showTileSizeMenu" class="size-options" role="group" aria-label="卡片尺寸">
            <button type="button" v-for="s in sizes" :key="s.w+'x'+s.h" @click="size=s"
              :aria-pressed="size.w===s.w && size.h===s.h">{{s.w}}×{{s.h}}</button>
          </div>
        </div>
        <WeatherLocationPicker v-if="configuring.type === 'weather'" @select="city => configuring && addCard(configuring, city)"/>
        <PhotoSources v-else-if="configuring.type==='photo_wall' && group" @add="photos => configuring && addCard(configuring, undefined, photos)"/>
        <button v-else class="primary confirm-card" :disabled="!group || (configuring.type==='milestone' && !targetDate)" @click="addCard(configuring)">
          <PhCheck v-if="editId"/><PhPlus v-else/>{{editId?'保存更改':'添加到分组'}}
        </button>
      </template>
      <template v-else>
        <div class="toolbar">
          <nav v-if="!advanced" aria-label="卡片分类">
            <button v-for="tab in pickerTabs" :key="tab" type="button"
                    :aria-pressed="!searchQuery.trim() && activeCategory === tab"
                    @click="activeCategory = tab; searchQuery = ''">
              <component :is="tabIcons[tab]" :size="17" weight="duotone"/>
              {{ collections[tab] }}
            </button>
          </nav>
          <label class="search-box">
            <PhMagnifyingGlass :size="17"/>
            <input v-model="searchQuery" type="search"
                   :placeholder="advanced ? '搜索已安装的组件' : '搜索全部卡片和工具'"
                   :aria-label="advanced ? '搜索已安装的组件' : '搜索全部卡片和工具'"/>
          </label>
          <template v-if="advanced">
            <button type="button" class="action" @click="openDesigner"><PhCode :size="16"/>设计组件</button>
            <button type="button" class="action" @click="triggerDeclarativeImport">
              <PhUploadSimple :size="16"/>导入 .voidtile
            </button>
            <input ref="declarativeImportInput" hidden class="hidden" type="file"
                   accept=".voidtile,.json,application/json" @change="handleDeclarativeImport"/>
          </template>
        </div>

        <div v-if="advanced" class="packages">
          <label class="runtime-switch">
            <input v-model="sandboxRuntimeEnabled" type="checkbox"/>
            启用本机 JS 实验
          </label>
          <p>请只导入可信组件。导出组件包时请另存实例数据。</p>
          <article v-for="item in missing" :key="item.groupId + ':' + item.id" class="package">
            <h3><PhPackage :size="19" weight="duotone"/>{{ item.name }} · {{ item.group }}</h3>
            <p>缺少组件包 {{ item.type }}</p>
            <div class="package-actions">
              <button class="action" type="button" @click="triggerDeclarativeImport"><PhUploadSimple/>重新导入</button>
              <button class="action" type="button" @click="deletion.open({kind:'widget', groupId:item.groupId, siteId:item.id})">
                <PhTrash/>删除卡片
              </button>
            </div>
          </article>
          <article v-for="{def, status} in installed" :key="def.id" class="package">
            <div class="package-title">
              <h3><PhPuzzlePiece :size="19" weight="duotone"/>{{ def.label }}</h3>
              <span>{{ externalRuntimeText(def) }} · {{ auditStateText(def) }} · {{ packageEnabled(def) ? compatibilityStateLabel(status) : '已禁用' }}</span>
            </div>
            <p>{{ def.description || def.id }}</p>
            <p v-if="def.source === 'sandbox' && !sandboxRuntimeEnabled">开启本机 JS 实验后，即可添加或运行此组件。</p>
            <p v-else-if="status.state === 'unsupported'">{{ status.reasons.join('、') }}</p>
            <p v-else-if="status.state === 'degraded'">{{ status.notices.join('、') }}</p>
            <details>
              <summary>使用位置与权限</summary>
              <PackageInstances :definition="def" :enabled="packageEnabled(def) && status.state !== 'unsupported'"/>
              <p>{{ def.id }} · {{ def.packageHash }}</p>
            </details>
            <div class="package-actions">
              <button type="button" class="action" @click="exportExternalPackage(def)"><PhDownloadSimple/>导出</button>
              <button type="button" class="action" @click="toggleExternalPackage(def)">
                <PhPower/>{{ packageEnabled(def) ? '禁用' : '启用' }}
              </button>
              <button type="button" class="action" @click="pendingUninstall = def.id"><PhTrash/>卸载</button>
              <button type="button" class="primary" :disabled="!group || !packageEnabled(def) || status.state === 'unsupported'"
                      @click="addExternalToGroup(def)"><PhPlus/>添加 {{ def.sizes.default.w }} × {{ def.sizes.default.h }}</button>
            </div>
            <div v-if="pendingUninstall === def.id" class="confirm" role="alert">
              <p>卸载将清除这个组件的本地实例数据和授权。如需保留数据，请选择「禁用」。</p>
              <button type="button" class="action" @click="pendingUninstall = ''">取消</button>
              <button type="button" class="action" @click="uninstallExternalPackage(def)">确认卸载</button>
            </div>
          </article>
          <div v-if="!installed.length && !missing.length" class="empty">
            <PhPuzzlePiece :size="36" weight="duotone"/>
            {{ searchQuery.trim() ? '没有匹配的组件' : '暂无自定义组件' }}
          </div>
        </div>

        <template v-else>
          <div v-if="searchQuery.trim()" class="sr-only" role="status">找到 {{ cards.length }} 张卡片</div>
          <div class="card-list">
            <article v-for="card in cards" :key="card.type">
              <button class="card-choice" type="button"
                    :aria-label="'预览' + card.label" :title="card.description"
                    :disabled="!group" @click="chooseCard(card)">
              <CardPreview :card="card"/>
              <span class="caption">
                <span class="copy">
                  <strong>{{ card.label }}</strong>
                  <small>
                    <span>{{ card.defaultW }} × {{ card.defaultH }}</span>
                    <span v-if="searchQuery.trim()">{{ collections[card.collection] }}</span>
                    <PhCloud v-if="card.runtime === 'network'" :size="14" weight="duotone" aria-label="需联网"/>
                    <PhFlask v-else-if="card.runtime === 'experimental'" :size="14" aria-label="实验中"/>
                    <span v-if="placedCount(card)" class="placed" :title="'已放置 ' + placedCount(card) + ' 张'">
                      <PhCheck :size="12" weight="bold"/>{{ placedCount(card) }}
                    </span>
                  </small>
                </span>
              </span>
              </button>
              <button class="pin" type="button" :aria-label="'添加' + card.label" :disabled="!group"
                      @click="chooseCard(card,true)"><PhPlus :size="17" weight="bold"/></button>
            </article>
          </div>
          <div v-if="!cards.length" class="empty">
            <PhMagnifyingGlass :size="34" weight="duotone"/>
            没有找到匹配的卡片
            <button type="button" class="action" @click="searchQuery = ''"><PhX/>清除搜索</button>
          </div>
        </template>
      </template>
    </section>
  </div>
</template>

<style scoped src="./widget-panel/picker.css"></style>
