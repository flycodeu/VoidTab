import {sealNotes, unlockNotes, type AccountNote, type NotesEnvelope} from './accountNotes';

const format = 'voidtab.accounts';
export const accountFile = 'voidtab-accounts.json';
export const maxBackupBytes = 16 * 1024 * 1024;

export function encodeBackup(vault: NotesEnvelope) {
    // Whitelist the encrypted fields, never serialize a session or the host config.
    const {version, salt, ciphertext} = vault;
    const text = JSON.stringify({format, version: 1, vault: {version, salt, ciphertext}});
    if (text.length > maxBackupBytes) throw new Error('账号备份超过 16 MB，未写入。');
    return text;
}

export function decodeBackup(text: string): NotesEnvelope {
    if (text.length > maxBackupBytes) throw new Error('账号备份超过 16 MB。');
    try {
        const data = JSON.parse(text.replace(/^\uFEFF/, ''));
        const {version, salt, ciphertext} = data.vault;
        if (data.format === format && data.version === 1 && (version === 1 || version === 2)
            && typeof salt === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(salt)
            && typeof ciphertext === 'string' && ciphertext.length > 40 && ciphertext.length % 4 === 0
            && /^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext)) return {version, salt, ciphertext};
    } catch { /* Never show a JSON exception containing file contents. */ }
    throw new Error('请选择 VoidTab 导出的加密账号文件。');
}

export function mergeAccounts(local: AccountNote[], incoming: AccountNote[]) {
    const result = [...local];
    const ids = new Set(local.map(entry => entry.id));
    // v1 record IDs are assigned on unlock, so use the full contents for
    // deduplication. Retain both versions on a same-ID edit.
    const identity = (e: AccountNote) => JSON.stringify([e.tileId,e.label,e.account,e.password,e.note]);
    const seen = new Set(local.map(identity));
    for (const item of incoming) {
        const signature = identity(item);
        if (seen.has(signature)) continue;
        const id = ids.has(item.id) ? crypto.randomUUID() : item.id;
        result.push({...item, id});
        seen.add(signature);
        ids.add(id);
    }
    return result;
}

export async function prepareRestore(source: NotesEnvelope, backupPassword: string, local?: NotesEnvelope,
                                     localPassword = '', mode: 'merge'|'replace' = 'merge') {
    const imported = await unlockNotes(backupPassword, source);
    if (!local) return {next:source, count:imported.entries.length};
    const current = await unlockNotes(localPassword || backupPassword, local);
    if (mode === 'replace') return {next:source, count:imported.entries.length};
    const entries = mergeAccounts(current.entries, imported.entries);
    const count = entries.length - current.entries.length;
    return {next:count ? await sealNotes(current, entries) : local, count};
}
