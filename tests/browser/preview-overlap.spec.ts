import assert from 'node:assert/strict';

import {expect} from '@playwright/test';

import type {Config} from '../../src/shared';

import {checked, dropPalette, storyUrl as fixtureUrl, test} from './fixtures';
import type {NativeElement} from './types';
// Critical: yes. Native edits must preserve saved geometry and a usable editor.
for (const {legacy, nested, initialCompactType} of [
    {legacy: false, nested: false, initialCompactType: null},
    {legacy: false, nested: true, initialCompactType: null},
    {legacy: false, nested: false, initialCompactType: 'vertical'},
    {legacy: true, nested: false, initialCompactType: 'vertical'},
]) {
    test(`${legacy ? 'legacy' : 'gridstack'} ${nested ? 'nested' : 'flat'} ${initialCompactType} palette cancellation and overlap matrix`, async ({
        page,
        evidence,
    }) => {
        const storyUrl = (id: string, args: Record<string, string | boolean | null>) =>
            fixtureUrl(id, {compactType: initialCompactType, ...args, legacy});
        const saved = () =>
            page
                .locator('[data-qa="preview-overlap-config"]')
                .textContent()
                .then((text): Config => JSON.parse(checked(text)));
        const host = (id: string) =>
            page.locator(
                `[data-dashkit-id="${id}"], [data-dashkit-engine="legacy"] .react-grid-layout > .react-grid-item:has([data-contract-widget="${id}"])`,
            );
        const position = (id: string) =>
            host(id).evaluate((el) => {
                const rect = el.getBoundingClientRect();
                const root = checkedRoot(
                    el.closest('.grid-stack, .react-grid-layout'),
                ).getBoundingClientRect();
                function checkedRoot(value: Element | null) {
                    if (!value) {
                        throw new Error('Missing preview grid');
                    }
                    return value;
                }
                return {
                    x: (rect.x - root.x) / 50,
                    y: (rect.y - root.y) / 40,
                    w: rect.width / 50,
                    h: rect.height / 40,
                };
            });
        const drag = async (id: string, dx: number, dy: number) => {
            const rect = await host(id).boundingBox();
            const x = checked(rect).x + checked(rect).width / 2;
            const y = checked(rect).y + checked(rect).height / 2;
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + Math.sign(dx) * 5, y + Math.sign(dy) * 5);
            for (let step = 1; step <= 12; step++) {
                await page.mouse.move(x + (dx * step) / 12, y + (dy * step) / 12);
                await page.evaluate(
                    () =>
                        new Promise<void>((resolve) =>
                            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
                        ),
                );
            }
            await page.mouse.up();
        };

        await page.goto(storyUrl('tests-gridstack--preview-overlap', {nested}));
        await host('b').waitFor();
        const before = await saved();
        const palette = await page.getByRole('button', {name: '+ Add', exact: true}).boundingBox();
        const root = nested
            ? page.locator('[data-dashkit-id="box"] .grid-stack')
            : page.locator('.grid-stack, .react-grid-layout').first();
        const bounds = await root.boundingBox();
        await page.mouse.move(
            checked(palette).x + checked(palette).width / 2,
            checked(palette).y + checked(palette).height / 2,
        );
        await page.mouse.down();
        await page.mouse.move(
            checked(palette).x + checked(palette).width / 2 + 10,
            checked(palette).y + checked(palette).height / 2,
            {
                steps: 3,
            },
        );
        await page.mouse.move(checked(bounds).x - 10, checked(bounds).y - 10, {steps: 12});
        // Enter an uncovered part of the grid before crossing a widget (RGL's Firefox target guard).
        await page.mouse.move(checked(bounds).x + 250, checked(bounds).y + 5);
        await page.mouse.move(checked(bounds).x + 5, checked(bounds).y + 5);
        await page.mouse.move(checked(bounds).x + 6, checked(bounds).y + 6);
        await page.waitForFunction(() =>
            document.querySelector<NativeElement>(
                '[data-dashkit-id="__dropping-elem__"], .react-grid-item.dropping',
            ),
        );
        const collided = await position('a');
        if (!legacy) {
            assert.equal(collided.y, 2, 'native preview must really displace the neighbor');
        }
        assert.deepEqual(await saved(), before, 'preview is not a save');
        // Leaving cancels the preview before the palette source clears its drag context.
        await page.mouse.move(
            checked(bounds).x + checked(bounds).width + 40,
            checked(bounds).y + checked(bounds).height + 10,
            {
                steps: 6,
            },
        );
        await page.waitForFunction(
            () =>
                !document.querySelector<NativeElement>(
                    '[data-dashkit-id="__dropping-elem__"], .react-grid-item.dropping',
                ),
        );
        assert.deepEqual(await position('a'), {x: 0, y: 0, w: 4, h: 2});
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await page.waitForFunction(
            () =>
                !document.querySelector<NativeElement>(
                    '[data-dashkit-id="__dropping-elem__"], .react-grid-item.dropping',
                ),
        );
        assert.deepEqual(await position('a'), {x: 0, y: 0, w: 4, h: 2});
        assert.deepEqual(await saved(), before);
        await drag('b', -50, 0);
        await page.waitForFunction(() => {
            function required<T>(value: T | null | undefined): T {
                if (value === null || value === undefined) {
                    throw new Error('Missing native fixture value');
                }
                return value;
            }
            return (
                JSON.parse(
                    required(
                        required(
                            document.querySelector<NativeElement>(
                                '[data-qa="preview-overlap-config"]',
                            ),
                        ).textContent,
                    ),
                ).layout[1].x === 7
            );
        });
        const after = await saved();
        assert.deepEqual(after.layout[0], before.layout[0]);
        assert.equal(after.layout[1].x, 7);
        evidence.push({
            check: 'native preview collision, leave/Escape cancellation, later save',
            nested,
            before,
            collided,
            after,
        });
        // A successful add keeps the collision-adjusted neighbors and the selected position.
        await page.goto(storyUrl('tests-gridstack--preview-overlap', {nested}));
        await host('b').waitFor();
        await dropPalette(page, page.getByRole('button', {name: '+ Add', exact: true}), root, {
            x: initialCompactType === null ? 5 : 250,
            y: 5,
        });
        await host('added').waitFor();
        const placed = await saved();
        const added = checked(placed.layout.find(({i}) => i === 'added'));
        assert.equal(added.w, 3);
        assert.equal(added.h, 2);
        assert(
            placed.layout
                .filter(({i, containerId}) => i !== 'added' && containerId === added.containerId)
                .every(
                    (entry) =>
                        !(
                            entry.x < added.x + added.w &&
                            added.x < entry.x + entry.w &&
                            entry.y < added.y + added.h &&
                            added.y < entry.y + entry.h
                        ),
                ),
        );
        if (!legacy && initialCompactType === null) {
            assert.equal(checked(placed.layout.find(({i}) => i === 'a')).y, 2);
            assert.deepEqual(await position('added'), {x: 0, y: 0, w: 3, h: 2});
        }
        assert.equal(await page.locator('[data-qa="preview-overlap-drops"]').textContent(), '1');
        evidence.push({
            check: 'successful palette collision keeps placement and displaced layout',
            nested,
            placed,
        });
        for (const compactType of [null, 'vertical', 'horizontal', 'horizontal-nowrap']) {
            for (const allowOverlap of [true, false]) {
                await page.goto(
                    storyUrl('tests-gridstack--preview-overlap', {
                        nested,
                        compactType,
                        allowOverlap,
                    }),
                );
                await host('b').waitFor();
                if (!legacy) {
                    const layoutPolicy = await host('b').evaluate(
                        (el: NativeElement) => el.gridstackNode.grid.engine.layoutPolicy,
                    );
                    assert.equal(layoutPolicy.compactType, compactType);
                    assert.equal(layoutPolicy.allowOverlap, allowOverlap);
                }
                const dy = compactType === 'horizontal-nowrap' ? 0 : 40;
                if (
                    initialCompactType === 'vertical' &&
                    !allowOverlap &&
                    compactType?.startsWith('horizontal')
                ) {
                    await drag('a', 300, dy);
                } else {
                    // Horizontal compaction starts b at x=4, where a 300px drag exits the viewport.
                    const dx = !allowOverlap && compactType?.startsWith('horizontal') ? -200 : -300;
                    await drag('b', dx, dy);
                }
                await page.waitForFunction(() => {
                    function required<T>(value: T | null | undefined): T {
                        if (value === null || value === undefined) {
                            throw new Error('Missing native fixture value');
                        }
                        return value;
                    }
                    return (
                        JSON.parse(
                            required(
                                required(
                                    document.querySelector<NativeElement>(
                                        '[data-qa="preview-overlap-config"]',
                                    ),
                                ).textContent,
                            ),
                        ).layout[1].x !== 8
                    );
                });
                const afterMove = await saved();
                const a = afterMove.layout[0];
                const b = afterMove.layout[1];
                if (allowOverlap) {
                    assert.equal(b.x, 2);
                    assert.equal(b.y, compactType === 'horizontal-nowrap' ? 0 : 1);
                    assert.deepEqual(a, {...a, x: 0, y: 0});
                    assert.deepEqual(await position('b'), {x: b.x, y: b.y, w: 3, h: 2});
                } else {
                    assert(
                        !(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h),
                    );
                }
                evidence.push({
                    check: 'native overlap gesture saved exact engine position',
                    nested,
                    compactType,
                    allowOverlap,
                    afterMove,
                });
            }
        }
    });
}

