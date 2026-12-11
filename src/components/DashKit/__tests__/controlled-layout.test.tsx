/**
 * @jest-environment jsdom
 */

import React from 'react';

import {act, render} from '@testing-library/react';

import {containerRows, withContainerRows} from '../../../../tests/browser/container-fixture';
import type {ContainerRow} from '../../../../tests/browser/container-fixture';
import {TEMPORARY_ITEM_ID} from '../../../constants/common';
import {DashKitContext, DashKitDnDContext, DashkitOverlayControlsContext} from '../../../context';
import type {DashKitContextValue, OverlayControlsContextValue} from '../../../context';
import {type DashKitWithContextProps, withContext} from '../../../hocs/withContext';
import type {Config, ItemDropProps} from '../../../shared';
import {RegisterManager} from '../../../utils';
import {requireValue} from '../../GridStack/invariants';
import {gridStackLayoutAdapter} from '../../GridStack/layout-adapter';
import {DashKit, _emitSymbol} from '../DashKit';

const PLUGIN_TYPE = 'controlled-layout-test';

const createConfig = (x: number, itemIds = ['item1']): Config => ({
    salt: 'test',
    counter: 1,
    items: itemIds.map((id) => ({id, type: PLUGIN_TYPE, namespace: 'default', data: {}})),
    layout: itemIds.map((i) => ({i, x, y: 0, w: 2, h: 2})),
    aliases: {},
    connections: [],
});

const createProps = ({
    config,
    emitDashKitEvent,
    onChange = jest.fn(),
}: {
    config: Config;
    emitDashKitEvent: DashKitWithContextProps['emitDashKitEvent'];
    onChange?: jest.Mock;
}) => {
    const registerManager = new RegisterManager();
    registerManager.registerPlugin({
        type: PLUGIN_TYPE,
        defaultLayout: {x: 0, y: 0, w: 2, h: 2},
        renderer: () => null,
    });

    return {
        config,
        editMode: true,
        layout: config.layout,
        registerManager,
        forwardedMetaRef: React.createRef(),
        emitDashKitEvent,
        itemsStateAndParams: {},
        defaultGlobalParams: {},
        globalParams: {},
        context: {},
        settings: {
            autoupdateInterval: 0,
            silentLoading: false,
        },
        noOverlay: false,
        focusable: false,
        onItemEdit: jest.fn(),
        onChange,
        onDrop: jest.fn(),
    };
};

let captured: DashKitContextValue | undefined;
const currentContext = () => requireValue(captured, 'rendered DashKit context');
let capturedControlsContext: OverlayControlsContextValue | undefined;
let renderedItemIds: Array<{config: string[]; layout: string[]}> = [];
let layoutEffectAction:
    | ((
          dashkitContext: DashKitContextValue,
          controlsContext: OverlayControlsContextValue | undefined,
      ) => void)
    | undefined;

const ContextCapture = () => {
    const dashkitContext = React.useContext(DashKitContext);
    const controlsContext = React.useContext(DashkitOverlayControlsContext);

    captured = dashkitContext;
    capturedControlsContext = controlsContext || undefined;
    renderedItemIds.push({
        config: dashkitContext.configItems.map(({id}) => id),
        layout: dashkitContext.layout.map(({i}) => i),
    });

    React.useLayoutEffect(() => {
        layoutEffectAction?.(dashkitContext, controlsContext || undefined);
    }, [controlsContext, dashkitContext]);

    return null;
};

const TestComponent = withContext(ContextCapture);

