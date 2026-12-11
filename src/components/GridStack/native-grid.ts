import {DashKitEngine} from './engine';
import type {GridProperties} from './grid-properties';
import {requireValue} from './invariants';
import {DDManager, GridStack, Utils} from './runtime';
import type {DDElementHost, GridItemHTMLElement, GridStackNode, GridStackOptions} from './runtime';

function pointerDropShape({clientX: left, clientY: top}: MouseEvent) {
    return {left, top, right: left + 1, bottom: top + 1, width: 1, height: 1};
}

function scrollPadding(value: string, height: number) {
    const amount = Number.parseFloat(value) || 0;
    return value.endsWith('%') ? (amount / 100) * height : amount;
}

function visibleScrollEdges(scrollEl: HTMLElement) {
    const viewport = Utils.getVisibleViewport();
    const {scrollPaddingTop, scrollPaddingBottom} = getComputedStyle(scrollEl);
    const rect = scrollEl.getBoundingClientRect();
    if (scrollPaddingTop === 'auto' && scrollPaddingBottom === 'auto') {
        return {
            top: Math.max(viewport.top, rect.top),
            bottom: Math.min(viewport.bottom, rect.bottom),
        };
    }

    const height = scrollEl.clientHeight;
    const top = scrollEl === document.scrollingElement ? 0 : rect.top + scrollEl.clientTop;

    return {
        top: Math.max(viewport.top, top + scrollPadding(scrollPaddingTop, height)),
        bottom: Math.min(
            viewport.bottom,
            top + height - scrollPadding(scrollPaddingBottom, height),
        ),
    };
}

type Transform = {xScale: number; yScale: number; xOffset: number; yOffset: number};
type NativeDraggable = {
    dragTransform: Transform;
    dragOffset?: {offsetX: number; offsetTop: number};
    helperContainment?: HTMLElement;
};
type NativeResizable = {
    option: {
        maxWidth: number;
        maxWidthMoveLeft: number;
        maxHeight: number;
        maxHeightMoveUp: number;
    };
    rectScale: {x: number; y: number};
    startEvent?: MouseEvent;
    originalRect?: DOMRect;
    temporalRect?: {width: number; height: number; left: number; right: number; top: number};
    scrollEl: HTMLElement;
    scrollY: number;
    scrolled: number;
};
type UI = {position: {left: number; top: number}; size?: {width: number; height: number}};
type NativeInternals = {
    dragTransform: Transform;
    placeholder: GridItemHTMLElement;
    _extraDragRow?: number;
    _leave(el: GridItemHTMLElement, helper?: GridItemHTMLElement): void;
    _updateContainerHeight(): GridStack;
    _writePosAttr(el: GridItemHTMLElement, node: GridStackNode): GridStack;
    _onStartMoving(
        el: GridItemHTMLElement,
        event: Event,
        ui: UI,
        node: GridStackNode,
        width: number,
        height: number,
    ): void;
    _dragOrResize(
        el: GridItemHTMLElement,
        event: Event,
        ui: UI,
        node: GridStackNode,
        width: number,
        height: number,
    ): void;
};
const NativeBase = GridStack as unknown as new (
    root: HTMLElement,
    options: GridStackOptions,
) => GridStack & NativeInternals;

/** Keep DashKit transform options at the native DOM boundary, outside React's portal subtree. */
export class DashKitNativeGrid extends NativeBase {
    properties?: () => GridProperties;
    onCancel?: () => void;
    restoreDragOrigin?: (node: GridStackNode, x: number, y: number) => boolean;
    private resizeEvent?: MouseEvent;
    private resizeLimits?: NativeResizable['option'];
    private motionEvent?: Pick<MouseEvent, 'clientX' | 'clientY'>;
    private readonly transformProbes = new Map<HTMLElement, HTMLElement>();

    constructor(root: HTMLElement, options: GridStackOptions) {
        super(root, options);
        document.addEventListener('keydown', this.blockRotation, true);
    }

    destroy(removeDOM?: boolean) {
        document.removeEventListener('keydown', this.blockRotation, true);
        this.clearTransformProbes();
        return super.destroy(removeDOM);
    }

    clearTransformProbes() {
        for (const probe of this.transformProbes.values()) {
            probe.remove();
        }
        this.transformProbes.clear();
    }

    rotate() {
        // DashKit layouts have no rotation; native R would bypass plugin constraints.
        return this;
    }

    cancelDrag() {
        // React owns these portal targets; native cancellation must not delete external subtrees.
        this.onCancel?.();
    }

    hasPreview() {
        return this.placeholder.parentElement === this.el;
    }