// Critical: yes. Rolling back must keep nested widgets accessible without overwriting the saved layout on open.
test('[legacy] rollback puts nested widgets in one grid and saves a flat layout on drag', async ({
    page,
}) => {
    await page.goto(
        fixtureUrl('tests-gridstack--preview-overlap', {
            legacy: true,
            nested: true,
            copiedSize: true,
        }),
    );
    const canvas = page.locator('[data-dashkit-engine="legacy"]');
    const grid = canvas.locator('.react-grid-layout');
    const first = grid.locator('[data-contract-widget="a"]');
    const second = grid.locator('[data-contract-widget="b"]');
    const saved = async (): Promise<Config> =>
        JSON.parse(checked(await page.locator('[data-qa="preview-overlap-config"]').textContent()));

    await expect(grid).toHaveCount(1);
    await expect(first).toBeVisible();
    await expect(second).toBeVisible();
    const a = checked(await first.boundingBox());
    const b = checked(await second.boundingBox());
    expect(a.x).toBeCloseTo(b.x);
    expect(a.width).toBeCloseTo(checked(await grid.boundingBox()).width);
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    const initial = await saved();
    expect(initial.layout).toContainEqual(expect.objectContaining({i: 'a', containerId: 'box'}));

    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    const deltaY = b.height * 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    try {
        await expect(grid.locator('.react-grid-placeholder')).toBeVisible();
        // RGL adds each delta to its committed drag position. Use one move and wait for the preview.
        await page.mouse.move(x, y + deltaY);
        await expect
            .poll(async () => checked(await second.boundingBox()).y)
            .toBeCloseTo(b.y + deltaY);
        expect(await saved()).toEqual(initial);
    } finally {
        await page.mouse.up();
    }
    await expect
        .poll(async () => (await saved()).layout)
        .toEqual([
            expect.objectContaining({i: 'a', x: 0, y: 0, w: 12}),
            expect.objectContaining({i: 'b', x: 0, y: 3, w: 12}),
        ]);
    expect((await saved()).layout.every(({containerId, subGrid}) => !containerId && !subGrid)).toBe(
        true,
    );
});

