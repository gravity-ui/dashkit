import type {ConfigLayout} from '../../shared';
import type {CompactType} from '../../typings';

import {requireValue} from './invariants';
import {packContainedGrid, packGrid} from './packing';
import {GridStackEngine, Utils} from './runtime';
import type {GridStackMoveOpts, GridStackNode, GridStackPosition} from './runtime';

export type LayoutPolicy = {
    compactType?: CompactType;
    allowOverlap?: boolean;
    preventCollision?: boolean;
};

type EngineNodeState = GridStackNode & {
    _dirty?: boolean;
    _moving?: boolean;
    _orig?: {x: number; y: number; w: number; h: number};
    _id?: number;
    _willFitPos?: GridStackMoveOpts;
};

type EngineNode = EngineNodeState & {
    x: number;
    y: number;
    w: number;
    h: number;
};

type Internals = {
    _packNodes(): GridStackEngine;
    _useEntireRowArea(node: EngineNode, next: EngineNode): boolean;
    _fixCollisions(
        node: GridStackNode,
        next?: GridStackNode,
        collide?: GridStackNode,
        options?: GridStackMoveOpts,
    ): boolean;
    _notify(): GridStackEngine;
    onChange?: (nodes: GridStackNode[]) => void;
    saveInitial(): GridStackEngine;
    cacheRects(
        w: number,
        h: number,
        top: number,
        right: number,
        bottom: number,
        left: number,
    ): GridStackEngine;
};
// SAFETY: GridStack ships these prototype methods and strips them from its declarations.
const EngineBase = GridStackEngine as new (
    options?: ConstructorParameters<typeof GridStackEngine>[0],
) => GridStackEngine & Internals;

/** A per-grid engine: the stock maxRow simulators instantiate the stock class. */
export class DashKitEngine extends EngineBase {
    declare nodes: EngineNode[];
    layoutPolicy: LayoutPolicy = {};
    restoring = false;
    dropSize?: GridStackNode & {id: string; w: number; h: number};
    private gestureStart?: ReadonlyMap<string, ConfigLayout>;
    private gestureEntry?: {node: GridStackNode; position: GridStackPosition};
    private gestureTarget?: {node: GridStackNode; position: GridStackPosition; swapUp: boolean};

    nodeBoundFix(node: EngineNodeState, resizing?: boolean) {
        if (this.restoring) {
            return this;
        }
        this.consumeDropSize(node);
        if (resizing) {
            super.nodeBoundFix(node, resizing);
        } else {
            const {minW, minH, maxW, maxH, x, y, w, h} = node;
            const {_dirty, _orig} = node;
            delete node.minW;
            delete node.minH;
            delete node.maxW;
            delete node.maxH;
            try {
                super.nodeBoundFix(node, resizing);
                const fractionalW = w !== undefined && w > 0 && w < 1;
                const fractionalH = h !== undefined && h > 0 && h < 1;
                // Stock bounds impose a one-unit minimum even on saved geometry and moves.
                if (fractionalW) {
                    node.w = Math.min(w, this.column);
                    node.x = Math.max(0, Math.min(x ?? 0, this.column - node.w));
                }
                if (fractionalH) {
                    node.h = Math.min(h, this.maxRow || Infinity);
                    node.y = Math.max(0, Math.min(y ?? 0, (this.maxRow || Infinity) - node.h));
                }
                if (fractionalW || fractionalH) {
                    node._dirty =
                        _dirty ||
                        (_orig
                            ? !Utils.samePos(node, _orig)
                            : node.x !== x || node.y !== y || node.w !== w || node.h !== h);
                }
            } finally {
                Object.assign(node, {minW, minH, maxW, maxH});
            }
        }
        return this;
    }

    collide(...args: Parameters<GridStackEngine['collide']>) {
        return this.restoring || this.layoutPolicy.allowOverlap
            ? undefined
            : super.collide(...args);
    }

    collideAll(...args: Parameters<GridStackEngine['collideAll']>) {
        return this.restoring || this.layoutPolicy.allowOverlap ? [] : super.collideAll(...args);
    }