    clearDragRows() {
        if (this._extraDragRow) {
            this._extraDragRow = 0;
            this._updateContainerHeight();
        }
    }

    _sortDom() {
        // In overlap grids, saved item order defines stacking.
        if (this.properties?.().allowOverlap) {
            return this;
        }
        for (const {subGrid} of this.engine.nodes) {
            if (subGrid instanceof DashKitNativeGrid) {
                subGrid._sortDom();
            }
        }
        if (this.engine.nodes.length < 2) {
            return this;
        }
        this.engine.sortNodes();
        const root: HTMLElement & {moveBefore?(element: Node, before: Node | null): void} = this.el;
        const elements = new Set<Element | undefined>(this.engine.nodes.map(({el}) => el));
        let next = root.firstElementChild;
        for (const {el} of this.engine.nodes) {
            if (el?.parentElement !== root) {
                continue;
            }
            // A transferred host can remain in the source DOM after its native node is removed.
            while (next && !elements.has(next)) {
                next = next.nextElementSibling;
            }
            if (el === next) {
                next = el.nextElementSibling;
            } else if (root.moveBefore) {
                root.moveBefore(el, next);
            } else {
                root.insertBefore(el, next);
            }
        }
        return this;
    }

    _leave(el: GridItemHTMLElement, helper?: GridItemHTMLElement) {
        // A newly accepted grid calls _leave again after owning DDManager.dropElement.
        const next = DDManager.dropElement;
        if (this.properties?.().isBounded && this.hasPreview() && (!next || next.el === this.el)) {
            return;
        }
        super._leave(el, helper);
        if (this.engine instanceof DashKitEngine) {
            this.engine.restoreGesturePositions();
        }
        this.clearDragRows();
    }

    refreshMotionScale(el: GridItemHTMLElement, event: Event, resize: boolean) {
        this.refreshScale(el, true, resize);
        this.motionEvent = (event as TouchEvent).touches?.[0] || (event as MouseEvent);
    }

    _updateContainerHeight() {
        const props = this.properties?.();
        if (!props) {
            return super._updateContainerHeight();
        }
        // Restore flushes positions and height once after all nodes are in place.
        if (
            this.engine &&
            !this.engine.batchMode &&
            !(this.engine instanceof DashKitEngine && this.engine.restoring)
        ) {
            const bottom = this.engine.nodes.reduce(
                (max, node) =>
                    Math.max(max, requireValue(node.y, 'node.y') + requireValue(node.h, 'node.h')),
                0,
            );
            const displayRows = bottom + (this._extraDragRow || 0);
            const paddingY = props.containerPadding[1];
            const fixed = props.autoSize === false || props.style?.height !== undefined;
            const wrapper = this.el.parentElement;
            // Read the fixed canvas before writing heights; GridStack's default height is replaced here.
            const fixedHeight = fixed ? wrapper?.clientHeight || 0 : 0;
            this.el.setAttribute(
                'gs-current-row',
                String(this.getRow() + (this._extraDragRow || 0)),
            );
            if (wrapper && !fixed) {
                wrapper.style.height = `${displayRows ? Math.max(0, displayRows * this.getCellHeight(true) - props.margin[1] + 2 * paddingY) : 0}px`;
            }
            this.el.style.minHeight = '';
            this.el.style.height = fixed
                ? `${Math.max(0, fixedHeight - 2 * paddingY)}px`
                : `${Math.max(0, displayRows * this.getCellHeight(true) - props.margin[1])}px`;
        }
        return this;
    }

    prepareDragDrop(el: GridItemHTMLElement, force?: boolean) {
        super.prepareDragDrop(el, force);
        const drag = (el as DDElementHost).ddElement?.ddDraggable as
            | (NonNullable<NonNullable<DDElementHost['ddElement']>['ddDraggable']> & {
                  _dropShape: typeof pointerDropShape;
                  _getHandleBox: () => undefined;
                  _scrollEdges: typeof visibleScrollEdges;
              })
            | undefined;
        if (drag) {
            // DashKit chooses drop zones by pointer position, regardless of where the widget was grabbed.
            drag._dropShape = pointerDropShape;
            drag._getHandleBox = () => undefined;
            // Sticky controls can obscure part of the scrollport.
            drag._scrollEdges = visibleScrollEdges;
        }
        return this;
    }

