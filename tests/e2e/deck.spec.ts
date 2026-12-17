import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	page.on('pageerror', (error) => {
		throw error;
	});
	await page.goto('/plan');
	await page.getByTestId('build').click();
	await expect(page.getByText('All open stands covered')).toBeVisible();
});

test('shows the countdown and the next moves', async ({ page }) => {
	await page.goto('/deck?at=14:13');
	await expect(page.getByTestId('countdown')).toHaveText(/^0[12]:\d\d$/);
	await expect(page.getByRole('heading', { name: /Moves at 2:15 PM/ })).toBeVisible();
	await expect(page.getByRole('img', { name: 'Current rotation wheel' })).toBeVisible();
	await page.getByRole('tab', { name: 'Pool map' }).click();
	await expect(page.getByRole('img', { name: 'Pool map with next moves' })).toBeVisible();
});

test('rebuilds the wheel when a guard goes home early', async ({ page }) => {
	await page.goto('/deck?at=14:20');
	await expect(page.getByText(/revision 1/)).toBeVisible();
	await page.getByTestId('leave').click();
	const dialog = page.getByRole('dialog');
	await dialog.getByLabel('Guard').selectOption({ label: 'Jordan Reyes' });
	await dialog.getByLabel(/Note/).fill('Sent home sick');
	await page.getByTestId('propose').click();
	await expect(page.getByRole('heading', { name: 'New wheel ready' })).toBeVisible();
	await expect(page.getByText(/Jordan Reyes goes home/)).toBeVisible();
	await expect(page.getByText('Changes in the next hour')).toBeVisible();
	await page.getByTestId('apply').click();
	await expect(page.getByText(/revision 2/)).toBeVisible();
	// The change is in the day's log on the plan page.
	await page.getByRole('link', { name: 'Exit deck' }).click();
	await expect(page.getByText('Jordan Reyes went home')).toBeVisible();
});

test('closes a zone and recommends the closure on the deck', async ({ page }) => {
	await page.goto('/deck?at=11:05');
	await page.getByRole('button', { name: 'Close a zone' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByLabel('Zone').selectOption({ label: 'D · Slide Landing' });
	await page.getByTestId('propose').click();
	await page.getByTestId('apply').click();
	await expect(page.getByRole('button', { name: 'Reopen a zone' })).toBeEnabled();
});
