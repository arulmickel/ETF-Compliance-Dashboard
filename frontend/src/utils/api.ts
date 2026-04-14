const API_BASE = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': 'user-admin',
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  // Dashboard
  getStats: () => request<any>('/dashboard/stats'),

  // Funds
  getFunds: () => request<any[]>('/funds'),

  // Holdings
  getHoldings: (params?: { fund_id?: string; filing_id?: string }) => {
    const q = new URLSearchParams(params as Record<string, string>).toString();
    return request<any[]>(`/holdings${q ? '?' + q : ''}`);
  },
  uploadHoldings: async (file: File, fundId: string, filingId?: string) => {
    const form = new FormData();
    form.append('file', file);
    form.append('fund_id', fundId);
    if (filingId) form.append('filing_id', filingId);
    const res = await fetch(`${API_BASE}/holdings/upload`, {
      method: 'POST',
      headers: { 'X-User-Id': 'user-admin' },
      body: form,
    });
    return res.json();
  },

  // Filings
  getFilings: () => request<any[]>('/filings'),
  getFiling: (id: string) => request<any>(`/filings/${id}`),
  createFiling: (data: { fund_id: string; reporting_period_end: string }) =>
    request<any>('/filings', { method: 'POST', body: JSON.stringify(data) }),
  validateFiling: (id: string) =>
    request<any>(`/filings/${id}/validate`, { method: 'POST' }),
  approveFiling: (id: string, comment: string) =>
    request<any>(`/filings/${id}/approve`, { method: 'PUT', body: JSON.stringify({ comment }) }),
  rejectFiling: (id: string, comment: string) =>
    request<any>(`/filings/${id}/reject`, { method: 'PUT', body: JSON.stringify({ comment }) }),
  fileFiling: (id: string) =>
    request<any>(`/filings/${id}/file`, { method: 'PUT' }),

  // Exceptions
  getExceptions: (params?: { filing_id?: string; resolved?: string }) => {
    const q = new URLSearchParams(params as Record<string, string>).toString();
    return request<any[]>(`/exceptions${q ? '?' + q : ''}`);
  },
  resolveException: (id: string, note: string) =>
    request<any>(`/exceptions/${id}/resolve`, { method: 'PUT', body: JSON.stringify({ note }) }),

  // Audit
  getAuditLog: (params?: { entity_type?: string; entity_id?: string; limit?: string }) => {
    const q = new URLSearchParams(params as Record<string, string>).toString();
    return request<any[]>(`/audit-log${q ? '?' + q : ''}`);
  },

  // Rules
  getRules: () => request<any[]>('/rules'),
};
