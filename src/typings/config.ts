import type {Layout} from 'react-grid-layout';

import type {Config, ConfigItem, ConfigLayout} from '../shared';

import type {CompactType, ReactGridLayoutProps} from './common';

export interface AddConfigItem extends Omit<ConfigItem, 'id' | 'namespace'> {
    id?: null;
    namespace?: string;
    layout?: Omit<ConfigLayout, 'i'>;
}
export type SetConfigItem = ConfigItem | AddConfigItem;

export type SetItemOptions = {
    excludeIds?: string[];
    useGlobalItems?: boolean;
};

export type GridReflowOptions = {
    cols: number;
    maxRows?: number;
    compactType?: CompactType;
};

export type ReflowLayoutOptions = {
    defaultProps: GridReflowOptions;
    groups?: Record<string, GridReflowOptions>;
};

export type AddNewItemOptions = SetItemOptions & {
    updateLayout?: ConfigLayout[];
    reflowLayoutOptions?: ReflowLayoutOptions;
};

export interface DashkitGroupRenderProps {
    config: Config;
    editMode: boolean;
    isMobile: boolean;
    items: ConfigItem[];
    layout: ConfigLayout[];
    context: any;
}

export interface DashKitGroup {
    id?: string;
    render?: (
        id: string,
        children: React.ReactNode,
        props: DashkitGroupRenderProps,
    ) => React.ReactNode;
    gridProperties?: (props: ReactGridLayoutProps) => ReactGridLayoutProps;
}

type ItemManipulationLayout = Layout & ConfigLayout;

export type ItemManipulationCallback = (eventData: {
    group?: string;
    layout: ItemManipulationLayout[];
    oldItem: ItemManipulationLayout;
    newItem: ItemManipulationLayout;
    placeholder: ItemManipulationLayout;
    e: MouseEvent;
    element: HTMLElement;
}) => void;
