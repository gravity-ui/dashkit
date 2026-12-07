import React from 'react';

import pick from 'lodash/pick';

import {DEFAULT_GROUP, DEFAULT_NAMESPACE} from '../../constants';
import {getAllConfigItems} from '../../shared';
import type {Config, ConfigLayout, ItemsStateAndParams} from '../../shared';
import type {
    AddNewItemOptions,
    DashKitGroup,
    GridReflowOptions,
    ReactGridLayoutProps,
    SetConfigItem,
} from '../../typings';
import {UpdateManager, reflowLayout} from '../../utils';
import {DashKitDnDWrapper} from '../DashKitDnDWrapper/DashKitDnDWrapper';
import DashKitView from '../DashKitView/DashKitView';
import type GridLayout from '../GridLayout/GridLayout';
import {getGridKey, hasNestedLayout, validateConfig, validateLayout} from '../GridStack/document';
import {getGridProperties, validateNestedLayout} from '../GridStack/grid-properties';

import {DashKitBase, _emitSymbol} from './DashKitBase';
import {registerManager} from './registration';

export type {DashKitProps} from './DashKitBase';
export {_emitSymbol} from './DashKitBase';

const getReflowProps = (props: ReactGridLayoutProps): GridReflowOptions =>
    Object.assign(
        {compactType: 'vertical', cols: 36},
        pick(props, 'cols', 'maxRows', 'compactType'),
    );

const getReflowGroupsConfig = (
    groups: DashKitGroup[] = [],
    containers: ReturnType<typeof validateLayout>['containers'] = [],
) => {
    const defaultGridProps = getReflowProps(registerManager.gridLayout);

    return {
        defaultProps: defaultGridProps,
        groups: groups.reduce<Record<string, GridReflowOptions>>(
            (memo, g) => {
                const groupId = g.id || DEFAULT_GROUP;
                memo[groupId] = g.gridProperties
                    ? getReflowProps(g.gridProperties(defaultGridProps))
                    : defaultGridProps;

                return memo;
            },
            Object.fromEntries(
                containers.map(({id}) => [
                    id,
                    getReflowProps(
                        getGridProperties(
                            `container:${id}`,
                            registerManager.gridLayout,
                            groups,
                            containers,
                        ),
                    ),
                ]),
            ),
        ),
    };
};

function validateNestedConfig(config: Config, groups?: DashKitGroup[]) {
    const document = validateConfig(config, groups);
    validateNestedLayout(document, registerManager.gridLayout, groups);
    return document;
}

export class DashKit extends DashKitBase<GridLayout> {
    static setItem({
        item: setItem,
        namespace = DEFAULT_NAMESPACE,
        config,
        options = {},
        groups = [],
    }: {
        item: SetConfigItem;
        namespace?: string;
        config: Config;
        options?: Omit<AddNewItemOptions, 'reflowLayoutOptions'>;
        groups?: DashKitGroup[];
    }): Config {
        const inputLayout = 'layout' in setItem ? setItem.layout : undefined;
        const nested =
            hasNestedLayout(config.layout) ||
            hasNestedLayout(options.updateLayout || []) ||
            Boolean(inputLayout && (inputLayout.subGrid || inputLayout.containerId !== undefined));
        const document = nested ? validateNestedConfig(config, groups) : undefined;
        if (setItem.id) {
            const result = UpdateManager.editItem({item: setItem, namespace, config, options});
            if (nested) {
                validateNestedConfig(result, groups);
            }
            return result;
        } else {
            const defaults = inputLayout?.subGrid
                ? {x: 0, y: Infinity, w: Infinity, h: Infinity}
                : registerManager.getItem(setItem.type).defaultLayout;
            const layout = {...defaults, ...inputLayout};
            if (defaults.containerId && !inputLayout?.containerId) {
                throw new Error('DashKit: a plugin default cannot select a layout container');
            }
            if (document) {
                const owner = getGridKey(layout);
                const properties = getGridProperties(
                    owner,
                    registerManager.gridLayout,
                    groups,
                    document.containers,
                );
                layout.w = Number.isFinite(layout.w) ? layout.w : properties.cols;
                if (!Number.isFinite(layout.y)) {
                    layout.y = document.rows
                        .filter((row) => getGridKey(row) === owner)
                        .reduce((bottom, row) => Math.max(bottom, row.y + row.h), 0);
                }
            }
            const {id: _id, layout: _layout, ...copyItem} = {...setItem, layout: inputLayout};
            const result = UpdateManager.addItem({
                item: copyItem,
                namespace,
                config,
                layout,
                options: {
                    ...options,
                    reflowLayoutOptions: getReflowGroupsConfig(groups, document?.containers),
                },
            });
            if (nested) {
                validateNestedConfig(result, groups);
            }
            return result;
        }
    }

    static removeItem({
        id,
        config,
        itemsStateAndParams,
    }: {
        id: string;
        config: Config;
        itemsStateAndParams: ItemsStateAndParams;
    }): {config: Config; itemsStateAndParams: ItemsStateAndParams} {
        if (hasNestedLayout(config.layout)) {
            validateConfig(config);
            if (config.layout.some(({containerId}) => containerId === id)) {
                throw new Error(
                    `DashKit: move or remove children before removing container "${id}"`,
                );
            }
            if (!getAllConfigItems(config).some((item) => item.id === id)) {
                throw new Error(`DashKit: unknown item "${id}"`);
            }
        }
        return UpdateManager.removeItem({id, config, itemsStateAndParams});
    }

    static reflowLayout({
        newLayoutItem,
        layout,
        groups,
    }: {
        newLayoutItem?: ConfigLayout;
        layout: ConfigLayout[];
        groups?: DashKitGroup[];
    }) {
        const rows = newLayoutItem ? [...layout, newLayoutItem] : layout;
        const nested = hasNestedLayout(rows);
        const document = nested ? validateLayout(rows, groups) : undefined;
        const result = reflowLayout({
            newLayoutItem,
            layout,
            reflowLayoutOptions: getReflowGroupsConfig(groups, document?.containers),
        });
        if (nested) {
            validateNestedLayout(
                validateLayout(result, groups),
                registerManager.gridLayout,
                groups,
            );
        }
        return result;
    }

    render() {
        const nested = hasNestedLayout(this.props.config.layout);
        if (nested) {
            validateNestedConfig(this.props.config, this.props.groups);
        }
        const content = (
            <DashKitView
                registerManager={registerManager}
                ref={this.metaRef}
                {...this.props}
                emitDashKitEvent={this[_emitSymbol]}
            />
        );

        if (!this.context && (this.props.groups || nested)) {
            return <DashKitDnDWrapper>{content}</DashKitDnDWrapper>;
        }

        return content;
    }
}
