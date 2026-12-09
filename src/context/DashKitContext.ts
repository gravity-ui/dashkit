import React from 'react';

import type {RegisterManager, RegisterManagerPlugin} from '..//utils';
import type {DashKitProps} from '../components/DashKit';
import type {
    ConfigItem,
    ConfigLayout,
    DraggedOverItem,
    GlobalParams,
    ItemDragProps,
    ItemParams,
    ItemState,
    ItemStateAndParams,
    ItemStateAndParamsChangeOptions,
} from '../shared';
import type {ContextProps, PluginRef, ReactGridLayoutProps, SettingsProps} from '../typings';

export type DashkitPropsPassedToCtx = Pick<
    DashKitProps,
    | 'config'
    | 'groups'
    | 'noOverlay'
    | 'focusable'
    | 'editMode'
    | 'onItemMountChange'
    | 'onItemRender'
    | 'onItemFocus'
    | 'onItemBlur'
    | 'draggableHandleClassName'
    // default handlers bypass
    | 'onDragStart'
    | 'onDrag'
    | 'onDragStop'
    | 'onResizeStart'
    | 'onResize'
    | 'onResizeStop'
>;

export type TemporaryLayout = {
    data: ConfigLayout[];
    dragProps: ItemDragProps;
};

export type DashKitContextValue = DashkitPropsPassedToCtx & {
    context: ContextProps;
    settings: SettingsProps;
    globalParams: GlobalParams;

    registerManager: RegisterManager;
    forwardedMetaRef: React.ForwardedRef<any>;

    externalLayoutRevision: number;
    configItems: ConfigItem[];
    layout: ConfigLayout[];
    adjustedLayoutIds: string[];
    layoutChange: (
        layout: ConfigLayout[],
        canSave?: (savedLayout: ConfigLayout[]) => boolean,
    ) => void;
    temporaryLayout: TemporaryLayout | null;
    memorizeOriginalLayout: (
        widgetId: string,
        preAutoHeightLayout: ConfigLayout,
        postAutoHeightLayout: ConfigLayout,
    ) => void;
    revertToOriginalLayout: (widgetId: string) => void;

    itemsState: Record<string, ItemState>;
    itemsParams: Record<string, ItemParams>;
    onItemStateAndParamsChange: (
        id: string,
        stateAndParams: ItemStateAndParams,
        options?: ItemStateAndParamsChangeOptions,
    ) => void;

    getItemsMeta: (pluginsRefs: Array<PluginRef>) => Array<Promise<any>>;
    reloadItems: (
        pluginsRefs: Array<PluginRef>,
        data: {silentLoading: boolean; noVeil: boolean},
    ) => void;

    onDrop: (newLayout: ConfigLayout[], item: ConfigLayout, e?: MouseEvent) => void;
    onDropDragOver: (
        e: Event | undefined,
        group: string | undefined,
        gridProps: ReactGridLayoutProps,
        groupLayout: ConfigLayout[],
        sharedItem?: DraggedOverItem,
        defaultsOverride?: Partial<import('../typings').WidgetLayout>,
        containerId?: string,
    ) => {w?: number; h?: number} | false | undefined;
    outerDnDEnable: boolean;
    dragOverPlugin: null | RegisterManagerPlugin;
    dragProps?: ItemDragProps | null;
};

// SAFETY: withContext provides a complete value before rendering a DashKit layout or item.
const DashKitContext = React.createContext<DashKitContextValue>({} as DashKitContextValue);

export {DashKitContext};
