<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef} from 'vue';
import {
  PhArrowLeft, PhCaretRight, PhCopy, PhEye, PhEyeSlash, PhKey, PhLockKey,
  PhMagnifyingGlass, PhPencilSimple, PhPlus, PhTrash, PhUser, PhX,
} from '@phosphor-icons/vue';
import {
  localNotes, newAccount, sealNotes, unlockNotes, updateAccounts,
  type AccountNote, type AccountTarget, type NotesEnvelope, type NotesSession,
} from '../../../core/privacy/accountNotes';
import {useConfigStore} from '../../../stores/useConfigStore';
import {copyLoginPassword} from '../../../core/privacy/passwordClipboard';
import {getAccountLink, syncAccounts} from '../../../core/privacy/accountSync';
import {useDialogBackdrop} from '../../composables/useDialogBackdrop';
import {useEscapeClose} from '../../composables/useEscapeClose';

const store = useConfigStore();
const backdrop = useDialogBackdrop(close);
const props = defineProps<{target?: AccountTarget}>();
const emit = defineEmits<{close: []}>();
const dialog = ref<HTMLDialogElement>();
const saved = shallowRef<NotesEnvelope>();
const session = shallowRef<NotesSession>();
const selected = ref<AccountTarget>();
const target = computed(() => props.target ?? selected.value);
const draft = ref<AccountNote>();
const ready = ref(false);
const master = ref('');
const confirm = ref('');
const query = ref('');
const error = ref('');
const status = ref('');
const busy = ref(false);
const changing = ref(false);
const removing = ref(false);
const revealed = ref(false);
const entries = computed(() => session.value?.entries ?? []);
const accounts = computed(() => entries.value.filter(entry => entry.tileId === target.value?.id));
const existing = computed(() => accounts.value.some(entry => entry.id === draft.value?.id));
const sites = computed(() => {
  const groups = new Map<string, AccountTarget & {count: number; matched: number}>();
  const search = query.value.trim().toLowerCase();
  for (const {tileId, title, label, account} of entries.value) {
    const group = groups.get(tileId) ?? {id: tileId, title, count: 0, matched: 0};
    group.count++;
    if (!search || [title, label, account].some(field => field.toLowerCase().includes(search))) group.matched++;
    groups.set(tileId, group);
  }
  return [...groups.values()].filter(group => group.matched);
});
const heading = computed(() => {
  if (changing.value) return '更改主密码';
  if (removing.value) return '删除账号';
  if (draft.value) return existing.value ? '编辑账号' : '添加账号';
  return '账号与密码';
});
const canGoBack = computed(() => changing.value || !!selected.value || !!(draft.value && accounts.value.length));
let timeout: ReturnType<typeof setTimeout>;
let maskTimer: ReturnType<typeof setTimeout>;
let closed = false;

function resetTimer() {
  clearTimeout(timeout);
  timeout = setTimeout(close, 180000);
}
function hidePassword() {
  clearTimeout(maskTimer);
  revealed.value = false;
}
function togglePassword() {
  if (revealed.value) return hidePassword();
  revealed.value = true;
  maskTimer = setTimeout(hidePassword, 10000);
}
function resetForm() {
  hidePassword();
  draft.value = undefined;
  removing.value = changing.value = false;
  master.value = confirm.value = error.value = status.value = '';
}
function clear() {
  closed = true;
  clearTimeout(timeout);
  resetForm();
  query.value = '';
  session.value = selected.value = undefined;
  dialog.value?.close();
}
function close() {
  clear();
  emit('close');
}
function back() {
  if (busy.value) return;
  if (removing.value) removing.value = false;
  else if (draft.value || changing.value) resetForm();
  else {
    selected.value = undefined;
    status.value = error.value = '';
  }
}
function onVisibility() {
  if (document.hidden) close();
}
function focusInput() {
  void nextTick(() => dialog.value?.querySelector('input')?.focus());
}
useEscapeClose(true, close);
onMounted(async () => {
  dialog.value?.showModal();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', close);
  window.addEventListener('blur', hidePassword);
  resetTimer();
  try {
    saved.value = await localNotes();
    ready.value = true;
    focusInput();
  } catch {
    error.value = '无法读取本机账号，请检查浏览器存储权限。';
  }
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('pagehide', close);
  window.removeEventListener('blur', hidePassword);
  clear();
});

