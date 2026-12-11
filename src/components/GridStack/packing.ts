import type {ConfigLayout} from '../../shared';
import type {CompactType} from '../../typings';

export type GridPosition = Pick<ConfigLayout, 'x' | 'y' | 'w' | 'h'>;

export function intersects(a: GridPosition, b: GridPosition) {
    return !(a.y >= b.y + b.h || a.y + a.h <= b.y || a.x + a.w <= b.x || a.x >= b.x + b.w);
}

export function packContainedGrid<Node extends GridPosition & {locked?: boolean}>(
    nodes: Node[],
    cols: number,
    maxRows: number,
    compactType: CompactType,
    markDirty?: (node: Node) => void,
) {
    const packed = nodes.map(({x, y, w, h, locked}) => ({x, y, w, h, locked}));
    packGrid(packed, cols, compactType);
    // An overfull saved grid keeps every child at its original in-bounds position.
    if (packed.some(({x, y, w, h}) => x + w > cols || y + h > maxRows)) {
        return;
    }
    nodes.forEach((node, index) => {
        const {x, y} = packed[index];
        if (node.x !== x || node.y !== y) {
            Object.assign(node, {x, y});
            markDirty?.(node);
        }
    });
}

export function packGrid<Node extends GridPosition & {locked?: boolean}>(
    nodes: Node[],
    cols: number,
    compactType: CompactType,
    markDirty?: (node: Node) => void,
) {
    const compact = compactType !== null;
    const horizontal = compactType === 'horizontal' || compactType === 'horizontal-nowrap';
    const axis = horizontal ? 'x' : 'y';
    const ordered = [...nodes];
    if (compact) {
        ordered.sort((a, b) => {
            // Legacy horizontal ties use the host's sort semantics, which differ across browsers.
            if (horizontal) {
                return a.x > b.x || (a.x === b.x && a.y > b.y) ? 1 : -1;
            }
            return a.y - b.y || a.x - b.x;
        });
    }
    const placed: Node[] = ordered.filter((node) => node.locked);
    let bottom = placed.reduce((row, node) => Math.max(row, node.y + node.h), 0);
    const advance = (nodeInput: Node, target: number) => {
        const node = nodeInput;
        node[axis] += 1;
        markDirty?.(node);
        const index = ordered.indexOf(node);
        for (let i = index + 1; i < ordered.length; i++) {
            const other = ordered[i];
            if (other.locked) {
                continue;
            }
            if (other.y > node.y + node.h) {
                break;
            }
            if (intersects(node, other)) {
                advance(other, target + (horizontal ? node.w : node.h));
            }
        }
        node[axis] = target;
    };
    ordered.forEach((nodeInput) => {
        const node = nodeInput;
        if (node.locked) {
            return;
        }
        const before = {x: node.x, y: node.y};
        const obstacles =
            compact && !horizontal
                ? placed.filter((other) => node.x < other.x + other.w && other.x < node.x + node.w)
                : placed;
        if (compact) {
            if (!horizontal) {
                node.y = Math.min(node.y, bottom);
            }
            while (node[axis] > 0 && !obstacles.some((other) => intersects(node, other))) {
                node[axis] = Math.max(0, node[axis] - 1);
            }
        }
        let collision: Node | undefined;
        while ((collision = obstacles.find((other) => intersects(node, other)))) {
            const target = collision[axis] + (horizontal ? collision.w : collision.h);
            if (compact) {
                advance(node, target);
            } else {
                // In saved order only already placed items obstruct the current row.
                node[axis] = target;
            }
            if (horizontal && node.x + node.w > cols) {
                node.x = cols - node.w;
                node.y += 1;
                while (node.x > 0 && !placed.some((other) => intersects(node, other))) {
                    node.x = Math.max(0, node.x - 1);
                }
            }
        }
        if (before.x !== node.x || before.y !== node.y) {
            markDirty?.(node);
        }
        placed.push(node);
        bottom = Math.max(bottom, node.y + node.h);
    });
}
