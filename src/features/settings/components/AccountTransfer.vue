<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref, shallowRef, watch} from 'vue';
import {PhCloudArrowDown, PhCloudArrowUp, PhDownloadSimple, PhFileArrowUp, PhArrowsClockwise, PhX} from '@phosphor-icons/vue';
import {useConfigStore} from '../../../stores/useConfigStore';
import {useDialogBackdrop} from '../../../shared/composables/useDialogBackdrop';
import {useEscapeClose} from '../../../shared/composables/useEscapeClose';
import {localNotes, unlockNotes, type NotesEnvelope} from '../../../core/privacy/accountNotes';
import {accountFile, encodeBackup, decodeBackup, prepareRestore, maxBackupBytes} from '../../../core/privacy/accountBackup';
import {accountSyncKey, getAccountLink, setAccountSync, syncAccounts, acceptRemote, type RemoteVault} from '../../../core/privacy/accountSync';

defineProps<{syncOnly?: boolean}>();
const store = useConfigStore();
const file = ref<HTMLInputElement>();
const dialog = ref<HTMLDialogElement>();
const enabled = ref(false);
const lastSync = ref('');
const busy = ref(false);
const message = ref('');
const failure = ref('');
const existing = shallowRef<NotesEnvelope>();
const remote = shallowRef<RemoteVault>();
const source = shallowRef<NotesEnvelope>();
const mode = ref<'merge'|'replace'>('merge');
const operation = ref<'file'|'cloud'|'push'>();
const secret = ref('');
const localSecret = ref('');
let generation = 0;
let timer: ReturnType<typeof setTimeout>;

function dismiss() {
  clearTimeout(timer);
  generation++;
  secret.value = localSecret.value = failure.value = '';
  operation.value = source.value = existing.value = undefined;
  dialog.value?.close();
}
function resetTimer() {
  clearTimeout(timer);
  timer = setTimeout(dismiss, 180000);
}
function hidden() { if (document.hidden && operation.value) dismiss(); }
const backdrop = useDialogBackdrop(dismiss);
useEscapeClose(() => !!operation.value, dismiss);
async function refresh() {
  const link = await getAccountLink(store.config.sync);
  enabled.value = !!link;
  lastSync.value = link?.time ? new Date(link.time).toLocaleString() : '';
}
function syncStorage(e: StorageEvent) {
  if (e.key === accountSyncKey) void refresh();
}
watch(() => {
  const p = store.config.sync;
  return p.provider === 'webdav' ? [p.url,p.username,p.folder,p.filename,!!p.password] : [];
}, () => {remote.value = undefined; void refresh();}, {immediate:true});
onMounted(() => {
  document.addEventListener('visibilitychange',hidden);
  window.addEventListener('storage',syncStorage);
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange',hidden);
  window.removeEventListener('storage',syncStorage);
  dismiss();
});

async function run(action: () => Promise<void>) {
  if (busy.value) return;
  const current = generation;
  busy.value = true;
  failure.value = message.value = '';
  try { await action(); }
  catch (e) {
    if (current === generation) failure.value = e instanceof Error && e.name === 'Error' ? e.message : '操作失败，请检查文件或 WebDAV 配置。';
  } finally {
    busy.value = false;
    void refresh();
  }
}

function exportFile() {
  void run(async () => {
    const vault = await localNotes();
    if (!vault) throw new Error('本机还没有保存账号。');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([encodeBackup(vault)], {type:'application/json'}));
    link.download = accountFile;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    message.value = '加密文件已导出，恢复时需要导出时的主密码。';
  });
}

async function promptRestore(kind: 'file'|'cloud'|'push', vault: NotesEnvelope) {
  existing.value = await localNotes();
  if (!dialog.value) return;
  if (kind === 'push' && !existing.value) throw new Error('本机没有可上传的账号。');
  source.value = vault;
  mode.value = existing.value ? 'merge' : 'replace';
  operation.value = kind;
  dialog.value.showModal();
  resetTimer();
}
function importFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const item = input.files?.[0];
  input.value = '';
  if (!item) return;
  void run(async () => {
    if (item.size > maxBackupBytes) throw new Error('账号文件超过 16 MB。');
    await promptRestore('file',decodeBackup(await item.text()));
  });
}

