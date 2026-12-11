/** @jest-environment jsdom */

import {containerRows, withContainerRows} from '../../../../tests/browser/container-fixture';
import type {ContainerRow} from '../../../../tests/browser/container-fixture';
import type {Config, ConfigLayout} from '../../../shared';
import type {CompactType, DashKitGroup} from '../../../typings';
import {DashKit} from '../../DashKit/DashKit';
import {DashKitGridStack} from '../DashKitGridStack';
import {DashKitEngine} from '../engine';

const type = 'gridstack-static-boundaries';
DashKitGridStack.reloadPlugins({
    type,
    renderer: () => null,
    defaultLayout: {w: 4, h: 2, minW: 1, minH: 1},
});
const groups = (compactType: CompactType): DashKitGroup[] => [
    {gridProperties: () => ({cols: 12, compactType})},
];
const box: ContainerRow = {
    i: 'box',
    x: 0,
    y: 0,
    w: 12,
    h: 6,
    subGrid: {
        padding: [0, 0, 0, 0],
        gap: [0, 0],
        grid: {cols: 12, rowHeight: 18, compactType: null},
    },
} satisfies ContainerRow;
const config: Config = withContainerRows(
    {salt: 'statics', counter: 1, items: [], layout: [], aliases: {}, connections: []},
    [box],
);
const rects = (layout: ConfigLayout[]) => layout.map(({i, x, y, w, h}) => ({i, x, y, w, h}));

const child = {i: 'child', containerId: 'box', x: 1, y: 1, w: 2, h: 2};
// Critical: yes. Invalid saved membership must fail before reflow can generate a corrupt document.
test.each<[string, ConfigLayout[], ContainerRow[], string]>([
    [
        'unknown immediate membership',
        [{...child, containerId: 'missing'}],
        [box],
        'unknown container "missing"',
    ],
    [
        'unknown ancestor',
        [child],
        [{...box, containerId: 'missing'}],
        'unknown container "missing"',
    ],
    ['membership without descriptors', [child], [], 'unknown container "box"'],
    [
        'cycle',
        [child],
        [
            {...box, containerId: 'inner'},
            {...box, i: 'inner', containerId: 'box'} satisfies ContainerRow,
        ],
        'cyclic container membership',
    ],
    ['unused cycle', [], [{...box, containerId: 'box'}], 'cyclic container membership'],
    ['duplicate containers', [child], [box, {...box}], 'duplicate or reserved id "box"'],
    ['widget/container collision', [{...child, i: 'box'}], [box], 'duplicate or reserved id "box"'],
    ['duplicate widgets', [child, {...child}], [box], 'duplicate or reserved id "child"'],
    ['empty membership', [{...child, containerId: ''}], [box], 'invalid containerId'],
    ['inconsistent zone', [{...child, parent: 'other'}], [box], 'cannot also specify a root zone'],
    [
        'reserved container',
        [],
        [{...box, i: '__default'} satisfies ContainerRow],
        'duplicate or reserved id',
    ],
    [
        'invalid spacing',
        [child],
        [{...box, subGrid: {...box.subGrid, gap: [-1, 0]}} satisfies ContainerRow],
        'padding and gap',
    ],
    [
        'invalid grid',
        [child],
        [
            {
                ...box,
                subGrid: {...box.subGrid, grid: {...box.subGrid.grid, cols: 0}},
            } satisfies ContainerRow,
        ],
        'grid settings',
    ],
    ['invalid nested geometry', [{...child, x: -1}], [box], 'invalid finite geometry'],
])(
    'public reflow rejects %s before settings or engine work without changing input',
    (_name, layout, containers, error) => {
        const gridProperties = jest.fn(() => ({cols: 12}));
        const options = {layout: [...layout, ...containers], groups: [{gridProperties}]};
        const before = JSON.stringify(options);
        const update = jest.spyOn(DashKitEngine.prototype, 'batchUpdate');
        try {
            expect(() => DashKitGridStack.reflowLayout(options)).toThrow(error);
            expect(gridProperties).not.toHaveBeenCalled();
            expect(update).not.toHaveBeenCalled();
            expect(JSON.stringify(options)).toBe(before);
        } finally {
            update.mockRestore();
        }
    },
);

