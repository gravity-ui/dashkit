import isObject from 'lodash/isObject';
import isString from 'lodash/isString';

import {DEFAULT_GROUP, TEMPORARY_ITEM_ID} from '../../constants/common';
import {getAllConfigItems} from '../../shared';
import type {Config, ConfigItem, ConfigLayout, ConfigSubGrid} from '../../shared';
import type {DashKitGroup, ReactGridLayoutProps} from '../../typings';

function fail(message: string): never {
    throw new Error(`DashKitGridStack: ${message}`);
}
const positive = (value: number) => Number.isFinite(value) && value > 0;

function getItemIds(items: ConfigItem[]) {
    return items.flatMap((item) => [
        item.id,
        ...(item.data.tabs || []).map(({id}) => id),
        ...(item.data.group || []).map(({id}) => id),
    ]);
}

function validateIds(ids: string[]) {
    const seen = new Set<string>();

    for (const id of ids) {
        if (!id || seen.has(id) || id === TEMPORARY_ITEM_ID) {
            fail(`duplicate or reserved id "${id}"`);
        }

        seen.add(id);
    }
}

export const hasNestedLayout = (layout: ConfigLayout[]) =>
    layout.some(({containerId, subGrid}) => containerId !== undefined || subGrid !== undefined);

export function validateConfig(config: Config, groups?: DashKitGroup[]) {
    if (!Array.isArray(config.items) || !Array.isArray(config.layout)) {
        fail('config items and layout must be arrays');
    }

    if (
        ('containers' in config && config.containers !== undefined) ||
        ('layoutVersion' in config && config.layoutVersion !== undefined)
    ) {
        fail('nested documents must describe groups with subGrid in layout');
    }

    const items = getAllConfigItems(config);

    validateIds(getItemIds(items));
    const document = validateLayout(config.layout, groups);

    const widgetIds = new Set(items.map(({id}) => id));
    const groupIds = new Set(config.items.map(({id}) => id));

    for (const entry of config.layout) {
        if (!(entry.subGrid ? groupIds : widgetIds).has(entry.i)) {
            fail(`unknown layout item "${entry.i}"`);
        }
    }

    return document;
}

function validateSubGrid(i: string, subGrid: ConfigSubGrid) {
    const {padding, gap, grid} = subGrid;

    if (
        !Array.isArray(padding) ||
        !Array.isArray(gap) ||
        padding.length !== 4 ||
        gap.length !== 2 ||
        [...padding, ...gap].some((value) => !Number.isFinite(value) || value < 0)
    ) {
        fail(`container "${i}" needs finite, nonnegative padding and gap`);
    }

    if (
        !grid ||
        (grid.cols !== 'auto' && (!Number.isInteger(grid.cols) || !positive(grid.cols))) ||
        !positive(grid.rowHeight) ||
        (grid.maxRows !== undefined && !positive(grid.maxRows)) ||
        ![null, 'vertical', 'horizontal', 'horizontal-nowrap'].includes(grid.compactType)
    ) {
        fail(`invalid grid settings for container "${i}"`);
    }
}

function validateLayoutRows(layout: ConfigLayout[], groups?: DashKitGroup[]) {
    const zones = new Set(groups?.map(({id}) => id || DEFAULT_GROUP) || [DEFAULT_GROUP]);

    validateIds(layout.map(({i}) => i));

    for (const entry of layout) {
        const {i, subGrid, containerId, parent, x, y, w, h} = entry;

        if (
            ![x, y, w, h].every(Number.isFinite) ||
            x < 0 ||
            y < 0 ||
            !positive(w) ||
            !positive(h)
        ) {
            fail(`invalid finite geometry for "${i}"`);
        }

        if (
            containerId !== undefined &&
            (!containerId || isObject(containerId) || !isString(containerId))
        ) {
            fail(`invalid containerId for "${i}"`);
        }

        if (containerId && parent !== undefined) {
            fail(`nested row "${i}" cannot also specify a root zone`);
        }

        if (!subGrid) {
            continue;
        }

        if (i === DEFAULT_GROUP || zones.has(i)) {
            fail(`duplicate or reserved id "${i}"`);
        }

        validateSubGrid(i, subGrid);
    }
}

export function validateLayout(layout: ConfigLayout[], groups?: DashKitGroup[]) {
    validateLayoutRows(layout, groups);
    return resolveLayout(layout);
}