// Critical: yes. Pasting into a differently sized subgrid must preserve the copied size,
// or a small copy can fill the container and displace saved widgets.
test('[gridstack] palette paste converts root dimensions to destination container cells', async ({
    page,
}) => {
    const saved = async (): Promise<Config> =>
        JSON.parse(checked(await page.locator('[data-qa="preview-overlap-config"]').textContent()));
    await page.goto(
        fixtureUrl('tests-gridstack--preview-overlap', {
            nested: true,
            copiedSize: true,
        }),
    );
    const canvas = page.locator('[data-dashkit-engine="gridstack"]');
    const original = canvas.locator('[data-contract-widget="a"]');
    await expect(original).toBeVisible();
    const before = await saved();
    const target = canvas
        .locator('.react-grid-layout')
        .filter({has: page.locator('[data-contract-widget="a"]')})
        .last();
    await dropPalette(page, page.getByRole('button', {name: '+ Paste', exact: true}), target, {
        x: 140,
        y: 155,
    });
    await expect(page.locator('[data-qa="preview-overlap-drops"]')).toHaveText('1');
    const copy = canvas.locator('[data-contract-widget="added"]');
    await expect(copy).toBeVisible();
    const after = await saved();
    const added = checked(after.layout.find(({i}) => i === 'added'));
    expect(added).toMatchObject({containerId: 'box', w: 4, h: 2});
    expect(after.items.slice(0, -1)).toEqual(before.items);
    expect(after.layout.filter(({i}) => i !== added.i)).toEqual(before.layout);
    const {width, height} = checked(await original.boundingBox());
    const copied = checked(await copy.boundingBox());
    expect(copied.width).toBeCloseTo(width);
    expect(copied.height).toBeCloseTo(height);
});
