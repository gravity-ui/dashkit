import groupBy from 'lodash/groupBy';

import {META_KEY} from '../constants';
import {
    Config,
    ConfigItem,
    ConfigItemDataWithTabs,
    ConfigItemGroup,
    GlobalParams,
    ItemState,
    ItemStateAndParams,
    ItemsStateAndParams,
    ItemsStateAndParamsBase,
    PluginBase,
    StateAndParamsMetaData,
    StringParams,
} from '../types';

import {
    FormedQueueData,
    formQueueData,
    getAllConfigItems,
    getCurrentVersion,
    getItemsStateAndParamsMeta,
    getMapItemsIgnores,
    hasActionParam,
    isGlobalGroupItemVisible,
    isItemWithGroup,
    isItemWithTabs,
    mergeParamsWithAliases,
    pickActionParamsFromParams,
    pickExceptActionParamsFromParams,
    prerenderItems,
    resolveItemInnerId,
} from './helpers';

export interface GetItemsParamsArg {
    defaultGlobalParams: GlobalParams;
    globalParams: GlobalParams;
    config: Config;
    itemsStateAndParams: ItemsStateAndParams;
    plugins: PluginBase[];
    useStateAsInitial?: boolean;
}

type GetItemsParamsReturn = Record<string, StringParams | Record<string, StringParams>>;
type StateEntries = Record<string, ItemStateAndParams & Partial<StateAndParamsMetaData>>;

const getParamsFromStateAndParams = ({
    itemsStateAndParams,
    parentItemId,
    item,
}: {
    item: ConfigItem | ConfigItemGroup;
    itemsStateAndParams: ItemsStateAndParams;
    parentItemId?: string;
}) => {
    const widgetId = parentItemId || item.id;

    if (!(widgetId in itemsStateAndParams)) {
        return {};
    }

    const stateAndParams: StateEntries = itemsStateAndParams;
    if (parentItemId) {
        // An existing group state entry without a params dictionary historically throws here.
        return Object.assign(
            {},
            // SAFETY: Group state stores the child parameters by child ID, as written by changeGroupParams.
            (stateAndParams[widgetId].params as Record<string, StringParams>)[item.id],
        );
    }
    return Object.assign({}, stateAndParams[widgetId].params);
};

function getItemParams({
    item,
    itemsStateAndParams,
    mapItemsIgnores,
    itemsWithDefaultsByNamespace,
    getMergedParams,
    defaultGlobalParams,
    globalParams,
    isFirstVersion,
    queueData,
    parentItemId,
    useStateAsInitial,
}: {
    item: ConfigItem | ConfigItemGroup;
    itemsStateAndParams: ItemsStateAndParams;
    mapItemsIgnores: Record<string, string[]>;
    itemsWithDefaultsByNamespace: Record<string, (ConfigItem | ConfigItemGroup)[]>;
    getMergedParams: (params: StringParams, actionParams?: StringParams) => StringParams;
    defaultGlobalParams: StringParams;
    globalParams: GlobalParams;
    isFirstVersion: boolean;
    queueData: FormedQueueData[];
    parentItemId?: string;
    useStateAsInitial?: boolean;
}) {
    const {id, namespace} = item;

    let defaultWidgetParams: StringParams | Record<string, StringParams> = {};
    if (isItemWithTabs(item)) {
        const currentWidgetTabId = resolveItemInnerId({item, itemsStateAndParams});
        const itemTabs: ConfigItemDataWithTabs['tabs'] = item.data.tabs;
        defaultWidgetParams =
            itemTabs.find((tabItem) => tabItem?.id === currentWidgetTabId)?.params || {};
    } else {
        defaultWidgetParams = item.defaults || {};
    }

    const itemIgnores = mapItemsIgnores[id];

    const affectingItemsWithDefaults = itemsWithDefaultsByNamespace[namespace].filter(
        (itemWithDefaults) => !itemIgnores.includes(itemWithDefaults.id),
    );

    let itemParams: StringParams = Object.assign(
        {},
        getMergedParams(defaultGlobalParams),
        // default parameters to begin with
        Object.fromEntries(
            affectingItemsWithDefaults.reduceRight<Array<[string, string | string[]]>>(
                (defaults, itemWithDefaults) => {
                    for (const entry of Object.entries(
                        getMergedParams(itemWithDefaults.defaults || {}),
                    )) {
                        defaults.push(entry);
                    }
                    return defaults;
                },
                [],
            ),
        ),
        getMergedParams(globalParams),
        useStateAsInitial
            ? getParamsFromStateAndParams({parentItemId, item, itemsStateAndParams})
            : {},
    );

    if (isFirstVersion) {
        itemParams = Object.assign(
            itemParams,
            // SAFETY: Version 1 contains widget entries without a metadata entry.
            (itemsStateAndParams as ItemsStateAndParamsBase)?.[id]?.params || {},
        );
    } else {
        // params according to queue of its applying
        const queueDataItemsParams = new Map<string, string | string[]>();
        for (const data of queueData) {
            if (data.namespace !== namespace || itemIgnores.includes(data.id)) {
                continue;
            }

            let actionParams;
            let params = data.params;
            const needAliasesForActionParams = data.id !== id && hasActionParam(data.params);
            if (needAliasesForActionParams) {
                actionParams = pickActionParamsFromParams(data.params);
                params = pickExceptActionParamsFromParams(data.params);
            }

            const mergedParams = getMergedParams(params, actionParams);

            for (const [key, value] of Object.entries(mergedParams)) {
                queueDataItemsParams.set(key, value);
            }
        }

        itemParams = Object.assign(itemParams, Object.fromEntries(queueDataItemsParams));
    }

    return {...defaultWidgetParams, ...itemParams};
}

