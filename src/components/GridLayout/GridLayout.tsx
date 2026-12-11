import React from 'react';

import isEqual from 'lodash/isEqual';
import isFunction from 'lodash/isFunction';
import isObject from 'lodash/isObject';
import isString from 'lodash/isString';
import type {DragOverEvent} from 'react-grid-layout';

import type {PluginRef, PluginWidgetProps, ReactGridLayoutProps} from 'src/typings';

import {COMPACT_TYPE_HORIZONTAL_NOWRAP, DEFAULT_GROUP, TEMPORARY_ITEM_ID} from '../../constants';
import type {DashKitContextValue} from '../../context';
import {DashKitContext} from '../../context';
import type {ConfigItem, ConfigLayout, DraggedOverItem} from '../../shared';
import {resolveLayoutGroup} from '../../utils';
import type {RegisterManagerPluginLayout} from '../../utils/register-manager';
import GridItem from '../GridItem/GridItem';
import {
    hasNestedLayout,
    projectLayoutRow,
    resolveLayout,
    validateLayout,
} from '../GridStack/document';
import {convertPaletteDropSize, getGridGeometry} from '../GridStack/geometry';
import {getGridProperties, validateNestedLayout} from '../GridStack/grid-properties';

import {GroupLayout} from './GroupLayout';
import type {
    CurrentDraggingElement,
    GridLayoutProps,
    GridLayoutState,
    GroupCallbacks,
    LayoutAndPropsByGroup,
    ManipulationCallbackArgs,
    MemoGroupLayout,
    ReloadItemsOptions,
} from './types';
import {getEventPosition} from './utils';

const getLayoutOwner = (item: ConfigLayout) => item.containerId || resolveLayoutGroup(item);

const hasPluginId = (value: PluginRef): value is {props: {id: string}} => {
    return (
        value !== null &&
        'props' in value &&
        isObject(value.props) &&
        !isFunction(value.props) &&
        'id' in value.props &&
        !isObject(value.props.id) &&
        isString(value.props.id)
    );
};

export default class GridLayout extends React.PureComponent<GridLayoutProps, GridLayoutState> {
    static contextType = DashKitContext;
    context!: DashKitContextValue;

    private _pluginsRefs = new Map<string, PluginRef>();
    private nestedDocument?: {layout: ConfigLayout[]; value?: ReturnType<typeof resolveLayout>};

    private _memoForwardedPluginRef = new Map<string, (pluginRef: PluginRef) => void>();
    private _memoGroupsProps: Record<string, Partial<ReactGridLayoutProps>> = Object.create(null);
    private _memoGroupsLayouts: Record<string, MemoGroupLayout> = Object.create(null);
    private _memoCallbacksForGroups: Record<string, GroupCallbacks> = Object.create(null);
    private _memoGroupsItems: Record<string, ConfigItem[]> = Object.create(null);

    private _sharedDragRef: React.MutableRefObject<{
        isDragging: boolean;
        sourceGroup: string | null;
        touchIdentifier?: number;
    }> = {current: {isDragging: false, sourceGroup: null}};
    private _sharedDragPositionRef: React.MutableRefObject<{
        offsetX: number;
        offsetY: number;
    } | null> = {current: null};
    private _groupResetRegistryRef: React.MutableRefObject<Map<string, () => void>> = {
        current: new Map(),
    };

    private _timeout?: NodeJS.Timeout;
    private _lastReloadAt?: number;
    private _parendDragNode: HTMLElement | null = null;

    constructor(props: GridLayoutProps, context: DashKitContextValue) {
        super(props, context);
        this.state = {
            layoutRestoreRevision: 0,
            isDragging: false,
            isDraggedOut: false,
            isPageHidden: false,
            currentDraggingElement: null,
            draggedOverGroup: null,
        };
    }

