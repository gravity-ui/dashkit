/** @jest-environment jsdom */
import assert from 'node:assert/strict';

import React from 'react';

import {ThemeProvider} from '@gravity-ui/uikit';
import {act, fireEvent, render, within} from '@testing-library/react';

import {containerRows, withContainerRows} from '../../../../tests/browser/container-fixture';
import type {ContainerRow} from '../../../../tests/browser/container-fixture';
import {DEFAULT_GROUP} from '../../../constants';
import type {Config} from '../../../shared';
import type {DashKitGroup, PluginWidgetProps, ReactGridLayoutProps} from '../../../typings';
import {ActionPanel} from '../../ActionPanel/ActionPanel';
import {DashKitDnDWrapper} from '../../DashKitDnDWrapper/DashKitDnDWrapper';
import {DashKitGridStack} from '../DashKitGridStack';
import {DashKitEngine} from '../engine';
import {requireValue} from '../invariants';
import {DDManager, GridStack} from '../runtime';
import type {GridItemHTMLElement} from '../runtime';

const type = 'gridstack-mounted-contract';
const box: ContainerRow = {
    i: 'box',
    x: 0,
    y: 0,
    w: 12,
    h: 10,
    subGrid: {
        padding: [10, 20, 30, 40],
        gap: [8, 6],
        grid: {cols: 12, rowHeight: 18, compactType: null},
    },
} satisfies ContainerRow;
const config: Config = withContainerRows(
    {
        salt: 'test',
        counter: 1,
        aliases: {},
        connections: [],
        items: [{id: 'a', type, namespace: 'default', data: {text: 'retained'}}],
        layout: [{i: 'a', x: 0, y: 0, w: 6, h: 4}],
    },
    [box],
);
let nextInstance = 0;
class Plugin extends React.Component<PluginWidgetProps> {
    identity = ++nextInstance;
    render() {
        return (
            <button
                data-identity={this.identity}
                onClick={() => this.props.onStateAndParamsChange({state: {clicked: true}})}
            >
                {String(this.props.data.text ?? '')}
            </button>
        );
    }
    getMeta = () => Promise.resolve({identity: this.identity});
}
beforeAll(() => {
    DashKitGridStack.reloadPlugins({
        type,
        defaultLayout: {w: 6, h: 4},
        renderer: (props, ref) => <Plugin {...props} ref={ref} />,
    });
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
        configurable: true,
        get: () => 640,
    });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        get: () => 400,
    });
});

// Critical: yes. Moving a full nowrap subtree must preserve its children and honor destination admission.
test.each([1, 2])(
    'native nowrap subtree move checks each child once with %s children',
    async (count) => {
        const groups: DashKitGroup[] = ['left', 'right'].map((id) => ({
            id,
            render: (key, children) => (
                <section key={key} data-zone={id}>
                    {children}
                </section>
            ),
            gridProperties: () => ({
                cols: 12,
                rowHeight: 20,
                margin: [0, 0],
                containerPadding: [0, 0],
                compactType: null,
            }),
        }));
        const childType = 'nowrap-subtree-child';
        DashKitGridStack.reloadPlugins({
            type: childType,
            defaultLayout: {w: 6, h: 2, minW: 1},
            renderer: (props, ref) => <Plugin {...props} ref={ref} />,
        });
        const nested: Config = withContainerRows(
            {
                ...config,
                items: Array.from({length: count}, (_, index) => ({
                    ...config.items[0],
                    type: childType,
                    id: `child-${index}`,
                })),
                layout: Array.from({length: count}, (_, index) => ({
                    i: `child-${index}`,
                    parent: 'left',
                    containerId: 'box',
                    x: (index * 6) / count,
                    y: 0,
                    w: 6 / count,
                    h: 2,
                })),
            },
            [
                {
                    ...box,
                    parent: 'left',
                    w: 6,
                    h: 6,
                    subGrid: {
                        padding: [0, 0, 0, 0],
                        gap: [0, 0],
                        grid: {cols: 6, rowHeight: 20, compactType: 'horizontal-nowrap'},
                    },
                } satisfies ContainerRow,
            ],
        );
        const before = JSON.stringify(nested);
        const onChange = jest.fn();
        let veto = false;
        const admission = jest.fn(() => !veto);
        const measured = jest
            .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
            .mockImplementation(function (this: HTMLElement) {
                return this.closest('[data-dashkit-id="box"]') ? 320 : 640;
            });
        const view = render(
            <DashKitDnDWrapper onDropDragOver={admission}>
                <DashKitGridStack config={nested} groups={groups} editMode onChange={onChange} />
            </DashKitDnDWrapper>,
        );
        try {
            const host = requireValue(
                view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="box"]'),
                'container host',
            );
            const plugins = [...host.querySelectorAll('[data-identity]')];
            expect(plugins).toHaveLength(count);
            const node = requireValue(host.gridstackNode, 'container node');
            const source = requireValue(node.grid, 'source grid');
            const target = requireValue(
                view.container.querySelector<
                    HTMLElement & {
                        gridstack: GridStack;
                        ddElement: {ddDroppable: {option: {accept(el: Element): boolean}}};
                    }
                >('[data-zone="right"] .grid-stack'),
                'destination grid',
            );
            const accept = target.ddElement.ddDroppable.option.accept;
            expect(accept(host)).toBe(true);
            expect(admission).toHaveBeenCalledTimes(count);
            for (let index = 0; index < count; index++) {
                expect(admission.mock.calls[index]).toEqual([
                    expect.objectContaining({
                        ...nested.layout[index],
                        parent: 'right',
                        type: childType,
                    }),
                    expect.objectContaining({...nested.layout[index], type: childType}),
                ]);
            }
            veto = true;
            admission.mockClear();
            expect(accept(host)).toBe(false);
            expect(admission).toHaveBeenCalledTimes(1);
            expect(onChange).not.toHaveBeenCalled();
            veto = false;
            expect(accept(host)).toBe(true);
            await act(async () => {
                source['triggerEvent'](new Event('dragstart'), host);
                source.engine.removeNode(node);
                target.appendChild(host);
                node.grid = target.gridstack;
                target.gridstack.engine.addNode(node);
                source['triggerEvent'](new Event('dragstop'), host);
                await Promise.resolve();
            });
            expect(onChange).toHaveBeenCalledTimes(1);
            expect(onChange.mock.calls[0][0].config.layout).toEqual(
                nested.layout.map((row) =>
                    row.subGrid && !row.containerId ? {...row, parent: 'right'} : row,
                ),
            );
            expect(containerRows(onChange.mock.calls[0][0].config.layout)).toEqual(
                containerRows(nested.layout)?.map((row) =>
                    row.containerId ? row : {...row, parent: 'right'},
                ),
            );
            plugins.forEach((plugin, index) => {
                expect(host.querySelectorAll('[data-identity]')[index]).toBe(plugin);
            });
            expect(JSON.stringify(nested)).toBe(before);
        } finally {
            view.unmount();
            measured.mockRestore();
        }
    },
);

