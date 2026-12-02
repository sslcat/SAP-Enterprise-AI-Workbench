import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RagWorkbench from './RagWorkbench';

vi.mock('./api', () => ({ action: vi.fn(async (name: string) => {
  if (name === 'knowledgeStatus') return { documents: [{ ID: 'SYN-INV-01', title: 'Fictional count procedure', category: 'Inventory', version: 1, status: 'INDEXED' }], totalChunks: 1, indexedChunks: 1, embeddingModel: 'text-embedding-3-small', embeddingProvider: 'mock', liveEmbeddingsApproved: false, liveRagApproved: false };
  if (name === 'knowledgeSearch') return { sources: [{ id: 'SYN-INV-01-v1-c1', documentId: 'SYN-INV-01', title: 'Fictional count procedure', version: 1, text: 'A second reviewer counts inventory.', score: 0.8, lexical: 0.6, semantic: 0.9 }], mode: 'hybrid', latencyMs: 2, indexedChunks: 1, queryEmbedding: { provider: 'mock', model: 'text-embedding-3-small', dimensions: 128, inputTokens: null, latencyMs: 1, httpStatus: null } };
  return { indexedChunks: 0, reusedChunks: 1, embeddingRequests: 0 };
}) }));

describe('RAG interface', () => {
  it('shows provider, library, score, and clear model provenance', async () => {
    render(<RagWorkbench model="anthropic--claude-4.5-haiku" refreshAudits={async () => {}} />);
    await waitFor(() => expect(screen.getByText('MOCK EMBEDDINGS')).toBeTruthy());
    expect(screen.getByText(/Fictional count procedure/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Search passages' }));
    await waitFor(() => expect(screen.getByText(/Score 0.800/)).toBeTruthy());
    expect(screen.getByText(/128 dimensions/)).toBeTruthy();
  });
});