test('public reflow validates incoming membership and preserves valid nested fractions and descriptors', () => {
    const inner: ContainerRow = {
        ...box,
        i: 'inner',
        containerId: 'box',
        h: 4,
        subGrid: {padding: [4, 4, 4, 4], gap: [2, 2], grid: {...box.subGrid.grid, maxRows: 2.75}},
    } satisfies ContainerRow;
    const options = {
        layout: [
            ...[{...child, containerId: 'inner', x: 0.5, y: 0.5, h: 1.5}],
            ...[{...box, h: 10}, inner],
        ],
        newLayoutItem: {...child, i: 'new', containerId: 'inner', x: 4, y: 0.25, h: 1.25},
        groups: groups(null),
    };
    const before = JSON.stringify(options);
    expect(DashKitGridStack.reflowLayout(options)).toEqual([
        ...options.layout,
        options.newLayoutItem,
    ]);
    expect(JSON.stringify(options)).toBe(before);
    expect(containerRows(options.layout)[0].subGrid.grid.maxRows).toBeUndefined();
    expect(() =>
        DashKitGridStack.reflowLayout({
            ...options,
            newLayoutItem: {...options.newLayoutItem, containerId: 'missing'},
        }),
    ).toThrow('unknown container "missing"');
});

test('nested setItem normalizes legitimate infinite plugin defaults before reflow validation', () => {
    const infiniteType = `${type}-infinite`;
    DashKitGridStack.reloadPlugins({
        type: infiniteType,
        renderer: () => null,
        defaultLayout: {x: 0, y: Infinity, w: Infinity, h: 2, minW: 1, minH: 1},
    });
    const next = DashKitGridStack.setItem({
        config,
        item: {
            type: infiniteType,
            data: {},
            layout: {x: 0, y: Infinity, w: Infinity, h: 2, containerId: 'box'},
        },
        groups: groups(null),
        options: {updateLayout: []},
    });
    expect(next.layout.at(-1)).toMatchObject({x: 0, y: 0, w: 12, h: 2, containerId: 'box'});
    expect(containerRows(next.layout)).toEqual(containerRows(config.layout));
});

// Critical: yes. Helpers generate saved geometry; overlapping containers can hide existing content.
test('append and reflow treat empty and occupied sibling containers as immutable footprints', () => {
    const before = JSON.stringify(config);
    const added = DashKitGridStack.setItem({
        config,
        item: {type, data: {}},
        groups: groups('vertical'),
    });
    expect(added.layout.at(-1)).toMatchObject({x: 0, y: 6, w: 4, h: 2});
    expect(containerRows(added.layout)).toEqual([box]);
    const layout = [
        {i: 'child', containerId: 'box', x: 0, y: 0, w: 4, h: 2},
        {i: 'outside', x: 0, y: 10, w: 4, h: 2},
    ];
    expect(
        DashKitGridStack.reflowLayout({layout: [...layout, ...[box]], groups: groups('vertical')}),
    ).toEqual([layout[0], {...layout[1], y: 6}, box]);
    expect(JSON.stringify(config)).toBe(before);
    const beside = {...box, w: 6};
    expect(
        DashKitGridStack.reflowLayout({
            layout: [...[{i: 'a', x: 8, y: 4, w: 4, h: 2}], ...[beside]],
            groups: groups('horizontal'),
        }),
    ).toEqual([{i: 'a', x: 6, y: 4, w: 4, h: 2}, beside]);
    expect(beside).toEqual({...box, w: 6});
});

