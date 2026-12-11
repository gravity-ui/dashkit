import type {Config, ConfigLayout, ConfigSubGrid} from '../../src/shared';

export type ContainerRow = ConfigLayout & {subGrid: ConfigSubGrid};

export function containerRows(layout: ConfigLayout[]) {
    return layout.filter((row): row is ContainerRow => row.subGrid !== undefined);
}

export function withContainerRows(config: Config, containers: ContainerRow[] = []): Config {
    const items = config.items.filter(({type}) => type !== 'container');
    const containerItems = containers.map(({i}) => ({
        id: i,
        namespace: 'default',
        type: 'container',
        data: {},
    }));
    const layout = [...config.layout.filter(({subGrid}) => !subGrid), ...containers].map(
        (entry) => {
            if (entry.containerId) {
                const {parent: _root, ...row} = entry;

                return row;
            }

            return entry;
        },
    );

    return {...config, items: [...items, ...containerItems], layout};
}
