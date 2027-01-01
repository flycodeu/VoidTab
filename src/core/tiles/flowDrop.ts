import type {TileSize} from './contracts';
import {mixedColumns} from './mixedGrid';
import type {GridAlignment, GridMetrics} from './gridMetrics';

type Item = TileSize & {id: string};
type Options = Pick<GridMetrics, 'cols' | 'gap' | 'rowGap' | 'unit'> & {
    rowHeight: number;
    align: GridAlignment;
    trailing: number;
    inset: number;
};
export type FlowEdge = {id: string; side: 'before' | 'after'};

const trackWidth = (cols: number, m: Options) => cols * (m.unit + m.gap) - m.gap;

// Match grid-auto-flow: row. The cursor never moves backwards, so each
// column only needs the first row below the tiles already placed there.
function flowCursor(cols: number) {
    const bottom = Array<number>(cols).fill(0);
    let cursor = 0;
    return (size: TileSize, commit: boolean) => {
        let x = cursor % cols, y = Math.floor(cursor / cols);
        for (;;) {
            if (x + size.w > cols) { x = 0; y++; }
            let i = 0;
            while (i < size.w && bottom[x + i] <= y) i++;
            if (i === size.w) break;
            x += i + 1;
        }
        if (commit) {
            bottom.fill(y + size.h, x, x + size.w);
            cursor = y * cols + x + size.w;
        }
        return {x, y};
    };
}

// Test the moving tile after each prefix *without* the old placeholder.
// This runs once per drag/layout change, never once per DOM cell per pointer move.
export function planFlowDrop(items: Item[], source: string, m: Options) {
    const from = items.findIndex(item => item.id === source);
    if (from < 0 || items.length < 2 || m.cols < 1 ||
        items.some(item => item.w < 1 || item.w > m.cols || item.h < 1)) return;
    const moving = items[from];
    const rest = items.filter(item => item.id !== source);
    const indices = new Map(rest.map((item, i) => [item.id, i]));
    const pitch = m.rowHeight + (m.rowGap ?? m.gap);
    const width = trackWidth(moving.w, m);
    const height = (moving.h - 1) * pitch + m.rowHeight;
    const align = m.align === 'center' ? .5 : m.align === 'right' ? 1 : 0;
    const extra = Array<TileSize>(m.trailing).fill({w:1,h:1});
    const short = items.reduce((sum, tile) => sum + tile.w, m.trailing) <= m.cols;
    const cursors = new Map<number, ReturnType<typeof flowCursor>>();
    const slots = items.map((_, index) => {
        // Short groups can gain or lose tracks as a tall item moves. Longer
        // groups always use the full width and need just one linear pass.
        const cols = short ? mixedColumns([...rest.slice(0,index), moving, ...rest.slice(index), ...extra], m.cols) : m.cols;
        let place = cursors.get(cols);
        if (!place) {
            place = flowCursor(cols);
            for (let i = 0; i < index; i++) place(rest[i], true);
            cursors.set(cols, place);
        }
        const {x,y} = place(moving, false);
        if (rest[index]) for (const advance of cursors.values()) advance(rest[index], true);
        return {x:x * (m.unit + m.gap), y:y * pitch, gridWidth:trackWidth(cols, m)};
    });

    function bounds(index: number, laneWidth: number) {
        const slot = slots[index];
        const offset = Math.max(0, laneWidth - 2 * m.inset - slot.gridWidth) * align;
        return {left:m.inset + offset + slot.x, top:m.inset + slot.y, width, height};
    }

    return {
        // The center of another card moves past it. The near half of an
        // immediate neighbor must also move, not reinsert at the source index.
        onItem(id: string, horizontal: number, laneWidth: number) {
            const index = indices.get(id);
            if (index === undefined) return;
            let after = Math.abs(horizontal) < .18 ? index >= from : horizontal >= 0;
            if (index + Number(after) === from) after = !after;
            const side: FlowEdge['side'] = after ? 'after' : 'before';
            return {edge:{id,side}, bounds:bounds(index + Number(after),laneWidth)};
        },
        inSpace(x: number, y: number, laneWidth: number) {
            let best = Infinity, index = from;
            for (let i = 0; i < slots.length; i++) {
                const box = bounds(i, laneWidth);
                const distance = (box.left + width/2 - x) ** 2 + (box.top + height/2 - y) ** 2;
                if (distance < best) { best = distance; index = i; }
            }
            if (index === from) return;
            const edge: FlowEdge = index < rest.length
                ? {id:rest[index].id, side:'before'}
                : {id:rest[index - 1].id, side:'after'};
            return {edge, bounds:bounds(index,laneWidth)};
        },
    };
}
export type FlowDropPlan = ReturnType<typeof planFlowDrop>;