test.each(['vertical', 'horizontal'] as const)(
    '%s setItem keeps new-item priority and canonical saved order',
    (compactType) => {
        const original: Config = withContainerRows({
            ...config,
            items: [{id: 'old', type, namespace: 'default', data: {}}],
            layout: [{i: 'old', x: 0, y: 0, w: 4, h: 2}],
        });
        const options = {
            config: original,
            item: {type, data: {}, layout: {x: 0, y: 0, w: 4, h: 2}},
            groups: groups(compactType),
        };
        const legacy = DashKit.setItem(options);
        const next = DashKitGridStack.setItem(options);
        expect(next.items).toEqual(legacy.items);
        expect(rects(next.layout)).toEqual(rects(legacy.layout));
        expect(next.layout.map(({i}) => i)).toEqual(next.items.map(({id}) => id));
    },
);

test('nowrap insertion keeps a saved full row and appends below it', () => {
    const full = withContainerRows({...config}, [{...box, w: 12}]);
    const input = JSON.stringify(full);
    const appended = DashKitGridStack.setItem({
        config: full,
        item: {type, data: {}},
        groups: groups('horizontal-nowrap'),
    });
    expect(appended.layout.at(-1)).toMatchObject({x: 0, y: 6, w: 4, h: 2});
    expect(containerRows(appended.layout)).toEqual(containerRows(full.layout));
    expect(JSON.stringify(full)).toBe(input);

    const bounded = [
        {gridProperties: () => ({cols: 12, maxRows: 6, compactType: 'horizontal-nowrap' as const})},
    ];
    expect(DashKitGridStack.setItem({config: full, item: {type, data: {}}, groups: bounded})).toBe(
        full,
    );
});

test('nowrap insertion fits the remaining width when available', () => {
    const available = withContainerRows({...config}, [{...box, w: 9}]);
    const next = DashKitGridStack.setItem({
        config: available,
        item: {type, data: {}},
        groups: groups('horizontal-nowrap'),
    });
    expect(next.layout.at(-1)).toMatchObject({x: 9, y: 0, w: 3, h: 2});
    expect(containerRows(next.layout)).toEqual(containerRows(available.layout));
});

// Critical: yes. Both static interfaces must reject references to missing containers.
test.each([DashKit, DashKitGridStack])(
    '%p rejects missing containers without changing a flat document',
    (Engine) => {
        const incoming = {i: 'incoming', x: 0, y: 0, w: 1, h: 1, containerId: 'box'};
        const flat = {
            ...config,
            items: [{id: 'incoming', type, data: {}, namespace: 'default'}],
            layout: [{i: 'incoming', x: 0, y: 0, w: 1, h: 1}],
        };
        expect(() => Engine.reflowLayout({layout: [], newLayoutItem: incoming})).toThrow(
            'unknown container "box"',
        );
        expect(() =>
            Engine.setItem({config: flat, item: {type, data: {}, layout: incoming}}),
        ).toThrow(
            Engine === DashKit
                ? 'unknown container "box"'
                : 'missing container descriptor for "box"',
        );
        expect(() =>
            Engine.setItem({
                config: flat,
                item: {type, data: {}},
                options: {updateLayout: [incoming]},
            }),
        ).toThrow('unknown container "box"');
        expect(
            Engine.reflowLayout({layout: [box], newLayoutItem: incoming, groups: groups(null)}),
        ).toEqual(
            Engine === DashKit ? [{i: incoming.i, x: 0, y: 0, w: 12, h: 1}] : [box, incoming],
        );
    },
);

// Plugin defaults must never become membership; explicit membership must refer to a saved container.
test.each([Infinity, 0])('legacy setItem ignores default membership with y=%s', (y) => {
    const nestedType = `${type}-legacy-default-${y}`;
    DashKit.reloadPlugins({
        type: nestedType,
        renderer: () => null,
        defaultLayout: {w: 1, h: 1, y, containerId: 'box'},
    });
    const flat = withContainerRows({...config});
    const item = {type: nestedType, data: {}};
    const before = JSON.stringify({flat, item});

    expect(DashKit.setItem({config: flat, item}).layout[0].containerId).toBeUndefined();
    expect(() =>
        DashKit.setItem({
            config: flat,
            item: {...item, layout: {x: 0, y, w: 1, h: 1, containerId: 'box'}},
        }),
    ).toThrow('unknown container "box"');
    expect(JSON.stringify({flat, item})).toBe(before);

    const override = {
        type: nestedType,
        data: {},
        layout: {x: 0, y, w: 1, h: 1, containerId: undefined},
    };
    const beforeOverride = {...override, layout: {...override.layout}};
    const next = DashKit.setItem({config: flat, item: override});
    expect(next.layout[0].containerId).toBeUndefined();
    expect(override).toStrictEqual(beforeOverride);
    expect(JSON.stringify({flat, item})).toBe(before);
});

