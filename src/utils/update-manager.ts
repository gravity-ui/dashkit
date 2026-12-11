import update, {CustomCommands, Spec, extend} from 'immutability-helper';
import isObjectLike from 'lodash/isObjectLike';
import omit from 'lodash/omit';
import pick from 'lodash/pick';

import {DEFAULT_GROUP, DEFAULT_NAMESPACE} from '../constants';
import {
    CONFIG_LAYOUT_FIELDS,
    ConfigLayout,
    META_KEY,
    addGroupToQueue,
    addToQueue,
    deleteFromQueue,
    getAllConfigItems,
    getCurrentVersion,
    getInitialItemsStateAndParamsMeta,
    getItemsStateAndParamsMeta,
    isItemWithGroup,
    isItemWithTabs,
    mergeParamsWithAliases,
    pickActionParamsFromParams,
    resolveItemInnerId,
    transformParamsToActionParams,
} from '../shared';
import type {
    Config,
    ConfigItem,
    ConfigItemGroup,
    ConfigItemWithGroup,
    ItemStateAndParams,
    ItemStateAndParamsChangeOptions,
    ItemsStateAndParams,
    ItemsStateAndParamsBase,
    StateAndParamsMetaData,
    StringParams,
} from '../shared';
import {getItemIds} from '../shared/modules/uniq-id';
import type {
    AddConfigItem,
    AddNewItemOptions,
    ReflowLayoutOptions,
    SetItemOptions,
} from '../typings';

import {getNewId} from './get-new-id';
import {bottom, compact} from './grid-layout';
import {resolveLayoutGroup} from './group-helpers';
import {RegisterManagerPluginLayout} from './register-manager';

extend('$auto', (value, object) => (object ? update(object, value) : update({}, value)));
type AutoExtendCommand = CustomCommands<{$auto: object}>;

interface RemoveItemArg {
    id: string;
    config: Config;
    itemsStateAndParams: ItemsStateAndParams;
}

function removeItemVersion1({id, config, itemsStateAndParams}: RemoveItemArg) {
    const configItems = getAllConfigItems(config);
    const itemIndex = configItems.findIndex((item) => item.id === id);
    const removeItem = configItems[itemIndex];
    const {defaults = {}} = removeItem;
    const itemParamsKeys = Object.keys(defaults);
    const getParams = (excludeId: string, items: ConfigItem[]) => {
        return Object.keys(
            items.reduce((acc: StringParams, item) => {
                if (item.id !== excludeId) {
                    Object.assign(acc, item.defaults);
                }
                return acc;
            }, {}),
        );
    };
    const allParamsKeys = getParams(id, configItems);
    const allNamespaceParamsKeys = getParams(
        id,
        configItems.filter((item) => item.namespace === removeItem.namespace),
    );
    const uniqParamsKeys = itemParamsKeys.filter((key) => !allParamsKeys.includes(key));
    const uniqNamespaceParamsKeys = itemParamsKeys.filter(
        (key) => !allNamespaceParamsKeys.includes(key),
    );
    const withoutUniqItemsParams = Object.keys(itemsStateAndParams)
        .filter((key) => key !== id)
        .reduce<Record<string, Spec<{params: StringParams}>>>((acc, key) => {
            // SAFETY: Version 1 stores only per-item entries without metadata.
            const {params} = (itemsStateAndParams as ItemsStateAndParamsBase)[key];
            // в state из урла могут быть элементы, которых нет в config.items
            const item = configItems.find((configItem) => configItem.id === key);
            if (params && item) {
                const {namespace} = item;
                const currentUniqParamsKeys =
                    namespace === removeItem.namespace ? uniqNamespaceParamsKeys : uniqParamsKeys;
                const resultParams: StringParams = omit(params, currentUniqParamsKeys);
                if (Object.keys(params).length !== Object.keys(resultParams).length) {
                    acc[key] = {
                        params: {
                            $set: resultParams,
                        },
                    };
                }
            }
            return acc;
        }, {});
    const newItemsStateAndParams = update(itemsStateAndParams, {
        $unset: [id],
        ...withoutUniqItemsParams,
    });
    const connections = config.connections.filter(({from, to}) => id !== from && id !== to);
    const globalItemIndex = config.globalItems?.findIndex((item) => item.id === id) ?? -1;
    const newConfig = update(config, {
        ...(globalItemIndex === -1
            ? {items: {$splice: [[itemIndex, 1]]}}
            : {globalItems: {$splice: [[globalItemIndex, 1]]}}),
        layout: {
            $set: config.layout.filter((entry) => entry.i !== id),
        },
        connections: {
            $set: connections,
        },
    });
    return {
        config: newConfig,
        itemsStateAndParams: newItemsStateAndParams,
    };
}