    setDragHandles(el: GridItemHTMLElement, selector: string, elements: Element[]) {
        const draggable = (el as DDElementHost).ddElement?.ddDraggable;
        if (!draggable) {
            return;
        }
        // GridStack caches handle targets; preserve native callbacks and React resize portals.
        const native = draggable as typeof draggable & {dragEls: Element[]};
        if (
            native.option.handle === selector &&
            native.dragEls.length === elements.length &&
            elements.every((element, index) => element === native.dragEls[index])
        ) {
            return;
        }
        native.disable();
        native.updateOption({handle: selector});
        native.dragEls = elements;
        native.enable();
        this.opts.draggable = {...this.opts.draggable, handle: selector};
        this.prepareDragDrop(el);
    }

    refreshPositions() {
        this._updateContainerHeight();
        this.engine.nodes.forEach((node) => node.el && this._writePosAttr(node.el, node));
    }

    _writePosAttr(elInput: GridItemHTMLElement, node: GridStackNode) {
        const el = elInput;
        super._writePosAttr(el, node);
        if (
            (!el.classList.contains('ui-draggable-dragging') &&
                !el.classList.contains('ui-resizable-resizing')) ||
            el.classList.contains('grid-stack-placeholder')
        ) {
            // Native defaults clamp sub-cell dimensions to one cell.
            el.style.width = `calc(${node.w} * var(--gs-column-width))`;
            el.style.height = `calc(${node.h} * var(--gs-cell-height))`;
            if (this.properties?.().useCSSTransforms === false) {
                el.style.transform = '';
            } else {
                // The canvas owns this unscaled pixel width; DOM measurement here forces layout per node.
                const width = parseFloat(this.el.style.width);
                const cellWidth = Number.isFinite(width)
                    ? width / this.getColumn()
                    : this.cellWidth();
                el.style.transform = `translate(${(node.x || 0) * cellWidth}px, ${(node.y || 0) * this.getCellHeight(true)}px)`;
                el.style.left = '0px';
                el.style.top = '0px';
            }
        }
        return this;
    }

    _onStartMoving(
        elInput: GridItemHTMLElement,
        event: Event,
        uiInput: UI,
        node: GridStackNode,
        width: number,
        height: number,
    ) {
        const el = elInput;
        let ui = uiInput;
        const host = el as GridItemHTMLElement & {
            ddElement?: {
                ddResizable?: NativeResizable;
                ddDraggable?: {
                    mouseDownEvent?: MouseEvent;
                    dragOffset?: {offsetX: number; offsetTop: number};
                    _dragFollow(event: MouseEvent): void;
                    ui(): UI;
                };
            };
        };
        const drag = event.type === 'dragstart' ? host.ddElement?.ddDraggable : undefined;
        el.style.transform = '';
        if (event.type === 'dragstart') {
            ui = this.boundDrag(el, drag?.ui() || ui);
        }
        super._onStartMoving(el, event, ui, node, width, height);
        if (event.type === 'resizestart') {
            this.resizeEvent = event as MouseEvent;
            const resize = host.ddElement?.ddResizable;
            this.resizeLimits = resize ? {...resize.option} : undefined;
        }
        // Native start already captured the widget rectangle before its transform was cleared.
        this.refreshScale(el, event.type !== 'resizestart', event.type === 'resizestart');
        if (drag?.mouseDownEvent && drag.dragOffset) {
            const pointer = event as MouseEvent;
            // Native dragging anchors at the first move; retain the grab point from mousedown.
            const dx = pointer.clientX - drag.mouseDownEvent.clientX;
            drag.dragOffset.offsetX += this.opts.rtl ? -dx : dx;
            drag.dragOffset.offsetTop += pointer.clientY - drag.mouseDownEvent.clientY;
            drag._dragFollow(pointer);
            // Start has already measured this pointer's transform.
            this.motionEvent = pointer;
            this._dragOrResize(
                el,
                Utils.initEvent(pointer, {type: 'drag'}),
                drag.ui(),
                node,
                width,
                height,
            );
        }
    }

