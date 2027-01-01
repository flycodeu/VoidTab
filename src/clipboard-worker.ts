import {scheduleClipboard, validTicket} from './core/privacy/passwordClipboard';

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
    if (sender.id !== chrome.runtime.id || msg?.type !== 'voidtab:offscreen-expiry' || !validTicket(msg.ticket)) return;
    scheduleClipboard(msg.ticket, true, () => window.close());
    respond(true);
});