// Critical: yes. Regression: cross-grid cancellation leaves a ghost node and renames the live widget.
// Impact: controlled replacement corrupts native editing. Unique protection: native preview ownership changes before DOM reparenting.
test.each([
    {destination: 'target', bounded: false},
    {destination: 'target', bounded: true},
    {destination: 'source', bounded: false},
    {destination: 'remove', bounded: false},
] as const)(
    'controlled revision during a native destination preview restores $destination (bounded=$bounded)',
    async ({destination, bounded}) => {
        const width = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600);
        const measure = jest
            .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
            .mockImplementation(function (this: HTMLElement) {
                const node = this.closest<GridItemHTMLElement>('[data-dashkit-id]')?.gridstackNode;
                const offset = this.closest('[data-zone="target"]') ? 1000 : 0;
                const x =
                    this.style.position === 'fixed'
                        ? parseFloat(this.style.left) || 0
                        : offset + (node?.x || 0) * 50;
                const y =
                    this.style.position === 'fixed'
                        ? parseFloat(this.style.top) || 0
                        : (node?.y || 0) * 20;
                return new DOMRect(
                    x,
                    y,
                    parseFloat(this.style.width) || (node?.w || 12) * 50,
                    parseFloat(this.style.height) || (node?.h || 20) * 20,
                );
            });
        const initial: Config = withContainerRows({
            ...config,
            items: [config.items[0], {...config.items[0], id: 'b'}],
            layout: [
                {i: 'a', parent: 'source', x: 0, y: 0, w: 2, h: 2},
                {i: 'b', parent: 'target', x: 8, y: 0, w: 2, h: 2},
            ],
        });
        const replacement: Config = {
            ...initial,
            items: destination === 'remove' ? initial.items.slice(1) : initial.items,
            layout:
                destination === 'remove'
                    ? initial.layout.slice(1)
                    : [{...initial.layout[0], parent: destination, x: 3, y: 3}, initial.layout[1]],
        };
        const groups: DashKitGroup[] = ['source', 'target'].map((id) => ({
            id,
            render: (key, children) => (
                <section key={key} data-zone={id}>
                    {children}
                </section>
            ),
            gridProperties: () => ({
                cols: 12,
                width: 600,
                rowHeight: 20,
                margin: [0, 0],
                containerPadding: [0, 0],
                compactType: null,
                isBounded: bounded,
                autoSize: false,
                style: {height: 400},
            }),
        }));
        const onChange = jest.fn();
        const ref = React.createRef<DashKitGridStack>();
        const fixture = (saved: Config) => (
            <DashKitGridStack
                ref={ref}
                config={saved}
                groups={groups}
                editMode
                onChange={onChange}
            />
        );
        const view = render(fixture(initial));
        const hitTest = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
        try {
            const host = requireValue(
                view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="a"]'),
                'active host',
            );
            const nextHost = requireValue(
                view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="b"]'),
                'next host',
            );
            const plugins = [host, nextHost].map((el) =>
                requireValue(el.querySelector('[data-identity]'), 'mounted plugin'),
            );
            const meta = await Promise.all(requireValue(ref.current, 'DashKit ref').getItemsMeta());
            const sourceRoot = requireValue(host.gridstackNode?.grid?.el, 'source root');
            const targetRoot = requireValue(nextHost.gridstackNode?.grid?.el, 'target root');
            Object.defineProperty(document, 'elementFromPoint', {
                configurable: true,
                value: (x: number) => (x < 600 ? sourceRoot : targetRoot),
            });
            fireEvent.mouseDown(
                requireValue(host.querySelector('.grid-stack-item-content'), 'drag surface'),
                {button: 0, clientX: 10, clientY: 10, buttons: 1},
            );
            fireEvent.mouseMove(document, {clientX: 20, clientY: 20, buttons: 1});
            expect(DDManager.dragElement?.el).toBe(host);
            fireEvent.mouseMove(document, {clientX: 1110, clientY: 20, buttons: 1});
            expect(host.gridstackNode?.grid).toBe(targetRoot.gridstack);
            expect(host.parentElement).toBe(sourceRoot);
            expect(host.gridstackNode?.el).toBe(
                requireValue(targetRoot.querySelector('.grid-stack-placeholder'), 'target preview'),
            );
            view.rerender(fixture(replacement));
            await act(async () => {
                await Promise.resolve();
            });
            expect(
                requireValue(sourceRoot.gridstack, 'source grid')
                    .engine.nodes.map(({id}) => id)
                    .sort(),
            ).toEqual(destination === 'source' ? ['a'] : []);
            expect(
                requireValue(targetRoot.gridstack, 'target grid')
                    .engine.nodes.map(({id}) => id)
                    .sort(),
            ).toEqual(destination === 'target' ? ['a', 'b'] : ['b']);
            expect(view.container.querySelector('.grid-stack-placeholder')).toBeNull();
            const retained = destination === 'remove' ? [nextHost] : [host, nextHost];
            for (const el of retained) {
                expect(
                    view.container.querySelector(`[data-dashkit-id="${el.dataset.dashkitId}"]`),
                ).toBe(el);
                expect(el.gridstackNode?.grid?.el).toBe(el.parentElement);
                expect(el.gridstackNode?.grid?.engine.nodes).toContain(el.gridstackNode);
                expect(el.querySelector('[data-identity]')).toBe(plugins[el === host ? 0 : 1]);
            }
            expect(
                await Promise.all(requireValue(ref.current, 'DashKit ref').getItemsMeta()),
            ).toEqual(destination === 'remove' ? meta.slice(1) : meta);
            if (destination === 'remove') {
                expect(view.container.querySelector('[data-dashkit-id="a"]')).toBeNull();
            } else {
                expect(host.gridstackNode).toMatchObject({id: 'a', x: 3, y: 3, w: 2, h: 2});
            }
            fireEvent.mouseMove(document, {clientX: 1190, clientY: 50, buttons: 1});
            fireEvent.mouseUp(document, {clientX: 1190, clientY: 50});
            await act(async () => {
                await Promise.resolve();
            });
            expect(onChange).not.toHaveBeenCalled();
            const next = destination === 'remove' ? nextHost : host;
            const saved = requireValue(
                replacement.layout.find(({i}) => i === next.dataset.dashkitId),
                'next saved layout',
            );
            const x = (saved.parent === 'target' ? 1000 : 0) + saved.x * 50 + 10;
            const y = saved.y * 20 + 10;
            fireEvent.mouseDown(
                requireValue(next.querySelector('.grid-stack-item-content'), 'next drag surface'),
                {button: 0, clientX: x, clientY: y, buttons: 1},
            );
            fireEvent.mouseMove(document, {clientX: x + 5, clientY: y + 5, buttons: 1});
            fireEvent.mouseMove(document, {clientX: x + 50, clientY: y + 20, buttons: 1});
            fireEvent.mouseUp(document, {clientX: x + 50, clientY: y + 20});
            await act(async () => {
                await Promise.resolve();
            });
            expect(onChange).toHaveBeenCalledTimes(1);
            expect(onChange.mock.calls[0][0].config.layout).toEqual(
                replacement.layout.map((entry) =>
                    entry === saved ? {...entry, x: entry.x + 1, y: entry.y + 1} : entry,
                ),
            );
            expect(next.querySelector('[data-identity]')).toBe(plugins[next === host ? 0 : 1]);
            expect(
                await Promise.all(requireValue(ref.current, 'DashKit ref').getItemsMeta()),
            ).toEqual(destination === 'remove' ? meta.slice(1) : meta);
        } finally {
            if (hitTest) {
                Object.defineProperty(document, 'elementFromPoint', hitTest);
            } else {
                Reflect.deleteProperty(document, 'elementFromPoint');
            }
            view.unmount();
            measure.mockRestore();
            width.mockRestore();
        }
    },
);

