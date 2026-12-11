import React from 'react';

import type {Meta, StoryFn} from '@storybook/react';

import {DashKit} from '../../../src/components/DashKit/DashKit';
import {DashKitGridStack} from '../../../src/gridstack';
import type {Config} from '../../../src/shared';
import type {
    DashKitGroup,
    ItemManipulationCallback,
    ReactGridLayoutProps,
} from '../../../src/typings';

const GROUP_WIDTH = 320;
const groupStyle: React.CSSProperties = {
    display: 'inline-block',
    verticalAlign: 'top',
    width: GROUP_WIDTH,
};
const type = 'deferred-group-widget';

DashKitGridStack.reloadPlugins({
    type,
    defaultLayout: {w: 80, h: 40},
    renderer: ({id}) => (
        <div data-widget-id={id} style={{width: '100%', height: '100%', background: '#dcecff'}}>
            {id}
        </div>
    ),
});

const initial: Config = {
    salt: 'deferred-groups',
    counter: 3,
    aliases: {},
    connections: [],
    items: ['moving', 'neighbor'].map((id) => ({id, type, namespace: 'default', data: {}})),
    layout: [
        {i: 'moving', parent: 'source', x: 0, y: 0, w: GROUP_WIDTH, h: 80},
        {i: 'neighbor', parent: 'destination', x: 0, y: 210, w: 80, h: 30},
    ],
};

function Destination({children}: {children: React.ReactNode}) {
    const [open, setOpen] = React.useState(false);
    return (
        <section aria-label="Destination group" style={groupStyle}>
            <button
                aria-expanded={open}
                data-qa="destination-header"
                style={{width: '100%', height: 80}}
                onClick={() => setOpen(true)}
            >
                Open destination group
            </button>
            {open && <div data-qa="destination-grid">{children}</div>}
        </section>
    );
}

const gridProperties = (): ReactGridLayoutProps => ({
    cols: GROUP_WIDTH,
    width: GROUP_WIDTH,
    rowHeight: 1,
    margin: [0, 0],
    containerPadding: [0, 0],
    compactType: null,
    autoSize: false,
    isBounded: false,
    style: {height: 240},
});

const groups: DashKitGroup[] = [
    {
        id: 'source',
        gridProperties,
        render: (id, children) => (
            <section key={id} aria-label="Source group" style={groupStyle}>
                {children}
            </section>
        ),
    },
    {
        id: 'destination',
        gridProperties,
        render: (id, children) => <Destination key={id}>{children}</Destination>,
    },
];

function DeferredGroupFixture({legacy = false, editMode = false}) {
    const Engine = legacy ? DashKit : DashKitGridStack;
    const [changes, setChanges] = React.useState<Config[]>([]);
    const [stop, setStop] = React.useState('');
    const config = changes.at(-1) ?? initial;
    const sectionHeader = (target: EventTarget | null) =>
        target instanceof Element
            ? target.closest<HTMLButtonElement>('[data-qa="destination-header"]')
            : null;
    const openUnderPointer: ItemManipulationCallback = ({e}) => {
        const header = sectionHeader(e.target);
        if (header?.getAttribute('aria-expanded') === 'false') {
            header.click();
        }
    };

    return (
        <>
            <div style={{width: GROUP_WIDTH * 2}}>
                <Engine
                    editMode={editMode}
                    noOverlay
                    config={config}
                    groups={groups}
                    onDrag={openUnderPointer}
                    onDragStop={({e}) => setStop(sectionHeader(e.target) ? 'header' : 'grid')}
                    onChange={({config: next}) => setChanges((previous) => [...previous, next])}
                />
            </div>
            <span data-qa="drag-stop-target">{stop}</span>
            <span data-qa="change-count">{changes.length}</span>
            <pre data-qa="saved-config">{JSON.stringify(config)}</pre>
        </>
    );
}

export default {title: 'Tests/Deferred Groups', component: DeferredGroupFixture} satisfies Meta;

export const Deferred: StoryFn<typeof DeferredGroupFixture> = (args) => (
    <DeferredGroupFixture {...args} />
);
Deferred.args = {legacy: false, editMode: false};
