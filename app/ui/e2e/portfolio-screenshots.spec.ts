import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

test('capture the real local mock interface for the portfolio', async ({ page }) => {
  test.skip(process.env.CAPTURE_PORTFOLIO !== '1', 'Screenshots are captured deliberately during release preparation');
  const dir = resolve(import.meta.dirname, '../../../docs/screenshots');
  await mkdir(dir, { recursive: true });
  const capture = async (name: string) => page.screenshot({ path: resolve(dir, name), fullPage: true, animations: 'disabled' });
  const navigate = async (name: string) => page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name }).click();

  await page.goto('/');
  await expect(page.getByText('MOCK MODE', { exact: true })).toBeVisible();
  await capture('01-dashboard-mock.png');

  await navigate('Chat playground');
  await page.getByLabel('User prompt').fill('Explain a fictional inventory count discrepancy.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(/Mock response for/)).toBeVisible();
  await capture('02-chat-playground-mock.png');

  await navigate('Model explorer');
  await expect(page.getByText('Live metadata unavailable')).toBeVisible();
  await capture('03-model-explorer-mock.png');

  await navigate('Knowledge search');
  await page.getByRole('button', { name: 'Index synthetic corpus' }).click();
  await expect(page.getByText(/Index complete:/)).toBeVisible();
  await capture('04-knowledge-library-mock.png');

  await page.getByRole('button', { name: 'Search passages' }).click();
  await expect(page.getByText(/Score 0\./).first()).toBeVisible();
  await page.getByRole('button', { name: 'Compare rankings' }).click();
  await expect(page.getByText('Ranking comparison')).toBeVisible();
  await capture('05-semantic-search-mock.png');

  await page.getByRole('button', { name: 'Ask with RAG' }).click();
  await expect(page.getByText('SOURCE IDS VALID')).toBeVisible();
  await capture('06-source-linked-rag-mock.png');

  await navigate('Orchestration Studio');
  await page.getByRole('button', { name: 'Preview locally' }).click();
  await page.getByRole('button', { name: 'Run orchestration' }).click();
  await expect(page.getByText('MOCK SIMULATION')).toBeVisible();
  await capture('07-orchestration-studio-mock.png');

  await navigate('Prompt studio');
  await page.getByRole('button', { name: 'Save version' }).click();
  await expect(page.getByText('Quality review summary').last()).toBeVisible();
  await capture('08-prompt-management-mock.png');

  await navigate('Operations');
  await expect(page.getByText('SUCCEEDED').first()).toBeVisible();
  await capture('09-audit-monitoring-mock.png');
});