function getAllowableChangedParams(
    item: ConfigItem | ConfigItemGroup,
    stateAndParams: ItemStateAndParams,
    itemsStateAndParams: ItemsStateAndParams,
    paramsSettings?: {
        type?: 'params' | 'actionParams';
        returnPrefix: boolean;
    },
): StringParams {
    const paramsTypeName = paramsSettings?.type || 'params';
    const isActionParamsMode = paramsTypeName === 'actionParams';

    if (isActionParamsMode) {
        const allowedParams = pickActionParamsFromParams(stateAndParams.params, false);
        return paramsSettings?.returnPrefix
            ? transformParamsToActionParams(allowedParams)
            : allowedParams;
    }

    const stateParamsConf = stateAndParams.params;

    // check if structure is StringParams or Record<string, StringParams>
    // if it's Record<string, StringParams>, then this is a group application of params
    // and checking for comparison of allowedParams and stateParamsConf is not necessary
    const isGroupParamsApply =
        isObjectLike(stateParamsConf?.[item.id]) && !Array.isArray(stateParamsConf?.[item.id]);

    let paramsConf: ItemStateAndParams['params'] | StringParams[string] = stateParamsConf;
    let defaultParams: StringParams | undefined;
    if (isItemWithTabs(item)) {
        let tab;
        if ('state' in stateAndParams && stateAndParams.state?.tabId) {
            tab = item.data.tabs.find(({id}) => id === stateAndParams.state?.tabId);
        }
        if (!tab) {
            const tabId = resolveItemInnerId({item, itemsStateAndParams});
            tab = item.data.tabs.find(({id}) => id === tabId);
        }
        // The tab supplies allowed keys. Values come from the update, which can contain grouped parameters.
        defaultParams = tab?.params;
    } else {
        // Defaults supply allowed keys. Values can still be grouped if no child dictionary was selected.
        paramsConf = isGroupParamsApply ? stateParamsConf?.[item.id] : stateParamsConf;
        defaultParams = item.defaults;
    }
    // oxlint-disable-next-line anti-slop/require-safety-comment-for-type-assertion -- Preserve grouped values even though the legacy return type is flat.
    const allowedParams = pick(paramsConf, Object.keys(defaultParams || {})) as StringParams;

    if (
        !isGroupParamsApply &&
        Object.keys(allowedParams || {}).length !== Object.keys(stateParamsConf || {}).length
    ) {
        console.warn('Параметры, которых нет в defaults, будут проигнорированы!');
    }
    return allowedParams;
}

interface ChangeStateAndParamsArg {
    id: string;
    config: Config;
    itemsStateAndParams: ItemsStateAndParams;
    stateAndParams: ItemStateAndParams;
    options?: ItemStateAndParamsChangeOptions;
}

function getInitiatorItem(items: ConfigItem[], id: string) {
    const item = items.find((entry) => entry.id === id);
    if (!item) {
        throw new Error(`Unknown DashKit item "${id}"`);
    }
    return item;
}

function changeStateAndParamsVersion1({
    id: initiatorId,
    config,
    stateAndParams,
    itemsStateAndParams,
}: ChangeStateAndParamsArg) {
    const allConfigItems = getAllConfigItems(config);
    const hasState = 'state' in stateAndParams;
    const {aliases} = config;
    if ('params' in stateAndParams) {
        const initiatorItem = getInitiatorItem(allConfigItems, initiatorId);
        const allowableParams = getAllowableChangedParams(
            initiatorItem,
            stateAndParams,
            itemsStateAndParams,
        );
        const allowableParamsWithAliases = mergeParamsWithAliases({
            aliases,
            namespace: initiatorItem.namespace,
            params: allowableParams,
        });
        const ignoresInitiatorIds = config.connections
            .filter(({to}) => to === initiatorId)
            .map(({from}) => from);

        const updateIds = allConfigItems
            .filter(
                (item) =>
                    item.namespace === initiatorItem.namespace &&
                    !ignoresInitiatorIds.includes(item.id) &&
                    (!isItemWithTabs(item) ||
                        (isItemWithTabs(item) &&
                            item.data.tabs.every(({id}) => !ignoresInitiatorIds.includes(id)))),
            )
            .map(({id}) => id);
        return update(
            itemsStateAndParams,
            updateIds.reduce<Record<string, Spec<ItemsStateAndParams, AutoExtendCommand>>>(
                (acc, currentId) => {
                    // SAFETY: Version 1 has only widget state entries and currentId comes from config.
                    const current = (itemsStateAndParams as ItemsStateAndParamsBase)[currentId];
                    const params = {
                        [current?.params ? '$merge' : '$set']: allowableParamsWithAliases,
                    };
                    acc[currentId] = {
                        $auto:
                            hasState && currentId === initiatorId
                                ? {params, state: {$set: stateAndParams.state}}
                                : {params},
                    };
                    return acc;
                },
                {},
            ),
        );
    } else if (hasState) {
        return update(itemsStateAndParams, {
            [initiatorId]: {
                $auto: {
                    state: {$set: stateAndParams.state},
                },
            },
        });
    } else {
        return itemsStateAndParams;
    }
}

