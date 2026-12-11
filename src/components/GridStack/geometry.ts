import type {Config, ConfigLayout, ConfigSubGrid} from '../../shared';
import type {ReactGridLayoutProps, WidgetLayout} from '../../typings';

import {
    getGridKey,
    getGridStackColumnCount,
    getGroupId,
    validateConfig,
    validateGrid,
} from './document';
import type {ResolvedContainer} from './document';
import {requireValue} from './invariants';
import {intersects, packContainedGrid, packGrid} from './packing';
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
    geometry: Pick<ReturnType<typeof getGridGeometry>, 'stepX' | 'stepY' | 'gapX' | 'gapY'>,
) {
    return {
        left: layout.x * geometry.stepX,
        top: layout.y * geometry.stepY,
        width: Math.max(0, layout.w * geometry.stepX - geometry.gapX),
        height: Math.max(0, layout.h * geometry.stepY - geometry.gapY),
    };
}

type GridGeometry = ReturnType<typeof getGridGeometry>;

export function convertConstraints(
    entry: Partial<WidgetLayout>,
    source: GridGeometry,
    target: GridGeometry,
    forAdmission = false,
) {
    const result: Partial<WidgetLayout> = {};
    for (const key of ['minW', 'maxW', 'minH', 'maxH'] as const) {
        const value = entry[key];
        if (value === undefined) {
            continue;
        }
        const horizontal = key.endsWith('W');
        const pixels =
            value * (horizontal ? source.stepX : source.stepY) -
            (horizontal ? source.gapX : source.gapY);
        const units =
            (pixels + (horizontal ? target.gapX : target.gapY)) /
            (horizontal ? target.stepX : target.stepY);
        const rounded = key.startsWith('min') ? Math.ceil(units) : Math.floor(units);
        // Admission needs raw maxima; native GridStack treats zero maxima as unbounded.
        result[key] = forAdmission && key.startsWith('max') ? rounded : Math.max(1, rounded);
    }
    return result;
}

export function convertDropDimensions(
    entry: Partial<WidgetLayout>,
    source: GridGeometry,
    target: GridGeometry,
    {width, height}: {width: number; height: number},
) {
    const constraints = convertConstraints(entry, source, target, true);
    const {minW = 1, maxW = Infinity, minH = 1, maxH = Infinity} = constraints;
    if (minW > maxW || minH > maxH) {
        return undefined;
    }
    return {
        ...constraints,
        w: Math.round((width + target.gapX) / target.stepX),
        h: Math.round((height + target.gapY) / target.stepY),
    };
}

// Palette dimensions are expressed in root cells, even when the target is a nested grid.
export function convertPaletteDropSize(
    entry: Pick<WidgetLayout, 'w' | 'h' | 'minW' | 'maxW' | 'minH' | 'maxH'>,
    source: GridGeometry,
    target: GridGeometry,
) {
    const size = convertDropDimensions(entry, source, target, {
        width: (Number.isFinite(entry.w) ? entry.w : source.cols) * source.stepX - source.gapX,
        height: entry.h * source.stepY - source.gapY,
    });
    if (!size) {
        return undefined;
    }
    const {w, h, minW = 1, maxW = Infinity, minH = 1, maxH = Infinity} = size;
    return {
        ...size,
        w: Math.min(maxW, Math.max(minW, w)),
        h: Math.min(maxH, Math.max(minH, h)),
    };
}

export function getGridStackContainerGeometry(
    rect: {width: number; height: number},
    {w, padding: [top, right, bottom, left], gap, grid}: ConfigSubGrid & {w: number},
) {
    const width = rect.width - left - right;
    const height = rect.height - top - bottom;
    const geometry = getGridGeometry(width, {
        ...grid,
        cols: getGridStackColumnCount({grid, w}),
        margin: gap,
        containerPadding: [0, 0],
    });
    return {
        width,
        height,
        geometry,
        maxHeight: Math.min(height, (grid.maxRows ?? Infinity) * geometry.stepY - geometry.gapY),
    };
}

export function getRestoredRootLayouts(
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
        if (!properties) {
            continue;
        }
        const cols = properties.cols ?? DEFAULT_COLS;
        const compactType = properties.verticalCompact === false ? null : properties.compactType;
        const positions = new Map<string, GridPosition & {locked?: boolean}>();
        containers
            .filter((entry) => getGridKey(entry) === key)
            .reverse()
            .forEach(({id, x, y, w, h}) => positions.set(id, {x, y, w, h, locked: true}));

        let fitted = false;
        let overlaps = false;
        entries.forEach(({i, x, y, w, h}) => {
            // Match legacy bounds by shifting left and retaining as much width as the grid allows.
            const width = Math.min(w, cols);
            const position = {x: Math.min(x, cols - width), y, w: width, h};
            fitted ||= position.x !== x || position.w !== w;
            if (!properties.allowOverlap && !overlaps) {
                for (const other of positions.values()) {
                    if (intersects(position, other)) {
                        overlaps = true;
                        break;
                    }
                }
            }
            positions.set(i, position);
        });
        if (!fitted && (!overlaps || compactType === 'horizontal-nowrap')) {
            continue;
        }
        if (!properties.allowOverlap) {
            packGrid([...positions.values()], cols, compactType);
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

function getPackedPositions(
    layout: ConfigLayout[],
    containers: ResolvedContainer[],
    rootGrids: GridStackRootGrids,
    fitted: ReadonlyMap<string, Map<string, GridPosition>>,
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
        if (fitted.has(key)) {
            continue;
        }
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
    const fitted = pack
        ? getRestoredRootLayouts(
              {widgets, containers},
              (key) => rootGrids[getGroupId(key)]?.gridProperties,
          )
        : undefined;
    const packed = fitted && getPackedPositions(rows, containers, rootGrids, fitted);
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
                fitted?.get(key)?.get(container.id) ?? container,
                parent.geometry,
            );
            checkExtent(container.id, rect, parent);
            const [top, , , left] = container.padding;
            const {width, height, geometry, maxHeight} = getGridStackContainerGeometry(
                rect,
                container,
            );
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
                height: maxHeight,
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
        const original = visibleGeometry(entry, grid.geometry);
        checkExtent(entry.i, original, grid);
        if (!pack) {
            return;
        }
        const position = fitted?.get(key)?.get(entry.i) ?? packed?.get(entry.i);
        const rect = position ? visibleGeometry(position, grid.geometry) : original;
        if (position) {
            checkExtent(entry.i, rect, grid);
        }
        result[entry.i] = {
            x: grid.x + rect.left,
            y: grid.y + rect.top,
            width: rect.width,
            height: rect.height,
        };
    });
    return result;
}
