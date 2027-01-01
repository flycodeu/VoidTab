/** The homepage search field starts focused. An empty field must not swallow
 * Escape, but a text edit, a menu or a composing IME still owns the keystroke. */
export function shouldExitHomeMode(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229) return false;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.closest('input,textarea,[contenteditable]')) return true;
    return target instanceof HTMLInputElement && target.hasAttribute('data-home-search')
        && !target.value.trim() && target.getAttribute('aria-expanded') !== 'true';
}