// Critical: yes. Two dashboard instances may use the same saved widget ID.
test('native admission rejects a foreign instance host with the same widget ID', () => {
    const onChange = jest.fn();
    const view = render(
        <>
            <div data-testid="target">
                <DashKitGridStack config={config} editMode onChange={onChange} />
            </div>
            <div data-testid="foreign">
                <DashKitGridStack config={config} editMode onChange={onChange} />
            </div>
        </>,
    );
    const target = view.getByTestId('target');
    const foreign = view.getByTestId('foreign');
    const root = requireValue(
        target.querySelector<
            HTMLElement & {
                ddElement: {ddDroppable: {option: {accept: (el: Element) => boolean}}};
            }
        >('.grid-stack'),
        'mounted grid element',
    );
    const ownHost = requireValue(target.querySelector('[data-dashkit-id="a"]'), 'own host');
    const foreignHost = requireValue(
        foreign.querySelector('[data-dashkit-id="a"]'),
        'foreign host',
    );
    const accept = root.ddElement.ddDroppable.option.accept;
    expect(accept(foreignHost)).toBe(false);
    expect(accept(ownHost)).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
});

// Critical: yes. Rounding converted bounds can make a valid source interval impossible.
test.each(['width', 'height'] as const)(
    'native admission rejects inverted converted %s bounds before touching drop state',
    (axis) => {
        const onChange = jest.fn();
        const groups: DashKitGroup[] = [
            {
                id: 'source',
                gridProperties: (properties) => ({
                    ...properties,
                    width: 640,
                    cols: 64,
                    rowHeight: 10,
                    margin: [0, 0],
                    containerPadding: [0, 0],
                }),
            },
        ];
        const invalid = {
            i: 'a',
            parent: 'source',
            x: 0,
            y: 0,
            w: 3,
            h: 3,
            minW: axis === 'width' ? 3 : 1,
            maxW: axis === 'width' ? 3 : 5,
            minH: axis === 'height' ? 3 : 1,
            maxH: axis === 'height' ? 3 : 5,
        };
        const valid = {...invalid, i: 'b', x: 5, minW: 1, maxW: 5, minH: 1, maxH: 5};
        const document: Config = withContainerRows(
            {
                ...config,
                items: [config.items[0], {...config.items[0], id: 'b'}],
                layout: [invalid, valid],
            },
            [
                {
                    ...box,
                    i: 'target',
                    parent: 'source',
                    x: 20,
                    w: 30,
                    h: 10,
                    subGrid: {
                        padding: [0, 0, 0, 0],
                        gap: [0, 0],
                        grid: {cols: 32, rowHeight: 20, compactType: null},
                    },
                } satisfies ContainerRow,
            ],
        );
        const view = render(
            <DashKitGridStack config={document} editMode groups={groups} onChange={onChange} />,
        );
        const root = requireValue(
            view.container.querySelector<
                HTMLElement & {
                    ddElement: {ddDroppable: {option: {accept: (el: Element) => boolean}}};
                    gridstack: GridStack;
                }
            >('[data-dashkit-id="target"] .grid-stack'),
            'mounted grid element',
        );
        const accept = root.ddElement.ddDroppable.option.accept;
        const fit = jest.spyOn(root.gridstack.engine, 'willItFit');
        const invalidHost = requireValue(
            view.container.querySelector('[data-dashkit-id="a"]'),
            'invalid',
        );
        const validHost = requireValue(
            view.container.querySelector('[data-dashkit-id="b"]'),
            'valid',
        );
        const {engine} = root.gridstack;
        assert(engine instanceof DashKitEngine);
        expect(root.gridstack.engine.column).toBe(32);
        expect(accept(validHost)).toBe(true);
        expect(engine.dropSize).toBeDefined();
        fit.mockClear();
        expect(accept(invalidHost)).toBe(false);
        expect(fit).not.toHaveBeenCalled();
        expect(engine.dropSize).toBeUndefined();
        expect(accept(validHost)).toBe(true);
        expect(onChange).not.toHaveBeenCalled();
        view.unmount();
        fit.mockRestore();
    },
);

// Critical: yes. Palette adds must not persist geometry outside converted plugin constraints.
test.each([
    ['width', 3, 3],
    ['height', 3, 3],
    ['width', 1, 1],
    ['height', 1, 1],
    ['width', undefined, 1],
    ['height', undefined, 1],
] as const)(
    'public palette rejects converted %s bounds with minimum %s and maximum %s and accepts the next valid item',
    (axis, minimum, maximum) => {
        const measured = jest
            .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
            .mockImplementation(function (this: HTMLElement) {
                return this.closest('[data-dashkit-id="box"]') ? 300 : 640;
            });
        const paletteType = `palette-converted-${axis}-${minimum}-${maximum}`;
        DashKitGridStack.registerPlugins({
            type: paletteType,
            defaultLayout: {
                w: maximum,
                h: maximum,
                minW: axis === 'width' ? minimum : 1,
                maxW: axis === 'width' ? maximum : 5,
                minH: axis === 'height' ? minimum : 1,
                maxH: axis === 'height' ? maximum : 5,
            },
            renderer: (props, ref) => <Plugin {...props} ref={ref} />,
        });
        const validType = `${paletteType}-valid`;
        DashKitGridStack.registerPlugins({
            type: validType,
            defaultLayout: {
                w: 3,
                h: 3,
                minW: axis === 'width' ? minimum : 1,
                maxW: axis === 'width' ? 6 : 5,
                minH: axis === 'height' ? minimum : 1,
                maxH: axis === 'height' ? 6 : 5,
            },
            renderer: (props, ref) => <Plugin {...props} ref={ref} />,
        });
        const onDrop = jest.fn();
        const onChange = jest.fn();
        const document: Config = withContainerRows({...config, items: [], layout: []}, [
            {
                ...box,
                w: 30,
                h: 20,
                subGrid: {
                    padding: [0, 0, 0, 0],
                    gap: [0, 0],
                    grid: {cols: 12, rowHeight: 25, compactType: null},
                },
            } satisfies ContainerRow,
        ]);
        const before = JSON.stringify(document);
        expect(() =>
            DashKitGridStack.setItem({
                config: withContainerRows({...document}, []),
                item: {type: paletteType, data: {}},
            }),
        ).not.toThrow();
        const view = render(
            <DashKitDnDWrapper>
                <div>
                    <ActionPanel
                        items={[
                            {
                                id: 'invalid',
                                icon: '+',
                                title: 'Invalid',
                                dragProps: {type: paletteType},
                            },
                            {
                                id: 'valid',
                                icon: '+',
                                title: 'Valid',
                                dragProps: {type: validType},
                            },
                            {
                                id: 'override',
                                icon: '+',
                                title: 'Override',
                                dragProps: {type: validType, layout: {w: 6, h: 6}},
                            },
                        ]}
                    />
                    <DashKitGridStack
                        config={document}
                        editMode
                        groups={[
                            {
                                gridProperties: () => ({
                                    width: 640,
                                    cols: 64,
                                    rowHeight: 10,
                                    margin: [0, 0],
                                    containerPadding: [0, 0],
                                    compactType: null,
                                }),
                            },
                        ]}
                        onDrop={onDrop}
                        onChange={onChange}
                    />
                </div>
            </DashKitDnDWrapper>,
        );
        const target = requireValue(
            view.container.querySelector<HTMLElement>('[data-dashkit-id="box"] .grid-stack'),
            'nested grid',
        );
        jest.spyOn(target, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            right: 300,
            bottom: 200,
            width: 300,
            height: 200,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });
        const over = () => {
            const event = new Event('dragover', {bubbles: true, cancelable: true});
            Object.assign(event, {clientX: 0, clientY: 0});
            fireEvent(target, event);
        };
        fireEvent.dragStart(view.getByRole('button', {name: '+ Invalid'}), {
            dataTransfer: {setDragImage: jest.fn()},
        });
        over();
        expect(view.container.querySelector('[data-dashkit-id="__dropping-elem__"]')).toBeNull();
        fireEvent.drop(target);
        expect(onDrop).not.toHaveBeenCalled();
        fireEvent.dragEnd(window);

        fireEvent.dragStart(view.getByRole('button', {name: '+ Valid'}), {
            dataTransfer: {setDragImage: jest.fn()},
        });
        over();
        const size = {
            w: axis === 'width' && minimum === 3 ? 2 : 1,
            h: axis === 'height' && minimum === 3 ? 2 : 1,
        };
        const preview = requireValue(
            target.querySelector<GridItemHTMLElement>('[data-dashkit-id="__dropping-elem__"]'),
            'palette preview',
        );
        expect(preview.gridstackNode).toMatchObject(size);
        fireEvent.drop(target);
        expect(onDrop).toHaveBeenCalledTimes(1);
        const drop = onDrop.mock.calls[0][0];
        expect(drop.itemLayout).toMatchObject({containerId: 'box', ...size});
        const saved = DashKitGridStack.setItem({
            config: {...document, layout: drop.newLayout},
            item: {type: validType, data: {}, layout: drop.itemLayout},
        });
        expect(saved.layout).toEqual([
            ...containerRows(document.layout),
            expect.objectContaining({containerId: 'box', ...size}),
        ]);
        act(() => drop.commit());
        fireEvent.dragEnd(window);

        fireEvent.dragStart(view.getByRole('button', {name: '+ Override'}), {
            dataTransfer: {setDragImage: jest.fn()},
        });
        over();
        expect(
            target.querySelector<GridItemHTMLElement>('[data-dashkit-id="__dropping-elem__"]')
                ?.gridstackNode,
        ).toMatchObject({w: 2, h: 2});
        fireEvent.drop(target);
        expect(onDrop).toHaveBeenCalledTimes(2);
        expect(onDrop.mock.calls[1][0].itemLayout).toMatchObject({
            containerId: 'box',
            w: 2,
            h: 2,
        });
        expect(onChange).not.toHaveBeenCalled();
        expect(JSON.stringify(document)).toBe(before);
        view.unmount();
        measured.mockRestore();
    },
);