type GetNewItemDataArgs = {
    item: AddConfigItem | ConfigItem;
    config: Config;
    salt: Config['salt'];
    counter: Config['counter'];
    options: SetItemOptions;
    isContainer: boolean;
};

function getNewItemData({
    item,
    config,
    counter: argsCounter,
    salt,
    options,
    isContainer,
}: GetNewItemDataArgs) {
    const excludeIds = [...(options.excludeIds || [])];
    if (isContainer) {
        return {data: item.data, counter: argsCounter, excludeIds};
    }
    let counter = argsCounter;

    let data = item.data;

    if (isItemWithTabs(item)) {
        const tabs = item.data.tabs.map((tab) => {
            if (tab.id) {
                return tab;
            }

            const newIdTabData = getNewId({config, salt, counter, excludeIds});
            counter = newIdTabData.counter;
            excludeIds.push(newIdTabData.id);

            return {...tab, id: newIdTabData.id};
        });

        data = {...item.data, tabs};
    }

    if (isItemWithGroup(item)) {
        const group = item.data.group.map((groupItem) => {
            if (groupItem.id) {
                return groupItem;
            }

            const newIdGroupData = getNewId({config, salt, counter, excludeIds});
            counter = newIdGroupData.counter;
            excludeIds.push(newIdGroupData.id);

            return {
                ...groupItem,
                id: newIdGroupData.id,
                namespace: groupItem.namespace || DEFAULT_NAMESPACE,
            };
        });

        data = {...item.data, group};
    }

    return {data, counter, excludeIds};
}

export const getChangedParams = ({
    initiatorItem,
    stateAndParams,
    itemsStateAndParams,
}: {
    initiatorItem: ConfigItem | ConfigItemGroup;
    stateAndParams: ItemStateAndParams;
    itemsStateAndParams: ItemsStateAndParams;
}) => {
    const allowableParams = getAllowableChangedParams(
        initiatorItem,
        stateAndParams,
        itemsStateAndParams,
    );

    const allowableActionParams = getAllowableChangedParams(
        initiatorItem,
        stateAndParams,
        itemsStateAndParams,
        {type: 'actionParams', returnPrefix: true},
    );

    return {...allowableParams, ...allowableActionParams};
};

function changeGroupParams({
    groupItemIds,
    initiatorId,
    initiatorItem,
    itemsStateAndParams,
    stateAndParams,
    config,
    unusedIds,
}: {
    groupItemIds: string[];
    initiatorId: string;
    initiatorItem: ConfigItemWithGroup;
    config: Config;
    itemsStateAndParams: ItemsStateAndParams;
    stateAndParams: ItemStateAndParams;
    unusedIds: string[];
}) {
    const meta: StateAndParamsMetaData = addGroupToQueue({
        id: initiatorId,
        groupItemIds,
        config,
        itemsStateAndParams,
    });
    const updatedItems: Record<string, StringParams> = {};
    // SAFETY: This path is called only for a configured group, whose parameters are keyed by child ID.
    const currentItemParams = (itemsStateAndParams as ItemsStateAndParamsBase)[initiatorId]
        ?.params as Record<string, StringParams> | undefined;

    for (const groupItem of initiatorItem.data.group) {
        if (groupItemIds.includes(groupItem.id)) {
            const changedParams = getChangedParams({
                initiatorItem: groupItem,
                stateAndParams,
                itemsStateAndParams,
            });

            updatedItems[groupItem.id] = changedParams;

            continue;
        }

        if (currentItemParams && currentItemParams[groupItem.id]) {
            updatedItems[groupItem.id] = currentItemParams[groupItem.id];
        }
    }

    const obj = {
        $unset: unusedIds,
        [initiatorId]: {
            $auto: {
                params: {
                    $set: updatedItems,
                },
            },
        },
        [META_KEY]: {$set: meta},
    };
    return update(itemsStateAndParams, obj);
}

