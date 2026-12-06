import { expect, test } from '@playwright/test';
import { signUp } from './helpers';

test('admin creates an escalation channel and policy', async ({ page }) => {
  await signUp(page, { email: 'playwright-admin@example.com', role: 'admin' });

  await page.getByRole('link', { name: 'Escalations' }).click();
  await expect(page).toHaveURL(/\/admin\/escalations$/);
  await expect(page.getByRole('heading', { name: 'Escalations' })).toBeVisible();
  await expect(page.getByText('No escalation channels yet.')).toBeVisible();
  await expect(page.getByText('No escalation policies yet.')).toBeVisible();

  // Create a channel.
  await page.getByRole('button', { name: 'Add channel' }).click();
  const channelDialog = page.getByRole('dialog', { name: 'Add channel' });
  await channelDialog.getByLabel('Name').fill('ops-webhook');
  await channelDialog.getByLabel('Webhook URL').fill('https://ops.example.test/aya');
  await channelDialog.getByLabel(/Signing secret/).fill('playwright-channel-secret-1');
  await channelDialog.getByRole('button', { name: 'Create channel' }).click();
  await expect(channelDialog).toBeHidden();

  const channelRow = page.getByTestId('escalation-channel-row').filter({ hasText: 'ops-webhook' });
  await expect(channelRow).toBeVisible();
  await expect(channelRow.getByText('Configured')).toBeVisible();

  // Create a policy targeting the channel.
  await page.getByRole('button', { name: 'Add policy' }).click();
  const policyDialog = page.getByRole('dialog', { name: 'Add policy' });
  await policyDialog.getByLabel('Name').fill('Stale high alerts');
  await policyDialog.getByLabel('Escalate after').click();
  await page.getByRole('option', { name: '30 min' }).click();
  await policyDialog.getByRole('checkbox').check();
  await policyDialog.getByRole('button', { name: 'Create policy' }).click();
  await expect(policyDialog).toBeHidden();

  const policyRow = page
    .getByTestId('escalation-policy-row')
    .filter({ hasText: 'Stale high alerts' });
  await expect(policyRow).toBeVisible();
  await expect(policyRow.getByText('30 min')).toBeVisible();
  await expect(policyRow.getByText('ops-webhook')).toBeVisible();

  // The policy row survives a reload (data comes from the API).
  await page.reload();
  await expect(
    page.getByTestId('escalation-policy-row').filter({ hasText: 'Stale high alerts' }),
  ).toBeVisible();

  // Delete the policy, then the channel.
  await page
    .getByTestId('escalation-policy-row')
    .filter({ hasText: 'Stale high alerts' })
    .getByRole('button', { name: 'Delete' })
    .click();
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('escalation-policy-row')).toHaveCount(0);

  await page
    .getByTestId('escalation-channel-row')
    .filter({ hasText: 'ops-webhook' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByTestId('escalation-channel-row')).toHaveCount(0);
});