// Critical: no. Requested regression: a destination cell must not exceed the configured maximum.
test.each([
    ['width', 1],
    ['height', 1],
    ['width', undefined],
    ['height', undefined],
] as const)(
    'native admission rejects a subcell %s maximum with minimum %s without mutation',
    async (axis, minimum) => {
        const onChange = jest.fn();
        const groups: DashKitGroup[] = ['source', 'target'].map((id) => ({
            id,
            render: (key, children) => (
                <section key={key} data-zone={id}>
                    {children}
                </section>
            ),
            gridProperties: () => ({
                width: 600,
                cols: id === 'source' ? 60 : 6,
                rowHeight: id === 'source' ? 10 : 100,
                margin: [0, 0],
                containerPadding: [0, 0],
                compactType: null,
            }),
        }));
        const invalid = {
            i: 'a',
            parent: 'source',
            x: 0,
            y: 0,
            w: 1,
            h: 1,
            minW: minimum,
            minH: minimum,
            maxW: axis === 'width' ? 1 : 10,
            maxH: axis === 'height' ? 1 : 10,
        };
        const valid = {...invalid, i: 'b', x: 10, w: 10, h: 10, maxW: 10, maxH: 10};
        const document: Config = withContainerRows(
            {
                ...config,
                items: [config.items[0], {...config.items[0], id: 'b'}],
                layout: [invalid, valid],
            },
            [],
        );
        const before = JSON.stringify(document);
        const view = render(
            <DashKitGridStack config={document} editMode groups={groups} onChange={onChange} />,
        );
        const invalidHost = requireValue(
            view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="a"]'),
            'invalid host',
        );
        const validHost = requireValue(
            view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="b"]'),
            'valid host',
        );
        const source = requireValue(invalidHost.gridstackNode?.grid, 'source grid');
        const target = requireValue(
            view.container.querySelector<
                HTMLElement & {
                    gridstack: GridStack;
                    ddElement: {ddDroppable: {option: {accept(el: Element): boolean}}};
                }
            >('[data-zone="target"] .grid-stack'),
            'mounted grid element',
        );
        const {engine} = target.gridstack;
        assert(engine instanceof DashKitEngine);
        const accept = target.ddElement.ddDroppable.option.accept;
        const fit = jest.spyOn(engine, 'willItFit');
        const savedSource = source.save(false);
        const savedTarget = target.gridstack.save(false);
        try {
            expect(accept(validHost)).toBe(true);
            expect(engine.dropSize).toMatchObject({w: 1, h: 1, maxW: 1, maxH: 1});
            fit.mockClear();
            expect(accept(invalidHost)).toBe(false);
            expect(fit).not.toHaveBeenCalled();
            expect(engine.dropSize).toBeUndefined();
            expect(source.save(false)).toEqual(savedSource);
            expect(target.gridstack.save(false)).toEqual(savedTarget);
            expect(JSON.stringify(document)).toBe(before);
            expect(onChange).not.toHaveBeenCalled();
            await act(async () => {
                source['triggerEvent'](new Event('dragstart'), validHost);
                expect(accept(validHost)).toBe(true);
                const node = requireValue(validHost.gridstackNode, 'valid node');
                source.engine.removeNode(node);
                target.appendChild(validHost);
                node.grid = target.gridstack;
                node.x = 1;
                target.gridstack.engine.addNode(node);
                source['triggerEvent'](new Event('dragstop'), validHost);
                await Promise.resolve();
            });
            expect(onChange).toHaveBeenCalledTimes(1);
            expect(onChange.mock.calls[0][0].config.layout).toEqual([
                {i: 'a', parent: 'source', x: 0, y: 0, w: 1, h: 1},
                {i: 'b', parent: 'target', x: 1, y: 0, w: 1, h: 1},
            ]);
            expect(JSON.stringify(document)).toBe(before);
        } finally {
            view.unmount();
            fit.mockRestore();
        }
    },
);

// Critical: no. Requested regression: zero converted maxima must not remove native resize caps.
test.each(['width', 'height'] as const)(
    'nested subcell %s maximum retains the native resize cap',
    async (axis) => {
        const groups: DashKitGroup[] = [
            {
                id: DEFAULT_GROUP,
                gridProperties: () => ({
                    width: 600,
                    cols: 60,
                    rowHeight: 10,
                    margin: [0, 0],
                    containerPadding: [0, 0],
                    compactType: null,
                }),
            },
        ];
        const nested: Config = withContainerRows(
            {
                ...config,
                layout: [
                    {
                        i: 'a',
                        containerId: 'box',
                        x: 0,
                        y: 0,
                        w: 1,
                        h: 1,
                        ...(axis === 'width' ? {maxW: 1} : {maxH: 1}),
                    },
                ],
            },
            [
                {
                    ...box,
                    w: 60,
                    h: 60,
                    subGrid: {
                        padding: [0, 0, 0, 0],
                        gap: [0, 0],
                        grid: {cols: 6, rowHeight: 100, compactType: null},
                    },
                } satisfies ContainerRow,
            ],
        );
        const before = JSON.stringify(nested);
        const onChange = jest.fn();
        const view = render(
            <DashKitGridStack config={nested} groups={groups} editMode onChange={onChange} />,
        );
        try {
            const host = requireValue(
                view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="a"]'),
                'nested host',
            );
            const node = requireValue(host.gridstackNode, 'nested node');
            const grid = requireValue(node.grid, 'nested grid');
            const saved = grid.save(false);
            await act(async () => {
                grid['triggerEvent'](new Event('resizestart'), host);
                grid.engine.moveNodeCheck(node, {
                    w: axis === 'width' ? 3 : 1,
                    h: axis === 'height' ? 3 : 1,
                    resizing: true,
                });
                grid['triggerEvent'](new Event('resizestop'), host);
                await Promise.resolve();
            });
            expect(node).toMatchObject({w: 1, h: 1});
            expect(axis === 'width' ? node.maxW : node.maxH).toBe(1);
            expect(grid.save(false)).toEqual(saved);
            expect(onChange).not.toHaveBeenCalled();
            expect(JSON.stringify(nested)).toBe(before);
        } finally {
            view.unmount();
        }
    },
);

