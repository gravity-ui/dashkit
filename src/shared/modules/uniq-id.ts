import Hashids from 'hashids';

import type {Config, ConfigItem} from '../types';

import {getAllConfigItems, isItemWithGroup, isItemWithTabs} from './helpers';

export function getItemIds(item: ConfigItem, isContainer: boolean) {
    return isContainer
        ? [item.id]
        : [
              item.id,
              ...(isItemWithTabs(item) ? item.data.tabs.map(({id}) => id) : []),
              ...(isItemWithGroup(item) ? item.data.group.map(({id}) => id) : []),
          ];
}

export function extractIdsFromConfig(config: Config): string[] {
    const ids: string[] = [];

    const items = getAllConfigItems(config);
    const connections = config.connections || [];
    const layout = config.layout || [];
    const containerIds = new Set(layout.filter(({subGrid}) => subGrid).map(({i}) => i));

    items.forEach((item) => {
        ids.push(...getItemIds(item, containerIds.has(item.id)));
    });
    connections.forEach(({from, to}) => ids.push(from, to));
    layout.forEach(({i}) => ids.push(i));

    return Array.from(new Set(ids));
}

type GenerateUniqIdArgs = {
    salt: Config['salt'];
    counter: Config['counter'];
    ids: string[];
};

export function generateUniqId({salt, counter, ids}: GenerateUniqIdArgs) {
    let newCounter = counter;
    let uniqId: string | null = null;

    const idsSet = new Set(ids);
    const hashids = new Hashids(salt);

    while (uniqId === null) {
        const id = hashids.encode(++newCounter);
        if (!idsSet.has(id)) {
            uniqId = id;
        }
    }

    return {counter: newCounter, id: uniqId};
}