function edit(item?: AccountNote) {
  if (!target.value) return;
  resetForm();
  draft.value = item ? {...item, title: target.value.title} : newAccount(target.value);
  focusInput();
}
function beginChange() {
  resetForm();
  changing.value = true;
  focusInput();
}
async function copy(value: string, kind: '账号' | '密码') {
  try {
    error.value = '';
    if (kind === '密码') {
      const scheduled = await copyLoginPassword(value);
      status.value = scheduled ? '密码已复制，30 秒后尝试清除' : '密码已复制，当前无法自动清除';
    } else {
      await navigator.clipboard.writeText(value);
      status.value = '账号已复制到剪贴板';
    }
  } catch {
    error.value = '复制失败，请打开编辑页手动复制。';
  }
}

async function commit(unlocked: NotesSession, list: AccountNote[]) {
  const linked = await getAccountLink(store.config.sync);
  // Keep a sealed empty vault while linked so deletion of the final login propagates.
  const next = list.length || linked ? await sealNotes(unlocked, list) : null;
  if (closed) return;
  await localNotes({previous: saved.value, next});
  if (linked) {
    void syncAccounts(store.config.sync).then(result => {
      if (!closed && next === saved.value) status.value = result.message || '已加密保存';
    }).catch(() => {
      if (!closed && next === saved.value) status.value = '本机已保存，云端未更新。请在「隐私」中重试。';
    });
  }
  if (closed) return;
  if (!next) return close();
  saved.value = next;
  session.value = {...unlocked, entries: list};
  resetForm();
}
async function withBusy(action: () => Promise<void>) {
  if (busy.value || closed) return;
  busy.value = true;
  error.value = status.value = '';
  try {
    await action();
  } catch (e) {
    error.value = e instanceof Error && e.name === 'Error' ? e.message : '操作失败，请检查本机存储和加密支持。';
  } finally {
    busy.value = false;
  }
}
function unlock() {
  void withBusy(async () => {
    const setting = changing.value || !saved.value;
    if (setting && master.value !== confirm.value) throw new Error('两次主密码不一致。');
    const passphrase = master.value;
    master.value = confirm.value = '';
    const unlocked = await unlockNotes(passphrase, setting ? undefined : saved.value);
    if (closed) return;
    if (changing.value) {
      await commit(unlocked, entries.value);
      status.value = '主密码已更改';
    } else {
      if (saved.value) {
        try {
          const result = await syncAccounts(store.config.sync,{unlocked:{session:unlocked, saved:saved.value}});
          if (closed) return;
          if (result.pulled && result.remote) {
            saved.value = result.remote.vault;
            unlocked.entries = result.pulled.entries;
          }
          status.value = result.message;
        } catch {
          status.value = '本机已解锁，云端检查失败。请在「隐私」中重试。';
        }
      }
      if (closed) return;
      session.value = unlocked;
      if (target.value && !accounts.value.length) edit();
      else focusInput();
    }
  });
}
function save(remove = false) {
  void withBusy(async () => {
    if (!draft.value || !session.value) return;
    hidePassword();
    const next = updateAccounts(entries.value, draft.value, remove);
    await commit(session.value, next);
    if (closed) return;
    if (remove && !accounts.value.length && selected.value) selected.value = undefined;
    status.value = remove ? '账号已删除' : '已加密保存';
  });
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="accounts" aria-label="账号与密码" data-modal="1" @cancel.prevent="close"
            @keydown.stop="resetTimer" @pointerdown.stop="backdrop.start($event); resetTimer()" @wheel.stop @click.stop="backdrop.finish">
      <header>
        <button v-if="canGoBack" :disabled="busy" aria-label="返回" @click="back"><PhArrowLeft/></button>
        <span v-else class="mark"><PhLockKey weight="duotone"/></span>
        <div>
          <h2>{{heading}}</h2>
          <p v-if="target">{{target.title}}</p>
        </div>
        <button class="end" :aria-label="session ? '锁定并关闭' : '关闭账号与密码'" @click="close"><PhX/></button>
      </header>
      <template v-if="ready">
        <p v-if="!saved && !target">还没有账号。右键点击网站或卡片，选择「账号与密码」即可添加。</p>
        <form v-else-if="!session || changing" :key="changing ? 'change' : 'unlock'" @submit.prevent="unlock" autocomplete="off">
          <label>{{ changing ? '新主密码' : saved ? '主密码' : '设置主密码' }}
            <input v-model="master" type="password" autocomplete="new-password" required :disabled="busy"
                   :placeholder="saved && !changing ? '输入主密码解锁' : '至少 10 位，所有账号共用'"/>
          </label>
          <label v-if="!saved || changing">确认主密码
            <input v-model="confirm" type="password" autocomplete="new-password" required :disabled="busy"/>
          </label>
          <p v-if="changing">更改后，所有账号都将使用新主密码加密。</p>
          <p v-else>账号独立加密，可在「隐私」导出备份。忘记主密码无法恢复。</p>
          <button class="primary" :disabled="busy"><PhLockKey/>{{ changing ? '确认更改' : saved ? '解锁' : '下一步' }}</button>
        </form>

        <template v-else-if="draft && removing">
          <p>确定删除「{{ draft.label || draft.account || '未命名账号' }}」？{{entries.length === 1 ? '这是最后一条记录。' : ''}}</p>
          <footer>
            <button class="end" :disabled="busy" @click="back">取消</button>
            <button class="danger" :disabled="busy" @click="save(true)">确认删除</button>
          </footer>
        </template>
        <form v-else-if="draft" key="editor" @submit.prevent="save()" autocomplete="off" :inert="busy">
          <label>账号标签<input v-model="draft.label" maxlength="48" placeholder="工作、个人等" autocomplete="off"/></label>
          <label>登录账号<input v-model="draft.account" maxlength="256" placeholder="用户名、邮箱或手机号" autocomplete="off"
                            spellcheck="false" autocapitalize="off"/></label>
          <div class="field">
            <label for="account-secret">登录密码</label>
            <div class="password">
              <input id="account-secret" v-model="draft.password" :type="revealed ? 'text' : 'password'"
                     autocomplete="new-password" spellcheck="false" autocapitalize="off" placeholder="选填"/>
              <button type="button" :aria-label="revealed ? '隐藏密码' : '显示密码'" :aria-pressed="revealed"
                      :disabled="!draft.password" @click="togglePassword">
                <PhEyeSlash v-if="revealed"/><PhEye v-else/>
              </button>
            </div>
          </div>
          <label>私密备注<textarea v-model="draft.note" rows="3" maxlength="4096" placeholder="登录方式、用途等" spellcheck="false"/></label>
          <footer>
            <button v-if="existing" type="button" class="remove" :disabled="busy" @click="hidePassword(); error=''; removing=true"><PhTrash/>删除账号</button>
            <button class="primary end" :disabled="busy">加密保存</button>
          </footer>
        </form>

        <template v-else-if="target">
          <div class="bar">
            <span>{{accounts.length}} 个账号</span>
            <button class="primary end" @click="edit()"><PhPlus weight="bold"/>添加账号</button>
          </div>
          <div class="list" aria-label="已保存的账号">
            <article v-for="(item, index) in accounts" :key="item.id">
              <span class="avatar"><PhUser weight="duotone"/></span>
              <button class="identity" @click="edit(item)">
                <strong>{{item.label || '账号 ' + (index+1)}}</strong>
                <span>{{item.account || '仅备注'}}</span>
              </button>
              <button v-if="item.account" aria-label="复制账号" title="复制账号" @click="copy(item.account,'账号')"><PhCopy/></button>
              <button v-if="item.password" aria-label="复制密码" title="复制密码" @click="copy(item.password,'密码')"><PhKey/></button>
              <button aria-label="编辑账号" title="编辑账号" @click="edit(item)"><PhPencilSimple/></button>
            </article>
          </div>
        </template>

        <template v-else>
          <div class="search">
            <PhMagnifyingGlass/>
            <input v-model="query" type="search" autocomplete="off" spellcheck="false" placeholder="搜索网站、标签或账号" aria-label="搜索账号"/>
          </div>
          <div class="list">
            <button v-for="site in sites" :key="site.id" class="site"
                    @click="selected=site; error=''; status=''">
              <strong>{{site.title || '未命名'}}</strong>
              <span class="end">{{site.matched === site.count ? site.count + ' 个账号' : '匹配 ' + site.matched + ' / ' + site.count}}</span><PhCaretRight/>
            </button>
            <p v-if="!sites.length">没有匹配的账号</p>
          </div>
          <footer>
            <button @click="beginChange"><PhKey/>更改主密码</button>
          </footer>
        </template>
      </template>
      <p v-if="error" role="alert">{{error}}</p>
      <p v-else-if="status" role="status">{{status}}</p>
    </dialog>
  </Teleport>
</template>

<style scoped>
.accounts {
  --soft:rgba(var(--accent-color-rgb),.10);
  --ink:color-mix(in srgb,var(--accent-color) 70%,var(--settings-text));
  box-sizing:border-box; margin:auto; padding:24px; width:min(470px,94vw); max-height:90dvh;
  border:1px solid var(--settings-border); border-radius:22px; background:var(--settings-panel);
  color:var(--settings-text); box-shadow:0 16px 72px #0a213445; font:14px/1.5 system-ui,sans-serif;
  text-align:left; overscroll-behavior:contain; overflow-wrap:anywhere;
}
.accounts::backdrop {background:#0c1b304d; backdrop-filter:blur(7px)}
header,footer,.bar,article,button,.mark,.avatar {display:flex; align-items:center; gap:8px}
header {gap:12px; margin-bottom:20px}
header div,.identity,.site strong {min-width:0}
h2 {font-size:18px; font-weight:650; margin:0}
.mark,.avatar {flex:none; justify-content:center; width:40px; height:40px; border-radius:13px; background:var(--soft); color:var(--ink); font-size:23px}
.avatar {width:34px; height:34px; border-radius:50%; font-size:18px}
.end {margin-left:auto}
footer {margin-top:16px}
form footer {margin-top:0}
form,label,.field {display:grid; gap:16px; min-width:0}
label,.field {gap:6px; font-size:13px}
input,textarea {box-sizing:border-box; width:100%; min-width:0; border:1px solid transparent; border-radius:11px; background:var(--settings-input-bg); padding:11px 12px; font:inherit; font-size:14px; color:inherit; resize:vertical}
:is(input,textarea):focus,button:focus-visible {outline:2px solid var(--accent-color); outline-offset:1px}
.password,.search {position:relative}
.password input {padding-right:46px}
.password button {position:absolute; right:5px; top:50%; transform:translateY(-50%)}
.search input {padding-left:38px}
.search svg {position:absolute; top:50%; left:12px; transform:translateY(-50%); font-size:17px; color:var(--settings-text-secondary)}
button {border:0; padding:8px; color:inherit; font:inherit; background:none; cursor:pointer; justify-content:center; border-radius:10px; min-height:34px}
button:disabled {opacity:.6; cursor:default}
button svg {font-size:18px; flex:none}
button:hover {background:rgba(125,137,153,.10)}
.primary,.primary:hover,.danger {padding:10px 16px; background:var(--accent-color); color:var(--accent-ink,white); font-weight:600}
.primary:hover {filter:brightness(1.08)}
.bar .primary {font-size:13px; padding:8px 12px}
.list {margin-top:10px; max-height:46dvh; overflow:auto; overscroll-behavior:contain}
article,.site {padding:12px 2px; gap:4px}
article + article,.site + .site {border-top:1px solid var(--settings-border-soft)}
article button:not(.identity) {color:var(--settings-text-secondary)}
article button:hover {color:var(--ink); background:var(--soft)}
.identity {display:grid; flex:1; justify-content:stretch; gap:2px; padding:5px 8px; text-align:left}
.identity span,.identity strong,.site strong {overflow:hidden; white-space:nowrap; text-overflow:ellipsis}
.site {width:100%; justify-content:start; gap:10px; padding:13px 9px}
.site .end {flex:none; margin-left:auto}
p,.site span,.identity span,.bar span {margin:0; color:var(--settings-text-secondary); font-size:13px}
.remove,p[role=alert] {color:color-mix(in srgb,#e04752 80%,var(--settings-text))}
.danger,.danger:hover {background:#c53645; color:white}
p[role] {margin-top:10px}
p[role=status] {color:var(--ink)}
@media(max-width:420px) {
  .accounts {padding:17px}
  .avatar {display:none}
  article {gap:0}
  .identity {padding-left:2px}
}
</style>
