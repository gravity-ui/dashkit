import React from 'react';

import groupBy from 'lodash/groupBy';
import isEqual from 'lodash/isEqual';
import isFunction from 'lodash/isFunction';
import {createPortal} from 'react-dom';
import ResizeObserverPolyfill from 'resize-observer-polyfill';

import {
    DEFAULT_GROUP,
    DRAGGABLE_CANCEL_CLASS_NAME,
    TEMPORARY_ITEM_ID,
} from '../../constants/common';
import {DashKitContext} from '../../context';
import type {DashKitContextValue} from '../../context';
import type {Config, ConfigItem, ConfigLayout} from '../../shared';
import type {ItemManipulationCallback, PluginRef, WidgetLayout} from '../../typings';
import GridItem from '../GridItem/GridItem';
import MobileLayout from '../MobileLayout/MobileLayout';

import {
    getContainerDescendants,
    getGridKey,
    getGroupId,
    projectLayoutDocument,
    projectLayoutRow,
    resolveLayout,
    validateConfig,
    validateGrid,
} from './document';
import {DashKitEngine} from './engine';
import {
    GridStackWidthError,
    getGridGeometry,
    getRestoredRootLayouts,
    validateGridStackGeometry,
    visibleGeometry,
} from './geometry';
import {getGridProperties, getGridStackMode, getLayoutPolicy} from './grid-properties';
import type {GridProperties} from './grid-properties';
import {requireValue} from './invariants';
import {DashKitNativeGrid} from './native-grid';
import {DDManager, GRIDSTACK_VERSION, GridStack} from './runtime';
import type {DDElementHost, GridItemHTMLElement, GridStackNode, GridStackOptions} from './runtime';

import './GridStack.scss';

interface Host {
    el: GridItemHTMLElement;
    content: HTMLElement;
    key: string;
    container?: boolean;
    lastRecord?: GridRecord;
    dragObserver?: MutationObserver;
}
interface GridRecord {
    grid: DashKitNativeGrid;
    engine: DashKitEngine;
    wrapper: HTMLElement;
    root: HTMLElement;
    properties: GridProperties;
    geometry: ReturnType<typeof getGridGeometry>;
    parent?: string;
    containerId?: string;
}
interface Gesture {
    id: string;
    resize: boolean;
    oldItem: WidgetLayout;
    event: Event;
    element: GridItemHTMLElement;
    sourceKey: string;
    width: number;
    height: number;
    initialLayout: ConfigLayout[];
    cancelled?: boolean;
}

// Adopted HTML elements can keep the prototype of the window where they were created.
const isHtmlElement = (element: Element | null): element is HTMLElement =>
    element?.namespaceURI === 'http://www.w3.org/1999/xhtml';

const position = (id: string, node: Pick<GridStackNode, 'x' | 'y' | 'w' | 'h'>): ConfigLayout => ({
    i: id,
    x: requireValue(node.x, 'node.x'),
    y: requireValue(node.y, 'node.y'),
    w: requireValue(node.w, 'node.w'),
    h: requireValue(node.h, 'node.h'),
});

const hasInvertedConstraints = ({minW = 1, maxW, minH = 1, maxH}: Partial<WidgetLayout>) =>
    (maxW !== undefined && minW > maxW) || (maxH !== undefined && minH > maxH);

const gridDepth = ({grid}: GridRecord) => {
    let depth = 0;
    for (let parent = grid.parentGridNode; parent; parent = parent.grid?.parentGridNode) {
        depth++;
    }
    return depth;
};

const reflowAutoheight = (
    engine: DashKitEngine,
    ids: Set<string>,
    savedOrder?: ReadonlyMap<string, number>,
) => {
    const adjusted = engine.nodes.filter((node) =>
        ids.has(requireValue(node.id, 'autoheight widget id')),
    );
    if (!adjusted.length) {
        return true;
    }
    adjusted.sort((a, b) => a.y - b.y || a.x - b.x).forEach((node) => engine._fixCollisions(node));
    engine._packNodes(savedOrder);
    return (
        (!engine.maxRow || engine.getRow() <= engine.maxRow) &&
        !engine.nodes.some((node) => engine.collide(node))
    );
};

class GridStackCanvas extends React.PureComponent {
    static contextType = DashKitContext;
    declare context: DashKitContextValue;
    private roots = new Map<string, HTMLElement>();
    private grids = new Map<string, GridRecord>();
    private hosts = new Map<string, Host>();
    private plugins = new Map<string, PluginRef>();
    private autoHeightItems = new Set<string>();
    private pluginCallbacks = new Map<string, (value: PluginRef) => void>();
    private autoheightWidgets = new Set<string>();
    private observer?: ResizeObserver;
    private resizedDuringGesture = false;
    private syncing = false;
    private appliedContext?: DashKitContextValue;
    private active?: Gesture;
    private starting = false;
    private preview?: ConfigItem;
    private palettePosition?: ConfigLayout;
    private nativeLayout?: {rows: ConfigLayout[]; affected: Set<string>};
    private finishQueued = false;
    private timer?: ReturnType<typeof setTimeout>;
    private lastReload = 0;
    private mounted = false;
    private rootsSyncQueued = false;
    private resolvedRevision?: {layout: ConfigLayout[]; value: ReturnType<typeof resolveLayout>};