export function reflowLayout({
    newLayoutItem,
    layout,
    reflowLayoutOptions,
}: {
    newLayoutItem?: ConfigLayout;
    layout: ConfigLayout[];
    reflowLayoutOptions: ReflowLayoutOptions;
}) {
    const byGroup: Record<string, ConfigLayout[]> = Object.create(null);
    const reducer = (
        memo: Record<string, number>,
        item: ConfigLayout,
        i: number,
        _items: ConfigLayout[],
        isNewItem?: boolean,
    ) => {
        memo[item.i] = i;
        const parent = item.containerId || resolveLayoutGroup(item);

        if (byGroup[parent]) {
            if (isNewItem) {
                byGroup[parent].unshift(item);
            } else {
                byGroup[parent].push(item);
            }
        } else {
            byGroup[parent] = [item];
        }

        return memo;
    };

    const orderById = layout.reduce<Record<string, number>>(reducer, Object.create(null));

    if (newLayoutItem) {
        reducer(orderById, newLayoutItem, layout.length, layout, true);
    }

    const {defaultProps} = reflowLayoutOptions;

    return Object.entries(byGroup)
        .reduce<ConfigLayout[]>((memo, [groupId, layoutItems]) => {
            let reflowOptions = defaultProps;
            if (reflowLayoutOptions?.groups?.[groupId]) {
                reflowOptions = reflowLayoutOptions?.groups[groupId];
            }

            if (reflowOptions.compactType === null) {
                for (const item of layoutItems) {
                    memo.push(item);
                }
                return memo;
            }

            const byId = new Map(layoutItems.map((row) => [row.i, row]));
            const compactedList = compact(
                layoutItems.map((item) => (item.subGrid ? {...item, static: true} : item)),
                reflowOptions.compactType,
                reflowOptions.cols,
            ).map((item) => {
                // SAFETY: compact retains all required geometry fields and CONFIG_LAYOUT_FIELDS includes them.
                const cleanCopy = pick(item, CONFIG_LAYOUT_FIELDS) as ConfigLayout;
                const original = byId.get(item.i);
                if (original?.subGrid) {
                    cleanCopy.subGrid = original.subGrid;
                }
                if (original?.containerId) {
                    return {...cleanCopy, containerId: original.containerId};
                }
                if (groupId === DEFAULT_GROUP) {
                    return cleanCopy;
                }

                return {...cleanCopy, parent: groupId};
            });

            for (const item of compactedList) {
                memo.push(item);
            }
            return memo;
        }, [])
        .sort((a, b) => orderById[a.i] - orderById[b.i]);
}

export class UpdateManager {
    static addItem({
        item,
        namespace = DEFAULT_NAMESPACE,
        layout,
        config,
        options = {},
    }: {
        item: AddConfigItem;
        namespace: string;
        layout: RegisterManagerPluginLayout & Pick<ConfigLayout, 'subGrid'>;
        config: Config;
        options?: AddNewItemOptions;
    }) {
        const salt = config.salt;

        const newItemData = getNewItemData({
            item,
            config,
            salt,
            counter: config.counter,
            options,
            isContainer: Boolean(layout.subGrid),
        });
        let counter = newItemData.counter;

        const newIdData = getNewId({config, salt, counter, excludeIds: newItemData.excludeIds});
        counter = newIdData.counter;

        const newItem = {...item, id: newIdData.id, data: newItemData.data, namespace};
        const saveDefaultLayout = pick(layout, [
            'h',
            'w',
            'x',
            'y',
            'parent',
            'containerId',
            'subGrid',
        ]);

        const updateActions = {
            counter: {$set: counter},
            ...(options.useGlobalItems
                ? {globalItems: config.globalItems ? {$push: [newItem]} : {$set: [newItem]}}
                : {items: {$push: [newItem]}}),
        };

        if (options.updateLayout) {
            const byId = options.updateLayout.reduce<Record<string, ConfigLayout>>((memo, t) => {
                memo[t.i] = t;
                return memo;
            }, {});
            let newLayout;
            const newLayoutItem = {...saveDefaultLayout, i: newItem.id};

            if (options.reflowLayoutOptions) {
                newLayout = reflowLayout({
                    newLayoutItem,
                    layout: config.layout.map((t) => ({...t, ...(byId[t.i] || {})})),
                    reflowLayoutOptions: options.reflowLayoutOptions,
                });
            } else {
                newLayout = [
                    ...config.layout.map((t) => ({...t, ...(byId[t.i] || {})})),
                    {...saveDefaultLayout, i: newItem.id},
                ];
            }

            return update(config, {
                ...updateActions,
                layout: {$set: newLayout},
            });
        } else if (isFinite(layout.y)) {
            let newLayout;
            const newLayoutItem = {...saveDefaultLayout, i: newItem.id};

            if (options.reflowLayoutOptions) {
                newLayout = reflowLayout({
                    newLayoutItem,
                    layout: config.layout,
                    reflowLayoutOptions: options.reflowLayoutOptions,
                });
            } else {
                newLayout = [...config.layout, newLayoutItem];
            }

            return update(config, {
                ...updateActions,
                layout: {$set: newLayout},
            });
        } else {
            const layoutY = bottom(config.layout);
            const newLayoutItem = {...saveDefaultLayout, y: layoutY, i: newItem.id};

            return update(config, {
                ...updateActions,
                layout: {$push: [newLayoutItem]},
            });
        }
    }

