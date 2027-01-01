import {extensionPromises} from '../../shared/utils/browser';
import type {SyncProfile, WebDavProfile} from '../sync/types';
import {buildFullPath, isAccountFilename, webdavFetch} from '../../shared/utils/webdav';
import {accountFile, decodeBackup, encodeBackup, maxBackupBytes} from './accountBackup';
import {localNotes, openNotesWithKey, type NotesEnvelope, type NotesSession} from './accountNotes';

// Opt-in and sync baseline belong to this browser only. A config restore or a
// server/account change must never enable uploads to a different destination.
export const accountSyncKey = 'voidtab.accounts.dav.v1';
type Link = {endpoint: string; id: string; base?: string; time?: number};
export type RemoteVault = {vault: NotesEnvelope; hash: string; etag: string; linkId: string};
type SyncResult = {message: string; remote?: RemoteVault; pulled?: NotesSession};
const changed = '同步目标或云端文件已变更，请重新检查。';

async function digest(value: string) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2, '0')).join('');
}

function settings(profile: SyncProfile): WebDavProfile {
    if (profile.provider !== 'webdav' || !profile.username.trim() || !profile.password || !profile.url.trim()) {
        throw new Error('请先在「云端同步」中填写 WebDAV 地址、账号和密码。');
    }
    const url = new URL(profile.url.includes('://') ? profile.url.trim() : 'https://' + profile.url.trim());
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
        throw new Error('账号同步需要 HTTPS 地址。');
    }
    if (url.search || url.hash || url.username || url.password || /[?#\\]/.test(profile.folder) ||
        profile.folder.split('/').includes('..')) throw new Error('请检查 WebDAV 地址和目录。');
    if (isAccountFilename(profile.filename)) {
        throw new Error('请为普通配置指定不同的文件名。');
    }
    return {...profile, url: url.href};
}

function identity(p: WebDavProfile) {
    return digest(JSON.stringify([p.url, p.folder, p.username, accountFile]));
}
function readLink(): Link | undefined {
    try {
        const value = JSON.parse(localStorage.getItem(accountSyncKey) || 'null');
        if (typeof value?.endpoint === 'string' && typeof value.id === 'string') return value;
    } catch { /* Missing local storage means no permission to sync. */ }
}
export async function getAccountLink(profile: SyncProfile) {
    const link = readLink();
    if (!link) return;
    try {
        if (link.endpoint === await identity(settings(profile))) return link;
    } catch { /* incomplete server profile */ }
}

export async function setAccountSync(profile: SyncProfile, enabled: boolean) {
    if (!enabled) {
        localStorage.removeItem(accountSyncKey);
        return;
    }
    const p = settings(profile);
    if (extensionPromises?.runtime?.id && extensionPromises.permissions?.request) {
        const url = new URL(p.url);
        if (!await extensionPromises.permissions.request({origins: [url.protocol + '//' + url.hostname + '/*']})) {
            throw new Error('未授予 WebDAV 站点访问权限。');
        }
    }
    const link: Link = {endpoint: await identity(p), id: crypto.randomUUID()};
    localStorage.setItem(accountSyncKey, JSON.stringify(link));
}

function assertActive(link: Link) {
    const now = readLink();
    if (!now || now.id !== link.id || now.base !== link.base) throw new Error(changed);
}
function mark(link: Link, base: string) {
    assertActive(link);
    localStorage.setItem(accountSyncKey, JSON.stringify({...link, base, time: Date.now()}));
}

function checkResponse(res: Response) {
    if (res.status === 412) throw new Error(changed);
    if ([401,403].includes(res.status)) throw new Error('WebDAV 认证失败，请检查账号和应用密码。');
    if (!res.ok) throw new Error('账号同步失败（HTTP ' + res.status + '），本机记录仍保留。');
}

async function getRemote(p: WebDavProfile, link: Link): Promise<RemoteVault | undefined> {
    assertActive(link);
    const res = await webdavFetch(p, buildFullPath(p, accountFile), {method:'GET', cache:'no-store', redirect:'error'}, true);
    if (res.status === 404) return;
    checkResponse(res);
    if (Number(res.headers.get('content-length')) > maxBackupBytes) throw new Error('云端账号文件过大。');
    const vault = decodeBackup(await res.text());
    return {vault, hash:await digest(encodeBackup(vault)), etag:res.headers.get('etag') || '', linkId:link.id};
}

