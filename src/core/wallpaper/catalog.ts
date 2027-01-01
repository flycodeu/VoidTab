import type {PhotoRef, ThemeConfig} from '../config/types';
import {idbGetBlob} from '../storage/photoIdb';
import {wallpaperStorage} from './storage';

export const wallpapers = [
    ['coast', '碧湾帆影', '风景'],
    ['summit', '雪峰初照', '风景'],
    ['portrait', '麦田晚风', '人像'],
    ['station', '海边列车', '动漫'],
    ['lantern', '灯火花见', '动漫'],
].map(([id, title, category]) => ({
    title, category, url: './wallpapers/' + id + '.webp', thumbnail: './wallpapers/' + id + '-thumb.webp',
}));

export type ImageChoice =
    | {source: 'builtin'; url: string}
    | {source: 'upload'; key: string}
    | {source: 'photo'; photo: PhotoRef};

export const builtinWallpaper = (url: string) => wallpapers.find(item => item.url === url);

export async function wallpaperFor(choice: ImageChoice): Promise<string> {
    if (choice.source === 'upload') return 'idb:' + choice.key;
    if (choice.source === 'builtin') return choice.url;
    const photo = choice.photo;
    if (photo.source === 'url') {
        if (builtinWallpaper(photo.url) || /^https?:\/\//i.test(photo.url)) return photo.url;
    } else {
        const blob = await idbGetBlob(photo.blobKey);
        if (blob?.type.startsWith('image/')) {
            // Wallpaper and album have independent deletion lifetimes.
            return 'idb:' + await wallpaperStorage.save(blob, blob.type);
        }
    }
    throw new Error('照片不可用');
}

export function setMediaWallpaper(theme: ThemeConfig, wallpaper: string, wallpaperType: 'image' | 'video') {
    // The bundled scene ignores blur/opacity, so don't start the first photo
    // with its legacy 20px blur. Preserve subsequent user adjustments.
    if (!theme.wallpaper) Object.assign(theme, {blur: 0, opacity: 1});
    Object.assign(theme, {wallpaper, wallpaperType});
}

export function setImageWallpaper(theme: ThemeConfig, wallpaper: string) {
    setMediaWallpaper(theme, wallpaper, 'image');
}