    static editItem({
        item,
        namespace = DEFAULT_NAMESPACE,
        config,
        options = {},
    }: {
        item: ConfigItem;
        namespace: string;
        config: Config;
        options?: SetItemOptions;
    }) {
        const globalItemIndex = config.globalItems
            ? config.globalItems.findIndex(({id}) => item.id === id)
            : -1;
        const itemIndex = config.items.findIndex(({id}) => item.id === id);

        const shouldBeGlobalItem = options.useGlobalItems;
        const isCurrentlyInGlobalItems = globalItemIndex !== -1;
        const isCurrentlyInItems = itemIndex !== -1;

        const {counter, data} = getNewItemData({
            item,
            config,
            salt: config.salt,
            counter: config.counter,
            options,
            isContainer: config.layout.some(({i, subGrid}) => i === item.id && subGrid),
        });

        const updatedItem = {...item, data, namespace};

        // Determine if we need to move the item between arrays
        if (shouldBeGlobalItem && isCurrentlyInItems) {
            // Move from items to globalItems
            return update(config, {
                items: {$splice: [[itemIndex, 1]]},
                globalItems: config.globalItems ? {$push: [updatedItem]} : {$set: [updatedItem]},
                counter: {$set: counter},
            });
        } else if (!shouldBeGlobalItem && isCurrentlyInGlobalItems) {
            // Move from globalItems to items
            return update(config, {
                globalItems: {$splice: [[globalItemIndex, 1]]},
                items: {$push: [updatedItem]},
                counter: {$set: counter},
            });
        } else {
            // Update in current location
            const updateAction = isCurrentlyInGlobalItems
                ? {globalItems: {[globalItemIndex]: {$set: updatedItem}}}
                : {items: {[itemIndex]: {$set: updatedItem}}};

            return update(config, {
                ...updateAction,
                counter: {$set: counter},
            });
        }
    }

    static removeItem({id, config, itemsStateAndParams = {}}: RemoveItemArg) {
        if (getCurrentVersion(itemsStateAndParams) === 1) {
            return removeItemVersion1({id, config, itemsStateAndParams});
        }
        const globalItemIndex = config.globalItems
            ? config.globalItems.findIndex((item) => item.id === id)
            : -1;
        const itemIndex = config.items.findIndex((item) => item.id === id);
        const item = config.items[itemIndex] || config.globalItems?.[globalItemIndex];

        const isContainer = config.layout.some(({i, subGrid}) => i === id && subGrid);
        const itemIds = getItemIds(item, isContainer);
        const connections = config.connections.filter(
            ({from, to}) => !itemIds.includes(from) && !itemIds.includes(to),
        );

        const updateAction: {[key: string]: Spec<ConfigItem[], never>} =
            globalItemIndex === -1
                ? {
                      items: {
                          $splice: [[itemIndex, 1]],
                      },
                  }
                : {globalItems: {$splice: [[globalItemIndex, 1]]}};

        return {
            config: update(config, {
                layout: {
                    $set: config.layout.filter((entry) => entry.i !== id),
                },
                connections: {
                    $set: connections,
                },
                ...updateAction,
            }),
            itemsStateAndParams: update(itemsStateAndParams, {
                $unset: [id],
                [META_KEY]: {
                    $set: deleteFromQueue({
                        id,
                        itemsStateAndParams,
                        config,
                    }),
                },
            }),
        };
    }