async function sync(download = false) {
  const result = await syncAccounts(store.config.sync, {download});
  remote.value = result.remote;
  message.value = result.message;
  if (download && result.remote) await promptRestore('cloud', result.remote.vault);
}
function toggle(event: Event) {
  const input = event.target as HTMLInputElement;
  const requested = input.checked;
  input.checked = enabled.value;
  void run(async () => {
    await setAccountSync(store.config.sync,requested);
    remote.value = undefined;
    await refresh();
    if (requested) await sync();
    else message.value = '已关闭账号同步，云端文件保留。';
  });
}

function confirm() {
  void run(async () => {
    const current = generation;
    const vault = source.value, previous = existing.value, cloud = remote.value;
    const from = operation.value;
    if (!vault || !from) return;
    const password = secret.value, localPassword = localSecret.value;
    secret.value = localSecret.value = '';
    if (from === 'push') {
      if (!previous || !cloud) return;
      await unlockNotes(password,previous);
      if (current !== generation) return;
      const result = await syncAccounts(store.config.sync,{overwrite:{local:previous,remote:cloud}});
      if (!result.message) throw new Error('请重新启用账号同步。');
      message.value = result.message;
      remote.value = undefined;
    } else {
      const {next,count} = await prepareRestore(vault,password,previous,localPassword,mode.value);
      if (current !== generation) return;
      if (from === 'cloud' && (!cloud || (await getAccountLink(store.config.sync))?.id !== cloud.linkId)) {
        throw new Error('同步目标已改变，请重新下载。');
      }
      if (current !== generation) return;
      const merged = !!previous && mode.value === 'merge';
      await localNotes({previous,next});
      // The local transaction is final. Never retry it with an obsolete snapshot
      // if the following network request fails.
      dismiss();
      message.value = merged ? '合并完成，新增 ' + count + ' 条账号。' : '已恢复 ' + count + ' 条账号。';
      if (from === 'file' && enabled.value && !merged) {
        await setAccountSync(store.config.sync,false);
        message.value += '已暂停同步，避免覆盖云端。';
      } else if (enabled.value) {
        try {
          if (from === 'cloud' && cloud) {
            remote.value = undefined;
            await acceptRemote(store.config.sync,cloud);
          }
          if (merged) {
            const restored = message.value;
            await sync();
            message.value = restored + message.value;
          }
        } catch {
          message.value += '云端未更新，请重试同步。';
        }
      }
      return;
    }
    dismiss();
  });
}
</script>
<template>
  <div v-if="!syncOnly" class="pref-actions">
    <button class="pref-button" :disabled="busy" @click="exportFile"><PhDownloadSimple/>导出加密账号</button>
    <button class="pref-button" :disabled="busy" @click="file?.click()"><PhFileArrowUp/>导入加密账号</button>
    <input ref="file" hidden type="file" accept=".json,application/json" @change="importFile"/>
  </div>
  <div class="account-sync">
    <label class="pref-line">
      <span class="pref-heading"><PhCloudArrowUp weight="duotone"/>WebDAV 加密同步账号</span>
      <input type="checkbox" class="pref-switch" :checked="enabled" :disabled="busy" @change="toggle"/>
    </label>
    <p class="pref-note">{{enabled ? '解锁时检查更新，保存后同步。' : '独立于配置同步，使用「云端同步」的服务器和目录。'}}{{enabled && lastSync ? ' 上次同步 ' + lastSync : ''}}</p>
    <div v-if="enabled" class="pref-actions">
      <button class="pref-button" :disabled="busy" @click="run(() => sync())"><PhArrowsClockwise/>立即同步账号</button>
      <button class="pref-button" :disabled="busy" @click="run(() => sync(true))"><PhCloudArrowDown/>从云端恢复</button>
      <button v-if="remote" class="pref-button danger" :disabled="busy"
              @click="run(() => promptRestore('push',remote!.vault))">用本机替换云端</button>
    </div>
    <p v-if="!operation && failure" role="alert">{{failure}}</p>
    <p v-else-if="busy || message" class="pref-note" role="status">{{busy ? '处理中…' : message}}</p>
  </div>
  <Teleport to="body">
    <dialog ref="dialog" class="restore" data-modal="1" aria-label="加密账号恢复与同步"
            @cancel.prevent="dismiss" @pointerdown.stop="backdrop.start($event); resetTimer()"
            @click.stop="backdrop.finish" @keydown.stop="resetTimer" @wheel.stop>
      <form v-if="operation" @submit.prevent="confirm" autocomplete="off">
        <header>
          <strong>{{operation==='push' ? '用本机替换云端' : operation==='file' ? '导入加密账号' : '从云端恢复'}}</strong>
          <button type="button" aria-label="关闭恢复窗口" @click="dismiss"><PhX :size="18"/></button>
        </header>
        <p v-if="operation==='push'">将覆盖云端的整个账号文件。请确认其他设备的更改已保留。</p>
        <template v-else-if="existing">
          <div class="choices">
            <button type="button" :aria-pressed="mode==='merge'" :disabled="busy" @click="mode='merge'">合并去重</button>
            <button type="button" :aria-pressed="mode==='replace'" :disabled="busy" @click="mode='replace'">替换本机</button>
          </div>
          <p>{{mode==='merge' ? '保留不同的记录，继续使用本机主密码。' : '本机现有账号将全部替换，改用备份的主密码。'}}</p>
        </template>
        <p v-else>恢复后使用备份的主密码。先导入普通配置可还原原有图标关联。</p>
        <label>{{operation==='push' ? '本机主密码' : '备份主密码'}}
          <input v-model="secret" type="password" autocomplete="new-password" required :disabled="busy" autofocus/>
        </label>
        <label v-if="existing && operation!=='push'">本机主密码
          <input v-model="localSecret" type="password" autocomplete="new-password" placeholder="与备份相同可留空" :disabled="busy"/>
        </label>
        <p v-if="failure" role="alert">{{failure}}</p>
        <button class="submit" :class="{warn:operation==='push'||(existing && mode==='replace')}" :disabled="busy">
          {{operation==='push' ? '确认替换云端' : !existing ? '解密并恢复' : mode==='merge' ? '确认合并' : '确认替换本机'}}
        </button>
      </form>
    </dialog>
  </Teleport>