    _useEntireRowArea(node: EngineNode, next: EngineNode) {
        return (
            super._useEntireRowArea(node, next) ||
            // Moving above a full row should push its neighbors down with it.
            (this.layoutPolicy.compactType === 'vertical' &&
                node._moving === true &&
                next.y < node.y &&
                this.collideAll(node, next).some(({locked, w}) => !locked && w === this.column))
        );
    }

    _packNodes(savedOrder?: ReadonlyMap<string, number>, restoreMaxRows?: number) {
        if (
            this.restoring ||
            this.batchMode ||
            this.layoutPolicy.allowOverlap ||
            (this.layoutPolicy.compactType === null && restoreMaxRows === undefined)
        ) {
            return this;
        }
        // Restore ties follow saved rows. Native node order can change during interactions.
        const nodes = savedOrder
            ? [...this.nodes].sort(
                  (a, b) =>
                      (savedOrder.get(a.id ?? '') ?? Number.MAX_SAFE_INTEGER) -
                      (savedOrder.get(b.id ?? '') ?? Number.MAX_SAFE_INTEGER),
              )
            : this.nodes;
        const markDirty = (node: EngineNode) => Object.assign(node, {_dirty: true});
        if (restoreMaxRows === undefined) {
            packGrid(nodes, this.column, this.layoutPolicy.compactType, markDirty);
        } else {
            packContainedGrid(
                nodes,
                this.column,
                restoreMaxRows,
                this.layoutPolicy.compactType,
                markDirty,
            );
        }
        return this;
    }

    _fixCollisions(
        node: EngineNode,
        next = node,
        collide?: EngineNode,
        options: GridStackMoveOpts = {},
    ) {
        if (this.restoring || this.batchMode || this.layoutPolicy.allowOverlap) {
            return false;
        }
        // Let rightward drags pass the neighbour before packing the single row.
        if (
            this.layoutPolicy.compactType === 'horizontal-nowrap' &&
            node._moving &&
            options.rect &&
            next.x > node.x
        ) {
            return false;
        }
        // A downward drag across the same row inserts below the neighbour instead of swapping.
        if (
            this.layoutPolicy.compactType === 'vertical' &&
            node._moving &&
            options.rect &&
            !options.nested &&
            collide &&
            !collide.locked &&
            next.y > node.y &&
            (node.x + node.w <= collide.x || collide.x + collide.w <= node.x) &&
            node.y < collide.y + collide.h &&
            collide.y < node.y + node.h &&
            next.y + next.h / 2 > collide.y + collide.h / 2 &&
            this.moveNode(node, {
                x: next.x,
                y: collide.y + collide.h,
                w: next.w,
                h: next.h,
                nested: true,
                pack: false,
            })
        ) {
            return true;
        }
        if (
            this.layoutPolicy.compactType !== 'horizontal' &&
            this.layoutPolicy.compactType !== 'horizontal-nowrap'
        ) {
            return super._fixCollisions(node, next, collide, options);
        }
        const collisions = this.collideAll(node, next, options.skip);
        for (const other of collisions) {
            const x = next.x + next.w;
            const wraps = x + requireValue(other.w, 'other.w') > this.column;
            this.moveNode(other, {
                x: wraps ? 0 : x,
                y: wraps ? next.y + next.h : other.y,
                skip: node,
                nested: true,
                pack: false,
            });
        }
        return false;
    }