async function push(p: WebDavProfile, link: Link, local: NotesEnvelope, remote?: RemoteVault) {
    assertActive(link);
    if (remote && !/^"[^"]*"$/.test(remote.etag)) {
        throw new Error('服务器未返回强 ETag，已暂停覆盖。请检查 WebDAV 的 ETag 和跨域设置。');
    }
    const body = encodeBackup(local);
    if (!remote) {
        const folder = await webdavFetch(p, buildFullPath(p), {method:'MKCOL', redirect:'error'}, true);
        if (folder.status !== 405) checkResponse(folder);
    }
    assertActive(link);
    const headers: Record<string,string> = {'Content-Type':'application/json'};
    if (remote) headers['If-Match'] = remote.etag;
    else headers['If-None-Match'] = '*';
    checkResponse(await webdavFetch(p, buildFullPath(p, accountFile), {method:'PUT', body, headers, redirect:'error'}, true));
    mark(link, await digest(body));
}

export function syncDecision(local?: string, remote?: string, base?: string) {
    if (!local && !remote) return 'empty';
    if (local === remote) return 'same';
    if (local && remote === base) return 'upload';
    if (!local || local === base && remote) return 'download';
    return 'conflict';
}

type SyncOptions = {
    unlocked?: {session: NotesSession; saved: NotesEnvelope};
    overwrite?: {local: NotesEnvelope; remote: RemoteVault};
    download?: boolean;
};

export async function syncAccounts(profile: SyncProfile, options: SyncOptions = {}): Promise<SyncResult> {
    if (!readLink()) return {message:''};
    // The settings form is reactive. Validate and use the same snapshot even
    // when the user edits the address while a lock or digest is pending.
    const snapshot = {...profile};
    const run = () => synchronize(snapshot, options);
    return globalThis.navigator?.locks ? await navigator.locks.request('voidtab.account-dav', run) : run();
}

async function synchronize(profile: SyncProfile, options: SyncOptions): Promise<SyncResult> {
    const link = await getAccountLink(profile);
    if (!link) return {message:''};
    const p = settings(profile);
    const local = await localNotes();
    const remote = await getRemote(p, link);
    const hash = local ? await digest(encodeBackup(local)) : undefined;
    assertActive(link);
    if (options.download) {
        if (!remote) throw new Error('云端尚未保存账号。');
        return {message:'', remote};
    }
    if (options.overwrite) {
        const expected = options.overwrite;
        if (!local || local.ciphertext !== expected.local.ciphertext || !remote ||
            expected.remote.linkId !== link.id || remote.hash !== expected.remote.hash) throw new Error(changed);
        await push(p, link, local, remote);
        return {message:'云端账号已更新'};
    }
    switch (syncDecision(hash, remote?.hash, link.base)) {
        case 'empty': return {message:'首次保存账号时会自动同步'};
        case 'same':
            mark(link, hash!);
            return {message:'本机和云端一致'};
        case 'upload':
            await push(p, link, local!, remote);
            return {message:'账号已加密同步'};
        case 'download': {
            const unlocked = options.unlocked;
            if (local && remote && unlocked && unlocked.saved.ciphertext === local.ciphertext &&
                unlocked.session.salt === remote.vault.salt && link.base === hash) {
                const pulled = await openNotesWithKey(remote.vault, unlocked.session.key);
                assertActive(link);
                await localNotes({previous:local, next:remote.vault});
                mark(link, remote.hash);
                return {message:'已更新本机账号', pulled, remote};
            }
            return {message:'云端有账号更新，请从「隐私」恢复。'};
        }
        case 'conflict':
            if (!remote) throw new Error('云端文件已移除。要重新上传，请关闭后重新开启账号同步。');
            return {message:'两边的账号有差异，已暂停覆盖。请选择合并或替换。', remote};
    }
}

export async function acceptRemote(profile: SyncProfile, remote: RemoteVault) {
    const link = await getAccountLink(profile);
    if (!link || link.id !== remote.linkId) throw new Error(changed);
    mark(link,remote.hash);
}
