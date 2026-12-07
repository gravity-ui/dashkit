import {type Config, type ConfigLayout, getAllConfigItems} from '../shared';

import type {RegisterManager} from './register-manager';

export function enrichLayoutWithDefaults(config: Config, registerManager: RegisterManager) {
    const configItems = getAllConfigItems(config);

    return config.layout.reduce<ConfigLayout[]>((acc, itemLayout, i) => {
        if (itemLayout.subGrid) {
            const group = {...itemLayout};

            if (group.parent === undefined) {
                delete group.parent;
            }

            if (group.containerId === undefined) {
                delete group.containerId;
            }

            acc.push(group);
            return acc;
        }

        const item = configItems[i];
        const foundItem =
            item && item.id === itemLayout.i
                ? item
                : configItems.find((configItem) => configItem.id === itemLayout.i);

        if (foundItem) {
            acc.push({
                ...registerManager.getItem(foundItem.type).defaultLayout,
                ...itemLayout,
            });
        }

        return acc;
    }, []);
}

export function convertEnrichedLayoutToConfigLayout(layout: ConfigLayout[]): ConfigLayout[] {
    return layout.map(({i, h, w, x, y, parent, containerId, subGrid}) => {
        const row: ConfigLayout = {i, h, w, x, y, parent};

        if (containerId) {
            row.containerId = containerId;
        }

        if (subGrid) {
            row.subGrid = subGrid;
        }

        return row;
    });
}
