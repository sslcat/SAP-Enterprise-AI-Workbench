const base = '/workbench';
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${base}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || `Request failed (${response.status})`);
  return typeof body.value === 'string' ? JSON.parse(body.value) as T : body as T;
}
export const action = <T>(name: string, data: Record<string, unknown> = {}) => request<T>(`/${name}`, { method: 'POST', body: JSON.stringify(data) });
export const list = <T>(name: string) => request<{ value: T[] }>(`/${name}?$top=100`);
export const create = <T>(name: string, data: Record<string, unknown>) => request<T>(`/${name}`, { method: 'POST', body: JSON.stringify(data) });
