const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || 'http://127.0.0.1:8000'
const TOKEN_KEY = 'morf_access_token'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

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
  const isFormData = options.body instanceof FormData
  const headers: Record<string, string> = {
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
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
    throw new ApiError(detail, res.status)
  }

  return data as T
}

export type BackendUser = {
  id: string
  name: string
  username: string
  email: string
  created_at: string
}

export type BackendWebsite = {
  id: string
  name: string
  url: string | null
  repo_or_source: string
  provider: string
  source_type: 'repository' | 'upload' | 'paste'
  hosting_provider: 'none' | 'Vercel' | 'Netlify'
  hosting_project_id: string | null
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
  register: (payload: { name: string; username: string; email: string; password: string }) =>
    request<{ access_token: string; user: BackendUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string }) =>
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
  updateMe: (payload: { name?: string; username?: string; email?: string }) =>
    request<BackendUser>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  changePassword: (payload: { current_password: string; new_password: string }) =>
    request<{ message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: () => setStoredToken(null),
}

export const websitesApi = {
  list: () => request<BackendWebsite[]>('/api/websites'),
  connect: (payload: {
    name: string
    url: string | null
    repo_or_source: string
    provider: string
    source_type: 'repository'
    hosting_provider: 'none' | 'Vercel' | 'Netlify'
    hosting_project_id?: string
    hosting_access_token?: string
    access_token?: string
  }) =>
    request<{ website: BackendWebsite; warning?: string | null }>('/api/websites', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  uploadProject: (payload: {
    name: string
    url: string
    hosting_provider: 'none' | 'Vercel' | 'Netlify'
    hosting_project_id?: string
    hosting_access_token?: string
    file: File
  }) => {
    const form = new FormData()
    form.set('name', payload.name)
    form.set('url', payload.url)
    form.set('hosting_provider', payload.hosting_provider)
    form.set('hosting_project_id', payload.hosting_project_id ?? '')
    form.set('hosting_access_token', payload.hosting_access_token ?? '')
    form.set('file', payload.file)
    return request<{ website: BackendWebsite; warning?: string | null }>('/api/websites/upload', {
      method: 'POST',
      body: form,
    })
  },
  pasteProject: (payload: {
    name: string
    url: string
    html: string
    hosting_provider: 'none' | 'Vercel' | 'Netlify'
    hosting_project_id?: string
    hosting_access_token?: string
  }) =>
    request<{ website: BackendWebsite; warning?: string | null }>('/api/websites/paste', {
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
      hosting_provider?: 'none' | 'Vercel' | 'Netlify'
      hosting_project_id?: string
      hosting_access_token?: string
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
  downloadSource: async (id: string) => {
    const token = getStoredToken()
    const res = await fetch(`${API_BASE}/api/websites/${id}/source.zip`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      throw new Error(typeof data?.detail === 'string' ? data.detail : `Request failed (${res.status})`)
    }
    return res.blob()
  },
}

export const aiApi = {
  chatHistory: (websiteId: string) =>
    request<BackendChatMessage[]>(`/api/websites/${websiteId}/chat`),
  submitEdit: (websiteId: string, instruction: string, themeId?: string) =>
    request<{
      user_message: BackendChatMessage
      assistant_message: BackendChatMessage
      changed_files: string[]
      unpublished_changes: number
      version_ref: string
    }>(`/api/websites/${websiteId}/ai/edit`, {
      method: 'POST',
      body: JSON.stringify(themeId ? { instruction, theme_id: themeId } : { instruction }),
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

export type PreviewSession = {
  kind: 'static' | 'framework' | 'empty' | 'missing'
  url: string | null
  message: string
}

export type PresetTheme = {
  id: string
  name: string
  tagline: string
  palette: {
    background: string
    surface: string
    text: string
    muted_text: string
    accent: string
    accent_text: string
    accent_alt: string
  }
  fonts: { heading: string; body: string }
}

export const themesApi = {
  list: () => request<PresetTheme[]>('/api/themes'),
}

export const previewApi = {
  session: (websiteId: string) =>
    request<PreviewSession>(`/api/websites/${websiteId}/preview/session`, { method: 'POST' }),
  absoluteUrl: (path: string) => `${API_BASE}${path}`,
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
  saveToGithub: (websiteId: string, payload: {
    create_repository: boolean
    repository?: string
    new_repository_name?: string
    private?: boolean
    token?: string
  }) => request<{
    website_id: string
    status: string
    version_ref: string
    pushed_to_remote: boolean
    message: string
    completed_at: string
      repository_url?: string | null
  }>(`/api/websites/${websiteId}/github/save`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
}

export const activityApi = {
  list: (websiteId?: string) =>
    request<BackendActivity[]>(
      websiteId ? `/api/activity?website_id=${encodeURIComponent(websiteId)}` : '/api/activity',
    ),
}
