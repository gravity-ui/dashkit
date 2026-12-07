import type {Config, ConfigLayout} from '../../shared';
import type {ReactGridLayoutProps} from '../../typings';

import {getGridKey, getGroupId, validateConfig, validateGrid} from './document';
import type {ResolvedContainer} from './document';
import {requireValue} from './invariants';
import {intersects, packGrid} from './packing';
import type {GridPosition} from './packing';

const DEFAULT_COLS = 12;

export function getGridGeometry(width: number, props: ReactGridLayoutProps) {
    const [gapX, gapY] = props.margin || [10, 10];
    const [paddingX, paddingY] = props.containerPadding || props.margin || [10, 10];
    const cols = props.cols ?? DEFAULT_COLS;
    const rowHeight = props.rowHeight ?? 150;
    const stepX = (width - 2 * paddingX + gapX) / cols;
    const stepY = rowHeight + gapY;
    return {gapX, gapY, paddingX, paddingY, cols, rowHeight, stepX, stepY};
}

export function visibleGeometry(
    layout: Pick<ConfigLayout, 'x' | 'y' | 'w' | 'h'>,
    geometry: ReturnType<typeof getGridGeometry>,
) {
    return {
        left: layout.x * geometry.stepX,
        top: layout.y * geometry.stepY,
        width: Math.max(0, layout.w * geometry.stepX - geometry.gapX),
        height: Math.max(0, layout.h * geometry.stepY - geometry.gapY),
    };
}

export function getFittedRootLayouts(
    {widgets, containers}: {widgets: ConfigLayout[]; containers: ResolvedContainer[]},
    getProperties: (key: string) => ReactGridLayoutProps | undefined,
) {
    const entriesByRoot = new Map<string, ConfigLayout[]>();
    const result = new Map<string, Map<string, GridPosition>>();
    for (const entry of widgets) {
        if (entry.containerId) {
            continue;
        }
        const key = getGridKey(entry);
        const entries = entriesByRoot.get(key);
        if (entries) {
            entries.push(entry);
        } else {
            entriesByRoot.set(key, [entry]);
        }
    }
    for (const [key, entries] of entriesByRoot) {
        const properties = getProperties(key);
        const cols = properties?.cols ?? DEFAULT_COLS;
        if (!properties || !entries.some(({x, w}) => x + w > cols)) {
            continue;
        }

        const positions = new Map<string, GridPosition>();
        const placed: GridPosition[] = [];
        const shifted: GridPosition[] = [];
        containers
            .filter((entry) => getGridKey(entry) === key)
            .reverse()
            .forEach(({id, x, y, w, h}) => {
                const position = {x, y, w, h};
                positions.set(id, position);
                placed.push(position);
            });
        entries.forEach(({i, x, y, w, h}) => {
            // Match legacy bounds by shifting left and retaining as much width as the grid allows.
            const width = Math.min(w, cols);
            const position = {x: Math.min(x, cols - width), y, w: width, h};
            positions.set(i, position);
            if (position.x !== x || position.w !== w) {
                shifted.push(position);
            } else {
                placed.push(position);
            }
        });
        if (!properties.allowOverlap) {
            const compactType =
                properties.verticalCompact === false ? null : properties.compactType;
            if (compactType === null) {
                // Preserve gaps and resolve the intersections caused by fitting a saved widget.
                shifted.forEach((position) => {
                    let collision = placed.find((other) => intersects(position, other));
                    while (collision) {
                        position.y = collision.y + collision.h;
                        collision = placed.find((other) => intersects(position, other));
                    }
                    placed.push(position);
                });
            } else {
                packGrid([...positions.values()], cols, compactType);
            }
        }
        result.set(key, positions);
    }
    return result;
}

export function getContainerMaxRows(container: ResolvedContainer, parent: ReactGridLayoutProps) {
    const height =
        visibleGeometry(container, getGridGeometry(0, parent)).height -
        container.padding[0] -
        container.padding[2];
    // Keep the exact physical budget: flooring it would truncate valid saved fractions.
    return Math.min(
        container.grid.maxRows ?? Infinity,
        (height + container.gap[1]) / (container.grid.rowHeight + container.gap[1]),
    );
}

