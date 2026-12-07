import React from 'react';

import {DEFAULT_NAMESPACE} from '../../constants/common';
import {withContext} from '../../hocs/withContext';
import {extractIdsFromConfig, getAllConfigItems} from '../../shared';
import type {Config, ConfigLayout, ItemsStateAndParams} from '../../shared';
import type {AddNewItemOptions, DashKitGroup, SetConfigItem} from '../../typings';
import {UpdateManager} from '../../utils/update-manager';
import {DashKitBase, _emitSymbol} from '../DashKit/DashKitBase';
import {registerManager} from '../DashKit/registration';
import {DashKitDnDWrapper} from '../DashKitDnDWrapper/DashKitDnDWrapper';

import {GridStackLayout} from './GridStackLayout';
import {
    applyLayoutSnapshot,
    getGridKey,
    resolveLayout,
    validateConfig,
    validateGrid,
    validateLayout,
} from './document';
import {DashKitEngine} from './engine';
import {getEngineMode, getGridProperties} from './grid-properties';
import {requireValue} from './invariants';
import {gridStackLayoutAdapter} from './layout-adapter';

const GridStackView = withContext(GridStackLayout, gridStackLayoutAdapter);

export class DashKitGridStack extends DashKitBase {
    static reflowLayout({
        newLayoutItem,
        layout,
        groups,
    }: {
        newLayoutItem?: Config['layout'][number];
        layout: Config['layout'];
        groups?: DashKitGroup[];
    }) {
        const rows = newLayoutItem ? [...layout, newLayoutItem] : layout;

        const {widgets, containers} = validateLayout(rows, groups);
        const keys = new Set(widgets.map(getGridKey));
        const reflowed = new Map<string, Pick<ConfigLayout, 'x' | 'y' | 'w' | 'h'>>();

        this.validateNestedLayout(rows, groups);
        keys.forEach((key) => {
            const props = getGridProperties(key, registerManager.gridLayout, groups, containers);
            validateGrid(props);
            const engine = new DashKitEngine({
                column: props.cols,
                maxRow: Number.isFinite(props.maxRows) ? props.maxRows : undefined,
                float: true,
            });
            engine.mode = getEngineMode(props);
            const entries = widgets.filter((entry) => getGridKey(entry) === key);
            engine.batchUpdate();
            // Group hosts are immovable collision footprints during widget reflow.
            containers
                .filter((entry) => getGridKey(entry) === key)
                .forEach(({id, x, y, w, h}) => engine.addNode({id, x, y, w, h, locked: true}));
            const prioritized = newLayoutItem
                ? [
                      ...entries.filter(({i}) => i === newLayoutItem.i),
                      ...entries.filter(({i}) => i !== newLayoutItem.i),
                  ]
                : entries;
            prioritized.forEach(({i, subGrid: _subGrid, ...entry}) =>
                engine.addNode({id: i, ...entry}),
            );
            engine.batchUpdate(false);
            entries.forEach((entry) => {
                const node = requireValue(
                    engine.nodes.find((candidate) => candidate.id === entry.i),
                    'reflowed widget node',
                );
                const {x, y, w, h} = node;

                reflowed.set(entry.i, {
                    x: requireValue(x, 'reflowed x'),
                    y: requireValue(y, 'reflowed y'),
                    w: requireValue(w, 'reflowed width'),
                    h: requireValue(h, 'reflowed height'),
                });
            });
        });
        const result = rows.map((entry) => ({...entry, ...reflowed.get(entry.i)}));

        this.validateNestedLayout(result, groups);
        return result;
    }

