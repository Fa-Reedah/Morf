const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'http://127.0.0.1:8000'
const TOKEN_KEY = 'morf_access_token'

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (res.status === 204) {
    return undefined as T
  }

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail[0]?.msg || 'Request failed'
          : `Request failed (${res.status})`
    throw new Error(detail)
  }

  return data as T
}

export type BackendUser = {
  id: string
  name: string
  email: string
  created_at: string
}

export type BackendWebsite = {
  id: string
  name: string
  url: string
  repo_or_source: string
  provider: string
  framework: string
  status: string
  preview_branch: string
  unpublished_changes: number
  last_edited_at: string | null
  last_deployed_at: string | null
  created_at: string
}

export type BackendChatMessage = {
  id: string
  website_id: string
  role: 'user' | 'assistant'
  content: string
  target_file: string | null
  status: 'applied' | 'clarification' | 'error' | null
  created_at: string
}

export type BackendActivity = {
  id: string
  website_id: string | null
  website_name: string
  instruction: string
  summary: string
  change_status: string
  deployment_status: string
  version_ref: string
  source: string
  created_at: string
}

export const authApi = {
  register: (payload: { name: string; email: string; password: string }) =>
    request<{ access_token: string; user: BackendUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ access_token: string; user: BackendUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recover: (email: string) =>
    request<{ message: string }>('/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  me: () => request<BackendUser>('/api/auth/me'),
  updateMe: (payload: { name?: string; email?: string }) =>
    request<BackendUser>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  logout: () => setStoredToken(null),
}

export const websitesApi = {
  list: () => request<BackendWebsite[]>('/api/websites'),
  connect: (payload: {
    name: string
    url: string
    repo_or_source: string
    provider: string
    framework: string
    access_token?: string
  }) =>
    request<{ website: BackendWebsite; warning?: string | null }>('/api/websites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (
    id: string,
    payload: {
      name?: string
      url?: string
      repo_or_source?: string
      provider?: string
      framework?: string
      access_token?: string
    },
  ) =>
    request<BackendWebsite>(`/api/websites/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  disconnect: (id: string) =>
    request<void>(`/api/websites/${id}`, {
      method: 'DELETE',
    }),
  files: (id: string) =>
    request<{ website_id: string; framework: string; files: string[] }>(`/api/websites/${id}/files`),
  fileContent: (id: string, path: string) =>
    request<{ path: string; content: string }>(`/api/websites/${id}/files/content?path=${encodeURIComponent(path)}`),
  saveFileContent: (id: string, path: string, content: string) =>
    request<{ path: string; saved: boolean; message?: string; version_ref?: string; unpublished_changes: number }>(
      `/api/websites/${id}/files/content`,
      { method: 'PUT', body: JSON.stringify({ path, content }) },
    ),
}

export const aiApi = {
  chatHistory: (websiteId: string) =>
    request<BackendChatMessage[]>(`/api/websites/${websiteId}/chat`),
  submitEdit: (websiteId: string, instruction: string) =>
    request<{
      user_message: BackendChatMessage
      assistant_message: BackendChatMessage
      changed_files: string[]
      unpublished_changes: number
      version_ref: string
    }>(`/api/websites/${websiteId}/ai/edit`, {
      method: 'POST',
      body: JSON.stringify({ instruction }),
    }),
  resetPreview: (websiteId: string) =>
    request<{ website_id: string; unpublished_changes: number; status: string }>(
      `/api/websites/${websiteId}/preview/reset`,
      { method: 'POST' },
    ),
  previewDiff: (websiteId: string) =>
    request<{ website_id: string; preview_branch: string; unpublished_changes: number; diff: string }>(
      `/api/websites/${websiteId}/preview/diff`,
    ),
}

export const deployApi = {
  deploy: (websiteId: string, confirmReviewed: boolean, commitMessage?: string) =>
    request<{
      website_id: string
      status: string
      version_ref: string
      pushed_to_remote: boolean
      message: string
      completed_at: string
    }>(`/api/websites/${websiteId}/deploy`, {
      method: 'POST',
      body: JSON.stringify({ confirm_reviewed: confirmReviewed, commit_message: commitMessage }),
    }),
}

export const activityApi = {
  list: (websiteId?: string) =>
    request<BackendActivity[]>(
      websiteId ? `/api/activity?website_id=${encodeURIComponent(websiteId)}` : '/api/activity',
    ),
}
