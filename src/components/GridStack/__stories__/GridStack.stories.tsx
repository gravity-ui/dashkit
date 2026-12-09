import React from 'react';

import type {Meta, StoryFn} from '@storybook/react';

import type {Config} from '../../../shared';
import type {DashKitProps} from '../../DashKit/DashKit';
import {CssApiShowcase} from '../../DashKit/__stories__/CssApiShowcase';
import {DashKitDnDShowcase} from '../../DashKit/__stories__/DashKitDnDShowcase';
import {DashKitGroupsShowcase} from '../../DashKit/__stories__/DashKitGroupsShowcase';
import {DashKitShowcase} from '../../DashKit/__stories__/DashKitShowcase';
import {DEFAULT_DASHKIT_ARGS} from '../../DashKit/__stories__/setup';
import {DashKitGridStack} from '../DashKitGridStack';

DashKitGridStack.reloadPlugins({
    type: 'flat-gridstack-example',
    renderer: ({data}) => <div>{String(data.text)}</div>,
});
const initial: Config = {
    salt: 'flat-gridstack',
    counter: 1,
    aliases: {},
    connections: [],
    items: [
        {
            id: 'title',
            type: 'flat-gridstack-example',
            namespace: 'default',
            data: {text: 'Native flat layout'},
        },
    ],
    layout: [{i: 'title', x: 0, y: 0, w: 12, h: 2}],
};
function FlatExample({initialConfig = initial}: {initialConfig?: Config}) {
    const [config, setConfig] = React.useState(initialConfig);
    return (
        <DashKitGridStack config={config} editMode onChange={({config: next}) => setConfig(next)} />
    );
}
export default {
    id: 'gridstack',
    title: 'Components/GridStack',
    component: DashKitGridStack,
} satisfies Meta;
export const Default: StoryFn<DashKitProps> = (args) => <DashKitGridStack {...args} />;
Default.args = DEFAULT_DASHKIT_ARGS;
export const Showcase: StoryFn = () => <DashKitShowcase Renderer={DashKitGridStack} />;
export const Customization: StoryFn = () => <CssApiShowcase Renderer={DashKitGridStack} />;
export const DragNDrop: StoryFn = () => <DashKitDnDShowcase Renderer={DashKitGridStack} />;
export const Groups: StoryFn = () => <DashKitGroupsShowcase Renderer={DashKitGridStack} />;

export const Flat: StoryFn = () => <FlatExample />;

export const NestedContainers: StoryFn = () => (
    <FlatExample
        initialConfig={{
            ...initial,
            items: [
                initial.items[0],
                {...initial.items[0], id: 'second', data: {text: 'Nested widget'}},
                {id: 'panel', type: 'group', namespace: 'default', data: {}},
            ],
            layout: [
                {i: 'title', containerId: 'panel', x: 0, y: 0, w: 5, h: 2},
                {i: 'second', containerId: 'panel', x: 6, y: 2, w: 5, h: 2},
                {
                    i: 'panel',
                    x: 0,
                    y: 0,
                    w: 36,
                    h: 12,
                    subGrid: {
                        padding: [12, 12, 12, 12],
                        gap: [8, 8],
                        grid: {cols: 12, rowHeight: 24, compactType: null},
                    },
                },
            ],
        }}
    />
);
