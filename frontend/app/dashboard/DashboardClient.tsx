'use client';

export const dynamic = 'force-dynamic';

import { useState, useEffect, useCallback } from 'react';
import { signOut, useSession } from 'next-auth/react';
import Link from 'next/link';
import type { ApiApplication, UsageStats, AnalyticsStats, PipelineStage } from '@/lib/api';

const POLL_INTERVAL_MS = 8000;
const CRM_STAGES: PipelineStage[] = ['TRACKED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED'];

type Filter = 'all' | 'matched' | 'ready' | 'applied' | 'failed';
type ViewMode = 'list' | 'kanban';

function statusBadge(status: string) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{status}</span>;
}

function scoreRing(score: number | null) {
  if (score === null) return null;
  const cls = score >= 80 ? 'score-high' : score >= 60 ? 'score-mid' : 'score-low';
  return <div className={`score-ring ${cls}`}>{Math.round(score)}</div>;
}

function UsageMeter({ usage }: { usage: UsageStats }) {
  const pct = Math.min(100, (usage.used / usage.limit) * 100);
  const isFull = usage.used >= usage.limit;
  return (
    <div className="card-sm" style={{ minWidth: 220 }}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-muted">Daily Searches</span>
        <span className={`badge ${isFull ? 'badge-failed' : 'badge-matched'}`}>{usage.plan}</span>
      </div>
      <div className="usage-bar-track">
        <div
          className={`usage-bar-fill ${isFull ? 'full' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-muted mt-1">
        <span>{usage.used} used</span>
        <span>{usage.remaining} left today</span>
      </div>
    </div>
  );
}

interface Props {
  applications: ApiApplication[];
  usage: UsageStats;
  analytics: AnalyticsStats | null;
  userName: string;
  plan: string;
  hasResume: boolean;
  hasSearchProfile: boolean;
}

export default function DashboardClient({
  applications: initialApplications,
  usage: initialUsage,
  analytics: initialAnalytics,
  userName,
  hasResume,
  hasSearchProfile,
}: Props) {
  const { data: session } = useSession();
  const userId = (session?.user as any)?.id as string | undefined;
  const [filter, setFilter] = useState<Filter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [query, setQuery] = useState('');
  const [approving, setApproving] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'ok' | 'err' } | null>(null);
  const [liveEvent, setLiveEvent] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [applications, setApplications] = useState<ApiApplication[]>(initialApplications);
  const [usage, setUsage] = useState<UsageStats>(initialUsage);
  const [analytics, setAnalytics] = useState<AnalyticsStats | null>(initialAnalytics);

  // Document Editor Modal state
  const [editorJob, setEditorJob] = useState<{ jobId: string; title: string } | null>(null);
  const [editorTab, setEditorTab] = useState<'resume' | 'cover-letter'>('resume');
  const [resumeMd, setResumeMd] = useState('');
  const [coverLetterMd, setCoverLetterMd] = useState('');
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [savingDoc, setSavingDoc] = useState(false);

  // Proof Screenshot Modal state
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [proofTitle, setProofTitle] = useState('');

  // Inline CRM Notes Editor
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const canSearch = hasResume && hasSearchProfile;

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const [appsRes, usageRes, analyticsRes] = await Promise.all([
        fetch('/api/proxy/me/applications'),
        fetch('/api/proxy/me/usage'),
        fetch('/api/proxy/me/analytics'),
      ]);
      if (appsRes.ok) setApplications(await appsRes.json());
      if (usageRes.ok) setUsage(await usageRes.json());
      if (analyticsRes.ok) setAnalytics(await analyticsRes.json());
    } catch {
      // Silent background refresh
    }
  }, [userId]);

  // Real-time SSE progress stream + fallback polling
  useEffect(() => {
    if (!userId) return;
    let source: EventSource | null = null;
    try {
      source = new EventSource('/api/events');
      source.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data);
          if (parsed.type === 'stage' || parsed.type === 'job_update') {
            setLiveEvent(parsed.message);
            refresh();
          }
        } catch {}
      };
    } catch {}

    const id = setInterval(refresh, POLL_INTERVAL_MS);
    return () => {
      source?.close();
      clearInterval(id);
    };
  }, [userId, refresh]);

  const filtered = applications
    .filter(a => {
      if (filter === 'all') return true;
      if (filter === 'matched') return ['MATCHED', 'TAILORED'].includes(a.status);
      if (filter === 'ready') return a.status === 'READY';
      if (filter === 'applied') return a.status === 'APPLIED';
      if (filter === 'failed') return a.status === 'FAILED';
      return true;
    })
    .filter(a => {
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      return a.job.title.toLowerCase().includes(q) || a.job.company.name.toLowerCase().includes(q);
    });

  const counts = {
    matched: applications.filter(a => ['MATCHED', 'TAILORED'].includes(a.status)).length,
    ready: applications.filter(a => a.status === 'READY').length,
    applied: applications.filter(a => a.status === 'APPLIED').length,
    linkedin: applications.filter(a => a.status === 'READY' && a.job.isLinkedIn).length,
  };

  async function handleStartSearch() {
    if (!userId || !canSearch) return;
    setSearching(true);
    setMessage(null);
    try {
      const res = await fetch('/api/proxy/me/search/start', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setMessage({ text: `✓ ${data.message}`, type: 'ok' });
      refresh();
    } catch (err: any) {
      setMessage({ text: err.message, type: 'err' });
    } finally {
      setSearching(false);
    }
  }

  async function handleApprove(app: ApiApplication) {
    if (!userId) return;
    const confirmed = window.confirm(
      `Submit an application to ${app.job.company.name} for "${app.job.title}" using the AI-tailored resume and cover letter?`
    );
    if (!confirmed) return;
    setApproving(app.job.id);
    setMessage(null);
    try {
      const res = await fetch(`/api/proxy/me/applications/approve/${app.job.id}`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.queued) {
        setMessage({ text: `✓ ${app.job.title} queued for auto-apply.`, type: 'ok' });
      } else {
        setMessage({ text: `LinkedIn job: please submit manually at ${app.job.url}`, type: 'ok' });
      }
      refresh();
    } catch (err: any) {
      setMessage({ text: err.message, type: 'err' });
    } finally {
      setApproving(null);
    }
  }

  async function handleViewArtifact(jobId: string, type: 'resume' | 'cover-letter') {
    if (!userId) return;
    setMessage({ text: `Preparing ${type === 'resume' ? 'tailored resume' : 'cover letter'} preview…`, type: 'ok' });
    try {
      const res = await fetch(`/api/proxy/me/applications/${jobId}/artifacts/${type}`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? 'Failed to load artifact.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setMessage(null);
    } catch (err: any) {
      setMessage({ text: err.message, type: 'err' });
    }
  }

  async function handleUpdateCrm(appId: string, payload: { pipelineStage?: PipelineStage; notes?: string }) {
    try {
      const res = await fetch(`/api/proxy/me/applications/${appId}/crm`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Failed to update CRM stage');
      setEditingNoteId(null);
      refresh();
    } catch (err: any) {
      setMessage({ text: err.message, type: 'err' });
    }
  }

  async function handleOpenEditor(app: ApiApplication) {
    setEditorJob({ jobId: app.job.id, title: `${app.job.title} @ ${app.job.company.name}` });
    setEditorTab('resume');
    setLoadingDocs(true);
    try {
      const res = await fetch(`/api/proxy/me/applications/${app.job.id}/documents`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load documents');
      setResumeMd(data.tailoredResumeMd || '');
      setCoverLetterMd(data.coverLetterMd || '');
    } catch (err: any) {
      setMessage({ text: err.message, type: 'err' });
      setEditorJob(null);
    } finally {
      setLoadingDocs(false);
    }
  }

  async function handleSaveEditorDoc() {
    if (!editorJob) return;
    setSavingDoc(true);
    try {
      const markdownContent = editorTab === 'resume' ? resumeMd : coverLetterMd;
      const res = await fetch(`/api/proxy/me/applications/${editorJob.jobId}/documents`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docType: editorTab, markdownContent }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to recompile PDF');
      setMessage({ text: `✓ Updated and recompiled ${editorTab} PDF.`, type: 'ok' });
      refresh();
    } catch (err: any) {
      setMessage({ text: err.message, type: 'err' });
    } finally {
      setSavingDoc(false);
    }
  }

  async function handleViewProof(app: ApiApplication) {
    try {
      const res = await fetch(`/api/proxy/me/applications/${app.job.id}/screenshot`);
      if (!res.ok) throw new Error('Proof screenshot unavailable');
      const blob = await res.blob();
      setProofUrl(URL.createObjectURL(blob));
      setProofTitle(`${app.job.title} @ ${app.job.company.name}`);
    } catch (err: any) {
      setMessage({ text: err.message, type: 'err' });
    }
  }

  return (
    <div className="page">
      <nav className="nav">
        <div className="container nav-inner">
          <Link href="/dashboard" className="nav-brand">
            🤖 AI Job <span>Agent</span>
          </Link>
          <div className="nav-links">
            <Link href="/dashboard" className="nav-link active">Dashboard</Link>
            <Link href="/settings" className="nav-link">Settings</Link>
          </div>
          <div className="nav-actions">
            <UsageMeter usage={usage} />
            <button className="btn btn-ghost btn-sm" onClick={() => signOut({ callbackUrl: '/login' })}>
              Sign out
            </button>
          </div>
        </div>
      </nav>

      <main className="container" style={{ paddingBottom: 60, flex: 1 }}>
        <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 className="page-title">Good {getTimeGreeting()}, {userName.split(' ')[0]} 👋</h1>
            <p className="page-subtitle">Real-time AI job pipeline &amp; application CRM.</p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <button
              id="start-search-btn"
              className="btn btn-primary btn-lg"
              onClick={handleStartSearch}
              disabled={!canSearch || searching}
              title={!canSearch ? 'Upload a resume and set a search profile first.' : undefined}
            >
              {searching ? 'Starting search…' : '🔍 Start Job Search'}
            </button>
            {!canSearch && (
              <p className="text-sm text-muted" style={{ marginTop: 6 }}>
                Upload a resume and set your search profile in <Link href="/settings">Settings</Link> to enable this.
              </p>
            )}
          </div>
        </div>

        {/* Live SSE Banner */}
        {liveEvent && (
          <div style={{
            background: 'var(--accent-light)', border: '1px solid rgba(59,130,246,0.3)',
            borderRadius: 'var(--radius-sm)', padding: '10px 16px', marginBottom: 16,
            fontSize: 13, color: 'var(--accent)', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <span>⚡ <strong>Live Pipeline:</strong> {liveEvent}</span>
            <button type="button" onClick={() => setLiveEvent(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--accent)' }}>✕</button>
          </div>
        )}

        {/* Stat & Analytics grid */}
        <div className="stat-grid">
          <div className="stat-card accent">
            <div className="stat-label">Total Tracked</div>
            <div className="stat-value">{applications.length}</div>
          </div>
          <div className="stat-card green">
            <div className="stat-label">Matched / Ready</div>
            <div className="stat-value">{counts.matched + counts.ready}</div>
          </div>
          <div className="stat-card purple">
            <div className="stat-label">Applied</div>
            <div className="stat-value">{counts.applied}</div>
          </div>
          <div className="stat-card yellow">
            <div className="stat-label">Avg Match Score / Interview %</div>
            <div className="stat-value" style={{ fontSize: 24 }}>
              {analytics ? `${analytics.avgScore}% · ${analytics.interviewRate}%` : '—'}
            </div>
          </div>
        </div>

        {counts.linkedin > 0 && (
          <div style={{
            background: 'var(--yellow-light)', border: '1px solid rgba(202,138,4,0.25)',
            borderRadius: 'var(--radius)', padding: '14px 20px', marginBottom: 24,
            display: 'flex', alignItems: 'center', gap: 12,
          }}>
            <span style={{ fontSize: 20 }}>⚠️</span>
            <div>
              <strong style={{ color: 'var(--yellow)' }}>{counts.linkedin} LinkedIn job{counts.linkedin !== 1 ? 's' : ''} require manual submission.</strong>
              <span className="text-muted" style={{ marginLeft: 8, fontSize: 13 }}>
                Auto-submit is disabled for LinkedIn. Use &ldquo;Review &amp; Submit&rdquo; below.
              </span>
            </div>
          </div>
        )}

        {message && (
          <div style={{
            background: message.type === 'ok' ? 'var(--green-light)' : 'var(--red-light)',
            border: `1px solid ${message.type === 'ok' ? 'rgba(22,163,74,0.3)' : 'rgba(220,38,38,0.3)'}`,
            borderRadius: 'var(--radius-sm)', padding: '12px 16px', marginBottom: 20,
            fontSize: 14, color: message.type === 'ok' ? 'var(--green)' : 'var(--red)',
          }}>
            {message.text}
          </div>
        )}

        {/* Filter & View Toggle */}
        <div className="flex items-center justify-between" style={{ gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
          <div className="flex items-center gap-2" style={{ flexWrap: 'wrap' }}>
            <div className="filter-tabs">
              {(['all', 'matched', 'ready', 'applied', 'failed'] as Filter[]).map(f => (
                <button
                  key={f}
                  id={`filter-${f}`}
                  className={`filter-tab ${filter === f ? 'active' : ''}`}
                  onClick={() => setFilter(f)}
                >
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <div className="filter-tabs">
              <button
                type="button"
                className={`filter-tab ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => setViewMode('list')}
              >
                📋 List
              </button>
              <button
                type="button"
                className={`filter-tab ${viewMode === 'kanban' ? 'active' : ''}`}
                onClick={() => setViewMode('kanban')}
              >
                🗂️ CRM Kanban
              </button>
            </div>
          </div>

          <input
            id="job-search-input"
            type="text"
            placeholder="Search by title or company…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="form-input"
            style={{ maxWidth: 260 }}
          />
        </div>

        {viewMode === 'kanban' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
            {CRM_STAGES.map(stage => {
              const colApps = filtered.filter(a => (a.pipelineStage || 'TRACKED') === stage);
              return (
                <div key={stage} className="card-sm" style={{ padding: 14, minHeight: 280 }}>
                  <div className="flex items-center justify-between mb-3">
                    <strong style={{ fontSize: 12, letterSpacing: 0.6 }}>{stage}</strong>
                    <span className="badge badge-found">{colApps.length}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {colApps.map(app => (
                      <div key={app.id} style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 8, padding: 10 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{app.job.title}</div>
                        <div className="text-xs text-muted">{app.job.company.name}</div>
                        <div className="flex items-center justify-between mt-2">
                          <span className="text-xs" style={{ fontWeight: 600 }}>
                            {app.job.score !== null ? `${Math.round(app.job.score)}% match` : app.status}
                          </span>
                          <select
                            value={app.pipelineStage || 'TRACKED'}
                            onChange={e => handleUpdateCrm(app.id, { pipelineStage: e.target.value as PipelineStage })}
                            style={{ fontSize: 11, padding: '2px 4px', borderRadius: 4, border: '1px solid var(--border)' }}
                          >
                            {CRM_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state-icon">🔍</span>
            <h3>No applications in this category</h3>
            <p>Jobs appear here as they progress through the pipeline.</p>
          </div>
        ) : (
          <div className="job-list">
            {filtered.map(app => (
              <div key={app.id} className={`job-card fade-in ${app.job.isLinkedIn && app.status === 'READY' ? 'linkedin-card' : ''}`}>
                <div className="job-info">
                  <div className="job-title">{app.job.title}</div>
                  <div className="job-meta">
                    <span>{app.job.company.name}</span>
                    {app.job.location && <span>📍 {app.job.location}</span>}
                    {app.job.salary && <span>💰 {app.job.salary}</span>}
                    {app.job.isLinkedIn && (
                      <span style={{ color: 'var(--yellow)', fontWeight: 600 }}>LinkedIn</span>
                    )}
                  </div>
                  {app.job.fitExplanation && (
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, maxWidth: 640 }}>
                      {app.job.fitExplanation.slice(0, 140)}{app.job.fitExplanation.length > 140 ? '…' : ''}
                    </p>
                  )}

                  {/* ATS Keyword Match Badges */}
                  {((app.job.keyMatches?.length ?? 0) > 0 || (app.job.missingKeywords?.length ?? 0) > 0) && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                      {(app.job.keyMatches || []).slice(0, 5).map(kw => (
                        <span key={kw} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'var(--green-light)', color: 'var(--green)' }}>
                          ✓ {kw}
                        </span>
                      ))}
                      {(app.job.missingKeywords || []).slice(0, 3).map(kw => (
                        <span key={kw} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'var(--yellow-light)', color: 'var(--yellow)' }}>
                          + {kw}
                        </span>
                      ))}
                    </div>
                  )}

                  {app.status === 'FAILED' && app.errorDetails && (
                    <p style={{ fontSize: 12, color: 'var(--red)', marginTop: 6, maxWidth: 600 }}>
                      ⚠️ {app.errorDetails}
                    </p>
                  )}

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
                    {app.hasResumeArtifact && (
                      <button type="button" onClick={() => handleViewArtifact(app.job.id, 'resume')}
                        style={{ fontSize: 12, color: 'var(--accent)', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                        📄 Resume PDF
                      </button>
                    )}
                    {app.hasCoverLetterArtifact && (
                      <button type="button" onClick={() => handleViewArtifact(app.job.id, 'cover-letter')}
                        style={{ fontSize: 12, color: 'var(--accent)', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                        ✉️ Cover Letter PDF
                      </button>
                    )}
                    {(app.hasResumeArtifact || app.hasCoverLetterArtifact) && (
                      <button type="button" onClick={() => handleOpenEditor(app)}
                        style={{ fontSize: 12, color: 'var(--purple)', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                        ✏️ Edit Docs
                      </button>
                    )}
                    {app.hasScreenshot && (
                      <button type="button" onClick={() => handleViewProof(app)}
                        style={{ fontSize: 12, color: 'var(--green)', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                        📸 View Proof
                      </button>
                    )}
                    <button type="button" onClick={() => { setEditingNoteId(app.id); setNoteDraft(app.notes || ''); }}
                      style={{ fontSize: 12, color: 'var(--text-muted)', background: 'none', border: 'none', padding: 0, cursor: 'pointer' }}>
                      📝 {app.notes ? 'Edit Note' : 'Add Note'}
                    </button>
                  </div>

                  {editingNoteId === app.id && (
                    <div style={{ marginTop: 8, display: 'flex', gap: 8, maxWidth: 500 }}>
                      <input
                        type="text"
                        className="form-input"
                        value={noteDraft}
                        onChange={e => setNoteDraft(e.target.value)}
                        placeholder="Recruiter contact, interview date, notes…"
                      />
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handleUpdateCrm(app.id, { notes: noteDraft })}>
                        Save
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingNoteId(null)}>
                        Cancel
                      </button>
                    </div>
                  )}
                  {app.notes && editingNoteId !== app.id && (
                    <p className="text-xs text-muted" style={{ marginTop: 4 }}>Note: {app.notes}</p>
                  )}
                </div>

                <div className="job-score">
                  {scoreRing(app.job.score)}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
                  {statusBadge(app.status)}
                  <select
                    aria-label="CRM Stage"
                    value={app.pipelineStage || 'TRACKED'}
                    onChange={e => handleUpdateCrm(app.id, { pipelineStage: e.target.value as PipelineStage })}
                    style={{ fontSize: 11, padding: '3px 6px', borderRadius: 6, border: '1px solid var(--border)' }}
                  >
                    {CRM_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>

                <a
                  href={app.job.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-ghost btn-sm"
                >
                  View Posting ↗
                </a>

                {app.status === 'READY' && (
                  app.job.isLinkedIn ? (
                    <a
                      href={app.job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      id={`linkedin-submit-${app.job.id}`}
                      className="btn btn-linkedin btn-sm"
                    >
                      Review &amp; Submit →
                    </a>
                  ) : (
                    <button
                      id={`approve-${app.job.id}`}
                      className="btn btn-primary btn-sm"
                      disabled={approving === app.job.id}
                      onClick={() => handleApprove(app)}
                    >
                      {approving === app.job.id ? '…' : 'Auto Apply'}
                    </button>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Markdown Document Editor Modal */}
      {editorJob && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div className="card" style={{ width: '100%', maxWidth: 820, maxHeight: '90vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex items-center justify-between">
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Edit Tailored Documents — {editorJob.title}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditorJob(null)}>✕</button>
            </div>
            <div className="filter-tabs" style={{ width: 'fit-content' }}>
              <button type="button" className={`filter-tab ${editorTab === 'resume' ? 'active' : ''}`} onClick={() => setEditorTab('resume')}>
                Resume Markdown
              </button>
              <button type="button" className={`filter-tab ${editorTab === 'cover-letter' ? 'active' : ''}`} onClick={() => setEditorTab('cover-letter')}>
                Cover Letter Markdown
              </button>
            </div>
            {loadingDocs ? (
              <p className="text-sm text-muted">Loading documents…</p>
            ) : (
              <textarea
                value={editorTab === 'resume' ? resumeMd : coverLetterMd}
                onChange={e => editorTab === 'resume' ? setResumeMd(e.target.value) : setCoverLetterMd(e.target.value)}
                rows={16}
                className="form-input"
                style={{ fontFamily: 'monospace', fontSize: 13, resize: 'vertical' }}
              />
            )}
            <div className="flex items-center justify-between">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleViewArtifact(editorJob.jobId, editorTab)}>
                Preview Current PDF ↗
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditorJob(null)}>Close</button>
                <button type="button" className="btn btn-primary btn-sm" disabled={savingDoc || loadingDocs} onClick={handleSaveEditorDoc}>
                  {savingDoc ? 'Recompiling PDF…' : 'Save & Recompile PDF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Submission Proof Screenshot Modal */}
      {proofUrl && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div className="card" style={{ width: '100%', maxWidth: 820, maxHeight: '90vh', overflow: 'auto' }}>
            <div className="flex items-center justify-between mb-3">
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Submission Proof — {proofTitle}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProofUrl(null)}>✕</button>
            </div>
            <img src={proofUrl} alt="Submission Proof" style={{ width: '100%', borderRadius: 8, border: '1px solid var(--border)' }} />
          </div>
        </div>
      )}
    </div>
  );
}

function getTimeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}