    moveNodeCheck(node: EngineNode, optionsInput: GridStackMoveOpts) {
        if (this.restoring) {
            // Controlled geometry is validated as a document. Intermediate restores may still overlap.
            return this.moveNode(node, optionsInput);
        }
        const preview = this.previewGesture(node, optionsInput);
        if (preview !== undefined) {
            return preview;
        }
        const options = optionsInput;
        if (this.layoutPolicy.compactType === 'horizontal-nowrap') {
            const maxW =
                this.column -
                this.nodes.reduce((sum, other) => sum + (other === node ? 0 : other.w), 0);
            options.w = Math.min(options.w ?? node.w, maxW);
            options.y = 0;
            const minW = node.minW || 1;
            if (options.w < (options.resizing ? minW : Math.min(node.w, minW))) {
                return false;
            }
        }
        const next = {...node, ...options};
        this.nodeBoundFix(next, Boolean(options.resizing));
        if (
            this.layoutPolicy.preventCollision &&
            !this.layoutPolicy.allowOverlap &&
            this.collide(node, next)
        ) {
            return false;
        }
        if (node.w === next.w && node.h === next.h && node.x === next.x && node.y === next.y) {
            return false;
        }
        const {maxRow} = this;
        const before =
            maxRow &&
            new Map<GridStackNode, EngineNode>(this.nodes.map((entry) => [entry, {...entry}]));
        let moved: boolean;
        this.maxRow = 0;
        try {
            moved = this.moveNode(node, {
                ...options,
                x: next.x,
                y: next.y,
                w: next.w,
                h: next.h,
                pack: true,
            });
        } finally {
            this.maxRow = maxRow;
        }
        // Row bounds can leave new overlap without overflow; preserve existing saved intersections.
        if (
            before &&
            (this.getRow() > maxRow ||
                this.nodes.some((entry) =>
                    this.collideAll(entry).some(
                        (other) =>
                            Utils.areaIntercept(entry, other) >
                            Utils.areaIntercept(
                                requireValue(before.get(entry), 'previous node'),
                                requireValue(before.get(other), 'previous collision node'),
                            ),
                    ),
                ))
        ) {
            before.forEach((entry) =>
                Object.assign(
                    requireValue(
                        this.nodes.find((candidate) => candidate._id === entry._id),
                        'rollback node',
                    ),
                    entry,
                ),
            );
            this._notify();
            return false;
        }
        return moved;
    }

    setGestureStart(layout?: ConfigLayout[]) {
        this.gestureStart = layout && new Map(layout.map((item) => [item.i, item]));
        this.gestureEntry = undefined;
        this.gestureTarget = undefined;
    }

    previewGesture(node: GridStackNode, options: GridStackMoveOpts) {
        const start = this.gestureStart;
        const {rect, cellWidth, cellHeight, resizing} = options;
        if (!start || !rect || !cellWidth || !cellHeight) {
            return undefined;
        }

        const target = {
            x: options.x,
            y: options.y,
            w: options.w ?? node.w,
            h: options.h ?? node.h,
        };
        const origin = start.get(node.id ?? '');
        if (resizing) {
            if (!origin || this.layoutPolicy.allowOverlap) {
                return undefined;
            }
            if (Utils.samePos(origin, target)) {
                return this.restoreGesturePositions();
            }
        }
        const gap = Number(node.grid?.opts.marginBottom ?? 0);
        // Match the upward RGL exchange using the visible height, excluding the row gap.
        const swapUp = Boolean(
            !resizing &&
                origin &&
                !node.subGrid &&
                !this.layoutPolicy.allowOverlap &&
                !this.layoutPolicy.preventCollision &&
                this.layoutPolicy.compactType !== 'horizontal' &&
                this.layoutPolicy.compactType !== 'horizontal-nowrap' &&
                target.x === origin.x &&
                rect.y !== undefined &&
                rect.y >= (origin.y - origin.h) * cellHeight &&
                rect.y <= origin.y * cellHeight - gap - (origin.h * cellHeight - gap) / 4,
        );
        if (
            this.gestureTarget?.node === node &&
            this.gestureTarget.swapUp === swapUp &&
            Utils.samePos(this.gestureTarget.position, target)
        ) {
            return false;
        }
        if (this.gestureEntry?.node !== node) {
            this.gestureEntry = {node, position: Utils.copyPos({}, node)};
        }

        const liveById = new Map(this.nodes.map((item) => [item.id, item]));
        const ordered = [...start.keys()].flatMap((id) => liveById.get(id) ?? []);
        ordered.push(...this.nodes.filter(({id}) => !id || !start.has(id)));
        // Collision solving mutates its nodes. Only publish the accepted delta to the live grid.
        const preview = new DashKitEngine({
            column: this.column,
            maxRow: this.maxRow,
            mode: this.mode,
            nodes: ordered.map((item) => {
                const initial =
                    (item.id && start.get(item.id)) ||
                    (item === node ? this.gestureEntry?.position : undefined) ||
                    item;
                const copy = {...item, el: undefined, grid: undefined, _skipDown: undefined};
                Utils.copyPos(copy, initial);
                return copy;
            }),
        });
        preview.layoutPolicy = this.layoutPolicy;
        preview.saveInitial();
        preview.cacheRects(cellWidth, cellHeight, 0, 0, 0, 0);
        const candidate = preview.nodes.find(({id}) => id === node.id);
        const upper =
            swapUp && origin
                ? preview.nodes.find(
                      (entry) =>
                          !entry.subGrid &&
                          entry.x === origin.x &&
                          entry.y + entry.h === origin.y &&
                          entry.w === origin.w &&
                          entry.h === origin.h,
                  )
                : undefined;
        if (
            !candidate ||
            (!(upper && preview.swap(candidate, upper)) &&
                !preview.moveNodeCheck(candidate, {...options}))
        ) {
            if (!resizing && !this.layoutPolicy.preventCollision && node.id && start.has(node.id)) {
                // Keep the last accepted position only if restoring the neighbours leaves it valid.
                const fits = this.nodes.every(
                    (other) =>
                        other === node ||
                        !Utils.isIntercepted(node, (other.id && start.get(other.id)) || other),
                );
                this.gestureTarget = undefined;
                this.applyGesturePositions(start, fits ? node : undefined);
            }
            return false;
        }

        this.gestureTarget = {node, position: target, swapUp};
        return this.applyGesturePositions(new Map(preview.nodes.map((item) => [item.id, item])));
    }