    _dragOrResize(
        el: GridItemHTMLElement,
        event: Event,
        uiInput: UI,
        nodeInput: GridStackNode,
        width: number,
        height: number,
    ) {
        let ui = uiInput;
        const node = nodeInput;
        if (event.type === 'drag' && el.gridstackNode !== node) {
            return;
        }
        const pointer = event as MouseEvent;
        const motion = this.motionEvent;
        this.motionEvent = undefined;
        if (!motion || motion.clientX !== pointer.clientX || motion.clientY !== pointer.clientY) {
            this.refreshScale(el, true, event.type === 'resize');
        }
        if (event.type === 'resize') {
            this.resizeEvent = event as MouseEvent;
        }
        if (event.type === 'drag') {
            ui = this.boundDrag(el, ui);
        }
        const moving = node as GridStackNode & {_temporaryRemoved?: boolean};
        if (event.type === 'drag' && moving._temporaryRemoved && el.gridstackNode === node) {
            // A short auto-sized source must keep following the pointer until another grid accepts it.
            this.placeholder.gridstackNode = node;
            this.el.appendChild(this.placeholder);
            node.el = this.placeholder;
            this.engine.addNode(node);
        }
        if (event.type === 'drag') {
            // Match native cell rounding, including the request native skips when it equals the live position.
            const x = Math.round(ui.position.left / width);
            const y = Math.round(ui.position.top / height);
            const returned = this.restoreDragOrigin?.(node, x, y);
            const engine = this.engine;
            const movedInPlace =
                !returned &&
                x === node.x &&
                y === node.y &&
                engine instanceof DashKitEngine &&
                engine.previewGesture(node, {
                    x,
                    y,
                    cellWidth: width,
                    cellHeight: height,
                    rect: {
                        x: ui.position.left,
                        y: ui.position.top,
                        w: ui.size?.width ?? (node.w ?? 1) * width,
                        h: ui.size?.height ?? (node.h ?? 1) * height,
                    },
                });
            if (returned || movedInPlace) {
                if (engine instanceof DashKitEngine) {
                    engine.cacheRects(width, height, 0, 0, 0, 0);
                }
                this.clearDragRows();
                this._writePosAttr(el, node);
                this.triggerEvent(event, el);
                return;
            }
        }
        super._dragOrResize(el, event, ui, node, width, height);
    }

    refreshScale(el: GridItemHTMLElement, rebaseResize = true, resize = false) {
        // Public start callbacks can detach the grid before native start resumes.
        if (!this.el?.isConnected || this.el.gridstack !== this) {
            return;
        }
        const props = this.properties?.();
        const scale = props?.transformScaleRef?.current ?? props?.transformScale;
        if (scale !== undefined && (!Number.isFinite(scale) || scale <= 0)) {
            throw new Error('DashKitGridStack: transformScale must be finite and positive');
        }
        const gridTransform =
            scale === undefined
                ? this.measureTransform(this.el)
                : {
                      xScale: 1 / scale,
                      yScale: 1 / scale,
                      xOffset: this.dragTransform.xOffset,
                      yOffset: this.dragTransform.yOffset,
                  };
        const {xScale, yScale} = gridTransform;
        if (!Number.isFinite(xScale) || xScale <= 0 || !Number.isFinite(yScale) || yScale <= 0) {
            throw new Error('DashKitGridStack: transformScale must be finite and positive');
        }
        this.dragTransform.xScale = xScale;
        this.dragTransform.yScale = yScale;
        if (scale === undefined) {
            this.dragTransform.xOffset = gridTransform.xOffset;
            this.dragTransform.yOffset = gridTransform.yOffset;
        }
        const element = el as GridItemHTMLElement & {
            ddElement?: {
                ddDraggable?: NativeDraggable;
                ddResizable?: NativeResizable;
            };
        };
        if (!resize && element.ddElement?.ddDraggable) {
            this.refreshDraggableScale(element.ddElement.ddDraggable, scale, xScale, yScale);
        }
        if (resize && element.ddElement?.ddResizable) {
            this.refreshResizableScale(
                el,
                element.ddElement.ddResizable,
                scale,
                xScale,
                yScale,
                rebaseResize,
            );
        }
    }

    private measureTransform(parent: HTMLElement): Transform {
        let probe = this.transformProbes.get(parent);
        if (!probe) {
            probe = parent.ownerDocument.createElement('div');
            Utils.addElStyles(probe, {
                position: 'fixed',
                opacity: '0',
                pointerEvents: 'none',
                top: '0px',
                left: '0px',
                width: '1px',
                height: '1px',
                zIndex: '-999999',
            });
            parent.appendChild(probe);
            this.transformProbes.set(parent, probe);
        }

        // Read live CSS zoom without mutating the DOM on every pointer move.
        const {width, height, left, top} = probe.getBoundingClientRect();
        return {xScale: 1 / width, yScale: 1 / height, xOffset: left, yOffset: top};
    }