</template>

<style scoped>
.account-sync {display:grid; gap:10px; min-width:0}
.pref-actions {flex-wrap:wrap}
.restore {box-sizing:border-box; margin:auto; padding:24px; width:min(432px,94vw); max-height:92dvh; border:1px solid var(--settings-border); border-radius:20px; background:var(--settings-panel); color:var(--settings-text); box-shadow:0 16px 70px #0a213445; font:14px/1.5 system-ui,sans-serif}
.restore::backdrop {background:#0c1b304d; backdrop-filter:blur(7px)}
form,label:not(.pref-line) {display:grid; gap:16px; min-width:0}
label:not(.pref-line) {gap:6px}
header {display:flex; align-items:center; justify-content:space-between; font-size:18px}
form p {font-size:13px; color:var(--settings-text-secondary)}
form input,.choices {border-radius:11px; padding:11px; background:var(--settings-input-bg); min-width:0; color:inherit}
form input:focus {outline:2px solid var(--accent-color)}
.choices {display:flex; padding:4px}
form button {padding:8px; border-radius:9px; cursor:pointer}
.choices button {flex:1}
.choices button[aria-pressed=true] {background:var(--settings-panel); box-shadow:0 1px 4px #0001; font-weight:600}
.submit {background:var(--accent-color); color:var(--accent-ink,white); padding:11px; font-weight:600}
.submit.warn {color:white; background:#c53645}
p[role=alert] {font-size:13px; color:var(--danger,#d04457)}
</style>