// Critical: yes. Static admission must not generate a saved child beyond its physical parent.
test.each([undefined, 2, 100])(
    'nested static admission respects physical and configured maxRows %s',
    (maxRows) => {
        const nested = withContainerRows({...config}, [
            {
                ...box,
                h: 4,
                subGrid: {
                    padding: [4, 0, 6, 0],
                    gap: [0, 6],
                    grid: {...box.subGrid.grid, maxRows},
                },
            } satisfies ContainerRow,
        ]);
        const grid: DashKitGroup[] = [
            {gridProperties: () => ({cols: 12, rowHeight: 18, margin: [0, 2], compactType: null})},
        ];
        // 4*20-2-4-6 = 68px content, with child step24/gap6 => 74/24 rows.
        const limit = Math.min(maxRows ?? Infinity, 74 / 24);
        const added = DashKitGridStack.setItem({
            config: nested,
            groups: grid,
            item: {type, data: {}, layout: {x: 0, y: 0, w: 2, h: limit, containerId: 'box'}},
        });
        expect(added.layout.at(-1)?.h).toBe(limit);
        expect(containerRows(added.layout)).toEqual(containerRows(nested.layout));
        expect(() =>
            DashKitGridStack.setItem({
                config: nested,
                groups: grid,
                item: {
                    type,
                    data: {},
                    layout: {x: 0, y: 0, w: 2, h: limit + 1, containerId: 'box'},
                },
            }),
        ).toThrow('exceeds its container content bounds');
        expect(() =>
            DashKitGridStack.setItem({
                config: {
                    ...added,
                    layout: added.layout.map((row) => (row.subGrid ? row : {...row, h: limit + 1})),
                },
                groups: grid,
                item: added.items[1],
            }),
        ).toThrow('exceeds its container content bounds');
        expect(() =>
            DashKitGridStack.reflowLayout({
                layout: [
                    ...[{i: 'invalid', x: 0, y: 1, w: 2, h: limit, containerId: 'box'}],
                    ...containerRows(nested.layout),
                ],
                groups: grid,
            }),
        ).toThrow('exceeds its container content bounds');
        expect(nested.layout).toEqual(containerRows(nested.layout));
    },
);

// Critical: yes. Unrelated public edits must not silently enlarge valid fractional saved geometry.
test.each([undefined, 'box', 'inner'])(
    'reflow and setItem preserve sub-unit saved geometry in %s without mutating callers',
    (containerId) => {
        const containers: ContainerRow[] = [
            {...box, x: 0, y: 0, w: 6, h: 6},
            {...box, i: 'inner', containerId: 'box', x: 6, y: 0, w: 6, h: 4} satisfies ContainerRow,
        ];
        const fraction = {i: 'fraction', x: 11.5, y: 0.5, w: 0.5, h: 0.5, containerId};
        const untouched = {i: 'untouched', x: 8, y: 8, w: 2, h: 2};
        const document: Config = withContainerRows(
            {
                ...config,
                items: ['fraction', 'untouched'].map((id) => ({
                    id,
                    type,
                    namespace: 'default',
                    data: {},
                })),
                layout: [fraction, untouched],
            },
            containers,
        );
        const input = JSON.stringify(document);
        const incoming = {i: 'incoming', x: 8, y: 12, w: 1, h: 1};
        expect(
            DashKitGridStack.reflowLayout({
                layout: document.layout,
                groups: groups(null),
            }),
        ).toEqual(document.layout);
        expect(
            DashKitGridStack.reflowLayout({
                layout: document.layout,
                groups: groups(null),
                newLayoutItem: incoming,
            }),
        ).toEqual([...document.layout, incoming]);
        const next = DashKitGridStack.setItem({
            config: document,
            groups: groups(null),
            item: {type, data: {}, layout: incoming},
        });
        expect(next.layout.slice(0, -1)).toEqual(document.layout);
        expect(next.layout.at(-1)).toMatchObject({x: 8, y: 12, w: 1, h: 1});
        expect(containerRows(next.layout)).toEqual(containers);
        expect(next.items.slice(0, -1)).toEqual(document.items);
        expect(JSON.stringify(document)).toBe(input);
        expect(incoming).toEqual({i: 'incoming', x: 8, y: 12, w: 1, h: 1});
    },
);

