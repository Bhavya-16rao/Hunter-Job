import { getBackendUrl, signedBackendHeaders } from './internalAuth';

/**
 * Typed API client for the automation-engine's multi-tenant API.
 * All server-side calls sign X-User-Id when INTERNAL_API_SECRET is configured.
 */

const API_BASE = getBackendUrl();

export type PipelineStage =
  | 'TRACKED'
  | 'APPLIED'
  | 'SCREENING'
  | 'INTERVIEW'
  | 'OFFER'
  | 'REJECTED';

export interface ApiApplication {
  id: string;
  status: string;
  pipelineStage: PipelineStage;
  notes: string | null;
  appliedAt: string | null;
  createdAt: string;
  errorDetails: string | null;
  hasResumeArtifact: boolean;
  hasCoverLetterArtifact: boolean;
  hasScreenshot: boolean;
  job: {
    id: string;
    title: string;
    url: string;
    location: string | null;
    salary: string | null;
    score: number | null;
    fitExplanation: string | null;
    keyMatches: string[];
    missingKeywords: string[];
    company: { name: string };
    isLinkedIn: boolean;
  };
}

export interface UsageStats {
  used: number;
  limit: number;
  plan: string;
  resetsAt: string;
  remaining: number;
}

export interface SearchProfile {
  titles: string[];
  locations: string[];
  boards: string[];
  remoteOnly: boolean;
  minSalary: number | null;
  experienceLevel?: string | null;
  scheduleEnabled?: boolean;
  scheduleCron?: string;
  digestEnabled?: boolean;
  webhookUrl?: string | null;
}

export interface CandidateProfile {
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  workAuthorized: boolean;
  requiresSponsorship: boolean;
  noticePeriod: string | null;
  salaryExpectation: string | null;
}

export interface AnalyticsStats {
  total: number;
  avgScore: number;
  appliedCount: number;
  interviewCount: number;
  interviewRate: number;
  stageCounts: Record<string, number>;
  statusCounts: Record<string, number>;
}

export interface Resume {
  id: string;
  filePath: string;
  isActive: boolean;
  createdAt: string;
  downloadUrl?: string;
  parsedTextPreview?: string;
}

export interface OnboardingStatus {
  onboardingCompleted: boolean;
  hasResume: boolean;
  hasSearchProfile: boolean;
}

function headers(userId: string) {
  return signedBackendHeaders(userId, { 'Content-Type': 'application/json' });
}

export async function getApplications(userId: string): Promise<ApiApplication[]> {
  const res = await fetch(`${API_BASE}/api/me/applications`, {
    headers: headers(userId),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Failed to fetch applications');
  return res.json();
}

export async function getUsage(userId: string): Promise<UsageStats> {
  const res = await fetch(`${API_BASE}/api/me/usage`, {
    headers: headers(userId),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Failed to fetch usage');
  return res.json();
}

export async function getSearchProfile(userId: string): Promise<SearchProfile> {
  const res = await fetch(`${API_BASE}/api/me/search-profile`, {
    headers: headers(userId),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Failed to fetch search profile');
  return res.json();
}

export async function getCandidateProfile(userId: string): Promise<CandidateProfile> {
  const res = await fetch(`${API_BASE}/api/me/candidate-profile`, {
    headers: headers(userId),
    cache: 'no-store',
  });
  if (!res.ok) {
    return {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      location: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
      workAuthorized: true,
      requiresSponsorship: false,
      noticePeriod: '',
      salaryExpectation: '',
    };
  }
  return res.json();
}

export async function getAnalytics(userId: string): Promise<AnalyticsStats | null> {
  try {
    const res = await fetch(`${API_BASE}/api/me/analytics`, {
      headers: headers(userId),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function updateSearchProfile(
  userId: string,
  data: Partial<SearchProfile>
): Promise<SearchProfile> {
  const res = await fetch(`${API_BASE}/api/me/search-profile`, {
    method: 'PUT',
    headers: headers(userId),
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error ?? 'Failed to update search profile');
  }
  return res.json();
}

export async function getResumes(userId: string): Promise<Resume[]> {
  const res = await fetch(`${API_BASE}/api/me/resumes`, {
    headers: headers(userId),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Failed to fetch resumes');
  return res.json();
}

export async function setActiveResume(userId: string, resumeId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/me/resumes/${resumeId}/activate`, {
    method: 'PATCH',
    headers: headers(userId),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error ?? 'Failed to set active resume');
  }
}

export async function deleteResume(userId: string, resumeId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/me/resumes/${resumeId}`, {
    method: 'DELETE',
    headers: headers(userId),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error ?? 'Failed to delete resume');
  }
}

export async function approveApplication(
  userId: string,
  jobId: string
): Promise<{ success: boolean; queued: boolean; message: string; jobUrl?: string }> {
  const res = await fetch(`${API_BASE}/api/me/applications/approve/${jobId}`, {
    method: 'POST',
    headers: headers(userId),
  });
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error ?? 'Failed to approve');
  }
  return res.json();
}

export async function signup(data: { email: string; name?: string; password: string }) {
  const res = await fetch('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? `Signup failed (${res.status})`);
  }
  return res.json();
}

export async function getOnboardingStatus(userId: string): Promise<OnboardingStatus> {
  const res = await fetch(`${API_BASE}/api/me/onboarding/status`, {
    headers: headers(userId),
    cache: 'no-store',
  });
  if (!res.ok) {
    return { onboardingCompleted: false, hasResume: false, hasSearchProfile: false };
  }
  return res.json();
}

export async function completeOnboarding(userId: string): Promise<{ success: boolean; onboardingCompleted: boolean }> {
  const res = await fetch(`${API_BASE}/api/me/onboarding/complete`, {
    method: 'POST',
    headers: headers(userId),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? 'Failed to complete onboarding');
  }
  return res.json();
}
