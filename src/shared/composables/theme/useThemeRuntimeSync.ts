import {watch, onScopeDispose} from 'vue';
import {applyThemeToDom} from './applyThemeToDom.ts';
import {applyThemePackCssVars, clearThemePackCssVars} from '../../../core/theme/applyThemePack.ts';
import {themePackMap} from '../../../core/theme/themePackPresets.ts';
import type {ThemeConfig as ThemeLike} from '../../../core/config/types';

type StoreLike = {config: {theme: ThemeLike}};

function applyTechFont(theme: ThemeLike) {
    const html = document.documentElement;
    const fam = theme.techFontFamily || 'default';

    if (theme.techFont === false || fam === 'default') {
        html.classList.remove('theme-tech-font');
        html.style.removeProperty('--tech-font-family');
        return;
    }

    html.classList.add('theme-tech-font');
    html.style.setProperty(
        '--tech-font-family',
        `'${fam}', 'Fira Sans', 'Noto Sans SC', system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif`
    );
}

function applyBreathing(theme: ThemeLike) {
    const html = document.documentElement;
    html.classList.toggle('theme-breathing', !!theme.breathingLight);

    const d = Number(theme.breathingDuration || 3);
    const duration = Math.min(10, Math.max(1, d));
    html.style.setProperty('--sidebar-breath-duration', `${duration}s`);
}

function applyNeon(theme: ThemeLike) {
    document.documentElement.classList.toggle('theme-neon', !!theme.neonGlow);
}

function applyActivePack(theme: ThemeLike) {
    const packId = theme.activeThemePack;
    if (packId) {
        const preset = themePackMap.get(packId);
        if (preset) { applyThemePackCssVars(preset); return; }
    }
    clearThemePackCssVars();
}

export function useThemeRuntimeSync(store: StoreLike) {
    const system = window.matchMedia?.('(prefers-color-scheme: dark)');
    const syncSystem = () => {
        const theme = store.config.theme;
        if (theme.mode !== 'system') return;
        applyThemeToDom(theme);
    };
    system?.addEventListener('change', syncSystem);
    onScopeDispose(() => system?.removeEventListener('change', syncSystem));
    watch(
        () => store.config.theme,
        (theme) => {
            applyThemeToDom(theme);
            applyTechFont(theme);
            applyBreathing(theme);
            applyNeon(theme);
            applyActivePack(theme);
        },
        {immediate: true, deep: true}
    );
}
