import React from 'react';

import {DRAGGABLE_CANCEL_CLASS_NAME} from '../../constants';
import {DashKitContext} from '../../context';
import type {ConfigItem, ConfigLayout} from '../../shared';
import type {PluginRef, PluginWidgetProps, ReactGridLayoutProps} from '../../typings';
import GridItem from '../GridItem/GridItem';

import {Layout} from './ReactGridLayout';
import type {GroupCallbacks} from './types';
import {shallowArrayEqual, shallowObjectEqual} from './utils';

export interface GroupLayoutProps {
    group: string;
    renderItems: ConfigItem[];
    groupContents?: ReadonlyMap<string, React.ReactNode>;
    layoutRestoreRevision: number;

    // Pre-computed by GridLayout.renderGroup (stable refs via getMemoGroupProps)
    properties: Partial<ReactGridLayoutProps>;
    compactType: 'vertical' | 'horizontal' | null | undefined;
    callbacks: GroupCallbacks;
    layout: ConfigLayout[];
    temporaryPlaceholder: React.ReactNode;

    // Refs read imperatively by DragOverLayout — no re-render on drag start.
    isDragCaptured: boolean;
    dragStateRef: React.MutableRefObject<{isDragging: boolean; sourceGroup: string | null}>;
    sharedDragPositionRef: React.MutableRefObject<{offsetX: number; offsetY: number} | null>;
    groupResetRegistryRef: React.MutableRefObject<Map<string, () => void>>;

    // Drag state scoped to this group only (always false/null for non-source groups)
    isAnyDragging: boolean;
    currentDraggingItemId: string | null;
    isAnyDraggedOut: boolean;

    // Stable instance method refs from GridLayout (arrow function class properties)
    adjustWidgetLayout: PluginWidgetProps['adjustWidgetLayout'];
    getMemoForwardRefCallback: (id: string) => (ref: PluginRef) => void;
}

function groupLayoutPropsAreEqual(prev: GroupLayoutProps, next: GroupLayoutProps): boolean {
    const needRerenderIfChanged =
        prev.group !== next.group ||
        prev.layout !== next.layout ||
        prev.groupContents !== next.groupContents ||
        prev.layoutRestoreRevision !== next.layoutRestoreRevision ||
        !shallowArrayEqual(prev.renderItems, next.renderItems) ||
        !shallowObjectEqual(prev.properties, next.properties);

    // Drag refs are stable and never trigger re-renders; only group-scoped state matters.
    const needRerenderGroupScoped =
        prev.isDragCaptured !== next.isDragCaptured ||
        prev.isAnyDragging !== next.isAnyDragging ||
        prev.currentDraggingItemId !== next.currentDraggingItemId ||
        prev.isAnyDraggedOut !== next.isAnyDraggedOut;

    const hasTmpPlaceholderChanged = prev.temporaryPlaceholder !== next.temporaryPlaceholder;

    return !needRerenderIfChanged && !needRerenderGroupScoped && !hasTmpPlaceholderChanged;
}

export const GroupLayout = React.memo(function GroupLayout({
    group,
    renderItems,
    groupContents,
    layoutRestoreRevision,
    properties,
    compactType,
    callbacks,
    layout,
    temporaryPlaceholder,
    dragStateRef,
    sharedDragPositionRef,
    groupResetRegistryRef,
    isDragCaptured,
    isAnyDragging,
    currentDraggingItemId,
    isAnyDraggedOut,
    adjustWidgetLayout,
    getMemoForwardRefCallback,
}: GroupLayoutProps) {
    const {
        editMode,
        noOverlay,
        focusable,
        draggableHandleClassName,
        outerDnDEnable,
        onItemMountChange,
        onItemRender,
        onItemFocus,
        onItemBlur,
        externalLayoutRevision,
    } = React.useContext(DashKitContext);

    // Use group-specific noOverlay if it was explicitly set via groupGridProperties,
    // otherwise fallback to the dashboard-level noOverlay from context.
    const resolvedNoOverlay = 'noOverlay' in properties ? properties.noOverlay : noOverlay;

    // Memoize items array; non-source groups have stable false/null drag props so React skips their subtrees.
    const itemElements = React.useMemo(() => {
        return renderItems.map((item) => {
            const keyId = item.id;

            const isDragging = editMode && isAnyDragging && keyId === currentDraggingItemId;
            const isDraggedOut = isDragging && isAnyDraggedOut;

            return (
                <GridItem
                    key={keyId}
                    forwardedPluginRef={getMemoForwardRefCallback(keyId)}
                    id={keyId}
                    item={item}
                    groupContent={groupContents?.get(keyId)}
                    layout={layout}
                    adjustWidgetLayout={adjustWidgetLayout}
                    isDragging={isDragging}
                    isDraggedOut={isDraggedOut || undefined}
                    noOverlay={resolvedNoOverlay}
                    focusable={focusable}
                    withCustomHandle={Boolean(draggableHandleClassName)}
                    onItemMountChange={onItemMountChange}
                    onItemRender={onItemRender}
                    gridLayout={properties}
                    onItemFocus={onItemFocus}
                    onItemBlur={onItemBlur}
                />
            );
        });
    }, [
        renderItems,
        groupContents,
        isAnyDragging,
        currentDraggingItemId,
        isAnyDraggedOut,
        layout,
        adjustWidgetLayout,
        resolvedNoOverlay,
        focusable,
        draggableHandleClassName,
        onItemMountChange,
        onItemRender,
        properties,
        onItemFocus,
        onItemBlur,
        getMemoForwardRefCallback,
        editMode,
    ]);

    const isDraggable = properties.isDraggable ?? editMode;
    const isResizable = properties.isResizable ?? editMode;
    // Preserve group positions during native compaction while allowing explicit edits.
    const nativeLayout = React.useMemo(
        () =>
            groupContents
                ? layout.map((row) =>
                      row.subGrid ? {...row, static: true, isDraggable, isResizable} : row,
                  )
                : layout,
        [groupContents, layout, isDraggable, isResizable],
    );

    return (
        <Layout
            key={`group_${group}`}
            isDraggable={editMode}
            externalLayoutRevision={externalLayoutRevision + layoutRestoreRevision}
            isResizable={editMode}
            {...properties}
            compactType={compactType}
            layout={nativeLayout}
            draggableCancel={`.${DRAGGABLE_CANCEL_CLASS_NAME}`}
            draggableHandle={draggableHandleClassName ? `.${draggableHandleClassName}` : undefined}
            onDragStart={callbacks.onDragStart}
            onDrag={callbacks.onDrag}
            onDragStop={callbacks.onDragStop}
            onResizeStart={callbacks.onResizeStart}
            onResize={callbacks.onResize}
            onResizeStop={callbacks.onResizeStop}
            onDragTargetRestore={callbacks.onDragTargetRestore}
            onDropDragOver={callbacks.onDropDragOver}
            onDrop={callbacks.onDrop}
            dragStateRef={dragStateRef}
            sharedDragPositionRef={sharedDragPositionRef}
            groupResetRegistryRef={groupResetRegistryRef}
            group={group}
            isDragCaptured={isDragCaptured}
            isDroppable={Boolean(outerDnDEnable) && editMode}
        >
            {itemElements}
            {temporaryPlaceholder}
        </Layout>
    );
}, groupLayoutPropsAreEqual);