// Critical: yes. A move must not reset a plugin's state/ref or lose saved document membership.
// Critical: yes. A valid subtree must reach native fit checks in destination units, not source pixels.
test('native bounded droppable accepts fitting container units and rejects an oversized subtree', () => {
    const measured = jest
        .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
        .mockImplementation(function (this: HTMLElement) {
            return this.closest('[data-dashkit-id="box"]') ? 280 : 640;
        });
    const target = {
        ...box,
        x: 300,
        w: 280,
        h: 300,
        subGrid: {
            ...box.subGrid,
            padding: [0, 0, 0, 0],
            grid: {...box.subGrid.grid, maxRows: 10},
        },
    } satisfies ContainerRow;
    const small = {...target, i: 'small', x: 0, w: 80, h: 80} satisfies ContainerRow;
    const large = {...small, i: 'large', y: 100, w: 300, h: 200} satisfies ContainerRow;
    const document = withContainerRows({...config, items: [], layout: []}, [target, small, large]);
    const view = render(
        <DashKitGridStack
            config={document}
            editMode
            groups={[
                {
                    gridProperties: () => ({
                        cols: 640,
                        rowHeight: 1,
                        margin: [0, 0],
                        containerPadding: [0, 0],
                        compactType: null,
                        maxRows: 400,
                    }),
                },
            ]}
        />,
    );
    const root = requireValue(
        view.container.querySelector<
            HTMLElement & {ddElement: {ddDroppable: {option: {accept: (el: Element) => boolean}}}}
        >('[data-dashkit-id="box"] .grid-stack'),
        'mounted grid element',
    );
    expect(
        root.ddElement.ddDroppable.option.accept(
            requireValue(view.container.querySelector('[data-dashkit-id="small"]'), 'widget host'),
        ),
    ).toBe(true);
    expect(
        root.ddElement.ddDroppable.option.accept(
            requireValue(view.container.querySelector('[data-dashkit-id="large"]'), 'widget host'),
        ),
    ).toBe(false);
    view.unmount();
    measured.mockRestore();
});

test.each(['initial', 'controlled'] as const)(
    'impossible %s container spacing is rejected before native update or change callback',
    (phase) => {
        const onChange = jest.fn();
        const invalid = withContainerRows({...config}, [
            {
                ...box,
                subGrid: {
                    ...box.subGrid,
                    padding: [1000, 0, 1000, 0],
                },
            } satisfies ContainerRow,
        ]);
        const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
        if (phase === 'initial') {
            expect(() =>
                render(<DashKitGridStack config={invalid} editMode onChange={onChange} />),
            ).toThrow('usable width or height');
        } else {
            const view = render(<DashKitGridStack config={config} editMode onChange={onChange} />);
            const root = requireValue(
                view.container.querySelector<
                    HTMLElement & {
                        gridstack: import('../runtime').GridStack;
                    }
                >('.grid-stack'),
                'mounted grid element',
            );
            const update = jest.spyOn(root.gridstack, 'update');
            expect(() =>
                view.rerender(<DashKitGridStack config={invalid} editMode onChange={onChange} />),
            ).toThrow('usable width or height');
            expect(update).not.toHaveBeenCalled();
        }
        expect(onChange).not.toHaveBeenCalled();
        error.mockRestore();
    },
);