    static setItem({
        item,
        namespace = DEFAULT_NAMESPACE,
        config,
        options = {},
        groups,
    }: {
        item: SetConfigItem;
        namespace?: string;
        config: Config;
        options?: Omit<AddNewItemOptions, 'reflowLayoutOptions'>;
        groups?: DashKitGroup[];
    }): Config {
        const document = validateConfig(config, groups);
        if (item.id) {
            const result = UpdateManager.editItem({
                item,
                namespace,
                config,
                options: {
                    ...options,
                    excludeIds: [...(options.excludeIds || []), ...extractIdsFromConfig(config)],
                },
            });
            validateConfig(result, groups);
            this.validateNestedLayout(result.layout, groups);
            return result;
        }
        const {updateLayout, ...addOptions} = options;
        const layoutConfig = updateLayout
            ? {...config, layout: applyLayoutSnapshot(config.layout, updateLayout, groups)}
            : config;
        const {rows, containers} = updateLayout ? resolveLayout(layoutConfig.layout) : document;
        const inputLayout = 'layout' in item ? item.layout : undefined;
        const defaults = inputLayout?.subGrid
            ? {x: 0, y: NaN, w: NaN, h: NaN}
            : registerManager.getItem(item.type).defaultLayout;
        const layout = {...defaults, ...inputLayout};

        const props = getGridProperties(
            getGridKey(layout),
            registerManager.gridLayout,
            groups,
            containers,
        );
        const needsReflow =
            Boolean(updateLayout) ||
            Number.isFinite(layout.y) ||
            props.compactType === 'horizontal-nowrap';
        layout.w = Number.isFinite(layout.w) ? layout.w : props.cols;
        layout.y = Number.isFinite(layout.y)
            ? layout.y
            : rows
                  .filter((entry) => getGridKey(entry) === getGridKey(layout))
                  .reduce((bottom, entry) => Math.max(bottom, entry.y + entry.h), 0);
        if (props.compactType === 'horizontal-nowrap') {
            const available =
                props.cols -
                rows
                    .filter((entry) => getGridKey(entry) === getGridKey(layout))
                    .reduce((sum, entry) => sum + entry.w, 0);
            if (available < (layout.minW || 1)) {
                throw new Error('DashKitGridStack: no space in horizontal-nowrap grid');
            }
            layout.w = Math.min(layout.w, available);
            layout.y = 0;
        }
        const {id: _id, layout: _layout, ...newItem} = {...item, layout: inputLayout};
        const next = UpdateManager.addItem({
            item: newItem,
            namespace,
            config: layoutConfig,
            layout,
            options: {
                ...addOptions,
                reflowLayoutOptions: undefined,
                excludeIds: [...(options.excludeIds || []), ...extractIdsFromConfig(config)],
            },
        });
        const result = needsReflow
            ? {
                  ...next,
                  layout: DashKitGridStack.reflowLayout({
                      layout: next.layout.filter((entry) =>
                          config.layout.some(({i}) => i === entry.i),
                      ),
                      newLayoutItem: next.layout.find(
                          (entry) => !config.layout.some(({i}) => i === entry.i),
                      ),
                      groups,
                  }),
              }
            : next;
        validateConfig(result, groups);
        this.validateNestedLayout(result.layout, groups);
        return result;
    }

    static removeItem(options: {
        id: string;
        config: Config;
        itemsStateAndParams: ItemsStateAndParams;
    }) {
        const {config, id} = options;

        validateConfig(config);

        if (config.layout.some((entry) => entry.containerId === id)) {
            throw new Error(
                `DashKitGridStack: move or remove children before removing container "${id}"`,
            );
        }

        if (!getAllConfigItems(config).some((entry) => entry.id === id)) {
            throw new Error(`DashKitGridStack: unknown item "${id}"`);
        }

        return UpdateManager.removeItem(options);
    }

    private static validateNestedLayout(layout: Config['layout'], groups?: DashKitGroup[]) {
        const {rows, containers} = resolveLayout(layout);

        rows.filter((entry) => entry.containerId).forEach((entry) => {
            const props = getGridProperties(
                getGridKey(entry),
                registerManager.gridLayout,
                groups,
                containers,
            );
            if (
                entry.y + entry.h > requireValue(props.maxRows, 'props.maxRows') + 1e-7 ||
                entry.x + entry.w > requireValue(props.cols, 'props.cols')
            ) {
                throw new Error(
                    `DashKitGridStack: child "${entry.i}" exceeds its container content bounds`,
                );
            }
        });
    }

    render() {
        validateConfig(this.props.config, this.props.groups);

        const content = (
            <GridStackView
                {...this.props}
                registerManager={registerManager}
                forwardedMetaRef={this.metaRef}
                emitDashKitEvent={this[_emitSymbol]}
            />
        );

        return !this.context && this.props.groups ? (
            <DashKitDnDWrapper>{content}</DashKitDnDWrapper>
        ) : (
            content
        );
    }
}
