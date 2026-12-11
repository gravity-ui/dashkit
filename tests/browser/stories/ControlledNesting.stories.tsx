import React from 'react';

import type {Meta, StoryFn} from '@storybook/react';

import {DashKitGridStack} from '../../../src/gridstack';
import type {Config, ConfigLayout} from '../../../src/shared';
import type {DashKitGroup, PluginWidgetProps} from '../../../src/typings';
import {withContainerRows} from '../container-fixture';
import type {ContainerRow} from '../container-fixture';

let identity = 0;
class Widget extends React.Component<PluginWidgetProps> {
    private identity = ++identity;
    render() {
        return (
            <div
                data-nested-widget={this.props.id}
                data-instance={this.identity}
                style={{width: '100%', height: '100%', background: '#dcecff'}}
            >
                {this.props.id}
                <span className="nested-drag-handle">Move {this.props.id}</span>
                {this.props.data.autoheight === true && (
                    <button onClick={this.adjustHeight}>Shrink widget</button>
                )}
            </div>
        );
    }
    getMeta = () => Promise.resolve({identity: this.identity});

    private adjustHeight = () => {
        const {id, layout, adjustWidgetLayout} = this.props;
        const row = layout.find(({i}) => i === id);
        if (row) {
            adjustWidgetLayout({widgetId: id, adjustedWidgetLayout: {...row, h: 2}});
        }
    };
}
const type = 'controlled-nesting-browser';
DashKitGridStack.reloadPlugins({
    type,
    defaultLayout: {w: 100, h: 70, minW: 1, minH: 1},
    renderer: (props, ref) => <Widget {...props} ref={ref} />,
});
const panel: ContainerRow = {
    i: 'panel',
    x: 0,
    y: 0,
    w: 400,
    h: 280,
    subGrid: {
        padding: [10, 10, 10, 10],
        gap: [0, 0],
        grid: {cols: 380, rowHeight: 1, compactType: null},
    },
} satisfies ContainerRow;
const initial: Config = withContainerRows(
    {
        salt: 'contained',
        counter: 1,
        aliases: {},
        connections: [],
        items: ['a', 'b'].map((id) => ({id, type, namespace: 'default', data: {}})),
        layout: [
            {i: 'a', containerId: 'panel', x: 20, y: 20, w: 100, h: 70},
            {i: 'b', x: 450, y: 20, w: 100, h: 70},
        ],
    },
    [panel],
);
const groups: DashKitGroup[] = [
    {
        gridProperties: () => ({
            cols: 640,
            width: 640,
            rowHeight: 1,
            margin: [0, 0],
            containerPadding: [0, 0],
            compactType: null,
            maxRows: 500,
            resizeHandles: ['se'],
        }),
    },
];
function ControlledNesting({customHandle = false}: {customHandle?: boolean}) {
    const [config, setConfig] = React.useState(initial);
    const [events, setEvents] = React.useState(0);
    const [focused, setFocused] = React.useState('');
    return (
        <div>
            <button onClick={() => setConfig(initial)}>Restore nested</button>
            <button
                onClick={() =>
                    setConfig({
                        ...initial,
                        layout: [
                            {i: 'a', x: 40, y: 320, w: 100, h: 70},
                            ...initial.layout.slice(1),
                        ],
                    })
                }
            >
                Reparent to root
            </button>
            <span data-qa="nesting-events">{events}</span>
            <span data-qa="nested-focus">{focused}</span>
            <div style={{width: 640}}>
                <DashKitGridStack
                    config={config}
                    groups={groups}
                    editMode
                    focusable
                    noOverlay={customHandle}
                    onItemFocus={(item) => setFocused(item.id)}
                    draggableHandleClassName={customHandle ? 'nested-drag-handle' : undefined}
                    onChange={({config: next}) => {
                        setConfig(next);
                        setEvents((count) => count + 1);
                    }}
                />
            </div>
            <pre data-qa="nested-config">{JSON.stringify(config)}</pre>
        </div>
    );
}
export default {title: 'Tests/Controlled Nesting', component: ControlledNesting} satisfies Meta;
export const Contained: StoryFn = () => <ControlledNesting />;
export const CustomHandles: StoryFn = () => <ControlledNesting customHandle />;

const autoheightConfig = withContainerRows(
    {
        ...initial,
        items: [{...initial.items[0], data: {autoheight: true}}],
        layout: [{i: 'a', x: 0, y: 0, w: 4, h: 6}],
    },
    [
        {i: 'short', x: 8, y: 0, w: 7, h: 4},
        {i: 'tall', x: 16, y: 0, w: 7, h: 8},
    ].map((row) => ({
        ...row,
        subGrid: {
            padding: [0, 0, 0, 0],
            gap: [0, 0],
            grid: {cols: row.w, rowHeight: 20, compactType: null, allowOverlap: true},
        },
    })),
);
const autoheightGroups: DashKitGroup[] = [
    {
        gridProperties: () => ({
            cols: 24,
            width: 720,
            rowHeight: 20,
            margin: [0, 0],
            containerPadding: [0, 0],
            compactType: null,
            allowOverlap: true,
            isBounded: true,
        }),
    },
];

export const AutoheightTransfer: StoryFn = () => {
    const [savedLayout, setSavedLayout] = React.useState<ConfigLayout[]>([]);
    const [dragStops, setDragStops] = React.useState(0);

    return (
        <>
            <DashKitGridStack
                config={autoheightConfig}
                groups={autoheightGroups}
                editMode
                noOverlay
                onDragStop={() => setDragStops((count) => count + 1)}
                onChange={({config}) => setSavedLayout(config.layout)}
            />
            <output data-qa="autoheight-drag-stops">{dragStops}</output>
            <pre data-qa="autoheight-saved-layout">{JSON.stringify(savedLayout)}</pre>
        </>
    );
};