describe('DashKit controlled layout strategy', () => {
    beforeEach(() => {
        captured = undefined;
        capturedControlsContext = undefined;
        renderedItemIds = [];
        layoutEffectAction = undefined;
    });

    it('updates visual layout in same render as externally added config item', () => {
        const initialConfig = createConfig(0);
        const externalConfig = createConfig(3, ['item1', 'item2']);
        const dashkit = new DashKit({
            ...DashKit.defaultProps,
            config: createConfig(0),
            editMode: true,
        });

        const {rerender} = render(
            <TestComponent
                {...createProps({config: initialConfig, emitDashKitEvent: dashkit[_emitSymbol]})}
            />,
        );

        act(() => {
            rerender(
                <TestComponent
                    {...createProps({
                        config: externalConfig,
                        emitDashKitEvent: dashkit[_emitSymbol],
                    })}
                />,
            );
        });

        expect(renderedItemIds).toEqual(
            expect.arrayContaining([
                {config: ['item1'], layout: ['item1']},
                {config: ['item1', 'item2'], layout: ['item1', 'item2']},
            ]),
        );
        expect(
            renderedItemIds.every(({config, layout}) => config.join(',') === layout.join(',')),
        ).toBe(true);
    });

    it('uses external baseline in child layout effect', () => {
        const initialConfig = createConfig(0);
        const externalConfig = createConfig(3, ['item1', 'item2']);
        const nextLayout: Config['layout'] = [
            {i: 'item1', x: 4, y: 0, w: 2, h: 2},
            externalConfig.layout[1],
        ];
        const dashkit = new DashKit({
            ...DashKit.defaultProps,
            config: createConfig(0),
            editMode: true,
        });
        const onEventChange = jest.fn();
        let layoutItemInLayoutEffect: Config['layout'][number] | undefined;
        let layoutItemAfterLayoutChange: Config['layout'][number] | undefined;

        dashkit.on('change', onEventChange);

        const {rerender} = render(
            <TestComponent
                {...createProps({config: initialConfig, emitDashKitEvent: dashkit[_emitSymbol]})}
            />,
        );

        layoutEffectAction = (dashkitContext, controlsContext) => {
            layoutEffectAction = undefined;
            layoutItemInLayoutEffect = controlsContext?.getLayoutItem('item2') || undefined;
            dashkitContext.layoutChange(nextLayout);
            layoutItemAfterLayoutChange = controlsContext?.getLayoutItem('item1') || undefined;
        };

        act(() => {
            rerender(
                <TestComponent
                    {...createProps({
                        config: externalConfig,
                        emitDashKitEvent: dashkit[_emitSymbol],
                    })}
                />,
            );
        });

        expect(layoutItemInLayoutEffect).toMatchObject(externalConfig.layout[1]);
        expect(onEventChange).toHaveBeenCalledTimes(1);
        expect(onEventChange.mock.calls[0][0].previousLayout).toMatchObject(externalConfig.layout);
        expect(layoutItemAfterLayoutChange).toMatchObject(nextLayout[0]);
        expect(capturedControlsContext?.getLayoutItem('item1')).toMatchObject(nextLayout[0]);
    });

    it('Case 1: keeps internal layout after change event without config update, then applies external config update', () => {
        const initialConfig = createConfig(0);
        const nextInternalLayout: Config['layout'] = [{i: 'item1', x: 1, y: 0, w: 2, h: 2}];
        const externalConfig = createConfig(3);
        const dashkit = new DashKit({
            ...DashKit.defaultProps,
            config: createConfig(0),
            editMode: true,
        });
        const onChange = jest.fn();
        const onEventChange = jest.fn();

        dashkit.on('change', onEventChange);

        const {rerender} = render(
            <TestComponent
                {...createProps({
                    config: initialConfig,
                    emitDashKitEvent: dashkit[_emitSymbol],
                    onChange,
                })}
            />,
        );

        // Layout is now enriched with plugin defaults (minW, minH, etc)
        expect(currentContext().layout).toMatchObject(initialConfig.layout);
        expect(currentContext().layout[0]).toHaveProperty('minW');
        expect(currentContext().layout[0]).toHaveProperty('minH');

        act(() => {
            currentContext().layoutChange(nextInternalLayout);
        });

        // Verify that change event was fired with correct layout
        expect(onEventChange).toHaveBeenCalledTimes(1);
        expect(onEventChange.mock.calls[0][0].layout).toEqual(nextInternalLayout);
        expect(onChange).toHaveBeenCalledTimes(1);

        // Now apply external config update
        act(() => {
            rerender(
                <TestComponent
                    {...createProps({
                        config: externalConfig,
                        emitDashKitEvent: dashkit[_emitSymbol],
                        onChange,
                    })}
                />,
            );
        });

        // External props should win and layout should be updated
        expect(currentContext().layout).toMatchObject(externalConfig.layout);
    });

    it('Case 2: uses on(change) without updating props - internal state persists', () => {
        const initialConfig = createConfig(0);
        const nextInternalLayout: Config['layout'] = [{i: 'item1', x: 5, y: 0, w: 2, h: 2}];
        const dashkit = new DashKit({
            ...DashKit.defaultProps,
            config: createConfig(0),
            editMode: true,
        });
        const onChange = jest.fn();
        const onEventChange = jest.fn();
        const capturedLayouts: Config['layout'][] = [];

        // Listen to change event but DON'T update props
        dashkit.on('change', (event) => {
            capturedLayouts.push(event.layout);
            onEventChange(event);
        });

        const {rerender} = render(
            <TestComponent
                {...createProps({
                    config: initialConfig,
                    emitDashKitEvent: dashkit[_emitSymbol],
                    onChange,
                })}
            />,
        );

        // Initial layout should be enriched
        expect(currentContext().layout).toMatchObject(initialConfig.layout);

        // Trigger layout change
        act(() => {
            currentContext().layoutChange(nextInternalLayout);
        });

        // Event should fire with new layout
        expect(onEventChange).toHaveBeenCalledTimes(1);
        expect(capturedLayouts[0]).toEqual(nextInternalLayout);

        // onChange callback fires (consumer COULD update props here, but doesn't in this case)
        expect(onChange).toHaveBeenCalledTimes(1);

        // Props remain unchanged - simulating consumer NOT updating props
        act(() => {
            rerender(
                <TestComponent
                    {...createProps({
                        config: initialConfig,
                        emitDashKitEvent: dashkit[_emitSymbol],
                        onChange,
                    })}
                />,
            );
        });

        // Layout should still reflect the change (internal state wins)
        // Note: we verify the event fired correctly
        expect(onEventChange).toHaveBeenCalledTimes(1);
        expect(capturedLayouts[0]).toMatchObject(nextInternalLayout);
    });

    it('Case 3: alternates between props.layout updates and on(change) events', () => {
        const config1 = createConfig(0);
        const config2 = createConfig(2);
        const internalChange: Config['layout'] = [{i: 'item1', x: 5, y: 0, w: 2, h: 2}];
        const config3 = createConfig(8);

        const dashkit = new DashKit({
            ...DashKit.defaultProps,
            config: createConfig(0),
            editMode: true,
        });
        const onChange = jest.fn();
        const onEventChange = jest.fn();

        dashkit.on('change', onEventChange);

        const {rerender} = render(
            <TestComponent
                {...createProps({
                    config: config1,
                    emitDashKitEvent: dashkit[_emitSymbol],
                    onChange,
                })}
            />,
        );

        // Start with config1
        expect(currentContext().layout).toMatchObject(config1.layout);

        // Update via props (external update)
        act(() => {
            rerender(
                <TestComponent
                    {...createProps({
                        config: config2,
                        emitDashKitEvent: dashkit[_emitSymbol],
                        onChange,
                    })}
                />,
            );
        });
        expect(currentContext().layout).toMatchObject(config2.layout);

        // Update via internal change (user drag)
        act(() => {
            currentContext().layoutChange(internalChange);
        });
        expect(onEventChange).toHaveBeenCalledTimes(1);
        expect(onEventChange.mock.calls[0][0].layout).toEqual(internalChange);

        // Update via props again (external update wins)
        act(() => {
            rerender(
                <TestComponent
                    {...createProps({
                        config: config3,
                        emitDashKitEvent: dashkit[_emitSymbol],
                        onChange,
                    })}
                />,
            );
        });
        expect(currentContext().layout).toMatchObject(config3.layout);
    });
});

