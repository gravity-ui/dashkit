import {StringParams} from './common';

export interface AdditionalWidgetLayout {
    parent?: string;
    containerId?: string;
}

export type ConfigSubGrid = {
    padding: [number, number, number, number];
    gap: [number, number];
    grid: {
        cols: number | 'auto';
        rowHeight: number;
        compactType: 'vertical' | 'horizontal' | 'horizontal-nowrap' | null;
        allowOverlap?: boolean;
        maxRows?: number;
    };
};

export interface ConfigLayout extends AdditionalWidgetLayout {
    i: string;
    h: number;
    w: number;
    x: number;
    y: number;
    subGrid?: ConfigSubGrid;
}

export const CONFIG_LAYOUT_FIELDS = [
    'i',
    'h',
    'w',
    'x',
    'y',
    'parent',
    'containerId',
    'subGrid',
] as const satisfies ReadonlyArray<keyof ConfigLayout>;
export type ConfigLayoutField = (typeof CONFIG_LAYOUT_FIELDS)[number];

type ImpactType = 'allTabs' | 'asGroup' | 'selectedTabs' | 'currentTab';
type ImpactTabsIds = string[] | null;

interface PluginConfigFields {
    // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- Extensions are owned and interpreted by the plugin, not DashKit.
    [key: string]: unknown;
}

export type ConfigItemGroup = PluginConfigFields & {
    id: string;
    defaults?: StringParams;
    namespace: string;
    impactType?: ImpactType;
    impactTabsIds?: ImpactTabsIds;
};

export interface ConfigItemData extends PluginConfigFields {
    _editActive?: boolean;
    tabs?: (PluginConfigFields & {
        id: string;
        isDefault?: boolean;
        params?: StringParams;
    })[];
    group?: ConfigItemGroup[];
    impactType?: Exclude<ImpactType, 'asGroup'>;
    impactTabsIds?: ImpactTabsIds;
}

export interface ConfigItemDataWithTabs extends Omit<ConfigItemData, 'tabs'> {
    tabs: NonNullable<ConfigItemData['tabs']>;
}

export interface ConfigItemDataWithGroup extends Omit<ConfigItemData, 'group'> {
    group: NonNullable<ConfigItemData['group']>;
}

export interface ConfigItem {
    id: string;
    data: ConfigItemData;
    type: string;
    namespace: string;
    defaults?: StringParams;
    orderId?: number;
    defaultOrderId?: number;
}

export interface ConfigItemWithTabs extends Omit<ConfigItem, 'data'> {
    data: ConfigItemDataWithTabs;
}

export interface ConfigItemWithGroup extends Omit<ConfigItem, 'data'> {
    data: ConfigItemDataWithGroup;
}

export interface ConfigAliases {
    [namespace: string]: string[][]; // в массивах имена параметров
}

export interface ConfigConnection {
    from: string;
    to: string;
    kind: 'ignore'; // пока один kind
}

export interface Config {
    id?: string;
    salt: string;
    counter: number;
    items: ConfigItem[];
    globalItems?: ConfigItem[];
    layout: ConfigLayout[];
    aliases: ConfigAliases;
    connections: ConfigConnection[];
}
