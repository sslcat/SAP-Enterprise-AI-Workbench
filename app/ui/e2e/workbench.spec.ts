import { test, expect } from '@playwright/test';

test('chat and operations stay in mock mode', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('MOCK MODE', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/overview.png', fullPage: true });
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Chat playground' }).click();
  await page.getByLabel('User prompt').fill('Explain a synthetic inventory discrepancy.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/Mock response for/)).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Operations' }).click();
  await expect(page.getByText('SUCCEEDED').first()).toBeVisible();
});

test('synthetic incident requires and records human review', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Incident review' }).click();
  await page.getByRole('button', { name: 'Analyze incident' }).click();
  await expect(page.getByText('PENDING REVIEW', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(page.getByText('REVIEWED', { exact: true })).toBeVisible();
});

test('knowledge library indexes, compares retrieval, and shows grounded mock answer', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Knowledge search' }).click();
  await expect(page.getByText('MOCK EMBEDDINGS')).toBeVisible();
  await page.getByRole('button', { name: 'Index synthetic corpus' }).click();
  await expect(page.getByText(/Index complete:/)).toBeVisible();
  await expect(page.getByText('SYN-TMP-08').first()).toBeVisible();
  await page.getByRole('button', { name: 'Compare rankings' }).click();
  await expect(page.getByText('Ranking comparison')).toBeVisible();
  const started = Date.now();
  await page.getByRole('button', { name: 'Ask with RAG' }).click();
  await expect(page.getByText('SOURCE IDS VALID')).toBeVisible();
  await expect(page.getByText('FACTUAL SUPPORT UNVERIFIED')).toBeVisible();
  console.log(`LOCAL_MOCK_RAG_BROWSER_MS=${Date.now() - started}`);
  await expect(page.getByText(/SOURCE|SYN-TMP-08-v/).first()).toBeVisible();
});

test('orchestration studio previews and runs synthetic mock stages', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Orchestration Studio' }).click();
  await page.getByRole('button', { name: 'Preview locally' }).click();
  await expect(page.getByText('LOCAL PREVIEW · NO AI CALL')).toBeVisible();
  await page.getByRole('button', { name: 'Run orchestration' }).click();
  await expect(page.getByText('MOCK SIMULATION')).toBeVisible();
  await expect(page.getByText(/Fictional stock discrepancy/)).toBeVisible();
  await page.getByRole('button', { name: 'Compare mock outputs' }).click();
  await expect(page.getByText('Input filter on')).toBeVisible();
});

test('knowledge RAG with insufficient numeric evidence abstains', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Knowledge search' }).click();
  await page.getByRole('button', { name: 'Index synthetic corpus' }).click();
  await page.getByLabel('Knowledge question').fill('What is the exact freezer alarm threshold in Celsius?');
  await page.getByRole('button', { name: 'Ask with RAG' }).click();
  await expect(page.getByText('INSUFFICIENT EVIDENCE')).toBeVisible();
  await expect(page.getByText('The synthetic corpus does not establish an answer.')).toBeVisible();
});
