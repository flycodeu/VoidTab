import type {BookmarkDensity, ThemeConfig} from '../config/types';

type IconDensityPreset = Pick<ThemeConfig,'iconSize'|'radius'|'gap'|'iconTextSize'>;

export const iconDensityPresets: Record<BookmarkDensity, IconDensityPreset> = {
    compact: {iconSize:50, gap:12, radius:14, iconTextSize:12},
    normal: {iconSize:60, gap:16, radius:17, iconTextSize:13},
    comfortable: {iconSize:72, gap:22, radius:20, iconTextSize:14},
};

export function matchesIconDensity(theme: ThemeConfig, density: BookmarkDensity) {
    if (theme.flowGrid?.columnGap != null || theme.flowGrid?.rowGap != null) return false;
    const preset = iconDensityPresets[density];
    return (Object.keys(preset) as (keyof IconDensityPreset)[]).every(key => theme[key] === preset[key]);
}

export function applyIconDensityPreset(theme: ThemeConfig, density: BookmarkDensity) {
    const grid = {...theme.flowGrid};
    delete grid.rowGap;
    delete grid.columnGap;
    Object.assign(theme,iconDensityPresets[density],{density,flowGrid:grid});
}