// This checks the native callback seam; actual pointer admission is covered in the browser matrix.
test('native final proposal validation rejects overflow before emitting and retains the next edit', async () => {
    const nested = {
        ...config,
        layout: [{...config.layout[0], containerId: 'box'}, ...containerRows(config.layout)],
    };
    const onChange = jest.fn();
    const onResizeStop = jest.fn();
    const view = render(
        <DashKitGridStack
            config={nested}
            editMode
            onChange={onChange}
            onResizeStop={onResizeStop}
        />,
    );
    const host = requireValue(
        view.container.querySelector<
            HTMLElement & {
                gridstackNode: {
                    x: number;
                    h: number;
                    grid: {triggerEvent(event: Event, target: HTMLElement): void};
                };
            }
        >('[data-dashkit-id="a"]'),
        'mounted grid element',
    );
    const plugin = view.container.querySelector('[data-identity]');
    const grid = host.gridstackNode.grid;
    await act(async () => {
        grid['triggerEvent'](new Event('resizestart'), host);
        host.gridstackNode.h = 200;
        grid['triggerEvent'](new Event('resizestop'), host);
        await Promise.resolve();
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(onResizeStop).toHaveBeenCalledTimes(1);
    expect(host.gridstackNode.h).toBe(4);
    expect(view.container.querySelector('[data-identity]')).toBe(plugin);
    await act(async () => {
        grid['triggerEvent'](new Event('resizestart'), host);
        host.gridstackNode.h = 5;
        grid['triggerEvent'](new Event('resizestop'), host);
        await Promise.resolve();
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].config.layout[0].h).toBe(5);
    expect(view.container.querySelector('[data-identity]')).toBe(plugin);
    view.unmount();
});

// Critical: yes. A metadata-driven root remount must keep saved widgets attached.
test.each([undefined, 'caller-preview-id'])(
    'palette root remount cancels active preview and retains a pending drop with ID %s until commit',
    (droppingId) => {
        const flat: Config = withContainerRows({...config});
        const groups: DashKitGroup[] = [
            {
                gridProperties: () => ({
                    width: 640,
                    droppingItem: droppingId ? {i: droppingId, w: 6, h: 4} : undefined,
                }),
                render: (_id, children, props) => (
                    <section key={props.context.version}>{children}</section>
                ),
            },
        ];
        const onChange = jest.fn();
        const onDrop = jest.fn();
        const fixture = (version: number) => (
            <DashKitDnDWrapper>
                <div>
                    <ActionPanel
                        items={[{id: 'add', icon: '+', title: 'Add', dragProps: {type}}]}
                    />
                    <DashKitGridStack
                        config={flat}
                        context={{version}}
                        editMode
                        groups={groups}
                        onChange={onChange}
                        onDrop={onDrop}
                    />
                </div>
            </DashKitDnDWrapper>
        );
        const view = render(fixture(0));
        const oldRoot = requireValue(
            view.container.querySelector<
                HTMLElement & {
                    gridstack?: GridStack;
                }
            >('.grid-stack'),
            'mounted grid element',
        );
        const widget = view.container.querySelector('[data-identity]');
        jest.spyOn(oldRoot, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            right: 640,
            bottom: 400,
            width: 640,
            height: 400,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });
        fireEvent.dragStart(view.getByRole('button', {name: '+ Add'}), {
            dataTransfer: {setDragImage: jest.fn()},
        });
        const over = new Event('dragover', {bubbles: true, cancelable: true});
        Object.assign(over, {clientX: 0, clientY: 0});
        fireEvent(oldRoot, over);
        expect(
            view.container.querySelector('[data-dashkit-id="__dropping-elem__"]'),
        ).not.toBeNull();

        view.rerender(fixture(1));
        const newRoot = requireValue(
            view.container.querySelector<
                HTMLElement & {
                    gridstack?: GridStack;
                }
            >('.grid-stack'),
            'mounted grid element',
        );
        expect(newRoot).not.toBe(oldRoot);
        expect(oldRoot.gridstack).toBeUndefined();
        expect(newRoot.gridstack).toBeDefined();
        expect(view.container.querySelector('[data-identity]')).toBe(widget);
        expect(view.container.querySelector('[data-dashkit-id="__dropping-elem__"]')).toBeNull();
        expect(onChange).not.toHaveBeenCalled();

        jest.spyOn(newRoot, 'getBoundingClientRect').mockReturnValue(
            oldRoot.getBoundingClientRect(),
        );
        fireEvent.dragStart(view.getByRole('button', {name: '+ Add'}), {
            dataTransfer: {setDragImage: jest.fn()},
        });
        const pendingOver = new Event('dragover', {bubbles: true, cancelable: true});
        Object.assign(pendingOver, {clientX: 0, clientY: 0});
        fireEvent(newRoot, pendingOver);
        fireEvent.drop(newRoot);
        expect(onDrop).toHaveBeenCalledTimes(1);
        const drop = onDrop.mock.calls[0][0];
        expect(drop.itemLayout.i).toBe(droppingId || '__dropping-elem__');
        view.rerender(fixture(2));
        const pendingRoot = requireValue(
            view.container.querySelector<HTMLElement & {gridstack: GridStack}>('.grid-stack'),
            'pending root',
        );
        const pendingHost = requireValue(
            pendingRoot.querySelector<GridItemHTMLElement>('[data-dashkit-id="__dropping-elem__"]'),
            'pending placeholder',
        );
        expect(pendingRoot).not.toBe(newRoot);
        const {x, y, w, h} = drop.itemLayout;
        expect(pendingHost.gridstackNode).toMatchObject({x, y, w, h});
        const displaced = requireValue(
            pendingRoot.querySelector<GridItemHTMLElement>('[data-dashkit-id="a"]'),
            'displaced widget',
        );
        const savedPosition = drop.newLayout.find(
            (entry: Config['layout'][number]) => entry.i === 'a',
        );
        expect(displaced.gridstackNode).toMatchObject({
            x: savedPosition.x,
            y: savedPosition.y,
            w: savedPosition.w,
            h: savedPosition.h,
        });
        expect(pendingRoot.gridstack.opts.disableDrag).toBe(true);
        expect(view.container.querySelector('[data-identity]')).toBe(widget);
        act(() => drop.commit());
        expect(view.container.querySelector('[data-dashkit-id="__dropping-elem__"]')).toBeNull();
        expect(pendingRoot.gridstack.opts.disableDrag).toBeFalsy();
        expect(view.container.querySelector('[data-identity]')).toBe(widget);
        expect(onChange).not.toHaveBeenCalled();
        view.unmount();
    },
);

// Critical: yes. Canceling an add must not persist displaced neighbors on the next save.
test.each([
    'dragend',
    'leave',
    'veto',
    'fit',
    'drop-bounds',
    'drop-error',
    'controlled',
    'edit-off',
    'geometry',
    'width',
] as const)(
    'palette collision followed by %s restores neighbors before a later saved gesture',
    async (cancellation) => {
        const flat: Config = withContainerRows({
            ...config,
            items: [config.items[0], {...config.items[0], id: 'b'}],
            layout: [
                {i: 'a', x: 0, y: 0, w: 3, h: 2},
                {i: 'b', x: 8, y: 0, w: 3, h: 2},
            ],
        });
        const onChange = jest.fn();
        let allowed = true;
        let rowHeight = 18;
        const groups = [
            {
                gridProperties: (): ReactGridLayoutProps => ({
                    cols: 12,
                    rowHeight,
                    margin: [0, 0],
                    containerPadding: [0, 0],
                    compactType: null,
                }),
            },
        ];
        const fixture = (document = flat, editMode = true) => (
            <DashKitDnDWrapper onDropDragOver={() => allowed}>
                <div>
                    <ActionPanel
                        items={[
                            {
                                id: 'add',
                                icon: '+',
                                title: 'Add',
                                dragProps: {type, layout: {w: 3, h: 2}},
                            },
                        ]}
                    />
                    <DashKitGridStack
                        config={document}
                        editMode={editMode}
                        groups={groups}
                        onChange={onChange}
                        onDrop={() => {
                            if (cancellation === 'drop-error') {
                                throw new Error('drop rejected');
                            }
                        }}
                    />
                </div>
            </DashKitDnDWrapper>
        );
        const view = render(fixture());
        const root = requireValue(
            view.container.querySelector<
                HTMLElement & {
                    gridstack: {
                        engine: GridStack['engine'];
                        triggerEvent(event: Event, target: HTMLElement): void;
                    };
                }
            >('.grid-stack'),
            'mounted grid element',
        );
        const host = requireValue(
            view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="a"]'),
            'mounted grid element',
        );
        const next = requireValue(
            view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="b"]'),
            'mounted grid element',
        );
        const identity = host.querySelector('[data-identity]');
        jest.spyOn(root, 'getBoundingClientRect').mockReturnValue({
            left: 0,
            top: 0,
            right: 640,
            bottom: 400,
            width: 640,
            height: 400,
            x: 0,
            y: 0,
            toJSON: () => ({}),
        });
        const over = (x = 0, y = 0) => {
            const event = new Event('dragover', {bubbles: true, cancelable: true});
            Object.assign(event, {clientX: x, clientY: y});
            fireEvent(root, event);
        };
        fireEvent.dragStart(view.getByRole('button', {name: '+ Add'}), {
            dataTransfer: {setDragImage: jest.fn()},
        });
        over();
        expect(requireValue(host.gridstackNode, 'host.gridstackNode').y).toBe(2);
        expect(onChange).not.toHaveBeenCalled();
        let expected = flat.layout[0];
        if (cancellation === 'dragend') {
            fireEvent.dragEnd(window);
        }
        if (cancellation === 'leave') {
            const event = new Event('dragleave', {bubbles: true});
            Object.assign(event, {clientX: -1, clientY: -1, relatedTarget: null});
            const descriptor = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
            Object.defineProperty(document, 'elementFromPoint', {
                configurable: true,
                value: () => null,
            });
            try {
                fireEvent(root, event);
            } finally {
                if (descriptor) {
                    Object.defineProperty(document, 'elementFromPoint', descriptor);
                } else {
                    Reflect.deleteProperty(document, 'elementFromPoint');
                }
            }
        }
        if (cancellation === 'veto') {
            allowed = false;
            over();
        }
        if (cancellation === 'fit') {
            const fit = jest.spyOn(root.gridstack.engine, 'willItFit').mockReturnValue(false);
            over();
            fit.mockRestore();
        }
        if (cancellation === 'drop-error') {
            const errors: string[] = [];
            const reject = (event: ErrorEvent) => {
                errors.push(event.message);
                event.preventDefault();
            };
            window.addEventListener('error', reject);
            fireEvent.drop(root);
            window.removeEventListener('error', reject);
            expect(errors).toEqual(['drop rejected']);
        }
        if (cancellation === 'drop-bounds') {
            root.gridstack.engine.maxRow = 1;
            fireEvent.drop(root);
        }
        if (cancellation === 'controlled') {
            expected = {...expected, x: 1, y: 1};
            view.rerender(fixture({...flat, layout: [expected, flat.layout[1]]}));
            fireEvent.dragEnd(window);
        }
        if (cancellation === 'edit-off') {
            view.rerender(fixture(flat, false));
        }
        if (cancellation === 'geometry') {
            rowHeight = 20;
            view.rerender(fixture());
        }
        if (cancellation === 'width') {
            jest.spyOn(
                requireValue(root.parentElement, 'grid wrapper'),
                'clientWidth',
                'get',
            ).mockReturnValue(600);
            view.rerender(fixture());
        }
        expect(host.gridstackNode).toMatchObject({
            id: expected.i,
            x: expected.x,
            y: expected.y,
            w: expected.w,
            h: expected.h,
        });
        expect(view.container.querySelectorAll('[data-dashkit-id]')).toHaveLength(2);
        expect(host.querySelector('[data-identity]')).toBe(identity);
        expect(onChange).not.toHaveBeenCalled();
        if (cancellation === 'edit-off') {
            view.rerender(fixture());
        }
        await act(async () => {
            root.gridstack['triggerEvent'](new Event('dragstart'), next);
            root.gridstack.engine.moveNodeCheck(
                requireValue(next.gridstackNode, 'next.gridstackNode'),
                {x: 7, y: 0},
            );
            root.gridstack['triggerEvent'](new Event('dragstop'), next);
            await Promise.resolve();
        });
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange.mock.calls[0][0].config.layout[0]).toMatchObject(expected);
        expect(onChange.mock.calls[0][0].config.layout[1]).toMatchObject({i: 'b', x: 7, y: 0});
        view.unmount();
    },
);

