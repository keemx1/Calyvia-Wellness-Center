export type WorkforceDomain =
  | 'MARKETING'
  | 'JANITOR'
  | 'SECURITY'
  | 'CHEF'
  | 'COUNSELLOR'
  | 'PSYCHIATRIST'
  | 'PSYCHIATRIC_NURSE';

export interface WorkforceRecord {
  id: string;
  domain: WorkforceDomain;
  recordType: string;
  title?: string | null;
  status: string;
  performedBy?: string | null;
  assignedTo?: string | null;
  occurredAt: string;
  dueAt?: string | null;
  data: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface WorkforceOverview {
  domain: WorkforceDomain;
  metrics: Record<string, number>;
  recent: WorkforceRecord[];
  alerts: string[];
}

export interface WorkforceReport {
  id: string;
  domain: WorkforceDomain;
  reportType: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  summary: string;
  challenges?: string | null;
  nextSteps?: string | null;
  notes?: string | null;
  submittedBy?: string | null;
  /** Resolved staff name on the Director's cross-domain register. */
  submittedByName?: string | null;
  createdAt: string;
}

export interface MarketingLead {
  id: string;
  enquiryNumber?: string | null;
  fullName: string;
  phone: string;
  email?: string | null;
  source?: string | null;
  serviceInterest?: string | null;
  followUpStatus?: string | null;
  nextFollowUpDate?: string | null;
  followUpOwner?: string | null;
  followUpNote?: string | null;
  status?: string | null;
  createdAt: string;
}

async function request<T>(
  apiUrl: string,
  token: string | null,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  const res = await fetch(`${apiUrl.replace(/\/$/, '')}/workforce${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.message || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const workforceApi = {
  overview: (apiUrl: string, token: string | null, domain: WorkforceDomain) =>
    request<WorkforceOverview>(apiUrl, token, `/overview?domain=${domain}`),

  records: (
    apiUrl: string,
    token: string | null,
    params: {
      domain: WorkforceDomain;
      type?: string;
      status?: string;
      from?: string;
      to?: string;
    },
  ) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    return request<WorkforceRecord[]>(apiUrl, token, `/records?${query.toString()}`);
  },

  createRecord: (
    apiUrl: string,
    token: string | null,
    body: {
      domain: WorkforceDomain;
      recordType: string;
      title?: string;
      status: string;
      occurredAt?: string;
      dueAt?: string;
      assignedTo?: string;
      data: Record<string, any>;
    },
  ) =>
    request<WorkforceRecord>(apiUrl, token, '/records', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateRecord: (
    apiUrl: string,
    token: string | null,
    id: string,
    body: { status?: string; data?: Record<string, any>; title?: string },
  ) =>
    request<WorkforceRecord>(apiUrl, token, `/records/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  action: (
    apiUrl: string,
    token: string | null,
    id: string,
    body: { action: string; note?: string; data?: Record<string, any> },
  ) =>
    request<WorkforceRecord>(apiUrl, token, `/records/${id}/action`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  reports: (apiUrl: string, token: string | null, domain: WorkforceDomain) =>
    request<WorkforceReport[]>(apiUrl, token, `/reports?domain=${domain}`),

  /** Every work report across all domains (Director / management review). */
  reportsAll: (
    apiUrl: string,
    token: string | null,
    params: { domain?: string; from?: string; to?: string } = {},
  ) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    const suffix = query.toString() ? `?${query.toString()}` : '';
    return request<WorkforceReport[]>(apiUrl, token, `/reports/all${suffix}`);
  },

  submitReport: (
    apiUrl: string,
    token: string | null,
    body: {
      domain: WorkforceDomain;
      reportType: string;
      periodStart?: string;
      periodEnd?: string;
      summary: string;
      challenges?: string;
      nextSteps?: string;
      notes?: string;
    },
  ) =>
    request<WorkforceReport>(apiUrl, token, '/reports', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  mealPlan: (apiUrl: string, token: string | null) =>
    request<{ days: Array<Record<string, string>>; mealTimes: string[]; notes: string[] }>(
      apiUrl,
      token,
      '/meal-plan',
    ),

  leads: (apiUrl: string, token: string | null) =>
    request<MarketingLead[]>(apiUrl, token, '/leads'),

  createLead: (
    apiUrl: string,
    token: string | null,
    body: Record<string, any>,
  ) =>
    request<MarketingLead>(apiUrl, token, '/leads', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  followUpLead: (
    apiUrl: string,
    token: string | null,
    id: string,
    body: Record<string, any>,
  ) =>
    request<MarketingLead>(apiUrl, token, `/leads/${id}/follow-up`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};
