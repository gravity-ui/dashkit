import React from 'react';

import isEqual from 'lodash/isEqual';
import pick from 'lodash/pick';

import {DEFAULT_GROUP, DEFAULT_NAMESPACE, TEMPORARY_ITEM_ID} from '../../constants';
import type {Config, ConfigLayout, ItemsStateAndParams} from '../../shared';
import type {
    AddNewItemOptions,
    DashKitGroup,
    GridReflowOptions,
    ReactGridLayoutProps,
    SetConfigItem,
} from '../../typings';
import {UpdateManager, reflowLayout} from '../../utils';
import {convertEnrichedLayoutToConfigLayout} from '../../utils/enrichLayoutWithDefaults';
import {DashKitDnDWrapper} from '../DashKitDnDWrapper/DashKitDnDWrapper';
import DashKitView from '../DashKitView/DashKitView';
import type GridLayout from '../GridLayout/GridLayout';
import {requireValue} from '../GridStack/invariants';

import {DashKitBase, _emitSymbol} from './DashKitBase';
import {flattenConfig, flattenLayout} from './flat-layout';
import {registerManager} from './registration';

export type {DashKitProps} from './DashKitBase';
export {_emitSymbol} from './DashKitBase';

const getReflowProps = (props: ReactGridLayoutProps): GridReflowOptions =>
    Object.assign(
        {compactType: 'vertical', cols: 36},
        pick(props, 'cols', 'maxRows', 'compactType'),
    );

const getReflowGroupsConfig = (groups: DashKitGroup[] = []) => {
    const defaultProps = getReflowProps(registerManager.gridLayout);
    return {
        defaultProps,
        groups: Object.fromEntries(
            groups.map(({id, gridProperties}) => [
                id || DEFAULT_GROUP,
                gridProperties ? getReflowProps(gridProperties(defaultProps)) : defaultProps,
            ]),
        ),
    };
};

export class DashKit extends DashKitBase<GridLayout> {
    static setItem({
        item: setItem,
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
        const flatConfig = flattenConfig(config, groups);
        if (setItem.id) {
            return UpdateManager.editItem({item: setItem, namespace, config: flatConfig, options});
        }

        const inputLayout = 'layout' in setItem ? setItem.layout : undefined;
        if (inputLayout?.subGrid) {
            throw new Error('DashKit: RGL can only add widgets to a flat layout');
        }
        const {id: _id, layout: _layout, ...item} = {...setItem, layout: inputLayout};
        const layout = {...registerManager.getItem(item.type).defaultLayout, ...inputLayout};
        const flatLayout = layout.containerId
            ? requireValue(
                  flattenLayout([...config.layout, {...layout, i: TEMPORARY_ITEM_ID}], groups).at(
                      -1,
                  ),
                  'flat placement for the new item',
              )
            : layout;

        return UpdateManager.addItem({
            item,
            namespace,
            config: flatConfig,
            layout: flatLayout,
            options: {
                ...options,
                updateLayout: options.updateLayout && flattenLayout(options.updateLayout, groups),
                reflowLayoutOptions: getReflowGroupsConfig(groups),
            },
        });
    }

    static removeItem(options: {
        id: string;
        config: Config;
        itemsStateAndParams: ItemsStateAndParams;
    }) {
        return UpdateManager.removeItem(options);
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
        const flat = flattenLayout(rows, groups);
        const reflowLayoutOptions = getReflowGroupsConfig(groups);
        if (flat === rows) {
            return reflowLayout({newLayoutItem, layout, reflowLayoutOptions});
        }
        const added = newLayoutItem && flat.find(({i}) => i === newLayoutItem.i);
        return reflowLayout({
            newLayoutItem: added,
            layout: added ? flat.filter(({i}) => i !== added.i) : flat,
            reflowLayoutOptions,
        });
    }

    private flatProjection?: {
        source: Config;
        groups?: DashKitGroup[];
        defaults: ReactGridLayoutProps;
        value: Config;
    };

    render() {
        const {config, groups, onChange} = this.props;
        const defaults = registerManager.gridLayout;
        const previous = this.flatProjection;
        const flat =
            previous?.source === config &&
            previous.groups === groups &&
            previous.defaults === defaults
                ? previous.value
                : flattenConfig(config, groups);
        this.flatProjection = {source: config, groups, defaults, value: flat};
        const handleFlatChange: typeof onChange = (event) => {
            const edited = {
                ...event.config,
                layout: convertEnrichedLayoutToConfigLayout(event.config.layout),
            };
            const baseline = {...flat, layout: convertEnrichedLayoutToConfigLayout(flat.layout)};
            onChange(isEqual(edited, baseline) ? {...event, config} : event);
        };
        const content = (
            <DashKitView
                registerManager={registerManager}
                ref={this.metaRef}
                {...this.props}
                config={flat}
                onChange={flat === config ? onChange : handleFlatChange}
                emitDashKitEvent={this[_emitSymbol]}
            />
        );

        if (!this.context && groups) {
            return <DashKitDnDWrapper>{content}</DashKitDnDWrapper>;
        }

        return content;
    }
}