    static updateLayout({layout, config}: {layout: ConfigLayout[]; config: Config}) {
        return update(config, {
            layout: {
                $set: layout.map((item) => pick(item, CONFIG_LAYOUT_FIELDS)),
            },
        });
    }

    static changeStateAndParams({
        id: initiatorId,
        config,
        stateAndParams,
        itemsStateAndParams,
        options,
    }: ChangeStateAndParamsArg): ItemsStateAndParams {
        if (getCurrentVersion(itemsStateAndParams) === 1) {
            return changeStateAndParamsVersion1({
                id: initiatorId,
                config,
                stateAndParams,
                itemsStateAndParams,
            });
        }

        const action = options?.action;
        const hasState = 'state' in stateAndParams;
        const items = getAllConfigItems(config);
        const itemsIds = items.map(({id: itemId}) => itemId);
        const itemsStateAndParamsIds = Object.keys(omit(itemsStateAndParams, [META_KEY]));
        const unusedIds = itemsStateAndParamsIds.filter((id) => !itemsIds.includes(id));
        const initiatorItem = getInitiatorItem(items, initiatorId);
        const newTabId: string | undefined = stateAndParams.state?.tabId;
        const isTabSwitched = isItemWithTabs(initiatorItem) && Boolean(newTabId);
        const currentMeta = getItemsStateAndParamsMeta(itemsStateAndParams);
        const groupItemIds = options?.groupItemIds;

        if (action === 'removeItem') {
            return update(itemsStateAndParams, {
                $unset: [...unusedIds, initiatorId],
                [META_KEY]: {
                    $set: currentMeta
                        ? deleteFromQueue({
                              id: initiatorId,
                              itemsStateAndParams,
                              config,
                          })
                        : getInitialItemsStateAndParamsMeta(),
                },
            });
        }

        if (isItemWithGroup(initiatorItem) && groupItemIds) {
            return changeGroupParams({
                initiatorId,
                initiatorItem,
                groupItemIds,
                itemsStateAndParams,
                stateAndParams,
                config,
                unusedIds,
            });
        }

        if ('params' in stateAndParams) {
            const changedParams = getChangedParams({
                initiatorItem,
                stateAndParams,
                itemsStateAndParams,
            });

            const tabId: string | undefined = isItemWithTabs(initiatorItem)
                ? newTabId || resolveItemInnerId({item: initiatorItem, itemsStateAndParams})
                : undefined;
            const meta = addToQueue({
                id: initiatorId,
                tabId,
                config,
                itemsStateAndParams,
            });
            const entries: Record<string, ItemStateAndParams & Partial<StateAndParamsMetaData>> =
                itemsStateAndParams;
            let commandUpdateParams: string = entries[initiatorId]?.params ? '$merge' : '$set';
            if (isTabSwitched || action === 'setParams') {
                commandUpdateParams = '$set';
            }

            const params = {[commandUpdateParams]: changedParams};
            const obj = {
                $unset: unusedIds,
                [initiatorId]: {
                    $auto: hasState ? {params, state: {$set: stateAndParams.state}} : {params},
                },
                [META_KEY]: {$set: meta},
            };
            return update(itemsStateAndParams, obj);
        } else if (hasState) {
            let metaSpec: Spec<ItemsStateAndParams> = {};
            if (currentMeta && isTabSwitched) {
                metaSpec = {
                    [META_KEY]: {
                        $set: deleteFromQueue({
                            id: initiatorId,
                            itemsStateAndParams,
                            config,
                        }),
                    },
                };
            }
            const state = {$set: stateAndParams.state};
            return update(itemsStateAndParams, {
                $unset: unusedIds,
                [initiatorId]: {
                    $auto: isTabSwitched ? {state, $unset: ['params']} : {state},
                },
                ...(currentMeta
                    ? metaSpec
                    : {[META_KEY]: {$set: getInitialItemsStateAndParamsMeta()}}),
            });
        } else {
            const cleanup = {$unset: unusedIds};
            return update(
                itemsStateAndParams,
                currentMeta
                    ? cleanup
                    : {
                          ...cleanup,
                          [META_KEY]: {$set: getInitialItemsStateAndParamsMeta()},
                      },
            );
        }
    }
}
