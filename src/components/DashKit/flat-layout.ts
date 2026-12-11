import {DEFAULT_GROUP} from '../../constants';
import type {Config, ConfigLayout} from '../../shared';
import type {DashKitGroup} from '../../typings';
import {getGridKey, hasNestedLayout, resolveLayout} from '../GridStack/document';
import {getGridProperties} from '../GridStack/grid-properties';
import {requireValue} from '../GridStack/invariants';

import {registerManager} from './registration';

export function flattenLayout(layout: ConfigLayout[], groups?: DashKitGroup[]): ConfigLayout[] {
    if (!hasNestedLayout(layout)) {
        return layout;
    }

    const {widgets, containers} = resolveLayout(layout);
    const owners = new Map(containers.map((owner) => [owner.id, owner]));
    const bottomByZone = new Map<string, number>();
    for (const {parent, containerId, y, h} of widgets) {
        if (containerId) {
            continue;
        }
        const zone = parent || DEFAULT_GROUP;
        bottomByZone.set(zone, Math.max(bottomByZone.get(zone) ?? 0, y + h));
    }

    return widgets.map((row) => {
        if (!row.containerId) {
            return row;
        }

        const {containerId, parent, ...widget} = row;
        const owner = requireValue(owners.get(containerId), 'direct layout owner');
        const zone = parent || DEFAULT_GROUP;
        const root = getGridProperties(getGridKey({parent}), registerManager.gridLayout, groups);
        const [, childGap] = owner.gap;
        const [, rootGap] = root.margin;
        const height = widget.h * (owner.grid.rowHeight + childGap) - childGap;
        const h = Math.max(1, Math.ceil((height + rootGap) / (root.rowHeight + rootGap)));
        const y = bottomByZone.get(zone) ?? 0;
        bottomByZone.set(zone, y + h);

        // A full-width row keeps RGL compaction from moving it into a gap above the tail.
        return {...widget, ...(parent && {parent}), x: 0, y, w: root.cols, h};
    });
}

export function flattenConfig(config: Config, groups?: DashKitGroup[]): Config {
    const layout = flattenLayout(config.layout, groups);
    if (layout === config.layout) {
        return config;
    }

    const hostIds = new Set(config.layout.filter(({subGrid}) => subGrid).map(({i}) => i));
    return {...config, layout, items: config.items.filter(({id}) => !hostIds.has(id))};
}
