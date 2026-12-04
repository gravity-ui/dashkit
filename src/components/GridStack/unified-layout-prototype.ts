import type {Config, ConfigLayout, GridStackContainer} from '../../shared';
import type {DashKitChangeEvent} from '../../typings';
import {getLayoutPatches} from '../../utils/get-layout-patches';

import type {GridStackConfig, GridStackLayoutRow} from './types';

type PreparedLayout = {
    internal: Config;
    restore: (config: Config) => GridStackConfig;
    restoreEvent: (event: DashKitChangeEvent) => DashKitChangeEvent;
};

const preparedLayouts = new WeakMap<Config, PreparedLayout | undefined>();

export function prepareUnifiedLayout(config: GridStackConfig): PreparedLayout | undefined {
    if (preparedLayouts.has(config)) {
        return preparedLayouts.get(config);
    }

    const hosts = new Map(
        config.layout.filter((entry) => entry.subGrid).map((entry) => [entry.i, entry]),
    );
    if (hosts.size === 0) {
        preparedLayouts.set(config, undefined);
        return undefined;
    }
    if (config.containers || config.layoutVersion) {
        throw new Error('Use one layout format per document');
    }
    const itemsById = new Map(config.items.map((item) => [item.id, item]));
    const hostRoots = new Map<string, string | undefined>();
    const visiting = new Set<string>();
    function rootOf(id: string): string | undefined {
        if (hostRoots.has(id)) {
            return hostRoots.get(id);
        }
        const host = hosts.get(id);
        if (!host || !itemsById.has(id) || visiting.has(id)) {
            throw new Error(`Missing or cyclic subgrid owner ${id}`);
        }
        visiting.add(id);
        const root = host.containerId ? rootOf(host.containerId) : host.parent;
        visiting.delete(id);
        hostRoots.set(id, root);
        return root;
    }
    const layout: ConfigLayout[] = [];
    const containers: GridStackContainer[] = [];
    const seen = new Set<string>();
    for (const entry of config.layout) {
        const {i, subGrid, parent: rootZone, containerId, ...position} = entry;
        if (seen.has(i)) {
            throw new Error(`Duplicate layout row ${i}`);
        }
        seen.add(i);
        if (containerId && rootZone !== undefined) {
            throw new Error(`A nested row cannot also specify a root zone: ${i}`);
        }
        const parent = containerId ? rootOf(containerId) : rootZone;
        if (subGrid) {
            rootOf(i);
            const grid =
                subGrid.grid.cols === 'auto'
                    ? {...subGrid.grid, cols: Math.max(1, Math.round(entry.w))}
                    : {...subGrid.grid, cols: subGrid.grid.cols};
            // Match native snapshots so a controlled acknowledgment keeps the current grid revision.
            containers.push({
                id: i,
                ...position,
                ...(parent ? {parent} : {}),
                ...(containerId === undefined ? {} : {containerId}),
                ...subGrid,
                grid,
            });
        } else {
            layout.push(parent === entry.parent ? entry : {...entry, parent});
        }
    }

    function restoreLayout(widgets: ConfigLayout[], groups?: GridStackContainer[]) {
        const positions = new Map<string, GridStackLayoutRow>(
            widgets.map((widget) => [widget.i, widget]),
        );
        for (const {id, padding, gap, grid, ...position} of groups ?? []) {
            const subGrid = hosts.get(id)?.subGrid;
            positions.set(id, {
                ...position,
                i: id,
                subGrid: {padding, gap, grid: subGrid?.grid.cols === 'auto' ? subGrid.grid : grid},
            });
        }
        const ordered: GridStackLayoutRow[] = [];
        for (const {i} of config.layout) {
            const next = positions.get(i);
            if (next) {
                ordered.push(next);
                positions.delete(i);
            }
        }
        ordered.push(...positions.values());
        return ordered.map((entry) => {
            if (!entry.containerId || entry.parent === undefined) {
                return entry;
            }
            const {parent: _, ...local} = entry;
            return local;
        });
    }

    const prepared: PreparedLayout = {
        internal: {
            ...config,
            items: config.items.filter(({id}) => !hosts.has(id)),
            layout,
            containers,
            layoutVersion: 2,
        },
        restore: ({containers: nextContainers, layoutVersion: _, ...next}) => {
            const nextItems = new Map(next.items.map((item) => [item.id, item]));
            const groupIds = new Set(nextContainers?.map(({id}) => id));
            const items: Config['items'] = [];
            for (const item of config.items) {
                const current = groupIds.has(item.id) ? item : nextItems.get(item.id);
                if (current) {
                    items.push(current);
                }
                nextItems.delete(item.id);
            }
            items.push(...nextItems.values());
            return {...next, items, layout: restoreLayout(next.layout, nextContainers)};
        },
        restoreEvent: (event) => {
            const newLayout = restoreLayout(event.layout, event.containers);
            const previousLayout = restoreLayout(event.previousLayout, event.previousContainers);
            return {
                layout: newLayout,
                previousLayout,
                get patches() {
                    return getLayoutPatches(previousLayout, newLayout);
                },
                preventDefault: event.preventDefault,
                get defaultPrevented() {
                    return event.defaultPrevented;
                },
            };
        },
    };
    preparedLayouts.set(config, prepared);
    return prepared;
}
