import {decryptString, deriveNotesKey, encryptString, newNotesSalt} from './vaultCrypto';

export type AccountTarget = {id: string; title: string};
export type AccountNote = {
    id: string;
    tileId: string;
    title: string;
    label: string;
    account: string;
    password: string;
    note: string;
};
export type NotesEnvelope = {version: 1 | 2; salt: string; ciphertext: string};
export type NotesSession = {key: CryptoKey; salt: string; entries: AccountNote[]};

export function newAccount(target: AccountTarget): AccountNote {
    return {id: crypto.randomUUID(), tileId: target.id, title: target.title, label: '', account: '', password: '', note: ''};
}

function invalid(): never {
    throw new Error('本机账号数据格式有误，已保留原数据。');
}

function readEntries(plaintext: string, version: NotesEnvelope['version']): AccountNote[] {
    let data: unknown;
    try {
        data = JSON.parse(plaintext);
    } catch {
        return invalid();
    }
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== version ||
        !('entries' in data) || !Array.isArray(data.entries)) return invalid();

    const ids = new Set<string>();
    return data.entries.map(item => {
        if (!item || typeof item !== 'object') return invalid();
        const {id, title, account, note, tileId, label, password} = item;
        if (!id || ![id, title, account, note].every(v => typeof v === 'string')) return invalid();
        // v1 used the tile ID as the entire identity. Only write v2 on an explicit save.
        if (version === 1) return {...newAccount({id, title}), account, note};
        if (!tileId || ![tileId, label, password].every(v => typeof v === 'string') || ids.has(id)) return invalid();
        ids.add(id);
        return {id, tileId, title, label, account, password, note};
    });
}

export async function unlockNotes(password: string, saved?: NotesEnvelope): Promise<NotesSession> {
    if (saved === undefined && password.trim().length < 10) throw new Error('请设置至少 10 位的主密码。');
    if (saved !== undefined && ((saved?.version !== 1 && saved?.version !== 2) ||
        typeof saved.salt !== 'string' || !saved.salt || typeof saved.ciphertext !== 'string' || !saved.ciphertext)) {
        return invalid();
    }
    const salt = saved?.salt ?? newNotesSalt();
    const key = await deriveNotesKey(password, salt);
    return saved ? openNotesWithKey(saved, key) : {key, salt, entries: []};
}

export async function openNotesWithKey(saved: NotesEnvelope, key: CryptoKey): Promise<NotesSession> {
    const entries = readEntries(await decryptString(saved.ciphertext, key), saved.version);
    return {key, salt: saved.salt, entries};
}

export function updateAccounts(entries: AccountNote[], draft: AccountNote, remove = false): AccountNote[] {
    const index = entries.findIndex(e => e.id === draft.id);
    if (index >= 0 && entries[index].tileId !== draft.tileId) return invalid();
    if (remove) {
        if (index < 0) return invalid();
        return entries.filter(e => e.id !== draft.id);
    }
    const item = {...draft, label: draft.label.trim(), account: draft.account.trim()};
    if (!item.account && !item.note.trim()) throw new Error('请填写登录账号或私密备注。');
    if (item.password && !item.account) throw new Error('保存登录密码时，请同时填写账号。');
    if (index < 0) return [...entries, item];
    return entries.map(e => e.id === item.id ? item : e);
}

export async function sealNotes(session: NotesSession, entries: AccountNote[]): Promise<NotesEnvelope> {
    // Older clients must reject this envelope instead of silently dropping password fields.
    const ciphertext = await encryptString(JSON.stringify({version: 2, entries}), session.key);
    return {version: 2, salt: session.salt, ciphertext};
}

// Keep accounts out of ordinary config backups and config sync. Check the
// previous envelope inside the write transaction so a stale tab can't overwrite it.
export async function localNotes(change?: {previous?: NotesEnvelope; next: NotesEnvelope | null}) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('voidtab_private_notes', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('vault');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    try {
        return await new Promise<NotesEnvelope | undefined>((resolve, reject) => {
            const tx = db.transaction('vault', change ? 'readwrite' : 'readonly');
            const store = tx.objectStore('vault');
            const read = store.get('accounts');
            let conflict = false;
            read.onsuccess = () => {
                if (!change) return;
                if (read.result?.ciphertext !== change.previous?.ciphertext) {
                    conflict = true;
                    tx.abort();
                    return;
                }
                if (change.next) store.put(change.next, 'accounts');
                else store.delete('accounts');
            };
            tx.oncomplete = () => resolve(read.result);
            tx.onabort = () => reject(new Error(conflict ? '其他标签页已更新账号，请重新解锁后再修改。' : '本地存储不可用。'));
        });
    } finally {
        db.close();
    }
}
