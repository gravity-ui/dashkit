import type {Config, ConfigLayout, ConfigSubGrid} from '../../src/shared';

export type GroupRow = ConfigLayout & {subGrid: ConfigSubGrid};

export function groupRows(layout: ConfigLayout[]) {
    return layout.filter((row): row is GroupRow => row.subGrid !== undefined);
}

export function withGroupRows(config: Config, groups: GroupRow[] = []): Config {
    const items = config.items.filter(({type}) => type !== 'gridstack-fixture-group');
    const groupItems = groups.map(({i}) => ({
        id: i,
        namespace: 'default',
        type: 'gridstack-fixture-group',
        data: {},
    }));
    const layout = [...config.layout.filter(({subGrid}) => !subGrid), ...groups].map((entry) => {
        if (entry.containerId) {
            const {parent: _root, ...row} = entry;

            return row;
        }

        return entry;
    });

    return {...config, items: [...items, ...groupItems], layout};
}
