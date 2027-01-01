/** Native dialogs retarget backdrop events to the dialog itself. Ignore a drag
 * that started in the form and ended on the backdrop. */
export function useDialogBackdrop(close: () => void) {
    let startedOutside = false;
    function outside(event: MouseEvent) {
        const dialog = event.currentTarget as HTMLDialogElement;
        if (event.target !== dialog) return false;
        const box = dialog.getBoundingClientRect();
        return event.clientX < box.left || event.clientX >= box.right ||
            event.clientY < box.top || event.clientY >= box.bottom;
    }
    return {
        start(event: PointerEvent) { startedOutside = outside(event); },
        finish(event: MouseEvent) {
            if (startedOutside && outside(event)) close();
            startedOutside = false;
        },
    };
}
