// shared/composables/theme/applyThemeToDom.ts
function hexToRgb(hex: string) {
    const v = hex.replace('#', '').trim();
    const full = v.length === 3 ? v.split('').map(c => c + c).join('') : v;
    const n = parseInt(full, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `${r}, ${g}, ${b}`;
}

export function applyThemeToDom(theme: any) {
    const html = document.documentElement;

    //  system/light/dark -> 最终模式
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
    const mode = theme.mode === 'system' ? (prefersDark ? 'dark' : 'light') : theme.mode;

    html.classList.toggle('light', mode === 'light');
    html.classList.toggle('dark', mode === 'dark');

    //  accent vars
    const accent = theme.accent || '#007AFF';
    html.style.setProperty('--accent-color', accent);
    const rgb = hexToRgb(accent);
    html.style.setProperty('--accent-color-rgb', rgb);
    const [r, g, b] = rgb.split(',').map(v => Number(v) / 255)
        .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    html.style.setProperty('--accent-ink', 0.2126*r + 0.7152*g + 0.0722*b > 0.179 ? '#080e12' : '#fff');

    //  blur/opacity/wallpaper（你已有变量体系）
    html.style.setProperty('--glass-blur', `${theme.blur ?? 40}px`);
    html.style.setProperty('--overlay-alpha', `${theme.opacity ?? 0.55}`);

    const wp = (theme.wallpaper || '').trim();
    if (wp) html.style.setProperty('--user-wallpaper', `url("${wp}")`);
    else html.style.removeProperty('--user-wallpaper');
}