    componentDidMount() {
        this.mounted = true;
        const Observer = isFunction(globalThis.ResizeObserver)
            ? globalThis.ResizeObserver
            : ResizeObserverPolyfill;
        this.observer = new Observer((entries) => {
            if (
                ![...this.grids.values()].some(
                    (record) =>
                        entries.some(({target}) => target === record.wrapper) &&
                        this.gridSizeChanged(record),
                )
            ) {
                return;
            }
            if (this.active) {
                this.resizedDuringGesture = true;
            } else if (!this.preview) {
                this.sync();
            }
        });
        this.sync();
        this.reloadItems();
        document.addEventListener('visibilitychange', this.onVisibilityChange);
        window.addEventListener('dragend', this.clearPreview);
        window.addEventListener('mouseup', this.preparePointerStop, true);
        window.addEventListener('mouseup', this.finishPointer);
        window.addEventListener('touchend', this.preparePointerStop, true);
        window.addEventListener('touchend', this.finishPointer);
        window.addEventListener('mousemove', this.refreshGestureScale, true);
        window.addEventListener('mousemove', this.notifyDrag);
        window.addEventListener('touchmove', this.refreshGestureScale, {
            capture: true,
            passive: true,
        });
    }
    componentDidUpdate() {
        if (
            this.active &&
            this.appliedContext?.externalLayoutRevision !== this.context.externalLayoutRevision
        ) {
            const active = this.active;
            active.cancelled = true;
            // GridStack resumes native start after the public callback; keep its DD alive until then.
            if (this.starting) {
                Promise.resolve().then(() => this.cancelGesture(active));
            } else {
                this.cancelGesture(active);
            }
        }
        if (!this.active && (this.appliedContext !== this.context || this.resizedDuringGesture)) {
            const previous = this.appliedContext;
            const nativeLayout = this.nativeLayout;
            const acknowledged = nativeLayout && isEqual(nativeLayout.rows, this.context.layout);
            const resized = this.resizedDuringGesture;
            this.nativeLayout = undefined;
            this.resizedDuringGesture = false;
            if (
                previous &&
                !resized &&
                previous.externalLayoutRevision === this.context.externalLayoutRevision &&
                previous.temporaryLayout === this.context.temporaryLayout &&
                previous.dragProps === this.context.dragProps &&
                previous.dragOverPlugin === this.context.dragOverPlugin &&
                previous.editMode === this.context.editMode &&
                previous.groups === this.context.groups &&
                previous.draggableHandleClassName === this.context.draggableHandleClassName &&
                ((this.preview &&
                    previous.config === this.context.config &&
                    previous.layout === this.context.layout) ||
                    (!this.preview &&
                        previous.configItems === this.context.configItems &&
                        isEqual(previous.adjustedLayoutIds, this.context.adjustedLayoutIds) &&
                        (previous.layout === this.context.layout || acknowledged))) &&
                [...this.grids].every(([key, record]) => {
                    const properties = this.getProperties(key);
                    return (
                        (record.containerId
                            ? record.parent ===
                              this.resolvedLayout.containers.find(
                                  ({id}) => id === record.containerId,
                              )?.parent
                            : this.roots.get(key) === record.wrapper &&
                              record.wrapper.firstElementChild === record.root) &&
                        isEqual(record.properties, properties) &&
                        !this.gridSizeChanged(record)
                    );
                })
            ) {
                // Keep the native preview or a gesture already applied to the DOM.
                this.appliedContext = this.context;
                if (acknowledged) {
                    this.refreshContainerMinimums(nativeLayout.affected);
                }
            } else {
                this.clearPreview();
                this.sync();
            }
        }
        clearTimeout(this.timer);
        this.reloadItems();
    }
    componentWillUnmount() {
        this.mounted = false;
        this.clearPreview();
        clearTimeout(this.timer);
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        window.removeEventListener('dragend', this.clearPreview);
        window.removeEventListener('mouseup', this.preparePointerStop, true);
        window.removeEventListener('mouseup', this.finishPointer);
        window.removeEventListener('touchend', this.preparePointerStop, true);
        window.removeEventListener('touchend', this.finishPointer);
        window.removeEventListener('mousemove', this.refreshGestureScale, true);
        window.removeEventListener('mousemove', this.notifyDrag);
        window.removeEventListener('touchmove', this.refreshGestureScale, true);
        this.observer?.disconnect();
        for (const host of this.hosts.values()) {
            host.dragObserver?.disconnect();
            delete host.dragObserver;
        }
        const active = this.active;
        if (active) {
            active.cancelled = true;
        }
        const grids = [...this.grids.values()].sort((a, b) => gridDepth(b) - gridDepth(a));
        for (const {root} of grids) {
            root.removeEventListener('dragover', this.paletteOver);
            root.removeEventListener('drop', this.paletteDrop);
            root.removeEventListener('dragleave', this.paletteLeave);
        }
        const destroy = () => {
            grids.forEach(({grid}) => {
                if (grid.el?.gridstack === grid) {
                    const el = active?.element;
                    if (el && el.gridstackNode?.grid === grid && el.parentElement === grid.el) {
                        grid.prepareDragDrop(el, true);
                    }
                    grid.destroy(false);
                }
            });
        };
        if (this.starting) {
            Promise.resolve().then(destroy);
        } else {
            destroy();
        }
        this.grids.clear();
        this.plugins.clear();
    }
    render() {
        const {
            groups = [{id: DEFAULT_GROUP}],
            config,
            configItems,
            editMode,
            context,
        } = this.context;
        const savedRows = this.context.temporaryLayout
            ? resolveLayout(this.context.layout).rows
            : this.resolvedLayout.rows;
        const propertiesByGrid = new Map<string, GridProperties>();
        for (const key of this.grids.keys()) {
            if (
                !key.startsWith('container:') ||
                this.resolvedLayout.containers.some(({id}) => key === `container:${id}`)
            ) {
                propertiesByGrid.set(key, this.getProperties(key));
            }
        }
        const portals = configItems.map((item) => this.renderItem(item, propertiesByGrid));
        const customHandles = [...this.hosts].flatMap(([id, host]) => {
            const properties = propertiesByGrid.get(host.key);
            if (!properties?.resizeHandle) {
                return [];
            }
            return (properties.resizeHandles || ['se']).map((direction) => {
                const target = host.el.querySelector(`.ui-resizable-${direction}`);
                const handle = isFunction(properties.resizeHandle)
                    ? properties.resizeHandle(direction)
                    : properties.resizeHandle;
                return target ? createPortal(handle, target, `${id}:${direction}`) : null;
            });
        });
        const temporary = this.context.temporaryLayout;
        const preview =
            this.preview ||
            (temporary
                ? {
                      id: TEMPORARY_ITEM_ID,
                      type: temporary.dragProps.type,
                      namespace: 'default',
                      data: {},
                  }
                : undefined);
        return (
            <div
                className={`dashkit dashkit-gridstack dashkit_theme_${this.context.registerManager.settings.theme}`}
                style={
                    groups.some(
                        (group) =>
                            this.getProperties(`zone:${group.id || DEFAULT_GROUP}`).autoSize ===
                            false,
                    )
                        ? {height: '100%'}
                        : undefined
                }
                data-dashkit-engine="gridstack"
                data-dashkit-engine-version={GRIDSTACK_VERSION}
            >
                {groups.map((group) => {
                    const id = group.id || DEFAULT_GROUP;
                    const key = `zone:${id}`;
                    const properties = this.getProperties(key);
                    const children = (
                        <div
                            key={key}
                            className="dashkit-gridstack__zone"
                            style={properties.style}
                            ref={(el) => {
                                if (el) {
                                    this.roots.set(key, el);
                                } else {
                                    this.roots.delete(key);
                                }
                                this.scheduleRootsSync();
                            }}
                        >
                            <div
                                className={`grid-stack react-grid-layout ${properties.className || ''}`}
                            />
                        </div>
                    );
                    return group.render
                        ? group.render(id, children, {
                              config,
                              editMode,
                              isMobile: false,
                              items: configItems.filter((item) =>
                                  savedRows.some(
                                      (entry) =>
                                          entry.i === item.id &&
                                          (entry.parent || DEFAULT_GROUP) === id,
                                  ),
                              ),
                              layout: this.context.layout.filter(
                                  (_, index) => (savedRows[index].parent || DEFAULT_GROUP) === id,
                              ),
                              context,
                          })
                        : children;
                })}
                {portals}
                {customHandles}
                {preview ? this.renderItem(preview, propertiesByGrid, true) : null}
            </div>
        );
    }
    getItemsMeta = () =>
        this.context.getItemsMeta(
            this.context.configItems
                .map(({id}) => this.plugins.get(id))
                .filter((ref): ref is PluginRef => ref !== undefined),
        );
    reloadItems = ({targetIds, force}: {targetIds?: string[]; force?: boolean} = {}) => {
        const {settings, editMode} = this.context;
        const interval = Number(settings.autoupdateInterval) * 1000;
        const remaining = interval - (Date.now() - this.lastReload);
        // Initial sync creates portal targets before React commits plugin refs.
        if (
            this.plugins.size &&
            (force || (interval && !document.hidden && !editMode && remaining <= 0))
        ) {
            if (interval) {
                this.lastReload = Date.now();
            }
            this.context.reloadItems(
                this.context.configItems
                    .filter(({id}) => !targetIds || targetIds.includes(id))
                    .map(({id}) => this.plugins.get(id))
                    .filter((ref): ref is PluginRef => ref !== undefined),
                {silentLoading: Boolean(settings.silentLoading), noVeil: true},
            );
        }
        clearTimeout(this.timer);
        if (interval) {
            this.timer = setTimeout(
                () => this.reloadItems(),
                Math.max(1, remaining <= 0 ? interval : remaining),
            );
        }
    };
    // Refresh before native document handlers calculate helper/UI geometry for this motion.
    private preparePointerStop = () => {
        const active = this.active;
        if (!active || active.resize) {
            return;
        }
        const el = active.element;
        const grid = el.gridstackNode?.grid;
        if (grid instanceof DashKitNativeGrid && grid.hasPreview()) {
            // Retain the last bounded native destination after its pointer surface is left.
            const root: DDElementHost = grid.el;
            DDManager.dropElement = requireValue(root.ddElement?.ddDroppable, 'native drop target');
        } else if (DDManager.dropElement) {
            // GridStack removes a React portal host when dropping without an admitted placeholder.
            Reflect.deleteProperty(DDManager, 'dropElement');
            active.cancelled = true;
        }
    };
    private finishPointer = (event: Event) => {
        if (this.active && !this.active.resize) {
            this.finish(event, this.active.element);
        }
    };
    private refreshGestureScale = (event: Event) => {
        const el = this.active?.element;
        const grid = el?.gridstackNode?.grid;
        if (el && grid instanceof DashKitNativeGrid) {
            grid.refreshMotionScale(el, event, Boolean(this.active?.resize));
        }
    };
    // A group renderer can mount its grid independently of the canvas.
    private scheduleRootsSync() {
        if (!this.mounted || this.rootsSyncQueued) {
            return;
        }
        this.rootsSyncQueued = true;
        Promise.resolve().then(() => {
            this.rootsSyncQueued = false;
            if (!this.mounted) {
                return;
            }
            const active = this.active;
            const mountedRoots = new Set<string>();
            const source = active && this.grids.get(active.sourceKey);
            this.roots.forEach((wrapper, key) => {
                const current = this.grids.get(key);
                const containsGesture =
                    current &&
                    active &&
                    (current.root.contains(active.element) ||
                        (source && current.root.contains(source.root)));
                if (current?.wrapper !== wrapper && !containsGesture) {
                    mountedRoots.add(key);
                }
            });
            if (active) {
                if (mountedRoots.size) {
                    this.sync(mountedRoots);
                }
            } else if (
                mountedRoots.size ||
                [...this.grids].some(([key, record]) => !record.containerId && !this.roots.has(key))
            ) {
                this.sync();
            }
        });
    }
    // The native grid can suppress drag notifications outside its drop surface.
    private notifyDrag = (event: MouseEvent) => {
        const active = this.active;
        if (active && !active.resize && !active.cancelled) {
            this.callback(this.context.onDrag, event, active.element);
        }
    };
    private onVisibilityChange = () => this.reloadItems();
    private cancelGesture(active: Gesture) {
        if (!this.mounted || this.active !== active) {
            return;
        }
        // Finish native pointer cleanup before applying the authoritative document.
        this.syncing = true;
        try {
            const el = active.element;
            const grid = [...this.grids.values()].find(
                ({grid: owner}) => owner === el.gridstackNode?.grid,
            )?.grid;
            if (
                this.hosts.get(active.id)?.el === el &&
                grid &&
                grid.el?.gridstack === grid &&
                [...this.grids.values()].some(
                    ({grid: parent}) =>
                        parent.el?.gridstack === parent && el.parentElement === parent.el,
                )
            ) {
                if (el.parentElement === grid.el) {
                    grid.prepareDragDrop(el, true);
                } else {
                    // Native transfers own a target placeholder before reparenting the real host.
                    el.remove();
                    grid.removeWidget(el, false, false);
                }
            }
        } finally {
            this.syncing = false;
        }
        const host = this.hosts.get(active.id);
        if (host?.el.gridstackNode) {
            this.membership(host);
        }
        this.sync();
    }
    private get resolvedLayout() {
        const layout = this.context.temporaryLayout?.data ?? this.context.layout;

        if (this.resolvedRevision?.layout !== layout) {
            this.resolvedRevision = {layout, value: resolveLayout(layout)};
        }

        return this.resolvedRevision.value;
    }