// Critical: yes. Child-grid columns must not shrink an unrelated saved root widget.
test.each([2, 20])(
    'nested width %s keeps root nowrap resizing in root units',
    async (childWidth) => {
        const groups: DashKitGroup[] = [
            {
                id: DEFAULT_GROUP,
                gridProperties: () => ({
                    cols: 12,
                    rowHeight: 20,
                    margin: [0, 0],
                    containerPadding: [0, 0],
                    compactType: 'horizontal-nowrap',
                }),
            },
        ];
        const nested: Config = withContainerRows(
            {
                ...config,
                items: ['root', 'child'].map((id) => ({...config.items[0], id, data: {text: id}})),
                layout: [
                    {i: 'root', x: 6, y: 0, w: 2, h: 2},
                    {i: 'child', containerId: 'box', x: 0, y: 0, w: childWidth, h: 2},
                ],
            },
            [
                {
                    ...box,
                    x: 0,
                    y: 0,
                    w: 6,
                    h: 6,
                    subGrid: {
                        padding: [0, 0, 0, 0],
                        gap: [0, 0],
                        grid: {cols: 24, rowHeight: 20, compactType: null},
                    },
                } satisfies ContainerRow,
            ],
        );
        const before = JSON.stringify(nested);
        const onChange = jest.fn();
        const view = render(
            <DashKitGridStack config={nested} groups={groups} editMode onChange={onChange} />,
        );
        const host = requireValue(
            view.container.querySelector<GridItemHTMLElement>('[data-dashkit-id="root"]'),
            'root host',
        );
        const plugin = host.querySelector('[data-identity]');
        const grid = requireValue(host.gridstackNode?.grid, 'root grid');
        for (const [requested, expected] of [
            [4, 4],
            [20, 6],
        ]) {
            await act(async () => {
                grid['triggerEvent'](new Event('resizestart'), host);
                grid.engine.moveNodeCheck(requireValue(host.gridstackNode, 'root node'), {
                    x: 6,
                    y: 0,
                    w: requested,
                    h: 2,
                    resizing: true,
                });
                grid['triggerEvent'](new Event('resizestop'), host);
                await Promise.resolve();
            });
            expect(host.gridstackNode).toMatchObject({x: 6, y: 0, w: expected, h: 2});
            expect(onChange.mock.calls.at(-1)[0].config.layout).toEqual([
                {...nested.layout[0], w: expected},
                ...nested.layout.slice(1),
            ]);
            expect(containerRows(onChange.mock.calls.at(-1)[0].config.layout)).toEqual(
                containerRows(nested.layout),
            );
            expect(host.querySelector('[data-identity]')).toBe(plugin);
        }
        expect(onChange).toHaveBeenCalledTimes(2);
        expect(JSON.stringify(nested)).toBe(before);
        view.unmount();
    },
);

function paletteTransaction({
    bounded = false,
    scale = 1,
    gap = 0,
    height = 400,
    noOverlay = true,
} = {}) {
    const flat: Config = withContainerRows({
        ...config,
        items: [config.items[0], {...config.items[0], id: 'b'}],
        layout: [
            {i: 'a', x: 0, y: 0, w: 3, h: 2},
            {i: 'b', x: 8, y: 0, w: 3, h: 2},
        ],
    });
    const onChange = jest.fn();
    const onDrop = jest.fn();
    const onDragStart = jest.fn();
    const onResizeStart = jest.fn();
    const view = render(
        <DashKitDnDWrapper>
            <div>
                <ActionPanel
                    items={[
                        {
                            id: 'add',
                            icon: '+',
                            title: 'Add',
                            dragProps: {type, layout: {w: 3, h: 2}},
                        },
                    ]}
                />
                <DashKitGridStack
                    config={flat}
                    editMode
                    noOverlay={noOverlay}
                    groups={[
                        {
                            gridProperties: () => ({
                                cols: 12,
                                rowHeight: 40,
                                margin: [gap, gap],
                                containerPadding: [0, 0],
                                compactType: null,
                                maxRows: 100,
                                isBounded: bounded,
                                autoSize: !bounded,
                            }),
                        },
                    ]}
                    onChange={onChange}
                    onDrop={onDrop}
                    onDragStart={onDragStart}
                    onResizeStart={onResizeStart}
                />
            </div>
        </DashKitDnDWrapper>,
        {wrapper: ({children}) => <ThemeProvider theme="light">{children}</ThemeProvider>},
    );
    const root = requireValue(
        view.container.querySelector<
            HTMLElement & {
                gridstack: GridStack & {triggerEvent(event: Event, el: HTMLElement): void};
            }
        >('.grid-stack'),
        'root',
    );
    jest.spyOn(root, 'clientHeight', 'get').mockReturnValue(height);
    jest.spyOn(root, 'getBoundingClientRect').mockReturnValue({
        left: 20,
        top: 30,
        right: 20 + 640 * scale,
        bottom: 30 + height * scale,
        width: 640 * scale,
        height: height * scale,
        x: 20,
        y: 30,
        toJSON: () => ({}),
    });
    const host = (id: string) =>
        requireValue(
            view.container.querySelector<GridItemHTMLElement>(`[data-dashkit-id="${id}"]`),
            'host',
        );
    const start = () =>
        fireEvent.dragStart(view.getByRole('button', {name: '+ Add'}), {
            dataTransfer: {setDragImage: jest.fn()},
        });
    const over = (x = 0, y = 0) => {
        const event = new Event('dragover', {bubbles: true, cancelable: true});
        Object.assign(event, {clientX: 20 + x * scale, clientY: 30 + y * scale});
        fireEvent(root, event);
    };
    const drop = () => fireEvent.drop(root);
    return {
        view,
        root,
        host,
        flat,
        start,
        over,
        drop,
        onDrop,
        onChange,
        onDragStart,
        onResizeStart,
    };
}

