import {extensionPromises} from '../../shared/utils/browser';

export const expiryMs = 30_000;
export type ClipboardTicket = {marker: string; fingerprint: string; expires: number};
type Contents = {text: string; html: string};

async function fingerprint(marker: string, text: string) {
    const bytes = new TextEncoder().encode(marker + '\0' + text);
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2,'0')).join('');
}

export async function makeTicket(text: string, marker: string): Promise<ClipboardTicket> {
    const expires = Date.now() + expiryMs;
    return {marker, fingerprint: await fingerprint(marker,text), expires};
}

export function validTicket(ticket?: ClipboardTicket): ticket is ClipboardTicket {
    return !!ticket && /^voidtab-[a-f0-9-]{36}$/.test(ticket.marker) &&
        /^[a-f0-9]{64}$/.test(ticket.fingerprint) && Number.isFinite(ticket.expires);
}

// A per-copy marker distinguishes even two copies of identical text. The timer
// holds only the ticket. Never overwrite an unreadable or unmarked clipboard.
export async function clearIfOwned(ticket: ClipboardTicket, read: () => Contents | Promise<Contents>,
                                   clear: () => void | Promise<void>, active: () => boolean) {
    try {
        if (!active() || !validTicket(ticket)) return false;
        const first = await read();
        if (!first.html.includes(ticket.marker) || await fingerprint(ticket.marker,first.text) !== ticket.fingerprint) return false;
        const second = await read();
        if (!active() || !second.html.includes(ticket.marker) || first.text !== second.text) return false;
        await clear();
        return true;
    } catch {
        return false;
    }
}

async function readWeb() {
    const items = await navigator.clipboard.read();
    if (items.length !== 1) throw new Error();
    const html = await (await items[0].getType('text/html')).text();
    const text = await (await items[0].getType('text/plain')).text();
    return {html,text};
}

// Chromium offscreen documents cannot take focus. Read only during the
// permission-gated paste event, suppressing insertion into the document.
function clipboardCommand(command: 'copy' | 'paste', handler: (event: ClipboardEvent) => void) {
    // Give browsers that require an editable selection a temporary target.
    const target = document.createElement('textarea');
    document.body.append(target);
    target.focus();
    target.select();
    document.addEventListener(command, handler);
    try {
        document.execCommand(command);
    } finally {
        document.removeEventListener(command, handler);
        target.remove();
    }
}

function readExtension(): Contents {
    let result: Contents | undefined;
    function paste(event: ClipboardEvent) {
        event.preventDefault();
        const data = event.clipboardData;
        if (data && !data.files.length) result = {html:data.getData('text/html'),text:data.getData('text/plain')};
    }
    clipboardCommand('paste', paste);
    if (!result) throw new Error();
    return result;
}
function eraseExtension() {
    function copy(event: ClipboardEvent) {
        event.preventDefault();
        event.clipboardData?.setData('text/plain','');
    }
    clipboardCommand('copy', copy);
}

let task: ReturnType<typeof setTimeout> | undefined;
let latest = '';
export function scheduleClipboard(ticket: ClipboardTicket, background = false, done?: () => void) {
    if (!validTicket(ticket)) return;
    clearTimeout(task);
    latest = ticket.marker;
    const active = () => latest === ticket.marker;
    task = setTimeout(async () => {
        if (background) await clearIfOwned(ticket,readExtension,eraseExtension,active);
        else await clearIfOwned(ticket,readWeb,() => navigator.clipboard.writeText(''),active);
        if (active()) done?.();
    },Math.max(0, ticket.expires - Date.now()));
}

export async function copyLoginPassword(value: string) {
    const extension = !!extensionPromises?.runtime?.id;
    const canRead = extension ? await extensionPromises.permissions.request({
        permissions:['clipboardRead','clipboardWrite'],
    }).catch(() => false) : !!navigator.clipboard?.read;
    if (!canRead || typeof ClipboardItem === 'undefined' || !navigator.clipboard.write) {
        await navigator.clipboard.writeText(value);
        return false;
    }
    const marker = 'voidtab-' + crypto.randomUUID();
    const escaped = value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    try {
        await navigator.clipboard.write([new ClipboardItem({
            'text/plain':new Blob([value],{type:'text/plain'}),
            'text/html':new Blob(['<span id="' + marker + '">' + escaped + '</span>'],{type:'text/html'}),
        })]);
    } catch {
        await navigator.clipboard.writeText(value);
        return false;
    }
    const ticket = await makeTicket(value, marker);
    if (extension) {
        const accepted = await extensionPromises.runtime.sendMessage({type:'voidtab:schedule-expiry',ticket}).catch(() => false);
        if (accepted === true) return true;
    }
    scheduleClipboard(ticket);
    return true;
}