    private refreshResizableScale(
        el: GridItemHTMLElement,
        resizeInput: NativeResizable,
        scale: number | undefined,
        xScale: number,
        yScale: number,
        rebaseResize: boolean,
    ) {
        const resize = resizeInput;
        const resizeTransform =
            scale === undefined && el.parentElement
                ? this.measureTransform(el.parentElement)
                : undefined;
        const nextScale = {
            x: resizeTransform?.xScale ?? xScale,
            y: resizeTransform?.yScale ?? yScale,
        };
        if (resize.startEvent && this.resizeLimits) {
            // Native maxima clamp screen pixels; retain layout limits when zoom changes.
            resize.option.maxWidth = this.resizeLimits.maxWidth / nextScale.x;
            resize.option.maxWidthMoveLeft = this.resizeLimits.maxWidthMoveLeft / nextScale.x;
            resize.option.maxHeight = this.resizeLimits.maxHeight / nextScale.y;
            resize.option.maxHeightMoveUp = this.resizeLimits.maxHeightMoveUp / nextScale.y;
        }
        if (
            rebaseResize &&
            resize.startEvent &&
            resize.originalRect &&
            (resize.rectScale.x !== nextScale.x || resize.rectScale.y !== nextScale.y)
        ) {
            // Native resize deltas use screen pixels; retain current layout units after zoom.
            resize.originalRect = el.getBoundingClientRect();
            resize.startEvent = this.resizeEvent || resize.startEvent;
            resize.scrollY = resize.scrollEl.scrollTop;
            resize.scrolled = 0;
            delete resize.temporalRect;
        }
        resize.rectScale = nextScale;
    }

    private refreshDraggableScale(
        drag: NativeDraggable,
        scale: number | undefined,
        xScale: number,
        yScale: number,
    ) {
        const previous = drag.dragTransform;
        const current =
            scale === undefined && drag.helperContainment
                ? this.measureTransform(drag.helperContainment)
                : undefined;
        const dragXScale = current?.xScale ?? xScale;
        const dragYScale = current?.yScale ?? yScale;
        if (
            !Number.isFinite(dragXScale) ||
            dragXScale <= 0 ||
            !Number.isFinite(dragYScale) ||
            dragYScale <= 0
        ) {
            throw new Error('DashKitGridStack: transformScale must be finite and positive');
        }
        const offset = drag.dragOffset;
        if (
            offset &&
            drag.helperContainment &&
            (previous.xScale !== dragXScale || previous.yScale !== dragYScale)
        ) {
            const transform = current ?? this.measureTransform(drag.helperContainment);
            // Keep the original unscaled grab point when zoom changes during a drag.
            offset.offsetX =
                ((offset.offsetX + previous.xOffset) * previous.xScale) / dragXScale -
                transform.xOffset;
            offset.offsetTop =
                ((offset.offsetTop + previous.yOffset) * previous.yScale) / dragYScale -
                transform.yOffset;
            previous.xOffset = transform.xOffset;
            previous.yOffset = transform.yOffset;
        }
        previous.xScale = dragXScale;
        previous.yScale = dragYScale;
    }

    private blockRotation = (event: KeyboardEvent) => {
        if (
            (event.key === 'r' || event.key === 'R') &&
            this.el.querySelector(':scope > .ui-draggable-dragging')
        ) {
            // Native DD also swaps its saved dimensions after rotate(), even when rotate is a no-op.
            event.stopImmediatePropagation();
        }
    };

    private boundDrag(elInput: GridItemHTMLElement, ui: UI): UI {
        const el = elInput;
        if (!this.properties?.().isBounded) {
            return ui;
        }
        const bounds = this.el.getBoundingClientRect();
        const rect = el.getBoundingClientRect();
        const scaleX = this.el.clientWidth / bounds.width || 1;
        const scaleY = this.el.clientHeight / bounds.height || 1;
        const helperScaleX = el.offsetWidth / rect.width || 1;
        const helperScaleY = el.offsetHeight / rect.height || 1;
        const dx =
            Math.max(bounds.left, Math.min(rect.left, bounds.right - rect.width)) - rect.left;
        const dy = Math.max(bounds.top, Math.min(rect.top, bounds.bottom - rect.height)) - rect.top;
        // Native drag helpers are fixed-positioned and can escape even when the engine is bounded.
        if (dx) {
            if (this.opts.rtl) {
                el.style.right = `${(parseFloat(el.style.right) || 0) - dx * helperScaleX}px`;
            } else {
                el.style.left = `${(parseFloat(el.style.left) || 0) + dx * helperScaleX}px`;
            }
        }
        if (dy) {
            el.style.top = `${(parseFloat(el.style.top) || 0) + dy * helperScaleY}px`;
        }
        return {
            ...ui,
            position: {
                left: ui.position.left + (this.opts.rtl ? -dx : dx) * scaleX,
                top: ui.position.top + dy * scaleY,
            },
        };
    }
}
