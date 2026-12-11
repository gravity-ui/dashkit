import {DEFAULT_GROUP} from '../../constants/common';
import type {DashKitGroup, ReactGridLayoutProps} from '../../typings';

import {getGridKey} from './document';
import type {ResolvedContainer, resolveLayout} from './document';
import type {LayoutPolicy} from './engine';
import {getContainerMaxRows} from './geometry';
import {requireValue} from './invariants';

export type GridProperties = ReactGridLayoutProps &
    Required<Pick<ReactGridLayoutProps, 'cols' | 'rowHeight' | 'margin' | 'containerPadding'>>;

// Static edits and mounted grids must resolve the same geometry and inherited interactions.
export function getGridProperties(
    key: string,
    defaults: ReactGridLayoutProps,
    groups?: DashKitGroup[],
    containers?: ResolvedContainer[],
): GridProperties {
    if (key.startsWith('container:')) {
        const id = key.slice('container:'.length);
        const container = requireValue(
            containers?.find((entry) => entry.id === id),
            `container descriptor for "${id}"`,
        );
        const zone = getGridProperties(
            `zone:${container.parent || DEFAULT_GROUP}`,
            defaults,
            groups,
        );
        return {
            ...defaults,
            isDraggable: zone.isDraggable,
            isResizable: zone.isResizable,
            isBounded: zone.isBounded,
            preventCollision: zone.preventCollision,
            resizeHandles: zone.resizeHandles,
            resizeHandle: zone.resizeHandle,
            useCSSTransforms: zone.useCSSTransforms,
            transformScale: zone.transformScale,
            transformScaleRef: zone.transformScaleRef,
            noOverlay: zone.noOverlay,
            droppingItem: zone.droppingItem,
            autoSize: false,
            ...container.grid,
            allowOverlap: container.grid.allowOverlap ?? false,
            width: undefined,
            style: undefined,
            verticalCompact: undefined,
            margin: container.gap,
            containerPadding: [0, 0],
            maxRows: getContainerMaxRows(
                container,
                getGridProperties(getGridKey(container), defaults, groups, containers),
            ),
        };
    }
    const group = groups?.find(({id}) => key === `zone:${id || DEFAULT_GROUP}`);
    const properties = group?.gridProperties ? group.gridProperties({...defaults}) : defaults;
    // A partial group callback retains the legacy renderer's geometry defaults.
    return {
        ...properties,
        cols: properties.cols ?? 12,
        rowHeight: properties.rowHeight ?? 150,
        margin: properties.margin || [10, 10],
        containerPadding: properties.containerPadding || properties.margin || [10, 10],
    };
}

export function getLayoutPolicy(properties: ReactGridLayoutProps): LayoutPolicy {
    const compactType = properties.compactType === undefined ? 'vertical' : properties.compactType;
    return {
        compactType: properties.verticalCompact === false ? null : compactType,
        allowOverlap: properties.allowOverlap,
        preventCollision: properties.preventCollision,
    };
}

export function getGridStackMode({compactType, allowOverlap}: LayoutPolicy): 'top' | 'float' {
    return compactType === 'vertical' && !allowOverlap ? 'top' : 'float';
}

export function validateNestedLayout(
    {rows, containers}: ReturnType<typeof resolveLayout>,
    defaults: ReactGridLayoutProps,
    groups?: DashKitGroup[],
) {
    for (const entry of rows) {
        if (!entry.containerId) {
            continue;
        }
        const props = getGridProperties(getGridKey(entry), defaults, groups, containers);
        if (
            entry.y + entry.h > requireValue(props.maxRows, 'props.maxRows') + 1e-7 ||
            entry.x + entry.w > props.cols
        ) {
            throw new Error(
                `DashKitGridStack: child "${entry.i}" exceeds its container content bounds`,
            );
        }
    }
}
