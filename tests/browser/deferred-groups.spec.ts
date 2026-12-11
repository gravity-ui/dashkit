import {expect} from '@playwright/test';

import type {Config} from '../../src/shared';

import {checked, storyUrl, test} from './fixtures';

const story = 'tests-deferred-groups--deferred';

for (const engine of ['legacy', 'gridstack'] as const) {
    const legacy = engine === 'legacy';

    // Critical: yes. Existing widgets must appear when the group mounts its grid independently.
    test(`[${engine}] a deferred group displays saved widgets without a layout update`, async ({
        page,
    }) => {
        await page.goto(storyUrl(story, {legacy}));
        await expect(page.locator(`[data-dashkit-engine="${engine}"]`)).toBeVisible();
        await expect(page.locator('[data-widget-id="moving"]')).toBeVisible();
        const header = page.getByRole('button', {name: 'Open destination group'});
        const destination = page.getByRole('region', {name: 'Destination group'});
        const saved = page.locator('[data-qa="saved-config"]');
        const initial = checked(await saved.textContent());

        await expect(header).toHaveAttribute('aria-expanded', 'false');
        await expect(destination.locator('[data-widget-id="neighbor"]')).toHaveCount(0);
        await header.click();

        await expect(header).toHaveAttribute('aria-expanded', 'true');
        await expect(destination.locator('[data-widget-id="neighbor"]')).toBeVisible();
        await expect(page.locator('[data-qa="change-count"]')).toHaveText('0');
        await expect(saved).toHaveText(initial);
    });

    const releases = legacy
        ? ['destination-header', 'destination-grid']
        : ['destination-header', 'source-grid', 'destination-grid'];

    for (const release of releases) {
        // Critical: yes. A drag that opens a zone must save only when the widget is transferred.
        test(`[${engine}] dragging over a collapsed group and releasing on the ${release}`, async ({
            page,
        }) => {
            const outOfBoundsNeighbor = !legacy && release !== 'destination-grid';
            const url = storyUrl(story, {legacy, editMode: true, outOfBoundsNeighbor});
            const source = page.getByRole('region', {name: 'Source group'});
            const destination = page.getByRole('region', {name: 'Destination group'});
            const widget = page.locator('[data-widget-id="moving"]');
            const header = page.getByRole('button', {name: 'Open destination group'});
            const grid = destination.locator('[data-qa="destination-grid"]');
            const stops = page.locator('[data-qa="drag-stop-target"]');
            const changes = page.locator('[data-qa="change-count"]');
            const saved = page.locator('[data-qa="saved-config"]');

            await page.goto(url);
            await expect(page.locator(`[data-dashkit-engine="${engine}"]`)).toBeVisible();
            await expect(source.locator(widget)).toBeVisible();
            await expect(header).toHaveAttribute('aria-expanded', 'false');
            const initial = checked(await saved.textContent());
            const from = checked(await widget.boundingBox());
            const origin = {x: from.x + from.width / 2, y: from.y + from.height / 2};
            const to = checked(await header.boundingBox());
            await page.mouse.move(origin.x, origin.y);
            await page.mouse.down();
            await page.mouse.move(origin.x + 10, origin.y);
            await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {steps: 12});
            await expect(header).toHaveAttribute('aria-expanded', 'true');
            const neighbor = destination.locator('[data-widget-id="neighbor"]');
            await expect(neighbor).toBeVisible();
            if (outOfBoundsNeighbor) {
                const bounds = checked(await grid.boundingBox());
                const fitted = checked(await neighbor.boundingBox());
                expect(Math.abs(fitted.x + fitted.width - (bounds.x + bounds.width))).toBeLessThan(
                    1,
                );
            }
            await expect(changes).toHaveText('0');

            if (release === 'destination-grid') {
                const target = checked(await grid.boundingBox());
                await page.mouse.move(target.x + target.width / 2, target.y + 130, {steps: 8});
            } else if (release === 'source-grid') {
                await page.mouse.move(origin.x, origin.y, {steps: 12});
            }
            await page.mouse.up();

            await expect(stops).toHaveText(release);
            if (release === 'destination-grid') {
                await expect(changes).toHaveText('1');
                await expect(destination.locator(widget)).toBeVisible();
                await expect(widget).toHaveCount(1);
                const config: Config = JSON.parse(checked(await saved.textContent()));
                const baseline: Config = JSON.parse(initial);
                expect(config.items).toEqual(baseline.items);
                expect(config.layout).toEqual([
                    expect.objectContaining({i: 'moving', parent: 'destination'}),
                    baseline.layout[1],
                ]);
            } else {
                await expect(changes).toHaveText('0');
                await expect(source.locator(widget)).toBeVisible();
                await expect(saved).toHaveText(initial);
            }
        });
    }
}