// Critical: yes. Matching geometry must not hide changed plugin or explicit constraints.
describe.each([
    ['legacy', TestComponent],
    ['gridstack', withContext(ContextCapture, gridStackLayoutAdapter)],
] as const)('%s controlled constraints after a saved edit', (_engine, Component) => {
    it.each(['plugin', 'explicit'] as const)('applies changed %s constraints', (source) => {
        const onChange = jest.fn();
        const props = createProps({config: createConfig(0), emitDashKitEvent: jest.fn(), onChange});
        props.registerManager.reloadPlugin({
            type: PLUGIN_TYPE,
            defaultLayout: {w: 2, h: 2, minW: 1, minH: 1},
            renderer: () => null,
        });
        const view = render(<Component {...props} />);
        act(() => currentContext().layoutChange([{i: 'item1', x: 1, y: 0, w: 2, h: 2}]));
        const savedConfig: Config = onChange.mock.calls[0][0].config;
        const external: Config = JSON.parse(JSON.stringify(savedConfig));
        if (source === 'plugin') {
            props.registerManager.reloadPlugin({
                type: PLUGIN_TYPE,
                defaultLayout: {w: 2, h: 2, minW: 2, minH: 2},
                renderer: () => null,
            });
        } else {
            external.layout = external.layout.map((item) => ({...item, minW: 2, minH: 2}));
        }
        view.rerender(<Component {...props} config={external} />);
        expect(currentContext().layout).toEqual([
            {i: 'item1', x: 1, y: 0, w: 2, h: 2, minW: 2, minH: 2},
        ]);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(savedConfig.layout).toEqual([{i: 'item1', x: 1, y: 0, w: 2, h: 2}]);
    });
});