export type GridStackLayoutRect = {x: number; y: number; width: number; height: number};
// Measured widths can be transient; explicit snapshot projection remains strict.
export class GridStackWidthError extends Error {}
export type GridStackRootGrids = Record<
    string,
    {width: number; gridProperties: ReactGridLayoutProps}
>;

// Project saved local geometry for snapshots without mutating the document or mounting a grid.
export function getGridStackLayoutRects(config: Config, rootGrids: GridStackRootGrids) {
    const {containers, widgets} = validateConfig(
        config,
        Object.keys(rootGrids).map((id) => ({id})),
    );
    const result: Record<string, GridStackLayoutRect> = Object.create(null);
    const grids = new Map<
        string,
        {
            x: number;
            y: number;
            width?: number;
            height?: number;
            geometry: ReturnType<typeof getGridGeometry>;
        }
    >();
    Object.entries(rootGrids).forEach(([id, {width, gridProperties}]) => {
        validateGrid(gridProperties);
        if (!Number.isFinite(width) || width <= 0) {
            throw new Error(`DashKitGridStack: invalid root width for "${id}"`);
        }
        const geometry = getGridGeometry(width, gridProperties);
        grids.set(`zone:${id}`, {x: geometry.paddingX, y: geometry.paddingY, geometry});
    });
    const fitted = getFittedRootLayouts(
        {widgets, containers},
        (key) => rootGrids[getGroupId(key)]?.gridProperties,
    );
    const checkExtent = (
        id: string,
        rect: ReturnType<typeof visibleGeometry>,
        parent: {width?: number; height?: number},
    ) => {
        if (
            parent.width !== undefined &&
            (rect.height <= 0 ||
                rect.left + rect.width > parent.width + 1e-7 ||
                rect.top + rect.height >
                    requireValue(parent.height, 'parent content height') + 1e-7)
        ) {
            throw new Error(`DashKitGridStack: child "${id}" exceeds its container content bounds`);
        }
        if (parent.width !== undefined && rect.width <= 0) {
            throw new GridStackWidthError(
                `DashKitGridStack: child "${id}" exceeds its container content bounds`,
            );
        }
    };
    const pending = [...containers];
    while (pending.length) {
        let resolved = false;
        for (let index = pending.length - 1; index >= 0; index--) {
            const container = pending[index];
            const key = getGridKey(container);
            const parent = grids.get(key);
            if (!parent) {
                continue;
            }
            const rect = visibleGeometry(
                fitted.get(key)?.get(container.id) ?? container,
                parent.geometry,
            );
            checkExtent(container.id, rect, parent);
            const [top, right, bottom, left] = container.padding;
            const width = rect.width - left - right;
            const height = rect.height - top - bottom;
            if (height <= 0) {
                throw new Error(
                    `DashKitGridStack: padding exceeds container "${container.id}" usable width or height`,
                );
            }
            if (width <= 0) {
                throw new GridStackWidthError(
                    `DashKitGridStack: padding exceeds container "${container.id}" usable width or height`,
                );
            }
            const geometry = getGridGeometry(width, {
                ...container.grid,
                margin: container.gap,
                containerPadding: [0, 0],
            });
            if (geometry.stepX <= 0) {
                throw new GridStackWidthError(
                    `DashKitGridStack: padding exceeds container "${container.id}" width`,
                );
            }
            grids.set(`container:${container.id}`, {
                x: parent.x + rect.left + left,
                y: parent.y + rect.top + top,
                geometry,
                width,
                height: Math.min(
                    height,
                    (container.grid.maxRows ?? Infinity) * geometry.stepY - geometry.gapY,
                ),
            });
            pending.splice(index, 1);
            resolved = true;
        }
        if (!resolved) {
            throw new Error(
                'DashKitGridStack: cannot project cyclic, missing-container or missing-zone geometry',
            );
        }
    }
    widgets.forEach((entry) => {
        const key = getGridKey(entry);
        const grid = grids.get(key);
        if (!grid) {
            throw new Error(`DashKitGridStack: missing grid for widget "${entry.i}"`);
        }

        const rect = visibleGeometry(fitted.get(key)?.get(entry.i) ?? entry, grid.geometry);
        checkExtent(entry.i, rect, grid);
        result[entry.i] = {
            x: grid.x + rect.left,
            y: grid.y + rect.top,
            width: rect.width,
            height: rect.height,
        };
    });
    return result;
}