export function getItemsParams({
    defaultGlobalParams = {},
    globalParams = {},
    config,
    itemsStateAndParams,
    plugins,
    useStateAsInitial,
}: GetItemsParamsArg) {
    const containerIds = new Set(config.layout.filter(({subGrid}) => subGrid).map(({i}) => i));
    const configItems = getAllConfigItems(config).filter(({id}) => !containerIds.has(id));
    const {aliases, connections} = config;
    const items = prerenderItems({
        items: configItems,
        plugins,
    });
    const isFirstVersion = getCurrentVersion(itemsStateAndParams) === 1;

    const globalItemIds = new Set((config.globalItems || []).map((item) => item.id));
    const visibleGlobalGroupSubItemIds = new Set<string>();

    const allItems = items.reduce((paramsItems: (ConfigItem | ConfigItemGroup)[], item) => {
        if (isItemWithGroup(item)) {
            const isGlobal = globalItemIds.has(item.id);

            item.data.group.forEach((groupItem) => {
                if (isGlobal && !isGlobalGroupItemVisible(groupItem, item, config.id)) {
                    return;
                }

                paramsItems.push(groupItem);

                if (isGlobal) {
                    visibleGlobalGroupSubItemIds.add(groupItem.id);
                }
            });

            return paramsItems;
        }

        paramsItems.push(item);
        return paramsItems;
    }, []);

    const queueData: FormedQueueData[] = isFirstVersion
        ? []
        : formQueueData({items, itemsStateAndParams});

    // to consider other kind types in future (not only ignore)
    const mapItemsIgnores = getMapItemsIgnores({
        items: allItems,
        ignores: connections.filter(({kind}) => kind === 'ignore'),
        itemsStateAndParams,
        isFirstVersion,
    });
    const groupByNamespace = groupBy(allItems, 'namespace');
    // Only selectors currently contribute defaults. Widget tabs may need a separate precedence rule.
    const itemsWithDefaultsByNamespace = Object.fromEntries(
        Object.entries(groupByNamespace).map(([namespace, namespaceItems]) => [
            namespace,
            namespaceItems.filter((item) => item.defaults),
        ]),
    );

    const itemsParams: GetItemsParamsReturn = {};
    for (const item of items) {
        const {id, namespace} = item;

        const getMergedParams = (params: StringParams, actionParams?: StringParams) =>
            mergeParamsWithAliases({aliases, namespace, params: params || {}, actionParams});

        const paramsOptions = {
            itemsStateAndParams,
            mapItemsIgnores,
            itemsWithDefaultsByNamespace,
            getMergedParams,
            defaultGlobalParams,
            globalParams,
            isFirstVersion,
            queueData,
            useStateAsInitial,
        };

        if (isItemWithGroup(item)) {
            const isGlobal = globalItemIds.has(item.id);
            const groupParams = item.data.group
                .filter((groupItem) => !isGlobal || visibleGlobalGroupSubItemIds.has(groupItem.id))
                .reduce((groupItemParams: Record<string, StringParams>, groupItem) => {
                    groupItemParams[groupItem.id] = getItemParams({
                        item: groupItem,
                        parentItemId: item.id,
                        ...paramsOptions,
                    });
                    return groupItemParams;
                }, {});

            itemsParams[id] = groupParams;
            continue;
        }

        itemsParams[id] = getItemParams({
            item,
            ...paramsOptions,
        });
    }
    return itemsParams;
}

export function getItemsState({
    config,
    itemsStateAndParams,
}: {
    config: Config;
    itemsStateAndParams: ItemsStateAndParams;
}) {
    const configItems = getAllConfigItems(config);
    const entries: StateEntries = itemsStateAndParams;
    return configItems.reduce((acc: Record<string, ItemState>, {id}) => {
        acc[id] = entries?.[id]?.state || {};
        return acc;
    }, {});
}

export function getItemsStateAndParams({
    defaultGlobalParams = {},
    globalParams = {},
    config,
    itemsStateAndParams,
    plugins,
}: GetItemsParamsArg): ItemsStateAndParams {
    const params = getItemsParams({
        defaultGlobalParams,
        globalParams,
        config,
        itemsStateAndParams,
        plugins,
    });
    const state = getItemsState({config, itemsStateAndParams});
    const uniqIds = new Set([...Object.keys(params), ...Object.keys(state)]);

    const result: ItemsStateAndParamsBase = {};
    for (const id of uniqIds) {
        const data: ItemStateAndParams = {};
        if (id in params) {
            data.params = params[id];
        }
        if (id in state) {
            data.state = state[id];
        }
        result[id] = data;
    }
    const version = getCurrentVersion(itemsStateAndParams);
    if (version === 1) {
        return result;
    }
    return Object.assign({[META_KEY]: getItemsStateAndParamsMeta(itemsStateAndParams)}, result);
}
