import type {WidgetMeta} from '../../../../core/registry/widgets';
import {tools} from '../../../../core/search/toolCatalog';
import type {Workspace, ExternalTileType} from '../../../../core/tiles/contracts';
import {isExternalTileType} from '../../../../core/tiles/tileType';

export const collections = {
    featured: '推荐',
    more: '应用',
    game: '娱乐',
    tools: '工具箱',
    legacy: '经典卡片',
} as const;

export type Collection = keyof typeof collections;
export const pickerTabs = ['featured', 'more', 'tools', 'game'] as const;

const featuredOrder = ['calendar', 'terminal_buffer', 'weather', 'photo_wall', 'daylight', 'ip_info', 'milestone', 'time_progress'];

export function filterCards(cards: WidgetMeta[], selected: Collection, query: string): WidgetMeta[] {
    const keyword = query.trim().toLowerCase();
    if (keyword) {
        return cards.filter(card => {
            const tool = tools.find(item => item.widget === card.type);
            return [card.label, card.description, card.type, collections[card.collection],
                ...(tool ? [tool.id, ...tool.aliases] : [])]
                .some(text => text.toLowerCase().includes(keyword));
        });
    }
    const result = cards.filter(card => card.collection === selected ||
        (selected === 'featured' && featuredOrder.includes(card.type)));
    if (selected === 'featured') {
        return result.sort((a, b) => featuredOrder.indexOf(a.type) - featuredOrder.indexOf(b.type));
    }
    return result;
}

export function resolvePickerGroup(
    groups: readonly {id: string}[], activeId?: string,
): string {
    return groups.find(item => item.id === activeId)?.id ?? groups[0]?.id ?? '';
}

export function missingPackages(groups: Workspace[], definitions: {id: ExternalTileType}[]) {
    const known = new Set(definitions.map(def => def.id));
    return groups.flatMap(group => group.tiles
        .filter(tile => isExternalTileType(tile.tileType) && !known.has(tile.tileType))
        .map(tile => ({id: tile.id, name: tile.title || tile.tileType, type: tile.tileType, group: group.title, groupId: group.id})));
}
