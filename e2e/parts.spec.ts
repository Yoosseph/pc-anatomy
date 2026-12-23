import { expect, test, type Page } from '@playwright/test';

const part = (page: Page, name: string) =>
  page
    .locator('.part')
    .filter({ has: page.locator('strong', { hasText: name }) });

async function openParts(page: Page, search = '') {
  await page.goto('/' + search);
  const drawer = page.getByRole('button', { name: 'Toggle systems' });
  if (await drawer.isVisible()) await drawer.click();
  await expect(page.locator('.parts')).toBeVisible();
}

test('an eye hides its part, and Show all brings it back', async ({ page }) => {
  await openParts(page);
  await page.getByRole('button', { name: 'Hide Storage' }).click();
  await expect(part(page, 'Storage')).toContainText('Hidden');
  await page.getByRole('button', { name: 'Show all' }).click();
  await expect(part(page, 'Storage')).toContainText('NVMe and SATA SSD');
});

test('memory has no eye of its own and leaves with the board', async ({
  page,
}) => {
  await openParts(page);
  await expect(page.getByRole('button', { name: 'Hide Memory' })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Hide Motherboard' }).click();
  await expect(part(page, 'Memory')).toContainText('Hidden');
});

test('a row opens to its products, and a step goes to its scale', async ({
  page,
}, testInfo) => {
  await openParts(page);
  await part(page, 'GPU').locator('.part-head').click();
  await part(page, 'GPU').getByRole('button', { name: 'GPC' }).click();
  await expect(page).toHaveURL(/scale=gpc/);
  // Going somewhere puts the drawer away on a phone.
  if (testInfo.project.name === 'mobile') {
    await expect(page.locator('.parts')).toBeHidden();
    await page.getByRole('button', { name: 'Toggle systems' }).click();
  }
  await expect(
    part(page, 'GPU').getByRole('button', { name: 'GPC' }),
  ).toHaveAttribute('aria-current', 'true');
});

test('inside a part, the eyes are for what it is made of', async ({ page }) => {
  await openParts(page, '?scale=card');
  await expect(page.locator('.part-row .part-eye')).toHaveCount(0);
  const showing = page.locator('.in-view');
  await showing.getByRole('button', { name: 'Cooling', exact: true }).click();
  await showing
    .getByRole('switch', { name: 'Hide Axial fans', exact: true })
    .click();
  await expect(
    showing.getByRole('switch', { name: 'Show Axial fans', exact: true }),
  ).not.toBeChecked();
});

test('a second click folds the open product, and a third unfolds it', async ({
  page,
}) => {
  await openParts(page, '?scale=gpc');
  const product = part(page, 'GPU').getByRole('button', { name: /^RTX 5090/ });
  const card = product.and(page.locator('.product'));
  await expect(page.locator('.steps')).toBeVisible();
  await card.click();
  await expect(page.locator('.steps')).toHaveCount(0);
  await expect(page.locator('.in-view')).toHaveCount(0);
  await expect(page).toHaveURL(/scale=gpc/);
  await card.click();
  await expect(page.locator('.steps')).toBeVisible();
});

test('rows name the parts of a changed build', async ({ page }) => {
  await openParts(page, '?scale=pc&gpu=arcb580&board=tomahawk');
  await expect(part(page, 'GPU')).toContainText('Arc B580');
  await expect(part(page, 'Motherboard')).toContainText('MSI X870 Tomahawk');
});

test('the machine picker switches machines and closes on Escape', async ({
  page,
}, testInfo) => {
  await openParts(page);
  const picker = page.getByRole('button', { name: 'Choose a machine' });
  // The name opens it, not only the arrow.
  await picker.getByText('Desktop PC').click();
  await expect(page.locator('.system-picker')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.system-picker')).toBeHidden();
  await expect(picker).toBeFocused();
  await picker.click();
  await page.getByRole('button', { name: 'Lenovo Legion 5' }).click();
  await expect(page).toHaveURL(/scale=legion/);
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Toggle systems' }).click();
  await expect(page.locator('.parts-heading')).toContainText(
    'Parts in this laptop',
  );
});

test('choosing the machine you are in goes back to the whole of it', async ({
  page,
}) => {
  await openParts(page, '?scale=gpc');
  await page.getByRole('button', { name: 'Choose a machine' }).click();
  await page
    .locator('.system-picker')
    .getByRole('button', { name: 'Desktop PC' })
    .click();
  await expect(page).not.toHaveURL(/scale=gpc/);
});

test('a part hidden from its card is shown as hidden, and its eye brings it back', async ({
  page,
}, testInfo) => {
  await page.goto('/?scale=pc&part=graphicscard');
  await page
    .locator('.detail-actions')
    .getByRole('button', { name: 'Hide' })
    .click();
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Toggle systems' }).click();
  await expect(part(page, 'GPU')).toContainText('Hidden');
  await page.getByRole('button', { name: 'Show GPU' }).click();
  await expect(part(page, 'GPU')).toContainText('RTX 5090');
});