// Critical: yes. Saving an unrelated palette item must preserve original autoheight data.
test('palette newLayout keeps saved autoheight while pending nodes keep visual height and displacement', () => {
    const renderer = ({id, layout, adjustWidgetLayout}: PluginWidgetProps) => (
        <button
            onClick={() => {
                const entry = requireValue(
                    layout.find(({i}) => i === id),
                    'layout',
                );
                adjustWidgetLayout({
                    widgetId: id,
                    adjustedWidgetLayout: {...entry, h: 4, minH: 4, maxH: 4},
                });
            }}
        >
            Grow {id}
        </button>
    );
    DashKitGridStack.reloadPlugins({type, defaultLayout: {w: 3, h: 2}, renderer});
    const f = paletteTransaction();
    fireEvent.click(f.view.getByRole('button', {name: 'Grow a'}));
    expect(f.host('a').gridstackNode?.h).toBe(4);
    f.start();
    f.over();
    f.drop();
    expect(f.onDrop).toHaveBeenCalledTimes(1);
    expect(f.onDrop.mock.calls[0][0].newLayout).toEqual([
        {...f.flat.layout[0], y: 2},
        f.flat.layout[1],
    ]);
    expect(f.host('a').gridstackNode).toMatchObject({y: 2, h: 4});
    expect(f.onChange).not.toHaveBeenCalled();
    act(() => f.onDrop.mock.calls[0][0].commit());
    expect(f.host('a').gridstackNode).toMatchObject({y: 0, h: 4});
    f.view.unmount();
    DashKitGridStack.reloadPlugins({
        type,
        defaultLayout: {w: 6, h: 4},
        renderer: (props, ref) => <Plugin {...props} ref={ref} />,
    });
});

// Critical: yes. An unresolved add cannot leak collision displacement into native saves.
test.each(['drag', 'resize'])(
    'pending palette drop blocks native %s and next gesture works after cancel',
    async (gesture) => {
        const f = paletteTransaction();
        f.start();
        f.over();
        f.drop();
        expect(f.host('a').gridstackNode?.y).toBe(2);
        const next = f.host('b');
        const grid = f.root.gridstack;
        // Exercise the native event seam as well as the DD enablement boundary.
        await act(async () => {
            grid['triggerEvent'](new Event(`${gesture}start`), next);
            grid['triggerEvent'](new Event(`${gesture}stop`), next);
            await Promise.resolve();
        });
        expect(f.onChange).not.toHaveBeenCalled();
        expect(f.onDragStart).not.toHaveBeenCalled();
        expect(f.onResizeStart).not.toHaveBeenCalled();
        expect(grid.opts.disableDrag).toBe(true);
        expect(grid.opts.disableResize).toBe(true);
        act(() => f.onDrop.mock.calls[0][0].commit());
        expect(f.host('a').gridstackNode?.y).toBe(0);
        expect(grid.opts.disableDrag).toBeFalsy();
        expect(grid.opts.disableResize).toBeFalsy();
        await act(async () => {
            grid['triggerEvent'](new Event(`${gesture}start`), next);
            grid.engine.moveNodeCheck(
                requireValue(next.gridstackNode, 'node'),
                gesture === 'drag' ? {x: 7} : {h: 3, resizing: true},
            );
            grid['triggerEvent'](new Event(`${gesture}stop`), next);
            await Promise.resolve();
        });
        expect(f.onChange).toHaveBeenCalledTimes(1);
        expect(f.onChange.mock.calls[0][0].config.layout[0]).toEqual(f.flat.layout[0]);
        expect(f.onChange.mock.calls[0][0].config.layout[1]).toMatchObject(
            gesture === 'drag' ? {x: 7} : {h: 3},
        );
        f.view.unmount();
    },
);

// Critical: yes. A late async completion cannot cancel a newer user's pending addition.
test.each(['older-first', 'newer-first'])(
    'palette commits own their pending snapshot in %s order',
    (order) => {
        const f = paletteTransaction();
        f.start();
        f.over();
        f.drop();
        const commitA = f.onDrop.mock.calls[0][0].commit;
        f.over(); // Reentry cancels A; the following hover starts B.
        f.over(300, 120);
        f.drop();
        expect(f.onDrop).toHaveBeenCalledTimes(2);
        const commitB = f.onDrop.mock.calls[1][0].commit;
        expect(f.host('__dropping-elem__').gridstackNode).toMatchObject({y: 3});
        if (order === 'older-first') {
            act(commitA);
            expect(f.host('__dropping-elem__').gridstackNode).toMatchObject({y: 3});
        }
        act(commitB);
        act(commitA);
        expect(f.view.container.querySelector('[data-dashkit-id="__dropping-elem__"]')).toBeNull();
        expect(f.host('a').gridstackNode?.y).toBe(0);
        expect(f.onChange).not.toHaveBeenCalled();
        f.view.unmount();
    },
);

// Critical: yes. Engine maxRows cannot admit widgets beyond a bounded physical canvas.
test.each([1, 0.6, 2])(
    'bounded palette clamps scaled canvas at %s with gaps and rejects final overflow',
    (scale) => {
        const f = paletteTransaction({bounded: true, scale, gap: 8});
        f.start();
        f.over(630, 390);
        expect(f.host('__dropping-elem__').gridstackNode).toMatchObject({x: 9, y: 6, w: 3, h: 2});
        f.drop();
        expect(f.onDrop.mock.calls[0][0].itemLayout).toMatchObject({x: 9, y: 6});
        act(() => f.onDrop.mock.calls[0][0].commit());
        f.over(300, 120);
        const node = requireValue(f.host('__dropping-elem__').gridstackNode, 'node');
        node.y = 9; // Native collision/late movement can change the accepted proposal before drop.
        f.drop();
        expect(f.onDrop).toHaveBeenCalledTimes(1);
        expect(f.view.container.querySelector('[data-dashkit-id="__dropping-elem__"]')).toBeNull();
        expect(f.onChange).not.toHaveBeenCalled();
        f.view.unmount();
    },
);

test('bounded palette rejects an item taller than the physical canvas', () => {
    const f = paletteTransaction({bounded: true, height: 40});
    f.start();
    f.over();
    f.drop();
    expect(f.onDrop).not.toHaveBeenCalled();
    expect(f.view.container.querySelector('[data-dashkit-id="__dropping-elem__"]')).toBeNull();
    f.view.unmount();
});

// Critical: yes. Deleting a saved widget must not strand the active pending drop.
test('palette commit retains ownership after removing a saved widget from its snapshot', async () => {
    const f = paletteTransaction({noOverlay: false});
    f.start();
    f.over();
    f.drop();
    fireEvent.click(within(f.host('b')).getByRole('button', {name: 'Additional options'}));
    fireEvent.click(await f.view.findByText('Delete'));
    act(() => f.onDrop.mock.calls[0][0].commit());
    expect(f.view.container.querySelector('[data-dashkit-id="__dropping-elem__"]')).toBeNull();
    expect(f.root.gridstack.opts.disableDrag).toBeFalsy();
    f.view.unmount();
});
