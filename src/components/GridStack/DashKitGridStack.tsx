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
    applyLayoutUpdate,
    getGridKey,
    resolveLayout,
    validateConfig,
    validateGrid,
    validateLayout,
} from './document';
import {DashKitEngine} from './engine';
import {getGridProperties, getLayoutPolicy, validateNestedLayout} from './grid-properties';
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

        const document = validateLayout(rows, groups);
        const {widgets, containers} = document;
        const keys = new Set(widgets.map(getGridKey));
        const reflowed = new Map<string, Pick<ConfigLayout, 'x' | 'y' | 'w' | 'h'>>();

        validateNestedLayout(document, registerManager.gridLayout, groups);
        keys.forEach((key) => {
            const props = getGridProperties(key, registerManager.gridLayout, groups, containers);
            validateGrid(props);
            const engine = new DashKitEngine({
                column: props.cols,
                maxRow: Number.isFinite(props.maxRows) ? props.maxRows : undefined,
                mode: 'float',
            });
            engine.layoutPolicy = getLayoutPolicy(props);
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

        validateNestedLayout(resolveLayout(result), registerManager.gridLayout, groups);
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
        options?: Omit<AddNewItemOptions, 'reflowLayoutOptions'> & {replaceLayoutRows?: boolean};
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
            validateNestedLayout(
                validateConfig(result, groups),
                registerManager.gridLayout,
                groups,
            );
            return result;
        }
        const {updateLayout, replaceLayoutRows = false, ...addOptions} = options;
        const layoutConfig = updateLayout
            ? {
                  ...config,
                  layout: applyLayoutUpdate(config.layout, updateLayout, replaceLayoutRows, groups),
              }
            : config;
        const {rows, containers} = updateLayout ? validateConfig(layoutConfig, groups) : document;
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
        const zoneRows = rows.filter((entry) => getGridKey(entry) === getGridKey(layout));
        const bottom = zoneRows.reduce((row, entry) => Math.max(row, entry.y + entry.h), 0);
        let needsReflow = Boolean(updateLayout) || Number.isFinite(layout.y);
        layout.w = Number.isFinite(layout.w) ? layout.w : props.cols;
        layout.y = Number.isFinite(layout.y) ? layout.y : bottom;
        if (props.compactType === 'horizontal-nowrap') {
            const minW = layout.minW || 1;
            const available = props.cols - zoneRows.reduce((sum, entry) => sum + entry.w, 0);
            if (available >= minW) {
                layout.w = Math.min(layout.w, available);
                layout.y = 0;
                needsReflow = true;
            } else {
                // Match legacy insertion without changing the single-row gesture rules.
                const width = Math.min(layout.w, props.cols);
                if (width < minW || bottom + layout.h > (props.maxRows ?? Infinity)) {
                    return config;
                }
                Object.assign(layout, {x: 0, y: bottom, w: width});
                needsReflow = false;
            }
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
        validateNestedLayout(validateConfig(result, groups), registerManager.gridLayout, groups);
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
