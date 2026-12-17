import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	page.on('pageerror', (error) => {
		throw error;
	});
});

test('opens on the sample facility and navigates every page', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(page.getByText('Riverside Aquatic Center').first()).toBeVisible();
	const pages: [string, RegExp][] = [
		['Rotation plan', /Hours and roster/],
		['Pool & stands', /Rotation order/],
		['Guards', /Roster and certifications/],
		['In-service log', /In-service training/],
		['Written plan', /Reports and records/],
		['Rules & settings', /Work-hour rules for minors/]
	];
	for (const [link, text] of pages) {
		await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: link }).click();
		await expect(page.getByText(text).first()).toBeVisible();
	}
});

test('builds a rotation that covers every stand within the 60-minute rule', async ({ page }) => {
	await page.goto('/plan');
	await page.getByTestId('build').click();
	await expect(page.getByText('100%')).toBeVisible();
	await expect(page.getByText('All open stands covered')).toBeVisible();
	await expect(page.getByText('60 min', { exact: true })).toBeVisible();
	await page.getByRole('tab', { name: 'By stand' }).click();
	await expect(page.getByText('Diving Well').first()).toBeVisible();
	// The plan survives a reload (stored on the device).
	await page.reload();
	await expect(page.getByRole('button', { name: /Rebuild rotation/ })).toBeVisible();
});

test('adds a guard with certifications', async ({ page }) => {
	await page.goto('/guards');
	await page.getByTestId('add-guard').click();
	await page.getByLabel('Full name').fill('Jamie Rivera');
	await page.getByRole('checkbox', { name: 'Deep water' }).check();
	await page.getByTestId('save-guard').click();
	await expect(page.getByRole('cell', { name: /Jamie Rivera/ })).toBeVisible();
	await expect(page.getByText('10', { exact: true }).first()).toBeVisible();
});

test('places a new stand on the pool drawing', async ({ page }) => {
	await page.goto('/facility');
	await page.getByRole('button', { name: 'Add stand' }).click();
	const canvas = page.getByRole('application', { name: 'Facility drawing' });
	const box = (await canvas.boundingBox())!;
	await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.85);
	await expect(page.getByRole('heading', { name: 'Stand', exact: true })).toBeVisible();
	await page.getByLabel('Name', { exact: true }).fill('Spray Pad');
	await expect(page.getByRole('button', { name: 'Spray Pad', exact: true })).toBeVisible();
});

test('logs an in-service session', async ({ page }) => {
	await page.goto('/training');
	await page.getByRole('button', { name: 'Log a session' }).click();
	await page.getByRole('button', { name: '+ Spinal injury management' }).click();
	await page.getByRole('button', { name: 'Save session' }).click();
	await expect(page.getByText('Spinal injury management').first()).toBeVisible();
	await expect(page.getByText('Sessions').first()).toBeVisible();
});

test('downloads the written plan and a backup', async ({ page }) => {
	await page.goto('/plan');
	await page.getByTestId('build').click();
	await page.goto('/reports');
	const [pdf] = await Promise.all([
		page.waitForEvent('download'),
		page.getByTestId('download-plan').click()
	]);
	expect(pdf.suggestedFilename()).toMatch(/written-plan\.pdf$/);
	const stream = await pdf.createReadStream();
	const chunks: Buffer[] = [];
	for await (const chunk of stream) chunks.push(chunk as Buffer);
	expect(Buffer.concat(chunks).subarray(0, 5).toString()).toBe('%PDF-');

	const [backup] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('button', { name: 'Download backup' }).click()
	]);
	expect(backup.suggestedFilename()).toMatch(/guardwheel-backup-.*\.json$/);
});

test('keeps working offline once loaded', async ({ page, context }) => {
	await page.goto('/');
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await page.reload();
	await page.evaluate(async () => {
		await navigator.serviceWorker.ready;
	});
	await context.setOffline(true);
	await page.goto('/deck');
	await expect(page.getByRole('link', { name: 'Exit deck' })).toBeVisible();
	await context.setOffline(false);
});
