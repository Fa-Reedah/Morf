export type ConnectionProvider = 'GitHub' | 'Vercel' | 'Netlify' | 'Local Reference'

export type WebsitePreviewOverrides = {
  heroBg: 'light' | 'dark-blue' | 'charcoal'
  headline: string
  stickyNav: boolean
  cardGap: 'normal' | 'relaxed'
  primaryBtnColor: 'navy' | 'violet'
  showTestimonials: boolean
}

export type ConnectedWebsite = {
  id: string
  name: string
  url: string
  repoOrSource: string
  provider: ConnectionProvider
  sourceType?: 'repository' | 'upload' | 'paste'
  hostingProvider?: 'none' | 'Vercel' | 'Netlify'
  hostingProjectId?: string | null
  framework: string
  status: 'connected' | 'syncing' | 'error'
  lastEdited: string
  unpublishedChanges: number
  lastDeployed: string
  overrides: WebsitePreviewOverrides
}

export type ActivityItem = {
  id: string
  websiteId: string
  websiteName: string
  instruction: string
  summary: string
  timestamp: string
  changeStatus: 'Applied to preview' | 'Deployed' | 'Pushed' | 'Failed' | 'Connected'
  deploymentStatus: 'Published' | 'Preview only' | 'Reverted'
  versionRef: string
  source: ConnectionProvider
}

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  targetFile?: string
  status?: 'applied' | 'clarification' | 'error'
}

export const DEFAULT_OVERRIDES: WebsitePreviewOverrides = {
  heroBg: 'light',
  headline: 'Find the home that feels like yours.',
  stickyNav: false,
  cardGap: 'normal',
  primaryBtnColor: 'navy',
  showTestimonials: true,
}

export const INITIAL_WEBSITES: ConnectedWebsite[] = [
  {
    id: 'nestwell',
    name: 'Nestwell',
    url: 'https://nestwell.dev',
    repoOrSource: 'Fareedah/nestwell-web',
    provider: 'GitHub',
    framework: 'Next.js 16',
    status: 'connected',
    lastEdited: '12m ago',
    unpublishedChanges: 0,
    lastDeployed: '2h ago',
    overrides: { ...DEFAULT_OVERRIDES },
  },
  {
    id: 'veloce-studio',
    name: 'Veloce Studio',
    url: 'https://veloce.studio',
    repoOrSource: 'Fareedah/veloce-portfolio',
    provider: 'Vercel',
    framework: 'React + Vite',
    status: 'connected',
    lastEdited: '2d ago',
    unpublishedChanges: 2,
    lastDeployed: '4d ago',
    overrides: {
      ...DEFAULT_OVERRIDES,
      headline: 'Design systems built for speed.',
      primaryBtnColor: 'violet',
    },
  },
  {
    id: 'kinetix-docs',
    name: 'Kinetix Docs',
    url: 'https://docs.kinetix.io',
    repoOrSource: 'Fareedah/kinetix-docs',
    provider: 'Netlify',
    framework: 'Astro',
    status: 'connected',
    lastEdited: '5d ago',
    unpublishedChanges: 0,
    lastDeployed: '5d ago',
    overrides: {
      ...DEFAULT_OVERRIDES,
      headline: 'Developer documentation, simplified.',
      stickyNav: true,
    },
  },
]

export const INITIAL_ACTIVITY: ActivityItem[] = [
  {
    id: 'act-1',
    websiteId: 'nestwell',
    websiteName: 'Nestwell',
    instruction: 'Updated hero search bar spacing and mobile padding',
    summary: 'Adjusted .search-panel gap and .hero-copy responsive rules',
    timestamp: '12m ago',
    changeStatus: 'Deployed',
    deploymentStatus: 'Published',
    versionRef: 'v1.4.2',
    source: 'GitHub',
  },
  {
    id: 'act-2',
    websiteId: 'veloce-studio',
    websiteName: 'Veloce Studio',
    instruction: 'Changed primary CTA button colour to electric violet',
    summary: 'Updated --primary token in src/styles/tokens.css',
    timestamp: '2d ago',
    changeStatus: 'Applied to preview',
    deploymentStatus: 'Preview only',
    versionRef: 'draft-09a',
    source: 'Vercel',
  },
  {
    id: 'act-3',
    websiteId: 'nestwell',
    websiteName: 'Nestwell',
    instruction: 'Refined listing card border contrast in app/globals.css',
    summary: 'Updated .listing-card border from #eae6dd to #e5e1d8',
    timestamp: '3d ago',
    changeStatus: 'Deployed',
    deploymentStatus: 'Published',
    versionRef: 'v1.4.1',
    source: 'GitHub',
  },
  {
    id: 'act-4',
    websiteId: 'kinetix-docs',
    websiteName: 'Kinetix Docs',
    instruction: 'Made top navigation bar sticky on scroll',
    summary: 'Added position: sticky; top: 0 to .site-header',
    timestamp: '5d ago',
    changeStatus: 'Deployed',
    deploymentStatus: 'Published',
    versionRef: 'v2.1.0',
    source: 'Netlify',
  },
]

export const SUGGESTED_PROMPTS = [
  'Give the hero more drama',
  'Make the headline punchier',
  'Make the nav stick around',
  'Add a little breathing room',
  'Try a brighter button colour',
  'Give the testimonials a break',
]

export function formatRelativeTime(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Never'
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000))
  if (diffSec < 60) return 'Just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  return `${Math.floor(diffSec / 86400)}d ago`
}

export function mapBackendWebsite(
  w: {
    id: string
    name: string
    url: string | null
    repo_or_source: string
    provider: string
    source_type?: 'repository' | 'upload' | 'paste'
    hosting_provider?: 'none' | 'Vercel' | 'Netlify'
    hosting_project_id?: string | null
    framework: string
    status: string
    unpublished_changes: number
    last_edited_at: string | null
    last_deployed_at: string | null
  },
  existingOverrides?: WebsitePreviewOverrides,
): ConnectedWebsite {
  return {
    id: w.id,
    name: w.name,
    url: w.url ?? '',
    repoOrSource: w.repo_or_source,
    provider: (w.provider as ConnectionProvider) || 'GitHub',
    sourceType: w.source_type ?? 'repository',
    hostingProvider: w.hosting_provider ?? 'none',
    hostingProjectId: w.hosting_project_id,
    framework: w.framework,
    status: (w.status as ConnectedWebsite['status']) || 'connected',
    lastEdited: w.last_edited_at ? formatRelativeTime(w.last_edited_at) : 'Not yet edited',
    unpublishedChanges: w.unpublished_changes,
    lastDeployed: w.last_deployed_at ? formatRelativeTime(w.last_deployed_at) : 'Not yet deployed',
    overrides: existingOverrides ?? {
      ...DEFAULT_OVERRIDES,
      headline: w.name.toLowerCase().includes('nestwell')
        ? DEFAULT_OVERRIDES.headline
        : `Welcome to ${w.name}.`,
    },
  }
}

export function mapBackendActivity(a: {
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
}): ActivityItem {
  return {
    id: a.id,
    websiteId: a.website_id ?? '',
    websiteName: a.website_name,
    instruction: a.instruction,
    summary: a.summary,
    timestamp: formatRelativeTime(a.created_at),
    changeStatus: (a.change_status as ActivityItem['changeStatus']) || 'Applied to preview',
    deploymentStatus: (a.deployment_status as ActivityItem['deploymentStatus']) || 'Preview only',
    versionRef: a.version_ref,
    source: (a.source as ConnectionProvider) || 'GitHub',
  }
}