export function applyLayoutUpdate(
    layout: ConfigLayout[],
    update: ConfigLayout[],
    replaceRows: boolean,
    groups?: DashKitGroup[],
) {
    validateLayoutRows(update, groups);

    const byId = new Map(update.map((row) => [row.i, row]));
    return layout.map((row) => {
        const updated = byId.get(row.i);
        if (!updated) {
            return row;
        }
        return replaceRows ? updated : {...row, ...updated};
    });
}

export function validateGrid(props: ReactGridLayoutProps) {
    const cols = props.cols ?? 36;
    if (
        !Number.isInteger(cols) ||
        !positive(cols) ||
        !positive(props.rowHeight ?? 18) ||
        (props.maxRows !== undefined && props.maxRows !== Infinity && !positive(props.maxRows)) ||
        [...(props.margin || [2, 2]), ...(props.containerPadding || [0, 0])].some(
            (value) => !Number.isFinite(value) || value < 0,
        )
    ) {
        fail('invalid grid columns, rowHeight, maxRows or spacing');
    }
}

export const getGridKey = (entry: {parent?: string; containerId?: string}) =>
    entry.containerId ? `container:${entry.containerId}` : `zone:${entry.parent || DEFAULT_GROUP}`;

export const getGroupId = (key: string) => key.slice('zone:'.length);

export type ResolvedContainer = Omit<ConfigLayout, 'i' | 'subGrid'> &
    Pick<ConfigSubGrid, 'padding' | 'gap'> & {
        id: string;
        grid: Omit<ConfigSubGrid['grid'], 'cols'> & {cols: number};
    };

type ResolvedLayout = {
    rows: ConfigLayout[];
    widgets: ConfigLayout[];
    containers: ResolvedContainer[];
};

export function getGridStackColumnCount({grid, w}: Pick<ConfigSubGrid, 'grid'> & {w: number}) {
    return grid.cols === 'auto' ? Math.max(1, Math.round(w)) : grid.cols;
}

// Native grids need root membership and effective columns. Saved rows keep local membership.
export function resolveLayout(layout: ConfigLayout[]): ResolvedLayout {
    const hosts = new Map<string, ConfigLayout>();

    for (const entry of layout) {
        if (entry.subGrid) {
            hosts.set(entry.i, entry);
        }
    }

    const roots = new Map<string, string | undefined>();
    const visiting = new Set<string>();

    function getRoot(id: string): string | undefined {
        if (roots.has(id)) {
            return roots.get(id);
        }

        const host = hosts.get(id);

        if (!host) {
            fail(`unknown container "${id}"; move its children before removal`);
        }

        if (visiting.has(id)) {
            fail(`cyclic container membership at "${id}"`);
        }

        visiting.add(id);
        const root = host.containerId ? getRoot(host.containerId) : host.parent;
        visiting.delete(id);
        roots.set(id, root);

        return root;
    }

    const widgets: ConfigLayout[] = [];
    const containers: ResolvedContainer[] = [];
    const rows = layout.map((entry) => {
        const parent = entry.containerId ? getRoot(entry.containerId) : entry.parent;
        const row = parent === entry.parent ? entry : {...entry, parent};

        if (row.subGrid) {
            const {i, subGrid, ...position} = row;
            const {padding, gap, grid} = subGrid;
            const cols = getGridStackColumnCount({grid, w: row.w});
            containers.push({...position, id: i, padding, gap, grid: {...grid, cols}});
        } else {
            widgets.push(row);
        }

        return row;
    });
    return {rows, widgets, containers};
}

export function projectLayoutRow(
    entry: ConfigLayout,
    current: Omit<ConfigLayout, 'i' | 'subGrid'>,
): ConfigLayout {
    const {parent, containerId, ...position} = current;
    const {parent: _root, containerId: _owner, ...saved} = entry;
    const next: ConfigLayout = {...saved, ...position};

    if (containerId) {
        next.containerId = containerId;
    } else if (parent) {
        next.parent = parent;
    }

    return next;
}

export function projectLayoutDocument(
    layout: ConfigLayout[],
    readPosition: (id: string) => Omit<ConfigLayout, 'i' | 'subGrid'> | undefined,
) {
    return layout.map((entry) => {
        const current = readPosition(entry.i);

        return current ? projectLayoutRow(entry, current) : entry;
    });
}

export function getContainerDescendants(id: string, containers: ResolvedContainer[]) {
    const result = new Set([id]);
    for (let changed = true; changed; ) {
        changed = false;
        containers.forEach((entry) => {
            if (entry.containerId && result.has(entry.containerId) && !result.has(entry.id)) {
                result.add(entry.id);
                changed = true;
            }
        });
    }
    return result;
}
