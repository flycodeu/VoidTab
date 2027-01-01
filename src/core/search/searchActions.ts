import type {SearchEngine} from '../config/types';
import {
    buildSearchUrl, isLikelyUrl, isWebAddress, normalizeDirectUrl, parseSearchShortcut,
    resolveQuickSiteUrl, type LocalSearchResult,
} from './searchUtils';
import {matchingTools, type ToolId, type ToolPreferences} from './toolCatalog';

type SearchContext = {
    engines: SearchEngine[];
    currentEngineId: string;
    preferences: ToolPreferences;
    isPrivate: (input: string) => boolean;
    findSites: (query: string) => LocalSearchResult[];
};

export type SearchAction = {label: string; hint: string} & (
    | {kind: 'search'; url: string; engineId: string}
    | {kind: 'goto'; url: string; site?: LocalSearchResult}
    | {kind: 'tool'; id: ToolId | 'tools'}
    | {kind: 'ai'; query: string}
    | {kind: 'settings'}
);

type KeyInput = Pick<KeyboardEvent, 'key' | 'isComposing' | 'keyCode' | 'repeat'>;

export function searchKeyAction(event: KeyInput, composing: boolean, count: number, index: number | null) {
    if (event.isComposing || composing || event.keyCode === 229) return;
    if (event.key === 'Enter') return event.repeat ? undefined : 'run';
    if (!count || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    const down = event.key === 'ArrowDown';
    if (index === null) return down ? 0 : count - 1;
    return (index + count + (down ? 1 : -1)) % count;
}

export function resolveSearch(input: string, context: SearchContext): SearchAction[] {
    const text = input.trim();
    if (!text || context.isPrivate(text)) return [];

    const command = text.startsWith('>');
    const query = command ? text.slice(1).trim() : text;
    const ai = /^@ai(?:\s+([\s\S]*))?$/i.exec(text);
    if (ai) return [{kind: 'ai', query: ai[1] || '', label: ai[1] || '打开 AI 助手', hint: 'AI 助手'}];

    const matches = matchingTools(query, context.preferences);
    const results: SearchAction[] = [];
    if (command) {
        if (!matches.length) {
            const hint = /^(?:工具箱?|tools?)$/i.test(query) ? '工具箱' : '无匹配项';
            return [{kind: 'tool', id: 'tools', label: '查看全部工具', hint}];
        }
        return matches.map(tool => ({kind: 'tool', id: tool.id, label: tool.title, hint: tool.description}));
    }

    const shortcut = parseSearchShortcut(text, context.engines);
    const engine = shortcut?.engine ?? context.engines.find(item => item.id === context.currentEngineId)
        ?? context.engines[0];
    const searchTerm = shortcut?.query ?? text;
    const url = buildSearchUrl(engine, searchTerm);
    const seen = new Set<string>();
    const addUrl = (url: string, hint: string, site?: LocalSearchResult) => {
        if (!isWebAddress(url)) return;
        const href = new URL(url).href;
        if (seen.has(href)) return;
        seen.add(href);
        results.push({kind: 'goto', label: site?.title || url, hint, url, site});
    };
    if (isLikelyUrl(text)) {
        addUrl(normalizeDirectUrl(text), '访问网址');
    } else if (engine && isWebAddress(url)) {
        results.push({kind: 'search', label: searchTerm, hint: engine.name + ' 搜索', url, engineId: engine.id});
    } else {
        results.push({kind: 'settings', label: '设置搜索引擎', hint: '请检查搜索地址'});
    }

    if (shortcut) return results;
    for (const tool of matches.slice(0, 3)) {
        results.push({kind: 'tool', id: tool.id, label: tool.title, hint: '工具 · ' + tool.description});
    }
    for (const site of context.findSites(text)) {
        addUrl(site.url, site.groupName + ' · 站点', site);
    }
    const quick = resolveQuickSiteUrl(text);
    if (quick) addUrl(quick, '快速访问');
    return results.slice(0, 8);
}