    componentDidMount() {
        this.reloadItems();
        document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    componentDidUpdate() {
        const itemIds = new Set(this.context.configItems.map(({id}) => id));
        for (const id of this._memoForwardedPluginRef.keys()) {
            if (!itemIds.has(id)) {
                this._memoForwardedPluginRef.delete(id);
                this._pluginsRefs.delete(id);
            }
        }
        clearTimeout(this._timeout);
        this.reloadItems();
    }

    componentWillUnmount() {
        clearTimeout(this._timeout);
        document.removeEventListener('visibilitychange', this.onVisibilityChange);

        this._memoCallbacksForGroups = {};
        this._memoGroupsProps = {};
        this._memoGroupsLayouts = {};
        this._memoGroupsItems = {};
        this._memoForwardedPluginRef.clear();
        this._pluginsRefs.clear();
    }

    onVisibilityChange = () => {
        this.setState({
            isPageHidden: document.hidden,
        });
    };

    adjustWidgetLayout: PluginWidgetProps['adjustWidgetLayout'] = ({
        widgetId,
        needSetDefault,
        adjustedWidgetLayout,
    }) => {
        const {layout, memorizeOriginalLayout, revertToOriginalLayout} = this.context;

        if (needSetDefault) {
            revertToOriginalLayout(widgetId);
            return;
        }

        if (!adjustedWidgetLayout) {
            return;
        }

        const entry = layout.find(({i}) => i === widgetId);
        if (!entry) {
            return;
        }

        let adjusted = adjustedWidgetLayout;
        if (entry.containerId) {
            const maxRows = this._memoGroupsProps[entry.containerId]?.maxRows ?? Infinity;
            const remaining = maxRows - entry.y;
            if (remaining <= 0) {
                return;
            }

            const {h, minH, maxH} = adjusted;
            if (Math.max(h, minH ?? 0, maxH ?? 0) > remaining) {
                adjusted = {
                    ...adjusted,
                    h: Math.min(h, remaining),
                    ...(minH !== undefined && {minH: Math.min(minH, remaining)}),
                    ...(maxH !== undefined && {maxH: Math.min(maxH, remaining)}),
                };
                if (this.context.adjustedLayoutIds.includes(widgetId) && isEqual(entry, adjusted)) {
                    return;
                }
            }
        }

        memorizeOriginalLayout(widgetId, {...entry}, adjusted);
    };

    get pluginsRefs(): PluginRef[] {
        return this.context.configItems.map(({id}) => this._pluginsRefs.get(id) ?? null);
    }

    getItemsMeta = () => {
        const {getItemsMeta} = this.context;
        return getItemsMeta(this.pluginsRefs);
    };

    getActiveLayout(): ConfigLayout[] {
        const {layout, temporaryLayout} = this.context;

        return temporaryLayout?.data || layout;
    }

    getMemoGroupLayout(group: string, layout: ConfigLayout[]): MemoGroupLayout {
        // fastest possible way to match json
        const key = JSON.stringify(layout);

        if (this._memoGroupsLayouts[group]) {
            if (this._memoGroupsLayouts[group].key === key) {
                return this._memoGroupsLayouts[group];
            } else {
                this._memoGroupsLayouts[group].key = key;
                this._memoGroupsLayouts[group].layout = layout;
            }
        } else {
            this._memoGroupsLayouts[group] = {
                key,
                layout,
            };
        }

        return this._memoGroupsLayouts[group];
    }

    getMemoGroupCallbacks(group: string): GroupCallbacks {
        if (!this._memoCallbacksForGroups[group]) {
            const onDragStart = this._onDragStart.bind(this, group);
            const onDrag = this._onDrag.bind(this, group);
            const onDragStop = this._onDragStop.bind(this, group);

            const onResizeStart = this._onResizeStart.bind(this, group);
            const onResize = this._onResize.bind(this, group);
            const onResizeStop = this._onResizeStop.bind(this, group);

            const onDrop = this._onDrop.bind(this, group);
            const onDropDragOver = this._onDropDragOver.bind(this, group);
            const onDragTargetRestore = this._onTargetRestore.bind(this);

            this._memoCallbacksForGroups[group] = {
                onDragStart,
                onDrag,
                onDragStop,
                onResizeStart,
                onResize,
                onResizeStop,
                onDrop,
                onDropDragOver,
                onDragTargetRestore,
            };
        }

        return this._memoCallbacksForGroups[group];
    }

    getMemoGroupItems(group: string, nextItems: ConfigItem[]): ConfigItem[] {
        const prev = this._memoGroupsItems[group];
        if (
            prev &&
            prev.length === nextItems.length &&
            prev.every((item, i) => item === nextItems[i])
        ) {
            return prev;
        }
        this._memoGroupsItems[group] = nextItems;
        return nextItems;
    }

    getMemoGroupProps = (
        group: string,
        renderLayout: ConfigLayout[],
        nextProperties: Partial<ReactGridLayoutProps>,
    ) => {
        // Return stable ref to prevent useMemo invalidation when properties are shallowly equal.
        const prevProperties = this._memoGroupsProps[group];
        // SAFETY: The keys are enumerated from the supplied grid properties.
        const keysNext = Object.keys(nextProperties) as Array<keyof ReactGridLayoutProps>;
        const stableProperties =
            prevProperties &&
            Object.keys(prevProperties).length === keysNext.length &&
            keysNext.every((k) => prevProperties[k] === nextProperties[k])
                ? prevProperties
                : nextProperties;

        // Needed for _onDropDragOver
        this._memoGroupsProps[group] = stableProperties;

        return {
            layout: this.getMemoGroupLayout(group, renderLayout).layout,
            callbacks: this.getMemoGroupCallbacks(group),
            stableProperties,
        };
    };

    getLayoutAndPropsByGroup = (group: string): LayoutAndPropsByGroup => {
        return {
            properties: this._memoGroupsProps[group],
            layout: this._memoGroupsLayouts[group].layout,
        };
    };

    getMemoForwardRefCallback = (id: string) => {
        let callback = this._memoForwardedPluginRef.get(id);
        if (!callback) {
            callback = (pluginRef: PluginRef) => {
                if (pluginRef) {
                    this._pluginsRefs.set(id, pluginRef);
                } else {
                    this._pluginsRefs.delete(id);
                }
            };
            this._memoForwardedPluginRef.set(id, callback);
        }

        return callback;
    };

    mergeGroupsLayout(
        group: string,
        newLayout: ConfigLayout[],
        temporaryItem?: ConfigLayout,
    ): ConfigLayout[] {
        const renderLayout = this.getActiveLayout();
        const itemsByGroup = renderLayout.reduce<Record<string, ConfigLayout>>(
            (memo, item) => {
                memo[item.i] = item;
                return memo;
            },
            temporaryItem ? {[temporaryItem.i]: temporaryItem} : {},
        );

        const newItemsLayoutById = newLayout.reduce<Record<string, ConfigLayout>>((memo, item) => {
            const saved = itemsByGroup[item.i];
            memo[item.i] = saved ? {...saved, ...item} : {...item};
            return memo;
        }, {});

        return renderLayout.map((currentItem) => {
            if (getLayoutOwner(currentItem) === group) {
                return newItemsLayoutById[currentItem.i] ?? currentItem;
            }

            return currentItem;
        });
    }

    reloadItems(options?: ReloadItemsOptions) {
        const {targetIds, force} = options || {};

        const {
            editMode,
            settings: {autoupdateInterval, silentLoading} = {},
            reloadItems,
        } = this.context;

        const {isPageHidden} = this.state;

        const autoupdateIntervalMs = Number(autoupdateInterval) * 1000;

        const targetPlugins = targetIds
            ? this.pluginsRefs.filter(
                  (plugin) => hasPluginId(plugin) && targetIds.includes(plugin.props.id),
              )
            : this.pluginsRefs;

        if (autoupdateIntervalMs) {
            const timeSinceLastReload = new Date().getTime() - (this._lastReloadAt || 0);
            const reloadIntervalRemains = autoupdateIntervalMs - timeSinceLastReload;

            if (force || (!isPageHidden && !editMode && reloadIntervalRemains <= 0)) {
                this._lastReloadAt = new Date().getTime();
                reloadItems(targetPlugins, {silentLoading: Boolean(silentLoading), noVeil: true});
            }

            this._timeout = setTimeout(
                () => this.reloadItems(),
                reloadIntervalRemains <= 0 ? autoupdateIntervalMs : reloadIntervalRemains,
            );
        } else if (force) {
            reloadItems(targetPlugins, {silentLoading: Boolean(silentLoading), noVeil: true});
        }
    }

    prepareDefaultArguments(
        group: string,
        layout: ConfigLayout[],
        oldItem: ConfigLayout,
        newItem: ConfigLayout,
        placeholder: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ): ManipulationCallbackArgs {
        const document = this.getNestedDocument(this.getActiveLayout());
        if (document) {
            const root = document.containers.find(({id}) => id === group);
            const savedById = new Map(this.context.layout.map((entry) => [entry.i, entry]));
            const project = (entry: ConfigLayout) =>
                this.placeInGroup(savedById.get(entry.i) ?? entry, entry, group);

            return {
                group: root ? root.parent || DEFAULT_GROUP : group,
                layout: layout.map(project),
                oldItem: project(oldItem),
                newItem: project(newItem),
                placeholder: placeholder && project(placeholder),
                e,
                element,
            };
        }

        return {
            group,
            layout,
            oldItem,
            newItem,
            placeholder,
            e,
            element,
        };
    }

    updateDraggingElementState(
        group: string,
        layoutItem: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ) {
        let currentDraggingElement: CurrentDraggingElement | null =
            this.state.currentDraggingElement;

        if (!currentDraggingElement) {
            const {temporaryLayout} = this.context;
            const layoutId = layoutItem.i;

            const item = temporaryLayout
                ? temporaryLayout.dragProps
                : this.context.configItems.find(({id}) => id === layoutId);

            if (!item) {
                return;
            }

            // SAFETY: React Grid Layout may send a React mouse event containing the original MouseEvent.
            let {offsetX, offsetY} =
                (e as MouseEvent & {nativeEvent?: MouseEvent}).nativeEvent || {};
            if (offsetX === undefined || offsetY === undefined) {
                const gridRect = element.getBoundingClientRect();
                const position = getEventPosition(e, this._sharedDragRef.current.touchIdentifier);
                if (!position) {
                    return;
                }
                const {clientX, clientY} = position;

                offsetX = clientX - gridRect.left;
                offsetY = clientY - gridRect.top;
            }

            currentDraggingElement = {
                group,
                layoutItem,
                item,
                cursorPosition: {offsetX, offsetY},
            };

            // Update imperatively so DragOverLayout reads fresh cursor offset without re-render.
            this._sharedDragPositionRef.current = {offsetX, offsetY};
        }

        this.setState({currentDraggingElement, draggedOverGroup: group});
    }

    _initDragCoordinatesWatcher(element: HTMLElement) {
        if (!this._parendDragNode) {
            this._parendDragNode = element.parentElement;
            this.setState({isDraggedOut: false});
        }
    }

    // When element is going back and prointer-event: none is removed mouse enter event is not fired
    // So to trigger it we are forcing this event by adding transparent block under the mouse
    _forceCursorCapture(
        parentElement: HTMLElement,
        position: {top: number; left: number},
        parentRect: DOMRect,
    ) {
        const block = document.createElement('div');
        block.classList.add('react-grid-focus-capture');

        const blockSize = 44;
        const offset = blockSize / 2;

        // Keeping elemnt inside current grid
        const top = Math.min(Math.max(position.top - offset, 0), parentRect.height - blockSize);
        const left = Math.min(Math.max(position.left - offset, 0), parentRect.width - blockSize);

        block.style.width = `${blockSize}px`;
        block.style.height = `${blockSize}px`;
        block.style.top = `${top}px`;
        block.style.left = `${left}px`;

        parentElement.appendChild(block);

        setTimeout(() => {
            block.remove();
        }, 100);
    }

    _updateDragCoordinates(e: MouseEvent) {
        const parent = this._parendDragNode;

        if (!parent) {
            return;
        }

        const parentRect = parent.getBoundingClientRect();
        const position = getEventPosition(e, this._sharedDragRef.current.touchIdentifier);
        if (!position) {
            return;
        }
        const {clientX, clientY} = position;

        let isDraggedOut = this.state.isDraggedOut;
        if (
            clientX < parentRect.left ||
            clientX > parentRect.right ||
            clientY < parentRect.top ||
            clientY > parentRect.bottom
        ) {
            isDraggedOut = true;
        } else {
            isDraggedOut = false;
        }

        if (isDraggedOut !== this.state.isDraggedOut) {
            this.setState({isDraggedOut});

            if (!isDraggedOut) {
                this._forceCursorCapture(
                    parent,
                    {
                        top: clientY - parentRect.top,
                        left: clientX - parentRect.left,
                    },
                    parentRect,
                );
            }
        }
    }

    _resetDragWatcher() {
        this._parendDragNode = null;
        this.setState({isDraggedOut: false});
    }

    _onDragStart(
        group: string,
        _newLayout: ConfigLayout[],
        layoutItem: ConfigLayout,
        _newItem: ConfigLayout,
        _placeholder: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ) {
        this.context.onDragStart?.call(
            this,
            this.prepareDefaultArguments(
                group,
                _newLayout,
                layoutItem,
                _newItem,
                _placeholder,
                e,
                element,
            ),
        );

        if (this.context.dragOverPlugin) {
            this.setState({isDragging: true});
        } else {
            if (!this._sharedDragRef.current.isDragging) {
                const position = getEventPosition(e);
                if (!position) {
                    return;
                }
                this._sharedDragRef.current = {
                    isDragging: true,
                    sourceGroup: group,
                    touchIdentifier: 'identifier' in position ? position.identifier : undefined,
                };
            }
            this._initDragCoordinatesWatcher(element);
            this.updateDraggingElementState(group, layoutItem, e, element);
            this.setState({isDragging: true});
        }
    }

    _onDrag(
        group: string,
        layout: ConfigLayout[],
        oldItem: ConfigLayout,
        newItem: ConfigLayout,
        placeholder: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ) {
        if (!this.context.dragOverPlugin) {
            this._updateDragCoordinates(e);
        }

        this.context.onDrag?.call(
            this,
            this.prepareDefaultArguments(group, layout, oldItem, newItem, placeholder, e, element),
        );
    }

    _onDragStop(
        group: string,
        layout: ConfigLayout[],
        oldItem: ConfigLayout,
        newItem: ConfigLayout,
        placeholder: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ) {
        this._resetDragWatcher();

        this._onStop(group, layout);

        this.context.onDragStop?.call(
            this,
            this.prepareDefaultArguments(group, layout, oldItem, newItem, placeholder, e, element),
        );
    }

    _onResizeStart(
        group: string,
        layout: ConfigLayout[],
        oldItem: ConfigLayout,
        newItem: ConfigLayout,
        placeholder: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ) {
        this.setState({
            isDragging: true,
        });

        this.context.onResizeStart?.call(
            this,
            this.prepareDefaultArguments(group, layout, oldItem, newItem, placeholder, e, element),
        );
    }

    _onResize(
        group: string,
        layout: ConfigLayout[],
        oldItem: ConfigLayout,
        newItem: ConfigLayout,
        placeholder: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ) {
        this.context.onResize?.call(
            this,
            this.prepareDefaultArguments(group, layout, oldItem, newItem, placeholder, e, element),
        );
    }

    _onResizeStop(
        group: string,
        layout: ConfigLayout[],
        oldItem: ConfigLayout,
        newItem: ConfigLayout,
        placeholder: ConfigLayout,
        e: MouseEvent,
        element: HTMLElement,
    ) {
        this._onStop(group, layout);

        this.context.onResizeStop?.call(
            this,
            this.prepareDefaultArguments(group, layout, oldItem, newItem, placeholder, e, element),
        );
    }

    _onTargetRestore() {
        if (this.context.temporaryLayout) {
            return;
        }

        const {currentDraggingElement} = this.state;

        if (currentDraggingElement) {
            this.setState({
                draggedOverGroup: currentDraggingElement.group,
            });
        }
    }

    _onStop = (group: string, newLayout: ConfigLayout[]) => {
        const {onDrop, temporaryLayout} = this.context;
        const {draggedOverGroup, currentDraggingElement} = this.state;

        if (
            currentDraggingElement &&
            draggedOverGroup !== null &&
            draggedOverGroup !== currentDraggingElement.group
        ) {
            // Skipping layout update when change event called for source grid
            // and waiting _onDrop
            return;
        }

        const groupedLayout = this.mergeGroupsLayout(group, newLayout);

        this._clearSharedDragState();
        this.setState({
            isDragging: false,
            currentDraggingElement: null,
            draggedOverGroup: null,
        });

        if (temporaryLayout) {
            const temporaryItem = groupedLayout.find(({i}) => i === TEMPORARY_ITEM_ID);
            if (onDrop && temporaryItem) {
                onDrop(groupedLayout, temporaryItem);
            }
        } else {
            this.saveLayout(groupedLayout);
        }
    };

    _onSharedDrop = (targetGroup: string, newLayout: ConfigLayout[], tempItem: ConfigLayout) => {
        const {currentDraggingElement} = this.state;

        if (!currentDraggingElement) {
            return;
        }

        const sourceLayoutItem = currentDraggingElement.layoutItem;

        const groupedLayout = this.mergeGroupsLayout(targetGroup, newLayout, tempItem).map(
            (item) => {
                if (item.i === sourceLayoutItem.i) {
                    return this.placeInGroup(sourceLayoutItem, tempItem, targetGroup);
                }

                return item;
            },
        );

        this._clearSharedDragState();
        this.setState({
            isDragging: false,
            currentDraggingElement: null,
            draggedOverGroup: null,
        });

        // TODO temporaryLayout
        this.saveLayout(groupedLayout);
    };

    _onExternalDrop = (
        group: string,
        newLayout: ConfigLayout[],
        item: ConfigLayout,
        e: MouseEvent,
    ) => {
        const {onDrop} = this.context;

        const placed = this.placeInGroup(item, item, group);
        const groupedLayout = this.mergeGroupsLayout(group, newLayout, placed);
        this._sharedDragRef.current = {isDragging: false, sourceGroup: null};
        this.setState({isDragging: false});

        onDrop?.(groupedLayout, placed, e);
    };

    _onDrop = (
        group: string,
        newLayout: ConfigLayout[],
        item: ConfigLayout | undefined,
        e: MouseEvent,
    ): void | false => {
        if (!item || !this.context.editMode) {
            return false;
        }

        const {draggedOverGroup, currentDraggingElement} = this.state;
        if (currentDraggingElement && draggedOverGroup === group) {
            this._onSharedDrop(group, newLayout, item);
        } else {
            this._onExternalDrop(group, newLayout, item, e);
        }
    };

    _onDropDragOver = (
        group: string,
        e: DragOverEvent,
    ): {w?: number; h?: number} | false | undefined => {
        const {editMode, dragOverPlugin, onDropDragOver, temporaryLayout} = this.context;
        const {currentDraggingElement} = this.state;

        // TODO If temporary item is trying to change group
        if (temporaryLayout && currentDraggingElement) {
            return false;
        }

        if (!editMode || (!dragOverPlugin && !currentDraggingElement)) {
            return false;
        }

        const {properties, layout} = this.getLayoutAndPropsByGroup(group);
        const resolved = this.getNestedDocument(this.getActiveLayout());
        const destination = resolved?.containers.find(({id}) => id === group);
        const root = destination ? destination.parent || DEFAULT_GROUP : group;

        if (currentDraggingElement) {
            const source = resolved?.rows.find(({i}) => i === currentDraggingElement.layoutItem.i);
            if (source?.subGrid && destination) {
                let parent: string | undefined = destination.id;
                while (parent) {
                    if (parent === source.i) {
                        return false;
                    }
                    const owner: string = parent;
                    parent = resolved?.containers.find(({id}) => id === owner)?.containerId;
                }
            }
            const {h, w, i} = currentDraggingElement.layoutItem;
            const {type} = currentDraggingElement.item;
            const sharedItem: DraggedOverItem = {
                h,
                w,
                i,
                type,
                parent: source ? source.parent || DEFAULT_GROUP : currentDraggingElement.group,
                ...(source?.containerId && {containerId: source.containerId}),
            };

            return onDropDragOver(
                e,
                root,
                properties,
                layout,
                sharedItem,
                undefined,
                destination?.id,
            );
        }

        if (dragOverPlugin) {
            const defaults = destination
                ? this.getNestedPaletteDropSize(e, root, properties, dragOverPlugin.defaultLayout)
                : undefined;
            if (destination && !defaults) {
                return false;
            }
            return onDropDragOver(
                e,
                root,
                properties,
                layout,
                undefined,
                defaults,
                destination?.id,
            );
        }

        return false;
    };

    _clearSharedDragState() {
        this._sharedDragRef.current = {isDragging: false, sourceGroup: null};
        this._sharedDragPositionRef.current = null;

        // Reset all group placeholders — covers the case where mouseup happens
        // in a gap between groups and no individual group's mouseUpHandler fires.
        this._groupResetRegistryRef.current.forEach((reset) => reset());
    }

    renderTemporaryPlaceholder(group: string, gridLayout: Partial<ReactGridLayoutProps>) {
        const {temporaryLayout, noOverlay, draggableHandleClassName} = this.context;

        if (!temporaryLayout || !temporaryLayout.dragProps) {
            return null;
        }

        const pending = temporaryLayout.data.at(-1);
        if (pending && hasNestedLayout(temporaryLayout.data) && getLayoutOwner(pending) !== group) {
            return null;
        }

        const id = TEMPORARY_ITEM_ID;
        const {type} = temporaryLayout.dragProps;
        // oxlint-disable-next-line anti-slop/require-safety-comment-for-type-assertion -- The legacy placeholder renderer receives an undefined namespace.
        const item = {id, type, data: {}} as ConfigItem;

        return (
            <GridItem
                key={id}
                id={id}
                item={item}
                layout={temporaryLayout.data}
                adjustWidgetLayout={this.adjustWidgetLayout}
                isDragging={this.state.isDragging}
                isPlaceholder={true}
                noOverlay={noOverlay}
                withCustomHandle={Boolean(draggableHandleClassName)}
                gridLayout={gridLayout}
            />
        );
    }

    renderGroup(
        group: string,
        renderLayout: ConfigLayout[],
        renderItems: ConfigItem[],
        groupGridProperties?: (props: ReactGridLayoutProps) => ReactGridLayoutProps,
        groupContents?: ReadonlyMap<string, React.ReactNode>,
    ) {
        const {registerManager} = this.context;
        const {currentDraggingElement, draggedOverGroup, isDragging, isDraggedOut} = this.state;

        const hasOwnGroupProperties = isFunction(groupGridProperties);
        const properties = hasOwnGroupProperties
            ? groupGridProperties({...registerManager.gridLayout})
            : registerManager.gridLayout;

        const {callbacks, layout, stableProperties} = this.getMemoGroupProps(
            group,
            renderLayout,
            properties,
        );

        const compactType: 'vertical' | 'horizontal' | null | undefined =
            stableProperties.compactType === COMPACT_TYPE_HORIZONTAL_NOWRAP
                ? 'horizontal'
                : stableProperties.compactType;

        const isDragCaptured = Boolean(
            currentDraggingElement &&
                group === currentDraggingElement.group &&
                draggedOverGroup !== null &&
                draggedOverGroup !== group,
        );
        const currentDraggingItemId =
            currentDraggingElement && 'id' in currentDraggingElement.item
                ? currentDraggingElement.item.id
                : null;

        // Non-source groups get stable false/null — memo skips re-render on drag move.
        const isSourceGroup = Boolean(currentDraggingElement?.group === group);
        const groupIsAnyDragging = isDragging && isSourceGroup;
        const groupCurrentDraggingItemId = isSourceGroup ? currentDraggingItemId : null;
        const groupIsAnyDraggedOut = isSourceGroup ? isDraggedOut : false;

        return (
            <GroupLayout
                key={`group_${group}`}
                group={group}
                renderItems={renderItems}
                groupContents={groupContents}
                layoutRestoreRevision={this.state.layoutRestoreRevision}
                properties={stableProperties}
                compactType={compactType}
                callbacks={callbacks}
                layout={layout}
                temporaryPlaceholder={this.renderTemporaryPlaceholder(group, stableProperties)}
                dragStateRef={this._sharedDragRef}
                sharedDragPositionRef={this._sharedDragPositionRef}
                groupResetRegistryRef={this._groupResetRegistryRef}
                isDragCaptured={isDragCaptured}
                isAnyDragging={groupIsAnyDragging}
                currentDraggingItemId={groupCurrentDraggingItemId}
                isAnyDraggedOut={groupIsAnyDraggedOut}
                adjustWidgetLayout={this.adjustWidgetLayout}
                getMemoForwardRefCallback={this.getMemoForwardRefCallback}
            />
        );
    }

    render() {
        const {config, groups, editMode, context} = this.context;

        const defaultRenderLayout: ConfigLayout[] = [];
        const defaultRenderItems: ConfigItem[] = [];
        const layoutMap: Record<string, string> = Object.create(null);

        const activeLayout = this.getActiveLayout();
        const groupedLayout = activeLayout.reduce<Record<string, ConfigLayout[]>>((memo, item) => {
            const owner = getLayoutOwner(item);
            if (owner === DEFAULT_GROUP) {
                defaultRenderLayout.push(item);
            } else {
                if (!memo[owner]) {
                    memo[owner] = [];
                }

                memo[owner].push(item);
                layoutMap[item.i] = owner;
            }

            return memo;
        }, Object.create(null));

        const itemsByGroup = this.context.configItems.reduce<Record<string, ConfigItem[]>>(
            (memo, item) => {
                const group = layoutMap[item.id];
                if (group) {
                    if (!memo[group]) {
                        memo[group] = [];
                    }
                    memo[group].push(item);
                } else {
                    defaultRenderItems.push(item);
                }

                return memo;
            },
            Object.create(null),
        );

        const document = this.getNestedDocument(activeLayout);
        const groupContents = document && new Map<string, React.ReactNode>();
        if (document && groupContents) {
            const containers = new Map(
                document.containers.map((container) => [container.id, container]),
            );
            const createContent = (id: string): React.ReactNode => {
                const known = groupContents.get(id);
                if (known) {
                    return known;
                }
                const container = containers.get(id);
                if (!container) {
                    return undefined;
                }
                const layout = groupedLayout[id] || [];
                const children = new Map<string, React.ReactNode>();
                for (const row of layout) {
                    if (row.subGrid) {
                        children.set(row.i, createContent(row.i));
                    }
                }
                const properties = getGridProperties(
                    `container:${id}`,
                    this.context.registerManager.gridLayout,
                    groups,
                    document.containers,
                );
                const content = (
                    <div
                        className="dashkit-rgl-subgrid"
                        style={{padding: container.padding.map((side) => `${side}px`).join(' ')}}
                    >
                        {this.renderGroup(
                            id,
                            layout,
                            itemsByGroup[id] || [],
                            () => ({
                                ...properties,
                                isDraggable: properties.isDraggable ?? editMode,
                                isResizable: properties.isResizable ?? editMode,
                                style: {height: '100%'},
                            }),
                            children,
                        )}
                    </div>
                );
                groupContents.set(id, content);
                return content;
            };
            for (const {id} of document.containers) {
                createContent(id);
            }
        }

        if (groups) {
            return groups.map((group) => {
                const id = group.id || DEFAULT_GROUP;

                let layout, items;

                if (id === DEFAULT_GROUP) {
                    layout = defaultRenderLayout;
                    items = defaultRenderItems;
                } else {
                    layout = groupedLayout[id] || [];
                    items = itemsByGroup[id] || [];
                }

                const stableItems = this.getMemoGroupItems(id, items);
                const element = this.renderGroup(
                    id,
                    layout,
                    stableItems,
                    group.gridProperties,
                    groupContents,
                );

                if (group.render) {
                    const zoneLayout = document
                        ? activeLayout.filter(
                              (_, index) => (document.rows[index].parent || DEFAULT_GROUP) === id,
                          )
                        : layout;
                    const zoneIds = document && new Set(zoneLayout.map(({i}) => i));
                    const groupContext = {
                        isMobile: false,
                        config,
                        editMode,
                        items: zoneIds
                            ? this.context.configItems.filter((item) => zoneIds.has(item.id))
                            : items,
                        layout: zoneLayout,
                        context,
                    };
                    return group.render(id, element, groupContext);
                }

                return element;
            });
        } else {
            const stableDefaultItems = this.getMemoGroupItems(DEFAULT_GROUP, defaultRenderItems);
            return this.renderGroup(
                DEFAULT_GROUP,
                defaultRenderLayout,
                stableDefaultItems,
                undefined,
                groupContents,
            );
        }
    }
    private getNestedPaletteDropSize(
        event: DragOverEvent,
        rootGroup: string,
        targetProperties: ReactGridLayoutProps,
        defaultLayout: RegisterManagerPluginLayout,
    ) {
        const targetGrid = event.currentTarget;
        if (!(targetGrid instanceof HTMLElement)) {
            return undefined;
        }
        let rootGrid = targetGrid;
        while (rootGrid.parentElement?.classList.contains('dashkit-rgl-subgrid')) {
            const parentGrid = rootGrid.parentElement.closest<HTMLElement>('.react-grid-layout');
            if (!parentGrid) {
                return undefined;
            }
            rootGrid = parentGrid;
        }
        const rootWidth = rootGrid.clientWidth;
        const targetWidth = targetGrid.clientWidth;
        if (!rootWidth || !targetWidth) {
            return undefined;
        }
        return convertPaletteDropSize(
            {...defaultLayout, ...this.context.dragProps?.layout},
            getGridGeometry(rootWidth, this.getLayoutAndPropsByGroup(rootGroup).properties),
            getGridGeometry(targetWidth, targetProperties),
        );
    }

    private getNestedDocument(layout: ConfigLayout[]) {
        if (this.nestedDocument?.layout !== layout) {
            this.nestedDocument = {
                layout,
                value: hasNestedLayout(layout) ? resolveLayout(layout) : undefined,
            };
        }
        return this.nestedDocument.value;
    }

    private saveLayout(layout: ConfigLayout[]) {
        const {groups, registerManager, layoutChange} = this.context;
        layoutChange(layout, (savedLayout) => {
            if (!hasNestedLayout(savedLayout)) {
                return true;
            }

            try {
                const document = validateLayout(savedLayout, groups);
                validateNestedLayout(document, registerManager.gridLayout, groups);
                return true;
            } catch {
                // Restore every owner affected by a rejected native gesture.
                this.setState(({layoutRestoreRevision}) => ({
                    layoutRestoreRevision: layoutRestoreRevision + 1,
                }));
                return false;
            }
        });
    }

    private placeInGroup(saved: ConfigLayout, geometry: ConfigLayout, group: string) {
        const {x, y, w, h} = geometry;
        const isContainer = this.context.layout.some(({i, subGrid}) => i === group && subGrid);
        return projectLayoutRow(saved, {
            x,
            y,
            w,
            h,
            ...(isContainer ? {containerId: group} : {parent: group}),
            ...(group === DEFAULT_GROUP && {parent: undefined}),
        });
    }
}
