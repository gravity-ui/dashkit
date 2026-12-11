import type {Config, ConfigLayout} from '../../shared';
import type {ReactGridLayoutProps} from '../../typings';

import {getGridKey, getGroupId, validateConfig, validateGrid} from './document';
import type {ResolvedContainer} from './document';
import {requireValue} from './invariants';
import {packContainedGrid, packGrid} from './packing';
import type {GridPosition} from './packing';

export function getGridGeometry(width: number, props: ReactGridLayoutProps) {
    const [gapX, gapY] = props.margin || [10, 10];
    const [paddingX, paddingY] = props.containerPadding || props.margin || [10, 10];
    const cols = props.cols ?? 12;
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

function getPackedPositions(
    layout: ConfigLayout[],
    containers: ResolvedContainer[],
    rootGrids: GridStackRootGrids,
) {
    type Row = GridPosition & {id: string; locked?: boolean};
    const locations = new Map<string, Row>();
    const byGrid = new Map<string, Row[]>();
    const insert = (key: string, row: Row) => {
        let rows = byGrid.get(key);
        if (!rows) {
            rows = [];
            byGrid.set(key, rows);
        }
        rows.push(row);
        locations.set(row.id, row);
    };
    for (const entry of layout) {
        const {i, x, y, w, h, subGrid} = entry;
        insert(getGridKey(entry), {id: i, x, y, w, h, locked: Boolean(subGrid)});
    }
    const gridSettings = new Map(
        containers.map((container) => [`container:${container.id}`, container]),
    );
    for (const [key, rows] of byGrid) {
        const container = gridSettings.get(key);
        const properties: ReactGridLayoutProps | undefined =
            container?.grid ?? rootGrids[getGroupId(key)]?.gridProperties;
        if (!properties || properties.allowOverlap) {
            continue;
        }
        const compactType =
            properties.compactType === undefined ? 'vertical' : properties.compactType;
        if (container) {
            const parentKey = getGridKey(container);
            const parent = gridSettings.get(parentKey);
            const parentProperties = parent
                ? {...parent.grid, margin: parent.gap}
                : rootGrids[getGroupId(parentKey)]?.gridProperties;
            if (parentProperties) {
                const maxRows = getContainerMaxRows(container, parentProperties);
                packContainedGrid(rows, container.grid.cols, maxRows, compactType);
            }
        } else if (properties.verticalCompact !== false && compactType !== null) {
            packGrid(rows, properties.cols ?? 12, compactType);
        }
    }
    return locations;
}

// Project saved local geometry for snapshots without mutating the document or mounting a grid.
export function getGridStackLayoutRects(config: Config, rootGrids: GridStackRootGrids) {
    return projectLayoutRects(config, rootGrids, true);
}

export function validateGridStackGeometry(config: Config, rootGrids: GridStackRootGrids) {
    projectLayoutRects(config, rootGrids, false);
}

function projectLayoutRects(config: Config, rootGrids: GridStackRootGrids, pack: boolean) {
    const {rows, containers, widgets} = validateConfig(
        config,
        Object.keys(rootGrids).map((id) => ({id})),
    );
    const packed = pack ? getPackedPositions(rows, containers, rootGrids) : undefined;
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
            const parent = grids.get(getGridKey(container));
            if (!parent) {
                continue;
            }
            const rect = visibleGeometry(container, parent.geometry);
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
        const grid = grids.get(getGridKey(entry));
        if (!grid) {
            throw new Error(`DashKitGridStack: missing grid for widget "${entry.i}"`);
        }
        checkExtent(entry.i, visibleGeometry(entry, grid.geometry), grid);
        const position = packed?.get(entry.i) ?? entry;
        const rect = visibleGeometry(position, grid.geometry);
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