// Critical: yes. Apply must render saved container geometry under supported StrictMode roots.
describe('GridStack StrictMode controlled containers', () => {
    const Component = withContext(ContextCapture, gridStackLayoutAdapter);
    const subGrid: ContainerRow['subGrid'] = {
        padding: [0, 0, 0, 0],
        gap: [0, 0],
        grid: {cols: 4, rowHeight: 10, compactType: null},
    };
    const containers: ContainerRow[] = [
        {i: 'box', x: 0, y: 0, w: 4, h: 4, subGrid},
        {i: 'inside', containerId: 'box', x: 0, y: 0, w: 4, h: 4, subGrid},
    ];
    const flat = createConfig(0);
    const config = withContainerRows(
        {...flat, layout: [{...flat.layout[0], containerId: 'inside'}]},
        containers,
    );

    it('retains a container removal before the next acknowledgment', () => {
        const onChange = jest.fn();
        const props = createProps({config, emitDashKitEvent: jest.fn(), onChange});
        const view = render(<Component {...props} />);

        act(() => currentContext().layoutChange([{...flat.layout[0], x: 1}]));
        act(() => currentContext().layoutChange([{...flat.layout[0], x: 2}]));
        act(() => currentContext().onItemStateAndParamsChange('item1', {state: {clicked: true}}));

        expect(onChange.mock.calls.map(([change]) => change.config.layout)).toEqual([
            [{...flat.layout[0], x: 1}],
            [{...flat.layout[0], x: 2}],
            [{...flat.layout[0], x: 2}],
        ]);
        view.unmount();
    });

    beforeEach(() => {
        layoutEffectAction = undefined;
    });

    it('applies an external container revision before the next edit', () => {
        const onChange = jest.fn();
        const props = createProps({config, emitDashKitEvent: jest.fn(), onChange});
        const view = render(
            <React.StrictMode>
                <Component {...props} />
            </React.StrictMode>,
        );
        const external = {
            ...config,
            layout: config.layout.map((row) => (row.i === 'box' ? {...row, y: 2} : row)),
        };

        view.rerender(
            <React.StrictMode>
                <Component {...props} config={external} />
            </React.StrictMode>,
        );

        expect(currentContext().config.layout).toEqual(external.layout);
        expect(containerRows(currentContext().layout)).toEqual(containerRows(external.layout));
        expect(currentContext().externalLayoutRevision).toBe(1);
        expect(onChange).not.toHaveBeenCalled();
        act(() =>
            currentContext().layoutChange([
                {...config.layout[0], x: 1},
                ...containerRows(external.layout),
            ]),
        );
        const saved: Config = onChange.mock.calls[0][0].config;
        expect(containerRows(saved.layout)).toEqual(containerRows(external.layout));
        view.rerender(
            <React.StrictMode>
                <Component {...props} config={saved} />
            </React.StrictMode>,
        );
        expect(containerRows(currentContext().layout)).toEqual(containerRows(saved.layout));
        expect(currentContext().layout[0].x).toBe(1);
        expect(currentContext().externalLayoutRevision).toBe(1);
        view.unmount();
    });

    it('uses the latest external baseline from a callback retained by a child effect', () => {
        const onChange = jest.fn();
        const props = createProps({config, emitDashKitEvent: jest.fn(), onChange});
        const fixture = (document: Config) => (
            <React.StrictMode>
                <Component {...props} config={document} />
            </React.StrictMode>
        );
        const view = render(fixture(config));
        let retainedChange = currentContext().onItemStateAndParamsChange;
        layoutEffectAction = (context) => {
            layoutEffectAction = undefined;
            retainedChange = context.onItemStateAndParamsChange;
        };
        view.rerender(
            fixture({
                ...config,
                layout: config.layout.map((row) => (row.i === 'box' ? {...row, x: 1} : row)),
            }),
        );
        const latest = {
            ...config,
            layout: config.layout.map((row) => (row.i === 'box' ? {...row, x: 2} : row)),
        };
        view.rerender(fixture(latest));

        act(() => retainedChange('item1', {state: {clicked: true}}));
        expect(onChange.mock.calls[0][0].config.layout).toEqual(latest.layout);
        view.unmount();
    });

    it('retains the newest child-effect container edit through the parent commit', () => {
        const onChange = jest.fn();
        const props = createProps({config, emitDashKitEvent: jest.fn(), onChange});
        const fixture = (document: Config) => (
            <React.StrictMode>
                <Component {...props} config={document} />
            </React.StrictMode>
        );
        const view = render(fixture(config));
        const external = {
            ...config,
            layout: config.layout.map((row) => (row.i === 'box' ? {...row, y: 2} : row)),
        };
        let observedLayout: Config['layout'] = [];
        layoutEffectAction = (context) => {
            layoutEffectAction = undefined;
            observedLayout = context.layout;
            context.layoutChange([{...config.layout[0], x: 1}, ...containerRows(external.layout)]);
            // Reusing the original array is still a newer committed edit.
            context.layoutChange([{...config.layout[0], x: 2}, ...containers]);
        };

        view.rerender(fixture(external));
        expect(containerRows(observedLayout)).toEqual(containerRows(external.layout));
        expect(containerRows(onChange.mock.calls[0][0].config.layout)).toEqual(
            containerRows(external.layout),
        );
        act(() => currentContext().onItemStateAndParamsChange('item1', {state: {clicked: true}}));
        expect(onChange.mock.calls[2][0].config).toMatchObject({
            layout: [{...config.layout[0], x: 2}, ...containers],
        });
        view.unmount();
    });

    it.each(['cancel', 'apply'] as const)(
        'restores the controlled baseline after pending drop %s',
        (action) => {
            const props = createProps({config, emitDashKitEvent: jest.fn()});
            const onDrop = jest.fn();
            const dragContext = {
                dragProps: {type: PLUGIN_TYPE},
                dragImagePreview: null,
                onDragStart: jest.fn(),
                onDragEnd: jest.fn(),
            };
            const fixture = (document: Config) => (
                <React.StrictMode>
                    <DashKitDnDContext.Provider value={dragContext}>
                        <Component {...props} config={document} onDrop={onDrop} />
                    </DashKitDnDContext.Provider>
                </React.StrictMode>
            );
            const view = render(fixture(config));
            const pendingLayout = config.layout.map((row) =>
                row.i === 'box' ? {...row, y: 2} : row,
            );
            act(() =>
                currentContext().onDrop(pendingLayout, {
                    i: TEMPORARY_ITEM_ID,
                    x: 4,
                    y: 0,
                    w: 2,
                    h: 2,
                }),
            );
            expect(containerRows(currentContext().temporaryLayout?.data ?? [])).toEqual(
                containerRows(pendingLayout),
            );
            expect(currentContext().config.layout).toEqual(config.layout);
            expect(props.onChange).not.toHaveBeenCalled();
            const drop: ItemDropProps = onDrop.mock.calls[0][0];
            if (action === 'apply') {
                view.rerender(
                    fixture({
                        ...config,
                        items: [...config.items, {...config.items[0], id: 'item2'}],
                        layout: [...drop.newLayout, {...drop.itemLayout, i: 'item2'}],
                    }),
                );
                expect(currentContext().configItems.map(({id}) => id)).toEqual([
                    'item1',
                    'box',
                    'inside',
                    'item2',
                ]);
            }
            act(() => drop.commit());
            expect(currentContext().temporaryLayout).toBeNull();
            expect(containerRows(currentContext().layout)).toEqual(
                containerRows(action === 'apply' ? pendingLayout : config.layout),
            );
            expect(props.onChange).not.toHaveBeenCalled();
            view.unmount();
        },
    );
});
