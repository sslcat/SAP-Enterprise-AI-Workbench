import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, json: async () => url.includes('explore') ? { value: JSON.stringify({ mode: 'unavailable', reason: 'No binding', resourceGroups: [], scenarios: [], executables: [], configurations: [], deployments: [], executions: [], artifacts: [], models: [] }) } : { value: [] } })));
describe('workbench navigation', () => {
  it('shows clear mock status and opens the incident workflow', async () => {
    render(<App />);
    expect(screen.getByText('Build with confidence.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Incident review' }));
    expect(screen.getByText('Synthetic quality incident')).toBeTruthy();
    expect(screen.getByText(/Use invented lot numbers/)).toBeTruthy();
  });
});
