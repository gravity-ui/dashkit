import type {Config, ConfigLayout, GridStackContainer} from '../../shared';
import type {DashKitChangeEvent} from '../../typings';
import type {DashKitProps} from '../DashKit';

export type GridStackLayoutRow = ConfigLayout & {
    subGrid?: Pick<GridStackContainer, 'padding' | 'gap'> & {
        grid: Omit<GridStackContainer['grid'], 'cols'> & {cols: number | 'auto'};
    };
};

export type GridStackConfig = Omit<Config, 'layout'> & {layout: GridStackLayoutRow[]};

export type GridStackChangeEvent = Omit<DashKitChangeEvent, 'layout' | 'previousLayout'> & {
    layout: GridStackLayoutRow[];
    previousLayout: GridStackLayoutRow[];
};

export type DashKitGridStackProps = Omit<DashKitProps, 'config' | 'onChange'> & {
    config: GridStackConfig;
    onChange?: (data: {
        config: GridStackConfig;
        itemsStateAndParams: NonNullable<DashKitProps['itemsStateAndParams']>;
        groups?: DashKitProps['groups'];
    }) => void;
};

export type {GridStackContainer} from '../../shared';