    restoreGesturePositions() {
        this.gestureTarget = undefined;
        return Boolean(this.gestureStart && this.applyGesturePositions(this.gestureStart));
    }

    willItFit(node: EngineNodeState & {w: number; h: number}) {
        const input =
            this.dropSize && (!node.id || node.id === this.dropSize.id)
                ? {...node, ...this.dropSize}
                : node;
        if (
            input.w > this.column ||
            (this.maxRow && input.h > this.maxRow) ||
            (this.layoutPolicy.compactType === 'horizontal-nowrap' &&
                input.w +
                    this.nodes.reduce(
                        (sum, entry) => sum + (input.id && entry.id === input.id ? 0 : entry.w),
                        0,
                    ) >
                    this.column)
        ) {
            return false;
        }
        const clone = new DashKitEngine({column: this.column, mode: this.mode});
        clone.layoutPolicy = this.layoutPolicy;
        clone.nodes = this.nodes
            .filter((entry) => !input.id || entry.id !== input.id)
            .map((entry) => ({...entry, el: undefined, grid: undefined}));
        const candidate = {...input, _id: undefined, el: undefined, grid: undefined};
        if (this.maxRow && candidate.y !== undefined) {
            candidate.y = Math.max(0, Math.min(candidate.y, this.maxRow - candidate.h));
        }
        if (this.layoutPolicy.allowOverlap && candidate.x === undefined) {
            candidate.x = candidate.y = 0;
        }
        clone.addNode(candidate);
        const fits = !this.maxRow || clone.getRow() <= this.maxRow;
        if (fits) {
            node._willFitPos = Utils.copyPos({}, candidate);
        }
        return fits;
    }

    private applyGesturePositions(
        positions: ReadonlyMap<string | undefined, GridStackPosition>,
        retained?: GridStackNode,
    ) {
        const changed = [];
        for (const node of this.nodes) {
            if (node === retained) {
                continue;
            }
            const position = node.id && positions.get(node.id);
            if (position && !Utils.samePos(node, position)) {
                Utils.copyPos(node, position);
                node._dirty = true;
                changed.push(node);
            }
        }
        if (changed.length) {
            this.onChange?.(changed);
        }
        return changed.length > 0;
    }

    private consumeDropSize(node: GridStackNode) {
        if (this.dropSize && node.id === this.dropSize.id) {
            Object.assign(node, this.dropSize);
            this.dropSize = undefined;
        }
    }
}
