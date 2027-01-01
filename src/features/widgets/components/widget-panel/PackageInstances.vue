<script setup lang="ts">
import {computed} from 'vue';
import type {DeclarativeTileDefinition, SandboxTileDefinition} from '../../../../core/tiles/contracts';
import {listMissingTileCapabilityGrants, listRequiredTileHostFeatures} from '../../../../core/tiles/capabilityGrants';
import {listMissingSandboxPermissions, listSandboxRequiredPermissions} from '../../../../core/tiles/sandboxRuntime';
import {useConfigStore} from '../../../../stores/useConfigStore';
import {useToast} from '../../../../shared/composables/useToast';

const props = defineProps<{definition: SandboxTileDefinition | DeclarativeTileDefinition; enabled: boolean}>();
const store = useConfigStore();
const toast = useToast();
const permissions: Record<string, string> = {
  storage: '实例存储', network: '联网', openExternal: '打开外链', 'clipboard.write': '写入剪贴板',
  notifications: '系统通知', indexedStorage: '本地存储', syncStorage: '同步存储', networkProxy: '联网',
  clipboardWrite: '写入剪贴板', contextMenus: '右键菜单', localFileImport: '本地文件导入', sandboxRuntime: 'JS 沙箱',
};
const required = computed(() => props.definition.source === 'sandbox'
    ? listSandboxRequiredPermissions(props.definition) : listRequiredTileHostFeatures(props.definition));
const hosts = computed(() => props.definition.capabilities?.flatMap(cap => cap.type === 'network' ? cap.hosts : []) || []);
const instances = computed(() => store.config.layout.flatMap(group => group.tiles
    .filter(tile => tile.tileType === props.definition.id)
    .map(tile => {
      const runtime = store.config.runtime;
      const missing = props.definition.source === 'sandbox'
          ? listMissingSandboxPermissions(props.definition, runtime.sandbox.grants, tile.id)
          : listMissingTileCapabilityGrants(props.definition, runtime.tileGrants?.grants, tile.id);
      return {id: tile.id, name: tile.title, group: group.title, granted: missing.length === 0};
    })));

function changeGrant(id: string, granted: boolean) {
  const sandbox = props.definition.source === 'sandbox';
  const update = sandbox
      ? (granted ? store.revokeSandboxPermissions : store.grantSandboxPermissions)
      : (granted ? store.revokeTileCapabilities : store.grantTileCapabilities);
  if (!update(id)) toast.error('组件已变更，请重新打开管理面板');
}
</script>

<template>
  <div class="instances">
    <p v-if="required.length">所需权限 · {{ required.map(name => permissions[name] || name).join('、') }}</p>
    <p v-if="hosts.length">访问域名 · {{ hosts.join('、') }}</p>
    <p v-if="!instances.length">还没有分组使用此组件。</p>
    <div v-for="item in instances" :key="item.id" class="instance">
      <span>{{ item.group }} · {{ item.name || definition.label }}</span>
      <button v-if="required.length" :disabled="!enabled && !item.granted" type="button"
              @click="changeGrant(item.id, item.granted)">{{ item.granted ? '撤销授权' : '授权运行' }}</button>
    </div>
  </div>
</template>

<style scoped>
.instances {padding: 10px; background: var(--settings-input-bg); border-radius: 12px; margin-bottom: 8px}
.instance {display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 5px 0}
.instance button {flex: none; background: var(--settings-panel); color: var(--settings-text); padding: 7px 10px; border-radius: 10px}
.instance button:disabled {opacity: .5}
</style>