    private getProperties(key: string) {
        return getGridProperties(
            key,
            this.context.registerManager.gridLayout,
            this.context.groups,
            this.resolvedLayout.containers,
        );
    }
    private createGrid(key: string, wrapper: HTMLElement, root: HTMLElement) {
        const properties = this.getProperties(key);
        validateGrid(properties);
        const options: GridStackOptions = {
            column: properties.cols,
            cellHeight: properties.rowHeight + properties.margin[1],
            margin: 0,
            mode: getGridStackMode(getLayoutPolicy(properties)),
            animate: false,
            auto: false,
            engineClass: DashKitEngine,
            alwaysShowResizeHandle: true,
            maxRow: Number.isFinite(properties.maxRows) ? properties.maxRows : undefined,
            acceptWidgets: (el) => isHtmlElement(el) && this.accept(key, el),
            subGridDynamic: false,
            draggable: {
                handle: this.context.draggableHandleClassName
                    ? `.${this.context.draggableHandleClassName}`
                    : '.grid-stack-item-content',
                cancel: `.${DRAGGABLE_CANCEL_CLASS_NAME}`,
                scroll: !properties.isBounded,
            },
            resizable: {handles: (properties.resizeHandles || ['se']).join(',')},
        };
        const grid = new DashKitNativeGrid(root, options);
        grid.onCancel = () => {
            if (this.active) {
                this.active.cancelled = true;
            }
        };
        const engine = grid.engine;
        if (!(engine instanceof DashKitEngine)) {
            throw new Error('DashKitGridStack: incorrect native grid engine');
        }
        const record: GridRecord = {
            grid,
            engine,
            wrapper,
            root,
            properties,
            geometry: getGridGeometry(0, properties),
        };
        // Teardown still needs the applied settings after controlled descriptors disappear.
        grid.properties = () => (this.syncing ? record.properties : this.getProperties(key));
        if (key.startsWith('container:')) {
            record.containerId = key.slice(10);
            record.parent = this.resolvedLayout.containers.find(
                ({id}) => id === record.containerId,
            )?.parent;
        } else {
            record.parent = getGroupId(key) === DEFAULT_GROUP ? undefined : getGroupId(key);
        }
        this.grids.set(key, record);
        grid.restoreDragOrigin = (node, x, y) => {
            const active = this.active;
            if (
                !active ||
                active.cancelled ||
                active.resize ||
                active.id !== node.id ||
                active.sourceKey !== key ||
                node.grid !== grid ||
                x !== Math.round(active.oldItem.x) ||
                y !== Math.round(active.oldItem.y)
            ) {
                return false;
            }

            // Leaving a preview can displace widgets in another grid before the source is reached.
            let restored = false;
            this.grids.forEach(({engine: currentEngine}) => {
                if (currentEngine.restoreGesturePositions()) {
                    restored = true;
                }
            });
            return restored;
        };
        grid.on('dragstart resizestart', (event: Event, el: GridItemHTMLElement) =>
            this.start(event, el),
        );
        grid.on('resize', (event: Event, el: GridItemHTMLElement) => this.move(event, el));
        grid.on('dragstop resizestop', (event: Event, el: GridItemHTMLElement) =>
            this.finish(event, el),
        );
        grid.on('dropped', (event, _previous, node) =>
            this.finish(event, requireValue(node.el, 'native node element')),
        );
        this.observer?.observe(wrapper);
        root.addEventListener('dragover', this.paletteOver);
        root.addEventListener('drop', this.paletteDrop);
        root.addEventListener('dragleave', this.paletteLeave);
        return record;
    }
    private syncDragHandle(id: string) {
        const host = this.hosts.get(id);
        if (!host || !this.mounted || this.active || this.preview || this.context.temporaryLayout) {
            return;
        }
        const custom = host.container ? undefined : this.context.draggableHandleClassName;
        if (!custom && !host.dragObserver && !host.container) {
            return;
        }
        const grid = this.grids.get(host.key)?.grid;
        if (!grid || host.el.gridstackNode?.grid !== grid) {
            return;
        }
        if (custom && !host.dragObserver) {
            // Portal content and async plugin handles can appear after makeWidget initializes DD.
            host.dragObserver = new MutationObserver(() => this.syncDragHandle(id));
            host.dragObserver.observe(host.content, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class'],
            });
        }
        const selector = custom ? `.${custom}, .${custom} *` : '.grid-stack-item-content';
        const elements = [...host.el.querySelectorAll(selector)].filter(
            (element) =>
                element.closest('.grid-stack-item') === host.el &&
                !element.closest('input, textarea, select, option'),
        );
        grid.setDragHandles(host.el, selector, elements);
        if (custom && !elements.length) {
            GridStack.getDD().draggable(host.el, 'disable');
        }
        if (!custom) {
            host.dragObserver?.disconnect();
            delete host.dragObserver;
        }
    }
    private createHost(id: string, key: string, container = false): Host {
        const el: GridItemHTMLElement = document.createElement('div');
        el.className = 'grid-stack-item react-grid-item dashkit-gridstack__host';
        el.dataset.dashkitId = id;
        const content = document.createElement('div');
        content.className = 'grid-stack-item-content';
        if (container) {
            // Descendant handles and widget bodies must never start an ancestor drag.
            const ownSurface = (event: Event) => {
                const {target} = event;
                if (
                    !target ||
                    !('closest' in target) ||
                    !isFunction(target.closest) ||
                    target.closest('.grid-stack-item') !== el
                ) {
                    event.stopImmediatePropagation();
                }
            };
            for (const type of ['mousedown', 'touchstart', 'pointerdown']) {
                content.addEventListener(type, ownSurface);
            }
        }
        el.appendChild(content);
        const host = {el, content, key, container};
        this.hosts.set(id, host);
        return host;
    }
    private attach(
        id: string,
        entry: Omit<WidgetLayout, 'i'>,
        restoredRoots?: ReturnType<typeof getRestoredRootLayouts>,
        container = false,
    ) {
        const key = getGridKey(entry);
        const record = this.grids.get(key);
        const previous = this.hosts.get(id);
        if (!record) {
            if (previous) {
                this.grids.get(previous.key)?.grid.removeWidget(previous.el, false, false);
                previous.el.remove();
                previous.key = key;
            }
            return undefined;
        }
        if (previous && previous.container !== container) {
            previous.dragObserver?.disconnect();
            this.grids.get(previous.key)?.grid.removeWidget(previous.el, false, false);
            previous.el.remove();
        }
        const host =
            previous?.container === container ? previous : this.createHost(id, key, container);
        host.lastRecord = record;
        if (host.key !== key) {
            this.grids.get(host.key)?.grid.removeWidget(host.el, false, false);
            host.key = key;
        }
        const inheritedConstraints =
            entry.containerId && !container
                ? this.convertConstraints(
                      entry,
                      this.grids.get(`zone:${entry.parent || DEFAULT_GROUP}`) || record,
                      record,
                  )
                : entry;

        const {x, y, w, h} = restoredRoots?.get(key)?.get(id) ?? entry;
        const node = {
            id,
            x,
            y,
            w,
            h,
            minW: inheritedConstraints.minW,
            // Autoheight constraints are already expressed in the containing grid units.
            minH: this.autoHeightItems.has(id) ? entry.minH : inheritedConstraints.minH,
            maxW: inheritedConstraints.maxW,
            maxH: this.autoHeightItems.has(id) ? entry.maxH : inheritedConstraints.maxH,
        };
        if (host.el.parentElement !== record.root || host.el.gridstackNode?.grid !== record.grid) {
            const owner = host.el.gridstackNode?.grid;
            if (owner && owner !== record.grid) {
                host.el.remove();
                owner.removeWidget(host.el, false, false);
            }
            record.root.appendChild(host.el);
            record.grid.makeWidget(host.el, node);
        }
        const current = host.el.gridstackNode;
        if (
            Object.entries(node).some(
                // SAFETY: Object.entries only enumerates keys of the node literal above.
                ([field, value]) => current?.[field as keyof typeof node] !== value,
            )
        ) {
            record.grid.update(host.el, node);
        }
        return host;
    }
    private validateGeometry(config: Config, measured = false) {
        const {rows, containers} = resolveLayout(config.layout);
        if (!containers.length) {
            return true;
        }
        const rootGrids = new Map<string, {width: number; gridProperties: GridProperties}>();
        for (const [key, wrapper] of this.roots) {
            const gridProperties = this.getProperties(key);
            const previous = this.grids.get(key)?.geometry;
            const previousWidth = previous
                ? previous.stepX * previous.cols + 2 * previous.paddingX - previous.gapX
                : 0;
            const width = gridProperties.width ?? (wrapper.clientWidth || previousWidth);
            if (width > 0) {
                rootGrids.set(key.slice(5), {width, gridProperties});
            }
        }
        for (const [id, root] of rootGrids) {
            if (!containers.some((entry) => (entry.parent || DEFAULT_GROUP) === id)) {
                continue;
            }
            try {
                validateGridStackGeometry(
                    {
                        ...config,
                        layout: config.layout.filter(
                            (_, index) => (rows[index].parent || DEFAULT_GROUP) === id,
                        ),
                    },
                    {[id]: root},
                );
            } catch (error) {
                if (
                    measured &&
                    root.gridProperties.width === undefined &&
                    error instanceof GridStackWidthError
                ) {
                    return false;
                }
                throw error;
            }
        }
        return true;
    }
    private sync = (mountedRoots?: Set<string>) => {
        if (this.syncing || !this.mounted) {
            return;
        }
        // Validate new saved input before clipping its temporary visual layout.
        if (this.autoHeightItems.size && this.context.config !== this.appliedContext?.config) {
            if (!this.validateGeometry(this.context.config, true)) {
                return;
            }
        }
        for (const widgetId of this.autoHeightItems) {
            const entry: WidgetLayout | undefined = this.context.layout.find(
                ({i}) => i === widgetId,
            );
            if (entry?.containerId) {
                const remaining =
                    requireValue(
                        this.getProperties(getGridKey(entry)).maxRows,
                        'containing grid row capacity',
                    ) - entry.y;
                if (Math.max(entry.h, entry.minH ?? 0, entry.maxH ?? 0) > remaining) {
                    this.adjustWidgetLayout({widgetId, adjustedWidgetLayout: entry});
                    return;
                }
            }
        }
        if (
            !this.validateGeometry(
                {
                    ...this.context.config,
                    layout: this.context.layout,
                },
                true,
            )
        ) {
            return;
        }
        this.syncing = true;
        const {configItems, layout, temporaryLayout} = this.context;
        const {containers, widgets: activeLayout} = this.resolvedLayout;
        const before = this.renderKey();
        const inScope = (key: string) => !mountedRoots || mountedRoots.has(key);
        try {
            const replaced = [...this.grids].flatMap(([key, record]) =>
                inScope(key) &&
                !record.containerId &&
                (this.roots.get(key) !== record.wrapper ||
                    record.wrapper.firstElementChild !== record.root)
                    ? [record.root]
                    : [],
            );
            [...this.grids]
                .sort(([, a], [, b]) => gridDepth(b) - gridDepth(a))
                .forEach(([key, record]) => {
                    if (
                        replaced.some(
                            (root) => root === record.root || root.contains(record.wrapper),
                        )
                    ) {
                        this.destroyGrid(key, record);
                    }
                });
            this.roots.forEach((wrapper, key) => {
                if (!inScope(key)) {
                    return;
                }
                if (!this.grids.has(key)) {
                    const root = wrapper.firstElementChild;
                    if (!isHtmlElement(root)) {
                        throw new Error('DashKitGridStack: missing native root element');
                    }
                    this.createGrid(key, wrapper, root);
                }
                this.updateGrid(requireValue(this.grids.get(key), 'grid record'), key);
            });
            this.grids.forEach(({engine}, key) => {
                if (inScope(key)) {
                    engine.restoring = true;
                }
            });
            const restoredRoots = temporaryLayout
                ? undefined
                : getRestoredRootLayouts({widgets: activeLayout, containers}, (key) => {
                      const record = this.grids.get(key);
                      return record && {...record.properties, cols: record.geometry.cols};
                  });
            const pending = [...containers];
            const placedContainers = new Set<string>();
            for (let pass = 0; pending.length && pass <= containers.length; pass++) {
                for (let index = pending.length - 1; index >= 0; index--) {
                    const container = pending[index];
                    if (container.containerId && !placedContainers.has(container.containerId)) {
                        continue;
                    }
                    if (!inScope(getGridKey(container))) {
                        continue;
                    }
                    const host = this.attach(container.id, container, restoredRoots, true);
                    if (!host) {
                        continue;
                    }
                    host.content.classList.add('dashkit-gridstack__container');
                    const key = `container:${container.id}`;
                    mountedRoots?.add(key);
                    if (!this.grids.has(key)) {
                        const wrapper = document.createElement('div');
                        wrapper.className = 'dashkit-gridstack__zone';
                        const root = document.createElement('div');
                        root.className = 'grid-stack react-grid-layout';
                        wrapper.appendChild(root);
                        host.content.appendChild(wrapper);
                        const child = this.createGrid(key, wrapper, root);
                        this.updateGrid(child, key);
                        child.engine.restoring = true;
                    }
                    const child = requireValue(this.grids.get(key), 'grid record');
                    // Restore uses the new settings before the next DOM measurement.
                    const properties = this.getProperties(key);
                    child.engine.column = properties.cols;
                    child.engine.layoutPolicy = getLayoutPolicy(properties);
                    child.engine.maxRow = requireValue(
                        properties.maxRows,
                        'containing grid row capacity',
                    );
                    child.grid.parentGridNode = host.el.gridstackNode;
                    requireValue(host.el.gridstackNode, 'host native node').subGrid = child.grid;
                    host.content.style.padding = container.padding
                        .map((value) => `${value}px`)
                        .join(' ');
                    placedContainers.add(container.id);
                    pending.splice(index, 1);
                }
            }
            configItems.forEach((item) => {
                const entry = activeLayout.find(({i}) => i === item.id);
                if (entry && inScope(getGridKey(entry))) {
                    this.attach(item.id, entry, restoredRoots);
                }
            });
            const temporary = temporaryLayout?.data.find(({i}) => i === TEMPORARY_ITEM_ID);
            if (temporary && inScope(getGridKey(temporary))) {
                this.attach(TEMPORARY_ITEM_ID, temporary);
            }
            // Reordering saved items changes overlap stacking without replacing portal targets.
            // Structural hosts retain their native order after a transfer.
            this.grids.forEach((record, key) => {
                if (!inScope(key)) {
                    return;
                }
                let next: HTMLElement | null = null;
                [...configItems].reverse().forEach(({id}) => {
                    const host = this.hosts.get(id);
                    if (host?.key === key && !host.container) {
                        if (host.el.nextElementSibling !== next) {
                            record.root.insertBefore(host.el, next);
                        }
                        next = host.el;
                    }
                });
            });
            const retained = new Set([
                ...configItems.filter(({id}) => layout.some(({i}) => i === id)).map(({id}) => id),
                ...containers.map(({id}) => id),
            ]);
            if (temporaryLayout || this.preview) {
                retained.add(TEMPORARY_ITEM_ID);
            }
            this.hosts.forEach((host, id) => {
                if (inScope(host.key) && !retained.has(id)) {
                    host.dragObserver?.disconnect();
                    this.grids.get(host.key)?.grid.removeWidget(host.el, false, false);
                    host.el.remove();
                    this.hosts.delete(id);
                    this.autoHeightItems.delete(id);
                    this.plugins.delete(id);
                    this.pluginCallbacks.delete(id);
                }
            });
            // Restore packing must match gestures so unrelated widgets do not jump on the next edit.
            const savedOrder = new Map(layout.map(({i}, index) => [i, index]));
            const autoheightWidgets = new Set(this.context.adjustedLayoutIds);
            // Previous IDs keep the reset's final reflow before adjustment ends.
            const adjusted = new Set([...autoheightWidgets, ...this.autoheightWidgets]);
            this.grids.forEach((record, key) => {
                if (!inScope(key)) {
                    return;
                }
                const {engine, containerId} = record;
                engine.restoring = false;
                // Saved groups stay in place during restore. Gestures can displace them.
                const savedGroups = engine.nodes.filter(({subGrid, locked}) => subGrid && !locked);
                for (const node of savedGroups) {
                    node.locked = true;
                }
                let fits: boolean;
                try {
                    const restoreContained =
                        containerId &&
                        !engine.nodes.some(({id}) => adjusted.has(requireValue(id, 'node id')));
                    fits = restoreContained ? true : reflowAutoheight(engine, adjusted, savedOrder);
                    if (!restoredRoots?.has(key)) {
                        engine._packNodes(savedOrder, restoreContained ? engine.maxRow : undefined);
                    }
                } finally {
                    for (const node of savedGroups) {
                        delete node.locked;
                    }
                }
                // A controlled parent shrink can invalidate an accepted visual adjustment.
                if (containerId && !fits) {
                    autoheightWidgets.forEach((widgetId) => {
                        if (engine.nodes.some(({id}) => id === widgetId)) {
                            this.adjustWidgetLayout({widgetId, needSetDefault: true});
                        }
                    });
                }
            });
            if (!mountedRoots) {
                this.autoheightWidgets = autoheightWidgets;
            }
            [...this.grids]
                .sort(([, a], [, b]) => gridDepth(b) - gridDepth(a))
                .forEach(([key, record]) => {
                    if (!inScope(key)) {
                        return;
                    }
                    if (
                        record.containerId &&
                        !containers.some(({id}) => id === record.containerId)
                    ) {
                        this.destroyGrid(key, record);
                        return;
                    }
                    this.updateGrid(record, key);
                });
            this.hosts.forEach((host, id) => {
                if (inScope(host.key)) {
                    this.syncDragHandle(id);
                }
            });
        } finally {
            this.grids.forEach(({engine}, key) => {
                if (inScope(key)) {
                    engine.restoring = false;
                }
            });
            this.syncing = false;
            if (!mountedRoots) {
                this.appliedContext = this.context;
            }
        }
        if (before !== this.renderKey()) {
            this.forceUpdate();
        }
    };
    private destroyGrid(key: string, record: GridRecord) {
        record.root.removeEventListener('dragover', this.paletteOver);
        record.root.removeEventListener('drop', this.paletteDrop);
        record.root.removeEventListener('dragleave', this.paletteLeave);
        this.observer?.unobserve(record.wrapper);
        record.grid.destroy(false);
        if (record.containerId) {
            record.wrapper.remove();
        }
        this.grids.delete(key);
    }
    private gridSizeChanged({wrapper, root, properties, geometry}: GridRecord) {
        const width = properties.width ?? wrapper.clientWidth;
        if (!width && properties.width === undefined && root.style.width) {
            return false;
        }
        // Auto-sized height is an output of the grid, so its own writes must not restart sync.
        const fixed = properties.autoSize === false || properties.style?.height !== undefined;
        return (
            !isEqual(geometry, getGridGeometry(width, properties)) ||
            (fixed &&
                root.style.height !==
                    `${Math.max(0, wrapper.clientHeight - 2 * geometry.paddingY)}px`)
        );
    }
    private refreshContainerMinimums(affected: ReadonlySet<string>) {
        for (const key of affected) {
            const id = this.grids.get(key)?.containerId;
            const host = id && this.hosts.get(id);
            const parent = host && this.grids.get(host.key);
            if (host && parent) {
                const min = this.minimumContainer(id, parent);
                if (min) {
                    parent.grid.update(host.el, min);
                }
            }
        }
    }
    private updateGrid(recordInput: GridRecord, key: string) {
        const record = recordInput;
        const properties = this.getProperties(key);
        validateGrid(properties);
        record.properties = properties;
        if (record.containerId) {
            record.parent = this.resolvedLayout.containers.find(
                ({id}) => id === record.containerId,
            )?.parent;
        }
        if (properties.autoSize === false && !properties.style?.height) {
            record.wrapper.style.height = '100%';
        }
        const width = properties.width ?? record.wrapper.clientWidth;
        // Hidden measurement is not a new geometry baseline for already mounted content.
        if (properties.width === undefined && width === 0 && record.root.style.width) {
            return;
        }
        record.geometry = getGridGeometry(width, properties);
        const {paddingX, paddingY, gapX, gapY, stepY} = record.geometry;
        record.root.style.left = `${paddingX}px`;
        record.root.style.top = `${paddingY}px`;
        record.root.style.width = `${Math.max(0, width - 2 * paddingX + gapX)}px`;
        const {engine} = record;
        engine.layoutPolicy = getLayoutPolicy(properties);
        const mode = getGridStackMode(engine.layoutPolicy);
        if (engine.mode !== mode) {
            const restoring = engine.restoring;
            engine.restoring = true;
            try {
                engine.mode = mode;
            } finally {
                engine.restoring = restoring;
            }
        }
        record.grid.opts.mode = mode;
        engine.column = properties.cols;
        engine.maxRow = Number.isFinite(properties.maxRows)
            ? requireValue(properties.maxRows, 'properties.maxRows')
            : 0;
        record.grid.opts.column = engine.column;
        record.grid.opts.maxRow = engine.maxRow;
        record.root.style.setProperty('--gs-column-width', `${100 / engine.column}%`);
        record.grid.cellHeight(stepY);
        record.grid.margin(`0 ${gapX}px ${gapY}px 0`);
        const handles = (properties.resizeHandles || ['se']).join(',');
        record.grid.opts.resizable = {...record.grid.opts.resizable, handles};
        const canMove =
            !this.context.temporaryLayout && (properties.isDraggable ?? this.context.editMode);
        const canResize =
            !this.context.temporaryLayout &&
            (properties.isResizable ?? this.context.editMode) &&
            properties.resizeHandles?.length !== 0;
        if (Boolean(record.grid.opts.disableDrag) !== !canMove) {
            record.grid.enableMove(canMove, false);
        }
        if (Boolean(record.grid.opts.disableResize) !== !canResize) {
            record.grid.enableResize(canResize, false);
        }
        record.grid.engine.nodes.forEach((node) => {
            if (GridStack.getDD().isResizable(requireValue(node.el, 'native node element'))) {
                GridStack.getDD().resizable(
                    requireValue(node.el, 'native node element'),
                    'option',
                    // SAFETY: The runtime accepts handles via option, but DDKey omits it.
                    'handles' as Parameters<ReturnType<typeof GridStack.getDD>['resizable']>[2],
                    handles,
                );
            }
            node.el
                ?.querySelectorAll<HTMLElement>('.ui-resizable-handle')
                .forEach((handleInput) => {
                    const handle = handleInput;
                    const direction = [...handle.classList]
                        .find((name) => /^ui-resizable-(n|s|e|w|nw|ne|sw|se)$/.test(name))
                        ?.slice(13);
                    if (direction) {
                        handle.dataset.qa = `dashkit-resize-${direction}`;
                        handle.classList.add(
                            'react-resizable-handle',
                            `react-resizable-handle-${direction}`,
                        );
                    }
                });
            const min = this.minimumContainer(node.id, record);
            if (min) {
                record.grid.update(requireValue(node.el, 'native node element'), min);
            }
        });
        record.grid.refreshPositions();
    }
    private minimumContainer(id: string | undefined, parent: GridRecord) {
        const container = this.resolvedLayout.containers.find((entry) => entry.id === id);
        const child = this.grids.get(`container:${id}`);
        if (!container || !child) {
            return undefined;
        }
        const entries = [
            ...this.resolvedLayout.rows.filter((entry) => entry.containerId === id),
            ...child.engine.nodes,
        ];
        const right = entries.reduce((max, entry) => Math.max(max, entry.x + entry.w), 0);
        const bottom = entries.reduce((max, entry) => Math.max(max, entry.y + entry.h), 0);
        const [top, paddingRight, paddingBottom, left] = container.padding;
        const paddingWidth = left + paddingRight + parent.geometry.gapX;
        const autoColumns = this.resolvedLayout.rows.find(({i}) => i === id)?.subGrid?.grid.cols;
        // In auto mode the child's step changes with the host width. The child needs enough
        // columns for its right edge and the host needs enough room for its padding.
        const minW =
            autoColumns === 'auto'
                ? Math.max(Math.ceil(right), Math.floor(paddingWidth / parent.geometry.stepX) + 1)
                : Math.ceil(
                      (right * child.geometry.stepX - child.geometry.gapX + paddingWidth) /
                          parent.geometry.stepX,
                  );
        const minHeight = bottom * child.geometry.stepY - child.geometry.gapY + top + paddingBottom;
        return {
            minW: Math.max(1, minW),
            minH: Math.max(
                1,
                Math.ceil((minHeight + parent.geometry.gapY) / parent.geometry.stepY),
            ),
        };
    }
    private renderKey() {
        return JSON.stringify(
            [...this.hosts].map(([id, host]) => {
                const record = this.grids.get(host.key);
                const node = host.el.gridstackNode;
                const handles = record?.grid.opts.resizable?.handles;
                return [
                    id,
                    host.key,
                    host.container,
                    node?.x,
                    node?.y,
                    node?.w,
                    node?.h,
                    record?.geometry,
                    handles,
                    host.el.querySelectorAll('.ui-resizable-handle').length,
                ];
            }),
        );
    }
    private convertConstraints(
        entry: Partial<WidgetLayout>,
        source: GridRecord,
        target: GridRecord,
        forAdmission = false,
    ) {
        const result: Partial<WidgetLayout> = {};
        for (const key of ['minW', 'maxW', 'minH', 'maxH'] as const) {
            const value = entry[key];
            if (value === undefined) {
                continue;
            }
            const horizontal = key.endsWith('W');
            const pixels =
                value * (horizontal ? source.geometry.stepX : source.geometry.stepY) -
                (horizontal ? source.geometry.gapX : source.geometry.gapY);
            const units =
                (pixels + (horizontal ? target.geometry.gapX : target.geometry.gapY)) /
                (horizontal ? target.geometry.stepX : target.geometry.stepY);
            const rounded = key.startsWith('min') ? Math.ceil(units) : Math.floor(units);
            // Admission needs raw maxima; native GridStack treats zero maxima as unbounded.
            result[key] = forAdmission && key.startsWith('max') ? rounded : Math.max(1, rounded);
        }
        return result;
    }

    private convertedDropSize(
        id: string,
        node: GridStackNode,
        source: GridRecord | undefined,
        target: GridRecord,
        container: boolean,
    ): (Partial<WidgetLayout> & {w: number; h: number}) | undefined {
        if (!source || source === target) {
            return {w: requireValue(node.w, 'node.w'), h: requireValue(node.h, 'node.h')};
        }
        const visible = this.active || visibleGeometry(position(id, node), source.geometry);
        const constraints = this.convertConstraints(
            this.active?.oldItem || node,
            source,
            target,
            true,
        );
        if (
            (constraints.maxW !== undefined && (constraints.minW ?? 1) > constraints.maxW) ||
            (constraints.maxH !== undefined && (constraints.minH ?? 1) > constraints.maxH)
        ) {
            return undefined;
        }
        return {
            w: Math.max(
                constraints.minW ?? 1,
                Math.min(
                    container ? Infinity : target.geometry.cols,
                    constraints.maxW ?? Infinity,
                    Math.round((visible.width + target.geometry.gapX) / target.geometry.stepX),
                ),
            ),
            h: Math.max(
                constraints.minH ?? 1,
                Math.min(
                    constraints.maxH ?? Infinity,
                    Math.round((visible.height + target.geometry.gapY) / target.geometry.stepY),
                ),
            ),
            ...constraints,
        };
    }

    private accept(key: string, el: GridItemHTMLElement) {
        if (!this.context.editMode) {
            return false;
        }
        const id = el.dataset.dashkitId;
        if (id === undefined) {
            return false;
        }
        const host = this.hosts.get(id);
        const {containers} = this.resolvedLayout;
        const container = containers.find((entry) => entry.id === id);
        if (
            container &&
            [...getContainerDescendants(container.id, containers)].some(
                (descendant) => `container:${descendant}` === key,
            )
        ) {
            return false;
        }
        const record = this.grids.get(key);
        const item = this.context.configItems.find((entry) => entry.id === id);
        const node = el.gridstackNode;
        if (!record || !node || (!item && !container) || host?.el !== el) {
            return false;
        }
        const source = this.grids.get(this.active?.sourceKey || host.key);
        const {engine} = record;
        engine.dropSize = undefined;
        const converted = this.convertedDropSize(
            requireValue(id, 'widget id'),
            node,
            source,
            record,
            Boolean(container),
        );
        if (!converted) {
            return false;
        }
        if (container) {
            const {minW = 1, minH = 1} = this.minimumContainer(container.id, record) || {};
            converted.w = Math.max(converted.w, minW);
            converted.h = Math.max(converted.h, minH);
        }
        if (!engine.willItFit({id, ...converted})) {
            return false;
        }
        const {
            widgets: layout,
            rows,
            containers: liveContainers,
        } = resolveLayout(this.readDocument());
        const descendants = container
            ? getContainerDescendants(container.id, containers)
            : undefined;
        const candidates = container
            ? this.context.configItems.filter((candidate) =>
                  layout.some(
                      (entry) =>
                          entry.i === candidate.id &&
                          entry.containerId &&
                          descendants?.has(entry.containerId),
                  ),
              )
            : [requireValue(item, 'widget config')];
        const destinationContainers = liveContainers.map((entry) => {
            if (!descendants?.has(entry.id)) {
                return entry;
            }
            const proposed = {...entry, parent: record.parent};
            if (entry.id === id) {
                Object.assign(proposed, converted, {containerId: record.containerId});
            }
            return proposed;
        });
        const accepted = candidates.every((candidate) => {
            const entry = requireValue(
                layout.find(({i}) => i === candidate.id),
                'admission widget layout',
            );
            const containerId = container ? entry.containerId : record.containerId;
            const properties = container
                ? getGridProperties(
                      getGridKey({...entry, parent: record.parent}),
                      this.context.registerManager.gridLayout,
                      this.context.groups,
                      destinationContainers,
                  )
                : record.properties;
            return (
                this.context.onDropDragOver(
                    undefined,
                    record.parent,
                    properties,
                    rows.filter(
                        (row) =>
                            getGridKey(row) === (container ? `container:${containerId}` : key) &&
                            row.i !== TEMPORARY_ITEM_ID &&
                            (!container || row.i !== candidate.id),
                    ),
                    container
                        ? {type: candidate.type, ...entry}
                        : {type: candidate.type, ...entry, ...converted},
                    undefined,
                    containerId,
                ) !== false
            );
        });
        engine.dropSize = accepted ? {id: requireValue(id, 'widget id'), ...converted} : undefined;
        return accepted;
    }
    private start(event: Event, el: GridItemHTMLElement) {
        if (this.context.temporaryLayout) {
            return;
        }
        this.clearPreview();
        for (const {engine} of this.grids.values()) {
            engine.dropSize = undefined;
        }
        const id = requireValue(el.dataset.dashkitId, 'gesture widget id');
        const node = requireValue(el.gridstackNode, 'gesture native node');
        const host = requireValue(this.hosts.get(id), 'widget host');
        const record = requireValue(this.grids.get(host.key), 'host grid record');
        const geometry = position(id, node);
        const visible = visibleGeometry(geometry, record.geometry);
        this.active = {
            id,
            resize: event.type === 'resizestart',
            oldItem: {
                ...projectLayoutRow(
                    this.context.layout.find((entry) => entry.i === id) ?? geometry,
                    {
                        ...geometry,
                        parent: record.parent,
                        containerId: record.containerId,
                    },
                ),
                minW: node.minW,
                minH: node.minH,
                maxW: node.maxW,
                maxH: node.maxH,
            },
            event,
            element: el,
            sourceKey: host.key,
            width: visible.width,
            height: visible.height,
            initialLayout: this.readDocument(),
        };
        if (this.active.resize) {
            if (!record.engine.layoutPolicy.allowOverlap) {
                record.engine.setGestureStart(
                    this.active.initialLayout.filter((row) => getGridKey(row) === host.key),
                );
            }
        } else {
            const initialByGrid = groupBy(this.active.initialLayout, getGridKey);
            this.grids.forEach(({engine}, key) => engine.setGestureStart(initialByGrid[key] ?? []));
        }
        this.starting = true;
        try {
            if (this.context.focusable && !host.container) {
                host.content
                    .querySelector<HTMLElement>('.dashkit-grid-item')
                    ?.focus({preventScroll: true});
            }
            this.callback(
                this.active.resize ? this.context.onResizeStart : this.context.onDragStart,
                event,
                el,
            );
            if (this.mounted) {
                this.forceUpdate();
            }
        } finally {
            this.starting = false;
        }
    }
    private move(event: Event, el: GridItemHTMLElement) {
        if (!this.mounted || this.active?.cancelled) {
            return;
        }
        // GridStack paints live geometry. Refresh React renderers once the gesture finishes.
        this.callback(this.context.onResize, event, el);
    }
    private callback(
        callback: ItemManipulationCallback | undefined,
        event: Event,
        el: GridItemHTMLElement,
    ) {
        if (!this.active || !callback || !el.gridstackNode) {
            return;
        }
        const node = el.gridstackNode;
        const key = this.active.sourceKey;
        const record = this.grids.get(key);
        const destination = [...this.grids.values()].find(({grid}) => grid === node.grid) ?? record;
        const item = {
            ...projectLayoutRow(this.active.oldItem, {
                ...position(this.active.id, node),
                parent: destination?.parent,
                containerId: destination?.containerId,
            }),
            minW: node.minW,
            minH: node.minH,
            maxW: node.maxW,
            maxH: node.maxH,
        };
        const placeholder =
            event.type === 'mousemove' || event.type === 'resize'
                ? {...item, placeholder: true}
                : null;
        type CallbackPayload = Parameters<ItemManipulationCallback>[0];
        const data: Omit<CallbackPayload, 'placeholder' | 'e'> & {
            placeholder: CallbackPayload['placeholder'] | null;
            e: Event;
        } = {
            group: key.startsWith('zone:') ? getGroupId(key) : record?.parent || DEFAULT_GROUP,
            layout: this.readDocument().filter((entry) => getGridKey(entry) === key),
            oldItem: this.active.oldItem,
            newItem: item,
            // Legacy runtime sends null at start/stop although its public callback type omits null.
            placeholder,
            e: this.pointerEvent(event, el),
            element: el,
        };
        // oxlint-disable-next-line anti-slop/require-safety-comment-for-type-assertion -- Preserve null placeholders and GridStack's synthetic gesture events in the legacy callback.
        const notify = callback as (payload: typeof data) => void;
        notify(data);
    }
    private pointerEvent(event: Event, element: HTMLElement) {
        if (!['mousemove', 'mouseup', 'dragstop'].includes(event.type) || this.active?.resize) {
            return event;
        }
        // GridStack's synthetic events carry mouse coordinates even when the source was touch.
        const {clientX, clientY} = event as MouseEvent;
        const target = element.ownerDocument.elementFromPoint?.(clientX, clientY);
        if (!target || event.target === target) {
            return event;
        }
        return new Proxy(event, {
            get(source, key) {
                if (key === 'target') {
                    return target;
                }
                const value = Reflect.get(source, key, source);
                return typeof value === 'function' ? value.bind(source) : value;
            },
        });
    }
    private finish(event: Event, el: GridItemHTMLElement) {
        if (!this.active || this.finishQueued) {
            return;
        }
        this.finishQueued = true;
        Promise.resolve().then(() => {
            this.finishQueued = false;
            if (!this.mounted || !this.active) {
                return;
            }
            try {
                this.finishGesture(event, el);
            } finally {
                for (const {engine, grid} of this.grids.values()) {
                    engine.dropSize = undefined;
                    engine.setGestureStart();
                    grid.clearDragRows();
                    grid.clearTransformProbes();
                }
                this.active = undefined;
                this.scheduleRootsSync();
                this.forceUpdate();
            }
        });
    }
    private finishGesture(event: Event, el: GridItemHTMLElement) {
        const active = requireValue(this.active, 'active gesture');
        const host = this.hosts.get(active.id);
        if (host?.el.gridstackNode) {
            this.membership(host);
        }
        if (active.cancelled) {
            this.sync();
            this.callback(
                active.resize ? this.context.onResizeStop : this.context.onDragStop,
                event,
                el,
            );
            return;
        }
        if (host) {
            const record = requireValue(this.grids.get(host.key), 'host grid record');
            if (host.key !== active.sourceKey && host.el.gridstackNode) {
                const source = requireValue(
                    this.grids.get(active.sourceKey),
                    'gesture source grid',
                );
                record.grid.update(
                    host.el,
                    this.convertConstraints(active.oldItem, source, record),
                );
                record.grid.engine.moveNodeCheck(host.el.gridstackNode, {
                    w: Math.max(
                        1,
                        Math.round((active.width + record.geometry.gapX) / record.geometry.stepX),
                    ),
                    h: Math.max(
                        1,
                        Math.round((active.height + record.geometry.gapY) / record.geometry.stepY),
                    ),
                    resizing: true,
                });
            }
        }
        let layout: ConfigLayout[];

        try {
            layout = this.readDocument();

            const config = {...this.context.config, layout};

            validateConfig(config, this.context.groups);
            this.validateGeometry(config);
        } catch {
            // A native proposal is rejectable; controlled input still throws before applying it.
            this.sync();
            this.callback(
                active.resize ? this.context.onResizeStop : this.context.onDragStop,
                event,
                el,
            );
            return;
        }
        const changed = !isEqual(active.initialLayout, layout);
        const affected = new Set([active.sourceKey]);
        if (host) {
            affected.add(host.key);
        }
        if (changed && !this.context.temporaryLayout) {
            // The native engine already applied the gesture; replay only if the grid changed.
            this.nativeLayout = {rows: layout, affected};
            const node = host?.el.gridstackNode;
            if (host && node?.grid instanceof DashKitNativeGrid) {
                node.grid._writePosAttr(host.el, node);
            }
        }
        if (changed) {
            this.context.layoutChange(layout);
        }
        this.callback(
            active.resize ? this.context.onResizeStop : this.context.onDragStop,
            event,
            el,
        );
        if (!changed) {
            return;
        }
        affected.forEach((key) => {
            this.grids
                .get(key)
                ?.properties.onLayoutChange?.(layout.filter((entry) => getGridKey(entry) === key));
        });
    }
    private membership(hostInput: Host) {
        const host = hostInput;
        const key =
            [...this.grids].find(([, record]) => record.root === host.el.parentElement)?.[0] ||
            host.key;
        host.key = key;
        const record = requireValue(this.grids.get(key), 'grid record');
        return record.containerId ? {containerId: record.containerId} : {parent: record.parent};
    }
    private readDocument() {
        return projectLayoutDocument(this.context.layout, (id) => {
            const host = this.hosts.get(id);
            const node = host?.el.gridstackNode;
            if (!host || !node) {
                return undefined;
            }
            const {i: _i, ...geometry} = position(id, node);
            return {...geometry, ...this.membership(host)};
        });
    }
    private paletteOver = (event: DragEvent) => {
        const record = [...this.grids.values()].find(({root}) => root === event.currentTarget);
        if (!record || !this.context.dragOverPlugin || !this.context.editMode) {
            this.clearPreview();
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const source = this.grids.get(`zone:${record.parent || DEFAULT_GROUP}`) || record;
        const raw = {
            ...this.context.dragOverPlugin.defaultLayout,
            ...this.context.dragProps?.layout,
        };
        const defaults = record.containerId
            ? {
                  w: Math.max(
                      1,
                      Math.round(
                          ((Number.isFinite(raw.w) ? raw.w : source.geometry.cols) *
                              source.geometry.stepX -
                              source.geometry.gapX +
                              record.geometry.gapX) /
                              record.geometry.stepX,
                      ),
                  ),
                  h: Math.max(
                      1,
                      Math.round(
                          (raw.h * source.geometry.stepY -
                              source.geometry.gapY +
                              record.geometry.gapY) /
                              record.geometry.stepY,
                      ),
                  ),
                  ...this.convertConstraints(raw, source, record, true),
              }
            : undefined;
        if (defaults) {
            if (hasInvertedConstraints(defaults)) {
                this.clearPreview();
                return;
            }
            const {minW = 1, maxW = Infinity, minH = 1, maxH = Infinity} = defaults;
            defaults.w = Math.min(maxW, Math.max(minW, defaults.w));
            defaults.h = Math.min(maxH, Math.max(minH, defaults.h));
        }
        const layout = this.readDocument();
        const sizes = this.context.onDropDragOver(
            event,
            record.parent,
            record.properties,
            layout.filter(
                (entry) =>
                    getGridKey(entry) ===
                        (record.containerId
                            ? `container:${record.containerId}`
                            : `zone:${record.parent || DEFAULT_GROUP}`) &&
                    entry.i !== TEMPORARY_ITEM_ID,
            ),
            undefined,
            defaults,
            record.containerId,
        );
        if (sizes === false) {
            this.clearPreview();
            return;
        }
        const entry = this.paletteEntry(record, event, sizes);
        if (!entry) {
            this.clearPreview();
            return;
        }
        if (this.hosts.get(TEMPORARY_ITEM_ID)?.key !== getGridKey(entry)) {
            this.clearPreview();
        }
        const {engine} = record;
        const samePosition = isEqual(entry, this.palettePosition);
        if (this.preview && !samePosition) {
            // Intermediate palette collisions must not displace widgets at the final cell.
            engine.restoreGesturePositions();
        }
        if (!engine.willItFit({id: entry.i, ...entry})) {
            this.clearPreview();
            return;
        }
        if (engine.layoutPolicy.preventCollision) {
            const bounded = {...entry};
            engine.nodeBoundFix(bounded);
            if (engine.collideAll(bounded, bounded).some(({id}) => id !== TEMPORARY_ITEM_ID)) {
                this.clearPreview();
                return;
            }
        }
        if (samePosition) {
            return;
        }
        if (!this.preview) {
            const key = getGridKey(entry);
            engine.setGestureStart(layout.filter((row) => getGridKey(row) === key));
        }
        const before = this.renderKey();
        this.preview = {
            id: TEMPORARY_ITEM_ID,
            type: this.context.dragOverPlugin.type,
            namespace: 'default',
            data: {},
        };
        const host = this.attach(TEMPORARY_ITEM_ID, entry);
        if (host) {
            this.palettePosition = entry;
            record.grid.engine.moveNodeCheck(
                requireValue(host.el.gridstackNode, 'host native node'),
                entry,
            );
        }
        if (before !== this.renderKey()) {
            this.forceUpdate();
        }
    };
    private paletteEntry(
        record: GridRecord,
        event: DragEvent,
        sizes: Exclude<ReturnType<DashKitContextValue['onDropDragOver']>, false>,
    ) {
        const rect = record.root.getBoundingClientRect();
        const scaleX = record.root.clientWidth ? rect.width / record.root.clientWidth : 1;
        const scaleY = record.root.clientHeight ? rect.height / record.root.clientHeight : scaleX;
        const entry: Omit<ConfigLayout, 'subGrid'> = {
            i: TEMPORARY_ITEM_ID,
            x: Math.max(
                0,
                Math.round((event.clientX - rect.left) / scaleX / record.geometry.stepX),
            ),
            y: Math.max(0, Math.round((event.clientY - rect.top) / scaleY / record.geometry.stepY)),
            w: sizes?.w || 3,
            h: sizes?.h || 3,
            ...(record.containerId ? {containerId: record.containerId} : {parent: record.parent}),
        };
        if (record.properties.isBounded) {
            const bounds = this.paletteBounds(record, entry);
            if (bounds.x < 0 || bounds.y < 0) {
                return undefined;
            }
            entry.x = Math.min(entry.x, Math.floor(bounds.x + 1e-7));
            entry.y = Math.min(entry.y, Math.floor(bounds.y + 1e-7));
        }
        return entry;
    }
    private paletteBounds(record: GridRecord, entry: ConfigLayout) {
        const rect = record.root.getBoundingClientRect();
        const scaleX = record.root.clientWidth ? rect.width / record.root.clientWidth : 1;
        const scaleY = record.root.clientHeight ? rect.height / record.root.clientHeight : scaleX;
        const visible = visibleGeometry(entry, record.geometry);
        return {
            x: (rect.width / scaleX - visible.width) / record.geometry.stepX,
            y:
                record.properties.autoSize === false ||
                record.properties.style?.height !== undefined
                    ? (rect.height / scaleY - visible.height) / record.geometry.stepY
                    : Infinity,
        };
    }
    private paletteDrop = (event: DragEvent) => {
        if (!this.preview) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        const host = requireValue(this.hosts.get(TEMPORARY_ITEM_ID), 'palette preview host');
        const record = requireValue(this.grids.get(host.key), 'host grid record');
        const node = requireValue(host.el.gridstackNode, 'host native node');
        const entry = position(TEMPORARY_ITEM_ID, node);
        const bounds = record.properties.isBounded ? this.paletteBounds(record, entry) : undefined;
        if (
            (bounds && (entry.x > bounds.x + 1e-7 || entry.y > bounds.y + 1e-7)) ||
            (record.grid.engine.maxRow &&
                requireValue(node.y, 'node.y') + requireValue(node.h, 'node.h') >
                    record.grid.engine.maxRow) ||
            requireValue(node.x, 'node.x') + requireValue(node.w, 'node.w') >
                record.grid.engine.column
        ) {
            this.clearPreview();
            return;
        }
        const item = {
            ...position(
                record.properties.droppingItem?.i || TEMPORARY_ITEM_ID,
                requireValue(host.el.gridstackNode, 'host native node'),
            ),
            ...this.membership(host),
        };
        const preview = this.preview;
        try {
            const layout = this.readDocument();
            // Native listeners can synchronously render the pending controlled drop in React 17.
            this.preview = undefined;
            this.context.onDrop(layout, item, event);
        } catch (error) {
            this.preview = preview;
            this.clearPreview();
            throw error;
        }
        this.palettePosition = undefined;
        record.engine.setGestureStart();
    };
    private paletteLeave = (event: DragEvent) => {
        const record = [...this.grids.values()].find(({root}) => root === event.currentTarget);
        if (!record) {
            return;
        }
        const {root} = record;
        // WebKit can emit a null relatedTarget when the preview appears beneath the pointer.
        const over = root.ownerDocument.elementFromPoint(event.clientX, event.clientY);
        if (!over || !root.contains(over)) {
            this.clearPreview();
        }
    };
    private clearPreview = () => {
        if (!this.preview) {
            return;
        }
        const host = this.hosts.get(TEMPORARY_ITEM_ID);
        if (host) {
            const record = this.grids.get(host.key);
            if (record) {
                const {grid, engine} = record;
                engine.setGestureStart();
                const restoring = engine.restoring;
                engine.restoring = true;
                try {
                    grid.removeWidget(host.el, false, false);
                } finally {
                    engine.restoring = restoring;
                }
            }
            host.el.remove();
            this.hosts.delete(TEMPORARY_ITEM_ID);
        }
        this.preview = undefined;
        this.palettePosition = undefined;
        // Reconcile against current saved/temporary edits, never the collision-shifted preview.
        this.sync();
        if (this.mounted) {
            this.forceUpdate();
        }
    };
    private adjustWidgetLayout = ({
        widgetId,
        needSetDefault,
        adjustedWidgetLayout,
    }: {
        widgetId: string;
        needSetDefault?: boolean;
        adjustedWidgetLayout?: WidgetLayout;
    }) => {
        if (needSetDefault) {
            this.autoHeightItems.delete(widgetId);
            this.context.revertToOriginalLayout(widgetId);
        } else if (adjustedWidgetLayout) {
            const entry: WidgetLayout | undefined = this.context.layout.find(
                ({i}) => i === widgetId,
            );
            if (entry) {
                const adjusted = {...adjustedWidgetLayout};
                if (entry.containerId) {
                    const remaining =
                        requireValue(
                            this.getProperties(getGridKey(entry)).maxRows,
                            'containing grid row capacity',
                        ) - entry.y;
                    adjusted.h = Math.min(adjusted.h, remaining);
                    if (adjusted.minH !== undefined) {
                        adjusted.minH = Math.min(adjusted.minH, adjusted.h);
                    }
                    if (adjusted.maxH !== undefined) {
                        adjusted.maxH = Math.min(adjusted.maxH, remaining);
                    }
                    const engine = requireValue(
                        this.grids.get(getGridKey(entry)),
                        'containing grid',
                    ).engine;
                    const proposal = new DashKitEngine({
                        column: engine.column,
                        maxRow: remaining + entry.y,
                        mode: 'float',
                        nodes: engine.nodes.map((node) => {
                            const saved = this.context.layout.find(({i}) => i === node.id);
                            const next = {...node};
                            if (saved) {
                                Object.assign(next, {
                                    x: saved.x,
                                    y: saved.y,
                                    w: saved.w,
                                    h: saved.h,
                                });
                            }
                            if (node.id === widgetId) {
                                Object.assign(next, adjusted);
                            }
                            next.el = undefined;
                            next.grid = undefined;
                            next.subGrid = undefined;
                            return next;
                        }),
                    });
                    proposal.layoutPolicy = engine.layoutPolicy;
                    // A bounded reflow can clamp a sibling into overlap instead of overflowing.
                    if (
                        !reflowAutoheight(
                            proposal,
                            new Set([
                                ...this.context.adjustedLayoutIds,
                                ...this.autoheightWidgets,
                                widgetId,
                            ]),
                        )
                    ) {
                        if (Math.max(entry.h, entry.minH ?? 0, entry.maxH ?? 0) > remaining) {
                            this.adjustWidgetLayout({widgetId, needSetDefault: true});
                        }
                        return;
                    }
                }
                this.autoHeightItems.add(widgetId);
                if (!isEqual(entry, adjusted)) {
                    this.context.memorizeOriginalLayout(widgetId, {...entry}, adjusted);
                }
            }
        }
    };
    private renderItem(
        item: ConfigItem,
        propertiesByGrid: Map<string, GridProperties>,
        placeholder = false,
    ) {
        const host = this.hosts.get(item.id);
        const node = host?.el.gridstackNode || this.context.layout.find(({i}) => i === item.id);
        const record = host && (this.grids.get(host.key) || host.lastRecord);
        if (!host || host.container || !node || !record) {
            return null;
        }
        const measured = visibleGeometry(position(item.id, node), record.geometry);
        const active = this.active?.id === item.id ? this.active : undefined;
        const {width, height} = active && !active.resize ? active : measured;
        const props = propertiesByGrid.get(host.key) || record.properties;
        if (!this.pluginCallbacks.has(item.id)) {
            this.pluginCallbacks.set(item.id, (value) => {
                if (value) {
                    this.plugins.set(item.id, value);
                } else {
                    this.plugins.delete(item.id);
                }
            });
        }
        return createPortal(
            <GridItem
                id={item.id}
                className={Object.entries({
                    'react-grid-item': true,
                    cssTransforms: props.useCSSTransforms !== false,
                    'react-draggable': props.isDraggable ?? this.context.editMode,
                    'react-resizable':
                        (props.isResizable ?? this.context.editMode) &&
                        props.resizeHandles?.length !== 0,
                    resizing: active?.resize,
                    'react-draggable-dragging': active?.resize === false,
                })
                    .filter(([, enabled]) => enabled)
                    .map(([name]) => name)
                    .join(' ')}
                item={item}
                style={{width, height}}
                fillParent
                layoutTransform={
                    props.useCSSTransforms === false
                        ? undefined
                        : `translate(${measured.left}px, ${measured.top}px)`
                }
                layout={this.context.layout}
                gridLayout={props}
                isDragging={Boolean(active)}
                isPlaceholder={placeholder}
                forwardedPluginRef={this.pluginCallbacks.get(item.id)}
                adjustWidgetLayout={this.adjustWidgetLayout}
                noOverlay={props.noOverlay ?? this.context.noOverlay}
                focusable={this.context.focusable}
                withCustomHandle={Boolean(this.context.draggableHandleClassName)}
                onItemFocus={(focusedItem) => {
                    host.el.classList.add('dashkit-grid-item_is-focused');
                    this.context.onItemFocus?.(focusedItem);
                }}
                onItemBlur={(blurredItem) => {
                    host.el.classList.remove('dashkit-grid-item_is-focused');
                    this.context.onItemBlur?.(blurredItem);
                }}
                onItemMountChange={this.context.onItemMountChange}
                onItemRender={this.context.onItemRender}
                data-dashkit-grid-cols={String(props.cols)}
                data-dashkit-grid-x={String(node.x)}
                data-dashkit-grid-y={String(node.y)}
                data-dashkit-grid-w={String(node.w)}
                data-dashkit-grid-h={String(node.h)}
                data-dashkit-grid-row-height={String(props.rowHeight)}
                data-dashkit-grid-margin-x={String(record.geometry.gapX)}
                data-dashkit-grid-margin-y={String(record.geometry.gapY)}
                data-dashkit-grid-padding-x={String(record.geometry.paddingX)}
                data-dashkit-grid-padding-y={String(record.geometry.paddingY)}
                data-dashkit-grid-use-css-transforms={String(props.useCSSTransforms !== false)}
            />,
            host.content,
            item.id,
        );
    }
}

export function GridStackLayout() {
    const context = React.useContext(DashKitContext);
    const canvas = React.useRef<GridStackCanvas>(null);
    const mobile = React.useRef<MobileLayout>(null);
    React.useImperativeHandle(
        context.forwardedMetaRef,
        () => ({
            getItemsMeta: () =>
                canvas.current?.getItemsMeta() ||
                context.getItemsMeta(mobile.current?.pluginsRefs || []),
            reloadItems: (options?: {targetIds?: string[]; force?: boolean}) =>
                canvas.current?.reloadItems(options),
        }),
        [context],
    );
    return context.registerManager.settings.isMobile ? (
        <div
            className={`dashkit dashkit_theme_${context.registerManager.settings.theme}`}
            data-dashkit-engine="gridstack"
        >
            <DashKitContext.Provider
                value={{
                    ...context,
                    configItems: context.configItems.filter(({id}) =>
                        context.layout.some(({i, subGrid}) => i === id && !subGrid),
                    ),
                }}
            >
                <MobileLayout ref={mobile} />
            </DashKitContext.Provider>
        </div>
    ) : (
        <GridStackCanvas ref={canvas} />
    );
}
