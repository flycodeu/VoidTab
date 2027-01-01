import type {ThemeConfig} from '../config/types';

export const DEFAULT_FOLDER_OPACITY = 32;
export type WallpaperTone = 'dark' | 'light';
type Effects = Pick<ThemeConfig, 'opacity' | 'readability' | 'wallpaper'>;

const clamp = (value: number, limit: number, fallback: number) =>
    Number.isFinite(value) ? Math.max(0, Math.min(limit, value)) : fallback;

const luma = (r: number, g: number, b: number) => (0.2126*r + 0.7152*g + 0.0722*b) / 255;

// Measure the visible centre once per image or first video frame. Only the
// resulting number is kept. Cross-origin media can still display without CORS.
export function sampleWallpaper(media: HTMLImageElement | HTMLVideoElement): number | undefined {
    const w = 'naturalWidth' in media ? media.naturalWidth : media.videoWidth;
    const h = 'naturalHeight' in media ? media.naturalHeight : media.videoHeight;
    if (!w || !h || !media.clientWidth || !media.clientHeight) return;
    const scale = Math.max(media.clientWidth / w, media.clientHeight / h);
    const sw = media.clientWidth * .8 / scale, sh = media.clientHeight * .78 / scale;
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 16;
    try {
        const ctx = canvas.getContext('2d', {alpha:false});
        if (!ctx) return;
        ctx.drawImage(media, (w-sw)/2, (h-sh)/2, sw, sh, 0, 0, canvas.width, canvas.height);
        const {data} = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let sum = 0;
        for (let i=0; i<data.length; i+=4) sum += luma(data[i], data[i+1], data[i+2]);
        return sum / (data.length / 4);
    } catch {
        return undefined;
    }
}

function maskRgb(tint?: string) {
    const hex = tint?.trim();
    if (!hex || !/^#([\da-f]{3}|[\da-f]{6})$/i.test(hex)) return;
    const value = Number.parseInt(hex.length === 4 ? hex.slice(1).replace(/./g,'$&$&') : hex.slice(1), 16);
    return [value >> 16, value >> 8 & 255, value & 255] as const;
}

export function wallpaperAppearance(theme: Effects, sample?: number) {
    const rb = theme.readability;
    const enabled = rb?.enabled === true;
    const brightness = clamp(theme.opacity, 1, 1);
    const base = (sample ?? .36) * brightness;
    const tint = maskRgb(rb?.tint);
    const lighten = rb?.mode === 'lighten';
    const automatic = !tint && rb?.mode === 'auto';
    // The original strength curve tops out at 35%. Auto adds the most shade
    // on midtones, never a white film just because the settings panel is light.
    const strength = enabled ? clamp(rb.strength, 100, 22) / 100 : 0;
    const weight = automatic && theme.wallpaper ? 4 * base * (1-base) : 1;
    const opacity = .35 * strength ** 2 * weight;
    const rgb = tint?.join(',') ?? (automatic && !theme.wallpaper
        ? 'var(--overlay-rgb)' : lighten ? '255,255,255' : '0,0,0');
    const maskLuma = tint ? luma(...tint) : Number(lighten);
    const tone: WallpaperTone = base * (1-opacity) + maskLuma * opacity >= .57 ? 'light' : 'dark';
    return {
        tone, brightness,
        mask: opacity ? `rgba(${rgb}, ${opacity})` : 'transparent',
        blur: enabled ? clamp(rb.blur, 12, 0) : 0,
        desaturate: enabled ? clamp(rb.desaturate, 100, 0) : 0,
    };
}

export function restoreOriginalWallpaper(theme: ThemeConfig) {
    theme.opacity = 1;
    theme.blur = 0;
    theme.readability.enabled = false;
}