// Critical: yes. A valid child in a sub-unit physical row budget must remain saveable after reflow.
test('fractional geometry fits a container with less than one row of physical capacity', () => {
    const grid: DashKitGroup[] = [
        {
            gridProperties: () => ({
                cols: 12,
                rowHeight: 40,
                margin: [0, 0],
                containerPadding: [0, 0],
                compactType: null,
            }),
        },
    ];
    const containers = [
        {
            ...box,
            h: 0.75,
            subGrid: {...box.subGrid, grid: {...box.subGrid.grid, rowHeight: 40}},
        } satisfies ContainerRow,
    ];
    const layout = [{i: 'fraction', containerId: 'box', x: 11.5, y: 0.25, w: 0.5, h: 0.5}];
    const document: Config = withContainerRows(
        {...config, layout, items: [{id: 'fraction', type, namespace: 'default', data: {}}]},
        containers,
    );
    const before = JSON.stringify(document);
    expect(
        DashKitGridStack.reflowLayout({layout: [...layout, ...containers], groups: grid}),
    ).toEqual(document.layout);
    const next = DashKitGridStack.setItem({
        config: document,
        groups: grid,
        item: {type, data: {}, layout: {x: 0, y: 2, w: 1, h: 1}},
    });
    expect(next.layout[0]).toEqual(layout[0]);
    expect(containerRows(next.layout)).toEqual(containers);
    expect(JSON.stringify(document)).toBe(before);
});

// Critical: yes. Rollback must keep widgets accessible and preserve saved data until an edit.
test('RGL appends nested widgets after the root widgets', () => {
    const nested = withContainerRows(
        {
            ...config,
            items: ['root', 'a', 'b'].map((id) => ({id, type, data: {}, namespace: 'default'})),
            layout: [
                {i: 'root', x: 8, y: 0, w: 2, h: 2, parent: 'slide'},
                {i: 'a', x: 0, y: 0, w: 1, h: 1, containerId: 'box'},
                {i: 'b', x: 0, y: 0, w: 1, h: 1, containerId: 'inner'},
            ],
        },
        [
            {...box, parent: 'slide'},
            {...box, i: 'inner', containerId: 'box'},
        ],
    );
    const rootZones = [
        {
            id: 'slide',
            gridProperties: () => ({cols: 12, rowHeight: 18, margin: [0, 0] as [number, number]}),
        },
    ];
    const before = JSON.stringify(nested);
    const flat = DashKit.reflowLayout({layout: nested.layout, groups: rootZones});
    expect(flat).toEqual([
        {i: 'root', x: 8, y: 0, w: 2, h: 2, parent: 'slide'},
        {i: 'a', x: 0, y: 2, w: 12, h: 1, parent: 'slide'},
        {i: 'b', x: 0, y: 3, w: 12, h: 1, parent: 'slide'},
    ]);
    const result = DashKit.setItem({
        config: nested,
        groups: rootZones,
        item: {type, data: {}, layout: {containerId: 'inner', x: 0, y: 0, w: 1, h: 1}},
    });
    expect(result.items.map(({id}) => id)).toEqual(['root', 'a', 'b', result.layout.at(-1)?.i]);
    expect(result.layout.slice(0, 3)).toEqual(flat);
    expect(result.layout.at(-1)).toMatchObject({parent: 'slide', x: 0, y: 4, w: 12, h: 1});
    expect(JSON.stringify(nested)).toBe(before);
});
